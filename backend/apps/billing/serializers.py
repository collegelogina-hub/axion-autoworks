from rest_framework import serializers
from apps.billing.models import Invoice, InvoiceAdjustment, InvoiceLineItem, Payment


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "booking",
            "amount",
            "currency",
            "method",
            "provider",
            "idempotency_key",
            "provider_order_id",
            "provider_payment_id",
            "status",
            "verified_on_backend",
            "created_at",
        ]


class InvoiceLineItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceLineItem
        fields = [
            "id",
            "service_name",
            "description",
            "unit_price",
            "addons_total",
            "addons_snapshot",
            "line_total",
        ]


class InvoiceAdjustmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceAdjustment
        fields = ["id", "adjustment_type", "amount_delta", "reason", "created_at"]


class InvoiceSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(
        source="booking.booking_reference", read_only=True
    )
    customer_name = serializers.CharField(source="booking.guest_name", read_only=True)
    customer_phone = serializers.CharField(source="booking.guest_phone", read_only=True)
    payment_status = serializers.CharField(source="booking.payment_status", read_only=True)
    payment_method = serializers.CharField(source="booking.payment_method", read_only=True)
    line_items = InvoiceLineItemSerializer(many=True, read_only=True)
    adjustments = InvoiceAdjustmentSerializer(many=True, read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "invoice_number",
            "booking_reference",
            "customer_name",
            "customer_phone",
            "customer_snapshot",
            "vehicle_snapshot",
            "payment_status",
            "payment_method",
            "line_items_snapshot",
            "line_items",
            "adjustments",
            "subtotal",
            "offer_discount",
            "credits_redeemed",
            "credits_discount_amount",
            "tax_rate",
            "tax_amount",
            "total_amount",
            "amount_paid",
            "balance_due",
            "credits_earned",
            "is_finalized",
            "finalized_at",
            "issued_at",
        ]
