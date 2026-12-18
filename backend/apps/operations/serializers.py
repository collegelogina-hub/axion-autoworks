from django.conf import settings as django_settings
from rest_framework import serializers
from apps.operations.models import (
    AuditLog,
    BlockedSlot,
    BusinessSettings,
    Review,
    ServiceBay,
)


class PublicBusinessSettingsSerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    online_gateway_configured = serializers.SerializerMethodField()
    whatsapp_configured = serializers.SerializerMethodField()

    class Meta:
        model = BusinessSettings
        fields = [
            "garage_name",
            "tagline",
            "logo_url",
            "address",
            "google_maps_url",
            "phone",
            "email",
            "currency_symbol",
            "currency_code",
            "tax_percentage",
            "opening_hours",
            "holidays",
            "slot_interval_minutes",
            "max_concurrent_bookings",
            "booking_lead_time_minutes",
            "enabled_payment_methods",
            "require_payment_before_booking",
            "deposit_percentage",
            "cancellation_policy",
            "booking_rules",
            "online_gateway_configured",
            "whatsapp_configured",
        ]

    def get_logo_url(self, obj):
        if not obj.logo:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.logo.url) if request else obj.logo.url

    def get_online_gateway_configured(self, obj):
        return bool(django_settings.RAZORPAY_KEY_ID and django_settings.RAZORPAY_KEY_SECRET)

    def get_whatsapp_configured(self, obj):
        return bool(
            django_settings.WHATSAPP_PROVIDER
            and django_settings.WHATSAPP_API_TOKEN
            and django_settings.WHATSAPP_PHONE_NUMBER_ID
        )


class AdminBusinessSettingsSerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = BusinessSettings
        fields = "__all__"

    def get_logo_url(self, obj):
        if not obj.logo:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.logo.url) if request else obj.logo.url


class ServiceBaySerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceBay
        fields = ["id", "name", "code", "supported_vehicle_types", "is_active", "notes"]


class BlockedSlotSerializer(serializers.ModelSerializer):
    bay_name = serializers.CharField(source="service_bay.name", read_only=True, default=None)

    class Meta:
        model = BlockedSlot
        fields = [
            "id",
            "date",
            "start_time",
            "end_time",
            "service_bay",
            "bay_name",
            "reason",
            "is_holiday",
            "created_at",
        ]
        read_only_fields = ["created_at"]


class ReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = Review
        fields = [
            "id",
            "booking",
            "customer_name",
            "vehicle_label",
            "rating",
            "comment",
            "is_published",
            "created_at",
        ]
        read_only_fields = ["created_at"]


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.CharField(source="actor.email", read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = ["id", "actor", "actor_email", "action", "target_type", "target_id", "details", "created_at"]
