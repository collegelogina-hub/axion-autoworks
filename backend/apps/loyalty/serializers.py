from rest_framework import serializers
from apps.loyalty.models import (
    CreditTransaction,
    CustomerCreditAccount,
    CustomerOffer,
    LoyaltyConfiguration,
    Offer,
)


class OfferSerializer(serializers.ModelSerializer):
    lifecycle_status = serializers.ReadOnlyField()
    resolved_image_url = serializers.SerializerMethodField()
    eligible_service_names = serializers.SerializerMethodField()
    eligible_vehicle_type_names = serializers.SerializerMethodField()
    trigger_category_names = serializers.SerializerMethodField()
    qualified_count = serializers.SerializerMethodField()
    redeemed_count = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = [
            "id",
            "title",
            "slug",
            "description",
            "image",
            "image_url",
            "resolved_image_url",
            "offer_type",
            "discount_type",
            "discount_value",
            "min_bill_amount",
            "max_discount_amount",
            "start_at",
            "end_at",
            "is_active",
            "lifecycle_status",
            "total_usage_limit",
            "times_used",
            "per_customer_limit",
            "qualification_validity_days",
            "customer_eligibility_rule",
            "eligible_services",
            "eligible_service_names",
            "eligible_vehicle_types",
            "eligible_vehicle_type_names",
            "trigger_service_categories",
            "trigger_category_names",
            "trigger_services",
            "auto_unlock_offer",
            "require_paid_for_trigger",
            "qualified_count",
            "redeemed_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["times_used", "created_at", "updated_at"]

    def get_resolved_image_url(self, obj):
        if obj.image:
            req = self.context.get("request")
            return req.build_absolute_uri(obj.image.url) if req else obj.image.url
        return obj.image_url or None

    def get_eligible_service_names(self, obj):
        return list(obj.eligible_services.values_list("name", flat=True))

    def get_eligible_vehicle_type_names(self, obj):
        return list(obj.eligible_vehicle_types.values_list("name", flat=True))

    def get_trigger_category_names(self, obj):
        return list(obj.trigger_service_categories.values_list("name", flat=True))

    def get_qualified_count(self, obj):
        return obj.customer_qualifications.count()

    def get_redeemed_count(self, obj):
        return obj.customer_qualifications.filter(status=CustomerOffer.STATUS_REDEEMED).count()


class CustomerOfferSerializer(serializers.ModelSerializer):
    offer = OfferSerializer(read_only=True)
    source_booking_reference = serializers.CharField(
        source="source_booking.booking_reference", read_only=True, default=None
    )

    class Meta:
        model = CustomerOffer
        fields = [
            "id",
            "offer",
            "source_booking_reference",
            "status",
            "qualified_at",
            "expires_at",
            "redeemed_at",
            "times_used",
            "message",
        ]


class LoyaltyConfigurationSerializer(serializers.ModelSerializer):
    eligible_service_names = serializers.SerializerMethodField()

    class Meta:
        model = LoyaltyConfiguration
        fields = [
            "id",
            "is_enabled",
            "spend_unit_amount",
            "credits_per_unit",
            "credit_monetary_value",
            "eligible_services",
            "eligible_service_names",
            "min_qualifying_transaction",
            "max_redemption_percent",
            "max_credits_per_transaction",
            "min_redemption_balance",
            "credit_expiry_days",
            "allow_combine_with_offers",
            "earn_on_discounted_bills",
            "earn_on_taxes",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]

    def get_eligible_service_names(self, obj):
        return list(obj.eligible_services.values_list("name", flat=True))


class CreditTransactionSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(
        source="booking.booking_reference", read_only=True, default=None
    )
    invoice_number = serializers.CharField(
        source="invoice.invoice_number", read_only=True, default=None
    )

    class Meta:
        model = CreditTransaction
        fields = [
            "id",
            "transaction_type",
            "status",
            "amount",
            "remaining_amount",
            "balance_after",
            "booking_reference",
            "invoice_number",
            "expires_at",
            "description",
            "created_at",
        ]


class CustomerCreditAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerCreditAccount
        fields = [
            "available_balance",
            "reserved_balance",
            "lifetime_earned",
            "lifetime_redeemed",
            "updated_at",
        ]
