import hashlib
import secrets
import uuid
from decimal import Decimal
from django.db import models
from django.utils import timezone


class Payment(models.Model):
    STATUS_INITIATED = "INITIATED"
    STATUS_CAPTURED = "CAPTURED"
    STATUS_FAILED = "FAILED"
    STATUS_REFUNDED = "REFUNDED"
    STATUS_CHOICES = [
        (STATUS_INITIATED, "Initiated"),
        (STATUS_CAPTURED, "Captured"),
        (STATUS_FAILED, "Failed"),
        (STATUS_REFUNDED, "Refunded"),
    ]

    PROVIDER_MANUAL = "MANUAL"
    PROVIDER_RAZORPAY = "RAZORPAY"
    PROVIDER_CHOICES = [
        (PROVIDER_MANUAL, "Manual / Garage Desk"),
        (PROVIDER_RAZORPAY, "Razorpay"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.CASCADE,
        related_name="payments",
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=8, default="INR")
    method = models.CharField(max_length=24)
    provider = models.CharField(
        max_length=24,
        choices=PROVIDER_CHOICES,
        default=PROVIDER_MANUAL,
    )
    idempotency_key = models.CharField(max_length=120, unique=True)
    provider_order_id = models.CharField(max_length=120, blank=True, db_index=True)
    provider_payment_id = models.CharField(max_length=120, blank=True, db_index=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_INITIATED,
    )
    verified_on_backend = models.BooleanField(default=False)
    metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Payment {self.id} ({self.status}) - {self.amount}"


class Invoice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    booking = models.OneToOneField(
        "bookings.Booking",
        on_delete=models.CASCADE,
        related_name="invoice",
    )
    invoice_number = models.CharField(max_length=32, unique=True, db_index=True)
    customer_snapshot = models.JSONField(default=dict, blank=True)
    vehicle_snapshot = models.JSONField(default=dict, blank=True)
    line_items_snapshot = models.JSONField(default=list)
    subtotal = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    offer_discount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    credits_redeemed = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    credits_discount_amount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    tax_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    total_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    balance_due = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    credits_earned = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    is_finalized = models.BooleanField(default=False, db_index=True)
    finalized_at = models.DateTimeField(null=True, blank=True)
    access_token_hash = models.CharField(max_length=64, blank=True, db_index=True)
    corrected_from = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="corrections",
    )
    issued_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def generate_number(cls) -> str:
        date_part = timezone.localdate().strftime("%Y%m%d")
        for _ in range(10):
            num = f"INV-{date_part}-{uuid.uuid4().hex[:4].upper()}"
            if not cls.objects.filter(invoice_number=num).exists():
                return num
        return f"INV-{date_part}-{uuid.uuid4().hex[:6].upper()}"

    @staticmethod
    def hash_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    def issue_access_token(self) -> str:
        raw = secrets.token_urlsafe(32)
        self.access_token_hash = self.hash_token(raw)
        self.save(update_fields=["access_token_hash"])
        return raw

    def verify_access_token(self, raw_token: str) -> bool:
        if not self.access_token_hash or not raw_token:
            return False
        return secrets.compare_digest(self.access_token_hash, self.hash_token(raw_token))

    def __str__(self) -> str:
        return self.invoice_number


class InvoiceLineItem(models.Model):
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.CASCADE,
        related_name="line_items",
    )
    service_name = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    addons_total = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    addons_snapshot = models.JSONField(default=list)
    line_total = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self) -> str:
        return f"{self.invoice.invoice_number} - {self.service_name}"


class InvoiceAdjustment(models.Model):
    TYPE_CREDIT_NOTE = "CREDIT_NOTE"
    TYPE_CORRECTION = "CORRECTION"
    TYPE_REFUND = "REFUND"
    TYPE_CHOICES = [
        (TYPE_CREDIT_NOTE, "Credit Note"),
        (TYPE_CORRECTION, "Correction"),
        (TYPE_REFUND, "Refund"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.CASCADE,
        related_name="adjustments",
    )
    adjustment_type = models.CharField(max_length=24, choices=TYPE_CHOICES)
    amount_delta = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.TextField()
    created_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.adjustment_type} {self.amount_delta} on {self.invoice.invoice_number}"
