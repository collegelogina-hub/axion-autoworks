from datetime import date, datetime, timedelta
from decimal import Decimal
import uuid
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import Staff
from apps.accounts.permissions import CanManageBookings, IsOwnerOrStaff
from apps.billing.models import InvoiceAdjustment, Payment
from apps.billing.views import ensure_invoice_for_booking
from apps.bookings.availability import get_available_slots_for_date, reserve_bay_or_raise
from apps.bookings.models import Booking, BookingActivity, BookingService, Vehicle
from apps.bookings.realtime import broadcast_booking_event
from apps.bookings.serializers import (
    BookingDetailSerializer,
    CheckoutPreviewSerializer,
    CreateBookingSerializer,
    PublicBookingSummarySerializer,
    VehicleSerializer,
)
from apps.bookings.transitions import validate_status_transition
from apps.loyalty.models import Offer
from apps.loyalty.serializers import OfferSerializer
from apps.loyalty.services import (
    award_credits_on_payment,
    calculate_checkout_breakdown,
    confirm_credit_reservation,
    evaluate_offer_for_context,
    evaluate_post_service_offer_qualifications,
    mark_offer_used_on_booking,
    release_offer_usage_on_cancel,
    reserve_credits_for_booking,
    reverse_booking_credits_on_refund,
)
from apps.notifications.dispatcher import notify_booking_created, notify_booking_status_change
from apps.notifications.models import Notification
from apps.notifications.whatsapp import maybe_auto_send_whatsapp_invoice
from apps.operations.models import BusinessSettings, ServiceBay


class AvailabilityView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        date_str = request.query_params.get("date")
        if not date_str:
            return Response(
                {"detail": "Query parameter 'date' (YYYY-MM-DD) is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            target_date = date.fromisoformat(date_str)
        except ValueError:
            return Response(
                {"detail": "Invalid date format. Expected YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            duration = int(request.query_params.get("duration", "60"))
        except ValueError:
            duration = 60
        vehicle_type = request.query_params.get("vehicle_type") or None

        result = get_available_slots_for_date(
            target_date=target_date,
            duration_minutes=duration,
            vehicle_type_slug=vehicle_type,
        )
        return Response(result, status=status.HTTP_200_OK)


class CheckoutPreviewView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "checkout_preview"

    def post(self, request):
        serializer = CheckoutPreviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        vt = data["vehicle_type_obj"]
        user = request.user if request.user.is_authenticated else None

        now = timezone.now()
        eligible_offers = []
        for offer in Offer.objects.filter(
            is_active=True, start_at__lte=now, end_at__gte=now
        ).prefetch_related("eligible_services", "eligible_vehicle_types"):
            ok, reason, disc, _ = evaluate_offer_for_context(
                offer=offer,
                user=user,
                vehicle_type_slug=vt.slug,
                resolved_items=data["resolved_items"],
                subtotal=data["subtotal"],
            )
            if ok:
                row = OfferSerializer(offer, context={"request": request}).data
                row["preview_discount"] = str(disc)
                eligible_offers.append(row)

        try:
            breakdown = calculate_checkout_breakdown(
                user=user,
                resolved_items=data["resolved_items"],
                subtotal=data["subtotal"],
                vehicle_type_slug=vt.slug,
                offer_id=data.get("offer_id"),
                requested_credits=data.get("credits_to_redeem") or Decimal("0.00"),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if getattr(exc, "messages", None) else str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "subtotal": str(breakdown["subtotal"]),
                "applied_offer_id": breakdown["offer"].id if breakdown["offer"] else None,
                "applied_offer_title": breakdown["offer"].title if breakdown["offer"] else None,
                "offer_discount_amount": str(breakdown["offer_discount_amount"]),
                "available_credits": str(breakdown["available_credits"]),
                "max_redeemable_credits": str(breakdown["max_redeemable_credits"]),
                "credit_monetary_value": str(breakdown["credit_monetary_value"]),
                "max_redemption_percent": str(breakdown["max_redemption_percent"]),
                "redemption_blocked_reason": breakdown["redemption_blocked_reason"],
                "credits_redeemed": str(breakdown["credits_redeemed"]),
                "credits_discount_amount": str(breakdown["credits_discount_amount"]),
                "tax_rate": str(breakdown["tax_rate"]),
                "tax_amount": str(breakdown["tax_amount"]),
                "total_amount": str(breakdown["total_amount"]),
                "eligible_offers": eligible_offers,
            },
            status=status.HTTP_200_OK,
        )


class CreateBookingView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "booking_create"

    def post(self, request):
        serializer = CreateBookingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        biz = BusinessSettings.get_solo()
        booking_rules = biz.booking_rules or {}
        if not booking_rules.get("allow_guest_booking", True) and not request.user.is_authenticated:
            return Response(
                {"detail": "Account login is required to book an appointment."},
                status=status.HTTP_403_FORBIDDEN,
            )

        payment_method = data["payment_method"]
        if payment_method not in (biz.enabled_payment_methods or ["PAY_AT_GARAGE"]):
            return Response(
                {"detail": f"Payment method '{payment_method}' is currently disabled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if biz.require_payment_before_booking and payment_method == Booking.PAYMENT_AT_GARAGE:
            return Response(
                {"detail": "Online payment or deposit is required before booking."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        vt = data["vehicle_type_obj"]
        customer_user = request.user if request.user.is_authenticated else None

        try:
            with transaction.atomic():
                breakdown = calculate_checkout_breakdown(
                    user=customer_user,
                    resolved_items=data["resolved_items"],
                    subtotal=data["subtotal"],
                    vehicle_type_slug=vt.slug,
                    offer_id=data.get("offer_id"),
                    requested_credits=data.get("credits_to_redeem") or Decimal("0.00"),
                )

                end_time, assigned_bay = reserve_bay_or_raise(
                    target_date=data["scheduled_date"],
                    slot_start=data["start_time"],
                    duration_minutes=data["total_duration_minutes"],
                    vehicle_type_slug=vt.slug,
                )

                vehicle_obj = None
                if customer_user and data.get("vehicle_id"):
                    vehicle_obj = Vehicle.objects.filter(
                        id=data["vehicle_id"], customer=customer_user
                    ).first()
                elif customer_user and data.get("save_vehicle"):
                    vehicle_obj = Vehicle.objects.create(
                        customer=customer_user,
                        vehicle_type=vt,
                        brand=data["brand"].strip(),
                        model=data["model"].strip(),
                        registration_number=data.get("registration_number", "").strip().upper(),
                        fuel_type=data.get("fuel_type", "").strip(),
                        size_category=data.get("size_category", "").strip(),
                    )

                vehicle_snapshot = {
                    "vehicle_type": vt.name,
                    "vehicle_type_slug": vt.slug,
                    "brand": data["brand"].strip(),
                    "model": data["model"].strip(),
                    "registration_number": data.get("registration_number", "").strip().upper(),
                    "fuel_type": data.get("fuel_type", "").strip(),
                    "size_category": data.get("size_category", "").strip(),
                }

                applied_offer = breakdown["offer"]
                offer_snapshot = (
                    {
                        "id": applied_offer.id,
                        "title": applied_offer.title,
                        "offer_type": applied_offer.offer_type,
                        "discount_type": applied_offer.discount_type,
                        "discount_value": str(applied_offer.discount_value),
                    }
                    if applied_offer
                    else {}
                )

                booking = Booking.objects.create(
                    booking_reference=Booking.generate_reference(),
                    customer=customer_user,
                    guest_name=data["guest_name"].strip(),
                    guest_phone=data["guest_phone"].strip(),
                    guest_email=data.get("guest_email", "").strip(),
                    vehicle=vehicle_obj,
                    vehicle_snapshot=vehicle_snapshot,
                    scheduled_date=data["scheduled_date"],
                    start_time=data["start_time"],
                    end_time=end_time,
                    total_duration_minutes=data["total_duration_minutes"],
                    assigned_bay=assigned_bay,
                    status=Booking.STATUS_PENDING,
                    pickup_drop_preference=data["pickup_drop_preference"],
                    problem_description=data.get("problem_description", "").strip(),
                    customer_notes=data.get("customer_notes", "").strip(),
                    subtotal=breakdown["subtotal"],
                    applied_offer=applied_offer,
                    applied_customer_offer=breakdown["customer_offer"],
                    offer_snapshot=offer_snapshot,
                    offer_discount_amount=breakdown["offer_discount_amount"],
                    credits_redeemed=breakdown["credits_redeemed"],
                    credits_discount_amount=breakdown["credits_discount_amount"],
                    loyalty_config_snapshot=breakdown["loyalty_config_snapshot"],
                    tax_amount=breakdown["tax_amount"],
                    total_amount=breakdown["total_amount"],
                    payment_method=payment_method,
                    payment_status=Booking.PAY_STATUS_PENDING,
                )

                if breakdown["credits_redeemed"] > Decimal("0.00") and customer_user:
                    reserve_credits_for_booking(
                        booking=booking,
                        user=customer_user,
                        credits_to_redeem=breakdown["credits_redeemed"],
                        discount_value=breakdown["credits_discount_amount"],
                    )

                mark_offer_used_on_booking(booking)

                for item in data["resolved_items"]:
                    svc = item["service"]
                    BookingService.objects.create(
                        booking=booking,
                        service=svc,
                        service_name_snapshot=svc.name,
                        unit_price_snapshot=svc.base_price,
                        duration_minutes_snapshot=svc.estimated_duration_minutes,
                        selected_addons_snapshot=[
                            {
                                "id": a.id,
                                "name": a.name,
                                "price": str(a.price),
                                "duration_minutes": a.duration_minutes,
                            }
                            for a in item["addons"]
                        ],
                        line_total=item["line_total"],
                    )

                BookingActivity.objects.create(
                    booking=booking,
                    actor=customer_user,
                    action="BOOKING_CREATED",
                    to_status=Booking.STATUS_PENDING,
                    note="Booking request submitted online.",
                    metadata={
                        "total_amount": str(booking.total_amount),
                        "offer_discount": str(booking.offer_discount_amount),
                        "credits_redeemed": str(booking.credits_redeemed),
                    },
                )
        except DjangoValidationError as exc:
            msg = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
            code = (
                status.HTTP_409_CONFLICT
                if "slot" in msg.lower() or "another booking" in msg.lower()
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": msg}, status=code)

        payload = BookingDetailSerializer(booking).data
        broadcast_booking_event("booking.created", payload)
        notify_booking_created(booking)

        return Response(
            PublicBookingSummarySerializer(booking).data,
            status=status.HTTP_201_CREATED,
        )


class TrackBookingView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "booking_track"

    def post(self, request):
        ref = request.data.get("booking_reference", "").strip().lstrip("#").upper()
        contact = request.data.get("verification_contact", "").strip()
        if not ref or not contact:
            return Response(
                {"detail": "Booking reference and verification phone or email are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        booking = (
            Booking.objects.select_related("customer")
            .filter(booking_reference=ref)
            .prefetch_related("items", "activities")
            .first()
        )
        if not booking:
            return Response(
                {"detail": "No matching booking found for those details."},
                status=status.HTTP_404_NOT_FOUND,
            )

        contact_digits = "".join(ch for ch in contact if ch.isdigit())
        candidate_phones = [booking.guest_phone or ""]
        if booking.customer and getattr(booking.customer, "phone", ""):
            candidate_phones.append(booking.customer.phone)
        matches_phone = False
        for raw_phone in candidate_phones:
            p_digits = "".join(ch for ch in raw_phone if ch.isdigit())
            if contact_digits and p_digits:
                if contact_digits == p_digits or (
                    len(contact_digits) >= 10 and len(p_digits) >= 10 and contact_digits[-10:] == p_digits[-10:]
                ):
                    matches_phone = True
                    break

        candidate_emails = [booking.guest_email or ""]
        if booking.customer and getattr(booking.customer, "email", ""):
            candidate_emails.append(booking.customer.email)
        matches_email = any(
            em and contact.lower() == em.strip().lower() for em in candidate_emails
        )
        if not (matches_phone or matches_email):
            return Response(
                {"detail": "No matching booking found for those details."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(PublicBookingSummarySerializer(booking).data)


class CustomerVehicleViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = VehicleSerializer

    def get_queryset(self):
        return Vehicle.objects.filter(customer=self.request.user).select_related("vehicle_type")

    def perform_create(self, serializer):
        serializer.save(customer=self.request.user)


class CustomerBookingListView(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = PublicBookingSummarySerializer

    def get_queryset(self):
        return (
            Booking.objects.filter(customer=self.request.user)
            .prefetch_related("items", "activities")
            .select_related("assigned_bay")
        )


class CustomerBookingDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, booking_reference):
        booking = (
            Booking.objects.filter(
                booking_reference=booking_reference, customer=request.user
            )
            .prefetch_related("items", "activities")
            .first()
        )
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(PublicBookingSummarySerializer(booking).data)


class CustomerCancelBookingView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request, booking_reference):
        booking = Booking.objects.select_for_update().filter(
            booking_reference=booking_reference, customer=request.user
        ).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            validate_status_transition(booking.status, Booking.STATUS_CANCELLED)
        except DjangoValidationError as exc:
            return Response({"detail": exc.messages[0]}, status=status.HTTP_400_BAD_REQUEST)

        reason = request.data.get("reason", "Cancelled by customer").strip()
        old_status = booking.status
        booking.status = Booking.STATUS_CANCELLED
        booking.save(update_fields=["status", "updated_at"])

        reverse_booking_credits_on_refund(booking, reason=reason)
        release_offer_usage_on_cancel(booking)

        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action="CUSTOMER_CANCELLED",
            from_status=old_status,
            to_status=Booking.STATUS_CANCELLED,
            note=reason,
        )
        broadcast_booking_event("booking.updated", BookingDetailSerializer(booking).data)
        notify_booking_status_change(booking, Notification.EVENT_BOOKING_CANCELLED, reason)
        return Response(PublicBookingSummarySerializer(booking).data)


class CustomerRequestRescheduleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, booking_reference):
        booking = Booking.objects.filter(
            booking_reference=booking_reference, customer=request.user
        ).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        if booking.status in (
            Booking.STATUS_COMPLETED,
            Booking.STATUS_CANCELLED,
            Booking.STATUS_REJECTED,
        ):
            return Response(
                {"detail": "Cannot request reschedule for a closed booking."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        req_date = request.data.get("requested_date")
        req_time = request.data.get("requested_time")
        note = request.data.get("note", "").strip()
        if not req_date or not req_time:
            return Response(
                {"detail": "requested_date and requested_time are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        booking.reschedule_requested_date = date.fromisoformat(req_date)
        booking.reschedule_requested_time = datetime.strptime(req_time[:5], "%H:%M").time()
        booking.reschedule_request_note = note
        booking.save(
            update_fields=[
                "reschedule_requested_date",
                "reschedule_requested_time",
                "reschedule_request_note",
                "updated_at",
            ]
        )
        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action="RESCHEDULE_REQUESTED",
            note=f"Customer requested {req_date} at {req_time}. {note}".strip(),
        )
        broadcast_booking_event("booking.updated", BookingDetailSerializer(booking).data)
        return Response(PublicBookingSummarySerializer(booking).data)


class CustomerMaintenanceRemindersView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        vehicles = Vehicle.objects.filter(customer=request.user).select_related("vehicle_type")
        today = timezone.localdate()
        reminders = []
        for v in vehicles:
            last_completed = (
                Booking.objects.filter(vehicle=v, status=Booking.STATUS_COMPLETED)
                .order_by("-scheduled_date")
                .first()
            )
            ref_date = last_completed.scheduled_date if last_completed else v.last_serviced_at
            if ref_date:
                days_since = (today - ref_date).days
                due_in = 180 - days_since
                reminders.append(
                    {
                        "vehicle_id": v.id,
                        "vehicle_label": f"{v.brand} {v.model}",
                        "registration_number": v.registration_number,
                        "last_service_date": ref_date.isoformat(),
                        "days_since_service": days_since,
                        "due_status": "DUE_SOON" if due_in <= 30 else "HEALTHY",
                        "message": (
                            "Periodic inspection or oil service recommended."
                            if due_in <= 30
                            else f"Next periodic check estimated in {due_in} days."
                        ),
                    }
                )
            else:
                reminders.append(
                    {
                        "vehicle_id": v.id,
                        "vehicle_label": f"{v.brand} {v.model}",
                        "registration_number": v.registration_number,
                        "last_service_date": None,
                        "days_since_service": None,
                        "due_status": "UNRECORDED",
                        "message": "Book your first baseline inspection to start service interval tracking.",
                    }
                )
        return Response(reminders)


class AdminOverviewView(APIView):
    permission_classes = [IsOwnerOrStaff]

    def get(self, request):
        today = timezone.localdate()
        todays_qs = Booking.objects.filter(scheduled_date=today)
        biz = BusinessSettings.get_solo()

        active_bays_count = ServiceBay.objects.filter(is_active=True).count()
        total_capacity = active_bays_count if active_bays_count > 0 else biz.max_concurrent_bookings

        now_time = timezone.localtime().time()
        in_service_now = todays_qs.filter(
            status__in=[Booking.STATUS_ARRIVED, Booking.STATUS_IN_PROGRESS]
        ).count()
        busy_now = todays_qs.filter(
            status__in=Booking.ACTIVE_SLOT_STATUSES,
            start_time__lte=now_time,
            end_time__gte=now_time,
        ).count()

        todays_revenue = (
            todays_qs.filter(payment_status=Booking.PAY_STATUS_PAID).aggregate(
                total=Sum("total_amount")
            )["total"]
            or Decimal("0.00")
        )

        upcoming_qs = (
            Booking.objects.filter(
                scheduled_date__gte=today,
                status__in=[Booking.STATUS_PENDING, Booking.STATUS_ACCEPTED, Booking.STATUS_RESCHEDULED],
            )
            .order_by("scheduled_date", "start_time")[:8]
        )

        return Response(
            {
                "date": today.isoformat(),
                "todays_bookings": todays_qs.count(),
                "pending_requests": Booking.objects.filter(status=Booking.STATUS_PENDING).count(),
                "accepted_bookings": todays_qs.filter(status=Booking.STATUS_ACCEPTED).count(),
                "vehicles_in_service": in_service_now,
                "completed_jobs": todays_qs.filter(status=Booking.STATUS_COMPLETED).count(),
                "cancelled_bookings": todays_qs.filter(status=Booking.STATUS_CANCELLED).count(),
                "todays_revenue": str(todays_revenue),
                "currency_symbol": biz.currency_symbol,
                "total_bays_capacity": total_capacity,
                "available_capacity_now": max(0, total_capacity - busy_now),
                "upcoming_appointments": BookingDetailSerializer(upcoming_qs, many=True).data,
            }
        )


class AdminBookingListView(generics.ListAPIView):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = BookingDetailSerializer

    def get_queryset(self):
        qs = (
            Booking.objects.select_related("assigned_bay", "assigned_staff", "customer")
            .prefetch_related("items", "activities", "payments")
            .all()
        )
        status_param = self.request.query_params.get("status")
        date_param = self.request.query_params.get("date")
        date_from = self.request.query_params.get("date_from")
        date_to = self.request.query_params.get("date_to")
        service_id = self.request.query_params.get("service_id")
        search = self.request.query_params.get("search")

        if status_param:
            qs = qs.filter(status=status_param)
        if date_param:
            qs = qs.filter(scheduled_date=date_param)
        if date_from:
            qs = qs.filter(scheduled_date__gte=date_from)
        if date_to:
            qs = qs.filter(scheduled_date__lte=date_to)
        if service_id:
            qs = qs.filter(items__service_id=service_id).distinct()
        if search:
            qs = qs.filter(
                Q(booking_reference__icontains=search)
                | Q(guest_name__icontains=search)
                | Q(guest_phone__icontains=search)
                | Q(guest_email__icontains=search)
            )
        return qs


class AdminBookingDetailView(generics.RetrieveAPIView):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = BookingDetailSerializer
    queryset = Booking.objects.select_related("assigned_bay", "assigned_staff").prefetch_related(
        "items", "activities", "payments"
    )


class AdminBookingTransitionView(APIView):
    permission_classes = [CanManageBookings]

    ACTION_TO_STATUS = {
        "accept": Booking.STATUS_ACCEPTED,
        "reject": Booking.STATUS_REJECTED,
        "reschedule": Booking.STATUS_RESCHEDULED,
        "cancel": Booking.STATUS_CANCELLED,
        "arrive": Booking.STATUS_ARRIVED,
        "start": Booking.STATUS_IN_PROGRESS,
        "complete": Booking.STATUS_COMPLETED,
    }

    EVENT_MAP = {
        Booking.STATUS_ACCEPTED: Notification.EVENT_BOOKING_ACCEPTED,
        Booking.STATUS_REJECTED: Notification.EVENT_BOOKING_REJECTED,
        Booking.STATUS_RESCHEDULED: Notification.EVENT_BOOKING_RESCHEDULED,
        Booking.STATUS_CANCELLED: Notification.EVENT_BOOKING_CANCELLED,
        Booking.STATUS_COMPLETED: Notification.EVENT_SERVICE_COMPLETED,
    }

    @transaction.atomic
    def post(self, request, pk):
        booking = Booking.objects.select_for_update().filter(id=pk).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        action = request.data.get("action", "").strip().lower()
        target_status = self.ACTION_TO_STATUS.get(action)
        if not target_status:
            return Response(
                {"detail": f"Unsupported action '{action}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_status_transition(booking.status, target_status)
        except DjangoValidationError as exc:
            return Response({"detail": exc.messages[0]}, status=status.HTTP_400_BAD_REQUEST)

        note = request.data.get("note", "").strip()
        reason = request.data.get("reason", "").strip()
        old_status = booking.status

        if target_status == Booking.STATUS_REJECTED:
            if not reason:
                return Response(
                    {"detail": "A rejection reason is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            booking.rejection_reason = reason

        if target_status == Booking.STATUS_RESCHEDULED:
            new_date_str = request.data.get("scheduled_date")
            new_time_str = request.data.get("start_time")
            if not new_date_str or not new_time_str:
                return Response(
                    {"detail": "scheduled_date and start_time are required for rescheduling."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                new_date = date.fromisoformat(new_date_str)
                new_start = datetime.strptime(new_time_str[:5], "%H:%M").time()
                vt_slug = booking.vehicle_snapshot.get("vehicle_type_slug")
                new_end, new_bay = reserve_bay_or_raise(
                    target_date=new_date,
                    slot_start=new_start,
                    duration_minutes=booking.total_duration_minutes,
                    vehicle_type_slug=vt_slug,
                    exclude_booking_id=booking.id,
                )
            except (ValueError, DjangoValidationError) as exc:
                msg = exc.messages[0] if getattr(exc, "messages", None) else str(exc)
                return Response({"detail": msg}, status=status.HTTP_409_CONFLICT)

            booking.scheduled_date = new_date
            booking.start_time = new_start
            booking.end_time = new_end
            booking.assigned_bay = new_bay
            booking.reschedule_requested_date = None
            booking.reschedule_requested_time = None

        staff_id = request.data.get("assigned_staff")
        if staff_id:
            staff_obj = Staff.objects.filter(id=staff_id).first()
            if staff_obj:
                booking.assigned_staff = staff_obj

        booking.status = target_status
        booking.save()

        if target_status in (Booking.STATUS_REJECTED, Booking.STATUS_CANCELLED):
            reverse_booking_credits_on_refund(booking, reason=reason or note or target_status)
            release_offer_usage_on_cancel(booking)

        if target_status == Booking.STATUS_COMPLETED:
            invoice = ensure_invoice_for_booking(
                booking, finalize=(booking.payment_status == Booking.PAY_STATUS_PAID)
            )
            if booking.payment_status == Booking.PAY_STATUS_PAID:
                confirm_credit_reservation(booking, invoice=invoice)
                award_credits_on_payment(booking, invoice=invoice)
                maybe_auto_send_whatsapp_invoice(booking, invoice)
            evaluate_post_service_offer_qualifications(booking)

        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action=f"STATUS_{target_status}",
            from_status=old_status,
            to_status=target_status,
            note=reason or note or f"Status updated to {target_status}.",
        )

        detail_data = BookingDetailSerializer(booking).data
        broadcast_booking_event("booking.updated", detail_data)

        notif_event = self.EVENT_MAP.get(target_status)
        if notif_event:
            notify_booking_status_change(booking, notif_event, reason or note)

        return Response(detail_data, status=status.HTTP_200_OK)


class AdminBookingNotesView(APIView):
    permission_classes = [CanManageBookings]

    def post(self, request, pk):
        booking = Booking.objects.filter(id=pk).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        internal_notes = request.data.get("internal_notes", "")
        booking.internal_notes = internal_notes
        booking.save(update_fields=["internal_notes", "updated_at"])
        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action="INTERNAL_NOTE_UPDATED",
            note=internal_notes[:200],
        )
        return Response(BookingDetailSerializer(booking).data)


class AdminBookingPaymentView(APIView):
    permission_classes = [CanManageBookings]

    @transaction.atomic
    def post(self, request, pk):
        booking = Booking.objects.select_for_update().filter(id=pk).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        pay_status = request.data.get("payment_status")
        if pay_status not in (
            Booking.PAY_STATUS_PENDING,
            Booking.PAY_STATUS_PARTIAL,
            Booking.PAY_STATUS_PAID,
            Booking.PAY_STATUS_REFUNDED,
        ):
            return Response({"detail": "Invalid payment_status."}, status=status.HTTP_400_BAD_REQUEST)

        old_pay = booking.payment_status
        booking.payment_status = pay_status
        booking.save(update_fields=["payment_status", "updated_at"])

        biz = BusinessSettings.get_solo()
        if pay_status == Booking.PAY_STATUS_PAID:
            Payment.objects.create(
                booking=booking,
                amount=booking.total_amount,
                currency=biz.currency_code,
                method=booking.payment_method,
                provider=Payment.PROVIDER_MANUAL,
                idempotency_key=f"manual-{booking.id}-{uuid.uuid4().hex[:8]}",
                status=Payment.STATUS_CAPTURED,
                verified_on_backend=True,
                metadata={"recorded_by": request.user.email},
            )
            confirm_credit_reservation(booking)
            invoice = ensure_invoice_for_booking(booking, finalize=True)
            award_credits_on_payment(booking, invoice=invoice)
            evaluate_post_service_offer_qualifications(booking)
            maybe_auto_send_whatsapp_invoice(booking, invoice)
        elif pay_status == Booking.PAY_STATUS_REFUNDED:
            reverse_booking_credits_on_refund(booking, reason="Payment marked as refunded")
            inv = getattr(booking, "invoice", None)
            if inv and inv.is_finalized:
                InvoiceAdjustment.objects.create(
                    invoice=inv,
                    adjustment_type=InvoiceAdjustment.TYPE_REFUND,
                    amount_delta=-booking.total_amount,
                    reason="Booking payment marked as refunded by garage owner.",
                    created_by=request.user,
                )

        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action="PAYMENT_STATUS_UPDATED",
            note=f"Payment status changed from {old_pay} to {pay_status}.",
        )
        detail = BookingDetailSerializer(booking).data
        broadcast_booking_event("booking.updated", detail)
        return Response(detail)
