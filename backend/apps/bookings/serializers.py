from decimal import Decimal
from rest_framework import serializers
from apps.billing.serializers import InvoiceSerializer, PaymentSerializer
from apps.bookings.models import Booking, BookingActivity, BookingService, Vehicle
from apps.catalog.models import Service, ServiceAddOn, VehicleType
from apps.notifications.views import WhatsAppMessageLogSerializer


class VehicleSerializer(serializers.ModelSerializer):
    vehicle_type_name = serializers.CharField(source="vehicle_type.name", read_only=True)
    vehicle_type_slug = serializers.CharField(source="vehicle_type.slug", read_only=True)

    class Meta:
        model = Vehicle
        fields = [
            "id",
            "vehicle_type",
            "vehicle_type_name",
            "vehicle_type_slug",
            "brand",
            "model",
            "registration_number",
            "fuel_type",
            "size_category",
            "last_serviced_at",
            "mileage_km",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class BookingServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = BookingService
        fields = [
            "id",
            "service",
            "service_name_snapshot",
            "unit_price_snapshot",
            "duration_minutes_snapshot",
            "selected_addons_snapshot",
            "line_total",
        ]


class BookingActivitySerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = BookingActivity
        fields = [
            "id",
            "action",
            "from_status",
            "to_status",
            "note",
            "metadata",
            "actor_name",
            "created_at",
        ]

    def get_actor_name(self, obj):
        if not obj.actor:
            return "System / Guest"
        return obj.actor.get_full_name() or obj.actor.email


class BookingDetailSerializer(serializers.ModelSerializer):
    items = BookingServiceSerializer(many=True, read_only=True)
    activities = BookingActivitySerializer(many=True, read_only=True)
    payments = PaymentSerializer(many=True, read_only=True)
    invoice = InvoiceSerializer(read_only=True)
    whatsapp_logs = WhatsAppMessageLogSerializer(many=True, read_only=True)
    assigned_bay_name = serializers.CharField(
        source="assigned_bay.name", read_only=True, default=None
    )
    assigned_staff_name = serializers.CharField(
        source="assigned_staff.display_name", read_only=True, default=None
    )

    class Meta:
        model = Booking
        fields = [
            "id",
            "booking_reference",
            "customer",
            "guest_name",
            "guest_phone",
            "guest_email",
            "vehicle",
            "vehicle_snapshot",
            "scheduled_date",
            "start_time",
            "end_time",
            "total_duration_minutes",
            "assigned_bay",
            "assigned_bay_name",
            "assigned_staff",
            "assigned_staff_name",
            "status",
            "pickup_drop_preference",
            "problem_description",
            "customer_notes",
            "internal_notes",
            "rejection_reason",
            "reschedule_requested_date",
            "reschedule_requested_time",
            "reschedule_request_note",
            "subtotal",
            "applied_offer",
            "applied_customer_offer",
            "offer_snapshot",
            "offer_discount_amount",
            "credits_redeemed",
            "credits_discount_amount",
            "credits_earned",
            "tax_amount",
            "total_amount",
            "payment_method",
            "payment_status",
            "items",
            "activities",
            "payments",
            "invoice",
            "whatsapp_logs",
            "created_at",
            "updated_at",
        ]


class PublicBookingSummarySerializer(serializers.ModelSerializer):
    """Sanitized serializer for customer/guest tracking without internal garage notes."""

    items = BookingServiceSerializer(many=True, read_only=True)
    activities = serializers.SerializerMethodField()
    invoice = InvoiceSerializer(read_only=True)
    assigned_bay_name = serializers.CharField(
        source="assigned_bay.name", read_only=True, default=None
    )

    class Meta:
        model = Booking
        fields = [
            "id",
            "booking_reference",
            "guest_name",
            "guest_phone",
            "guest_email",
            "vehicle_snapshot",
            "scheduled_date",
            "start_time",
            "end_time",
            "total_duration_minutes",
            "assigned_bay_name",
            "status",
            "pickup_drop_preference",
            "problem_description",
            "customer_notes",
            "rejection_reason",
            "reschedule_requested_date",
            "reschedule_requested_time",
            "reschedule_request_note",
            "subtotal",
            "offer_snapshot",
            "offer_discount_amount",
            "credits_redeemed",
            "credits_discount_amount",
            "credits_earned",
            "tax_amount",
            "total_amount",
            "payment_method",
            "payment_status",
            "items",
            "activities",
            "invoice",
            "created_at",
            "updated_at",
        ]

    def get_activities(self, obj):
        visible = obj.activities.exclude(action="INTERNAL_NOTE_UPDATED")
        return BookingActivitySerializer(visible, many=True).data


class BookingServiceInputSerializer(serializers.Serializer):
    service_id = serializers.IntegerField()
    addon_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False, default=list
    )


class CreateBookingSerializer(serializers.Serializer):
    vehicle_type_slug = serializers.SlugField()
    vehicle_id = serializers.IntegerField(required=False, allow_null=True)
    save_vehicle = serializers.BooleanField(required=False, default=False)
    brand = serializers.CharField(max_length=80)
    model = serializers.CharField(max_length=80)
    registration_number = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    fuel_type = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    size_category = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")

    services = BookingServiceInputSerializer(many=True, min_length=1)
    scheduled_date = serializers.DateField()
    start_time = serializers.TimeField()

    guest_name = serializers.CharField(max_length=120)
    guest_phone = serializers.CharField(max_length=24)
    guest_email = serializers.EmailField(required=False, allow_blank=True, default="")
    pickup_drop_preference = serializers.ChoiceField(
        choices=Booking.PICKUP_CHOICES, default=Booking.PICKUP_DROP_OFF
    )
    customer_notes = serializers.CharField(required=False, allow_blank=True, default="")
    problem_description = serializers.CharField(required=False, allow_blank=True, default="")
    payment_method = serializers.ChoiceField(
        choices=Booking.PAYMENT_METHOD_CHOICES, default=Booking.PAYMENT_AT_GARAGE
    )
    offer_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    credits_to_redeem = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        default=Decimal("0.00"),
        min_value=Decimal("0.00"),
    )

    def validate(self, attrs):
        vt = VehicleType.objects.filter(
            slug=attrs["vehicle_type_slug"], is_active=True
        ).first()
        if not vt:
            raise serializers.ValidationError({"vehicle_type_slug": "Invalid or inactive vehicle type."})
        attrs["vehicle_type_obj"] = vt

        resolved_items = []
        total_duration = 0
        subtotal = Decimal("0.00")

        for item_data in attrs["services"]:
            svc = (
                Service.objects.filter(id=item_data["service_id"], is_active=True, category__is_active=True)
                .prefetch_related("compatible_vehicle_types", "addons")
                .first()
            )
            if not svc:
                raise serializers.ValidationError(
                    {"services": f"Service ID {item_data['service_id']} is not available."}
                )
            if not svc.compatible_vehicle_types.filter(id=vt.id).exists():
                raise serializers.ValidationError(
                    {"services": f"'{svc.name}' is not compatible with {vt.name}."}
                )

            addon_ids = item_data.get("addon_ids") or []
            addons = list(ServiceAddOn.objects.filter(id__in=addon_ids, service=svc, is_active=True))
            if len(addons) != len(set(addon_ids)):
                raise serializers.ValidationError(
                    {"services": f"Invalid add-on selected for '{svc.name}'."}
                )

            addon_total = sum((a.price for a in addons), Decimal("0.00"))
            addon_duration = sum(a.duration_minutes for a in addons)
            line_total = svc.base_price + addon_total
            line_duration = svc.estimated_duration_minutes + addon_duration

            subtotal += line_total
            total_duration += line_duration
            resolved_items.append(
                {
                    "service": svc,
                    "addons": addons,
                    "line_total": line_total,
                    "line_duration": line_duration,
                }
            )

        attrs["resolved_items"] = resolved_items
        attrs["subtotal"] = subtotal
        attrs["total_duration_minutes"] = total_duration
        return attrs


class CheckoutPreviewSerializer(serializers.Serializer):
    vehicle_type_slug = serializers.SlugField()
    services = BookingServiceInputSerializer(many=True, min_length=1)
    offer_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    credits_to_redeem = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        default=Decimal("0.00"),
        min_value=Decimal("0.00"),
    )

    def validate(self, attrs):
        vt = VehicleType.objects.filter(
            slug=attrs["vehicle_type_slug"], is_active=True
        ).first()
        if not vt:
            raise serializers.ValidationError({"vehicle_type_slug": "Invalid or inactive vehicle type."})
        attrs["vehicle_type_obj"] = vt

        resolved_items = []
        subtotal = Decimal("0.00")
        for item_data in attrs["services"]:
            svc = (
                Service.objects.filter(id=item_data["service_id"], is_active=True, category__is_active=True)
                .prefetch_related("compatible_vehicle_types", "addons")
                .first()
            )
            if not svc:
                raise serializers.ValidationError(
                    {"services": f"Service ID {item_data['service_id']} is not available."}
                )
            addon_ids = item_data.get("addon_ids") or []
            addons = list(ServiceAddOn.objects.filter(id__in=addon_ids, service=svc, is_active=True))
            line_total = svc.base_price + sum((a.price for a in addons), Decimal("0.00"))
            subtotal += line_total
            resolved_items.append({"service": svc, "addons": addons, "line_total": line_total})

        attrs["resolved_items"] = resolved_items
        attrs["subtotal"] = subtotal
        return attrs
