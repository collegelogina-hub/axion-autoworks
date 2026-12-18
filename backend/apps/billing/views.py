from decimal import Decimal
import uuid
from django.conf import settings as django_settings
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.permissions import CanManageBookings
from apps.billing.gateways import (
    PaymentGatewayNotConfiguredError,
    PaymentVerificationError,
    RazorpayGatewayAdapter,
)
from apps.billing.models import Invoice, InvoiceAdjustment, InvoiceLineItem, Payment
from apps.billing.pdf import generate_invoice_pdf_bytes
from apps.billing.serializers import InvoiceAdjustmentSerializer, InvoiceSerializer, PaymentSerializer
from apps.bookings.models import Booking, BookingActivity
from apps.loyalty.services import (
    award_credits_on_payment,
    confirm_credit_reservation,
    evaluate_post_service_offer_qualifications,
    release_credit_reservation,
)
from apps.operations.models import AuditLog, BusinessSettings


def ensure_invoice_for_booking(booking: Booking, finalize: bool = False) -> Invoice:
    """
    Idempotently creates or retrieves an Invoice for a booking.
    If an invoice is already finalized, historical financial fields are NEVER silently overwritten.
    """
    existing = Invoice.objects.filter(booking=booking).first()
    if existing:
        if existing.is_finalized:
            return existing
        if finalize:
            paid_sum = sum(
                (p.amount for p in booking.payments.filter(status=Payment.STATUS_CAPTURED)),
                Decimal("0.00"),
            )
            if booking.payment_status == Booking.PAY_STATUS_PAID and paid_sum == Decimal("0.00"):
                paid_sum = booking.total_amount
            existing.amount_paid = min(existing.total_amount, paid_sum)
            existing.balance_due = max(Decimal("0.00"), existing.total_amount - existing.amount_paid)
            existing.credits_earned = booking.credits_earned
            existing.is_finalized = True
            existing.finalized_at = timezone.now()
            existing.save(
                update_fields=[
                    "amount_paid",
                    "balance_due",
                    "credits_earned",
                    "is_finalized",
                    "finalized_at",
                ]
            )
        return existing

    biz = BusinessSettings.get_solo()
    line_items = [
        {
            "service_name": item.service_name_snapshot,
            "unit_price": str(item.unit_price_snapshot),
            "duration_minutes": item.duration_minutes_snapshot,
            "addons": item.selected_addons_snapshot,
            "line_total": str(item.line_total),
        }
        for item in booking.items.all()
    ]
    paid_sum = sum(
        (p.amount for p in booking.payments.filter(status=Payment.STATUS_CAPTURED)),
        Decimal("0.00"),
    )
    if booking.payment_status == Booking.PAY_STATUS_PAID and paid_sum == Decimal("0.00"):
        paid_sum = booking.total_amount
    amount_paid = min(booking.total_amount, paid_sum)
    balance_due = max(Decimal("0.00"), booking.total_amount - amount_paid)

    invoice = Invoice.objects.create(
        booking=booking,
        invoice_number=Invoice.generate_number(),
        customer_snapshot={
            "name": booking.guest_name,
            "phone": booking.guest_phone,
            "email": booking.guest_email,
        },
        vehicle_snapshot=booking.vehicle_snapshot,
        line_items_snapshot=line_items,
        subtotal=booking.subtotal,
        offer_discount=booking.offer_discount_amount,
        credits_redeemed=booking.credits_redeemed,
        credits_discount_amount=booking.credits_discount_amount,
        tax_rate=biz.tax_percentage,
        tax_amount=booking.tax_amount,
        total_amount=booking.total_amount,
        amount_paid=amount_paid,
        balance_due=balance_due,
        credits_earned=booking.credits_earned,
        is_finalized=finalize,
        finalized_at=timezone.now() if finalize else None,
    )
    for item in booking.items.all():
        addons_sum = sum(
            (Decimal(str(a.get("price", "0"))) for a in (item.selected_addons_snapshot or [])),
            Decimal("0.00"),
        )
        InvoiceLineItem.objects.create(
            invoice=invoice,
            service_name=item.service_name_snapshot,
            unit_price=item.unit_price_snapshot,
            addons_total=addons_sum,
            addons_snapshot=item.selected_addons_snapshot or [],
            line_total=item.line_total,
        )
    return invoice


class CreatePaymentIntentView(APIView):
    permission_classes = [permissions.AllowAny]

    @transaction.atomic
    def post(self, request):
        booking_ref = request.data.get("booking_reference", "").strip()
        verification_contact = request.data.get("verification_contact", "").strip()
        idempotency_key = (
            request.data.get("idempotency_key", "").strip() or f"pay-{uuid.uuid4().hex}"
        )

        booking = Booking.objects.filter(booking_reference=booking_ref).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        if request.user.is_authenticated and (
            request.user.is_garage_staff or booking.customer_id == request.user.id
        ):
            pass
        elif verification_contact and verification_contact.lower() in (
            booking.guest_phone.lower(),
            booking.guest_email.lower(),
        ):
            pass
        else:
            return Response({"detail": "Unauthorized."}, status=status.HTTP_403_FORBIDDEN)

        if booking.payment_status == Booking.PAY_STATUS_PAID:
            return Response(
                {"detail": "Booking is already paid."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = Payment.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return Response(PaymentSerializer(existing).data, status=status.HTTP_200_OK)

        biz = BusinessSettings.get_solo()
        amount = booking.total_amount
        if booking.payment_method == Booking.PAYMENT_DEPOSIT:
            amount = (booking.total_amount * biz.deposit_percentage / Decimal("100.00")).quantize(
                Decimal("0.01")
            )

        adapter = RazorpayGatewayAdapter()
        try:
            order = adapter.create_order(
                amount=amount,
                currency=biz.currency_code,
                receipt=booking.booking_reference,
            )
        except PaymentGatewayNotConfiguredError as exc:
            return Response(
                {"detail": str(exc), "gateway_configured": False},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        payment = Payment.objects.create(
            booking=booking,
            amount=amount,
            currency=biz.currency_code,
            method=booking.payment_method,
            provider=Payment.PROVIDER_RAZORPAY,
            idempotency_key=idempotency_key,
            provider_order_id=order.get("id", ""),
            status=Payment.STATUS_INITIATED,
        )
        return Response(
            {
                "payment": PaymentSerializer(payment).data,
                "gateway_key_id": django_settings.RAZORPAY_KEY_ID,
                "order": order,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyPaymentView(APIView):
    permission_classes = [permissions.AllowAny]

    @transaction.atomic
    def post(self, request):
        order_id = request.data.get("razorpay_order_id", "").strip()
        payment_id = request.data.get("razorpay_payment_id", "").strip()
        signature = request.data.get("razorpay_signature", "").strip()

        payment = Payment.objects.select_for_update().filter(provider_order_id=order_id).first()
        if not payment:
            return Response({"detail": "Payment order not found."}, status=status.HTTP_404_NOT_FOUND)

        if payment.status == Payment.STATUS_CAPTURED and payment.verified_on_backend:
            return Response(PaymentSerializer(payment).data, status=status.HTTP_200_OK)

        booking = Booking.objects.select_for_update().get(id=payment.booking_id)
        adapter = RazorpayGatewayAdapter()
        try:
            adapter.verify_signature(order_id, payment_id, signature)
        except PaymentGatewayNotConfiguredError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except PaymentVerificationError as exc:
            payment.status = Payment.STATUS_FAILED
            payment.save(update_fields=["status"])
            release_credit_reservation(booking)
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        payment.provider_payment_id = payment_id
        payment.status = Payment.STATUS_CAPTURED
        payment.verified_on_backend = True
        payment.save(update_fields=["provider_payment_id", "status", "verified_on_backend"])

        booking.payment_status = (
            Booking.PAY_STATUS_PARTIAL
            if booking.payment_method == Booking.PAYMENT_DEPOSIT
            and payment.amount < booking.total_amount
            else Booking.PAY_STATUS_PAID
        )
        booking.save(update_fields=["payment_status", "updated_at"])

        confirm_credit_reservation(booking)
        invoice = ensure_invoice_for_booking(
            booking, finalize=(booking.payment_status == Booking.PAY_STATUS_PAID)
        )
        if booking.payment_status == Booking.PAY_STATUS_PAID:
            award_credits_on_payment(booking, invoice=invoice)
            evaluate_post_service_offer_qualifications(booking)
            from apps.notifications.whatsapp import maybe_auto_send_whatsapp_invoice

            maybe_auto_send_whatsapp_invoice(booking, invoice)

        BookingActivity.objects.create(
            booking=booking,
            actor=request.user if request.user.is_authenticated else None,
            action="PAYMENT_VERIFIED",
            note=f"Online payment verified ({payment.provider_payment_id})",
            metadata={"amount": str(payment.amount)},
        )
        return Response(PaymentSerializer(payment).data, status=status.HTTP_200_OK)


class InvoiceDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, booking_reference):
        booking = Booking.objects.filter(booking_reference=booking_reference).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        if not (request.user.is_garage_staff or booking.customer_id == request.user.id):
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        invoice = ensure_invoice_for_booking(booking)
        return Response(InvoiceSerializer(invoice).data)


class InvoicePdfDownloadView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, booking_reference):
        ref = booking_reference.strip().lstrip("#").upper()
        booking = Booking.objects.select_related("customer").filter(booking_reference=ref).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        authorized = False
        if request.user and request.user.is_authenticated:
            if request.user.is_garage_staff or booking.customer_id == request.user.id:
                authorized = True

        if not authorized:
            contact = request.query_params.get("contact", "").strip()
            if contact:
                contact_digits = "".join(ch for ch in contact if ch.isdigit())
                phones = [booking.guest_phone or "", getattr(booking.customer, "phone", "") or ""]
                for p in phones:
                    pd = "".join(ch for ch in p if ch.isdigit())
                    if contact_digits and pd and (
                        contact_digits == pd
                        or (len(contact_digits) >= 10 and len(pd) >= 10 and contact_digits[-10:] == pd[-10:])
                    ):
                        authorized = True
                        break
                emails = [booking.guest_email or "", getattr(booking.customer, "email", "") or ""]
                if any(em and contact.lower() == em.strip().lower() for em in emails):
                    authorized = True

        if not authorized:
            status_code = (
                status.HTTP_401_UNAUTHORIZED
                if not (request.user and request.user.is_authenticated)
                else status.HTTP_403_FORBIDDEN
            )
            return Response({"detail": "Authentication or verification contact required."}, status=status_code)

        invoice = ensure_invoice_for_booking(booking)
        pdf_bytes = generate_invoice_pdf_bytes(invoice)
        resp = HttpResponse(pdf_bytes, content_type="application/pdf")
        resp["Content-Disposition"] = f'attachment; filename="{invoice.invoice_number}.pdf"'
        return resp


class PublicSecureInvoicePdfView(APIView):
    """Non-guessable token-protected PDF invoice endpoint for WhatsApp document links."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, invoice_number):
        raw_token = request.query_params.get("token", "").strip()
        invoice = Invoice.objects.select_related("booking").filter(
            invoice_number=invoice_number
        ).first()
        if not invoice or not invoice.verify_access_token(raw_token):
            return Response({"detail": "Invalid or expired invoice link."}, status=status.HTTP_403_FORBIDDEN)

        pdf_bytes = generate_invoice_pdf_bytes(invoice)
        resp = HttpResponse(pdf_bytes, content_type="application/pdf")
        resp["Content-Disposition"] = f'inline; filename="{invoice.invoice_number}.pdf"'
        return resp


class AdminInvoiceAdjustmentView(APIView):
    permission_classes = [CanManageBookings]

    @transaction.atomic
    def post(self, request, booking_reference):
        booking = Booking.objects.filter(booking_reference=booking_reference).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        invoice = ensure_invoice_for_booking(booking)

        adj_type = request.data.get("adjustment_type", InvoiceAdjustment.TYPE_CORRECTION)
        amount_delta = request.data.get("amount_delta")
        reason = request.data.get("reason", "").strip()
        if amount_delta is None or not reason:
            return Response(
                {"detail": "amount_delta and reason are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        adj = InvoiceAdjustment.objects.create(
            invoice=invoice,
            adjustment_type=adj_type,
            amount_delta=Decimal(str(amount_delta)).quantize(Decimal("0.01")),
            reason=reason,
            created_by=request.user,
        )
        AuditLog.objects.create(
            actor=request.user,
            action="INVOICE_ADJUSTMENT_CREATED",
            target_type="Invoice",
            target_id=invoice.invoice_number,
            details={"adjustment_type": adj_type, "amount_delta": str(adj.amount_delta), "reason": reason},
        )
        return Response(InvoiceAdjustmentSerializer(adj).data, status=status.HTTP_201_CREATED)
