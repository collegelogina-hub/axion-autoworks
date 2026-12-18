import uuid
from decimal import Decimal
from django.db import models
from django.utils import timezone


class Vehicle(models.Model):
    customer = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="vehicles",
    )
    vehicle_type = models.ForeignKey(
        "catalog.VehicleType",
        on_delete=models.PROTECT,
        related_name="vehicles",
    )
    brand = models.CharField(max_length=80)
    model = models.CharField(max_length=80)
    registration_number = models.CharField(max_length=32, blank=True, db_index=True)
    fuel_type = models.CharField(max_length=32, blank=True)
    size_category = models.CharField(max_length=40, blank=True)
    last_serviced_at = models.DateField(null=True, blank=True)
    mileage_km = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        reg = f" ({self.registration_number})" if self.registration_number else ""
        return f"{self.brand} {self.model}{reg}"


class Booking(models.Model):
    STATUS_PENDING = "PENDING"
    STATUS_ACCEPTED = "ACCEPTED"
    STATUS_REJECTED = "REJECTED"
    STATUS_RESCHEDULED = "RESCHEDULED"
    STATUS_ARRIVED = "ARRIVED"
    STATUS_IN_PROGRESS = "IN_PROGRESS"
    STATUS_COMPLETED = "COMPLETED"
    STATUS_CANCELLED = "CANCELLED"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_ACCEPTED, "Accepted"),
        (STATUS_REJECTED, "Rejected"),
        (STATUS_RESCHEDULED, "Rescheduled"),
        (STATUS_ARRIVED, "Arrived"),
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    ACTIVE_SLOT_STATUSES = [
        STATUS_PENDING,
        STATUS_ACCEPTED,
        STATUS_RESCHEDULED,
        STATUS_ARRIVED,
        STATUS_IN_PROGRESS,
    ]

    PICKUP_DROP_OFF = "DROP_OFF"
    PICKUP_AND_DROP = "PICKUP_AND_DROP"
    PICKUP_CHOICES = [
        (PICKUP_DROP_OFF, "Customer Drop-off & Pickup"),
        (PICKUP_AND_DROP, "Garage Pickup & Drop Service"),
    ]

    PAYMENT_AT_GARAGE = "PAY_AT_GARAGE"
    PAYMENT_ONLINE = "ONLINE"
    PAYMENT_DEPOSIT = "DEPOSIT"
    PAYMENT_METHOD_CHOICES = [
        (PAYMENT_AT_GARAGE, "Pay at Garage"),
        (PAYMENT_ONLINE, "Online Payment"),
        (PAYMENT_DEPOSIT, "Booking Deposit"),
    ]

    PAY_STATUS_PENDING = "PENDING"
    PAY_STATUS_PARTIAL = "PARTIAL"
    PAY_STATUS_PAID = "PAID"
    PAY_STATUS_REFUNDED = "REFUNDED"
    PAYMENT_STATUS_CHOICES = [
        (PAY_STATUS_PENDING, "Pending"),
        (PAY_STATUS_PARTIAL, "Partial Deposit"),
        (PAY_STATUS_PAID, "Paid"),
        (PAY_STATUS_REFUNDED, "Refunded"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    booking_reference = models.CharField(max_length=24, unique=True, db_index=True)

    customer = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )
    guest_name = models.CharField(max_length=120)
    guest_phone = models.CharField(max_length=24, db_index=True)
    guest_email = models.EmailField(blank=True)

    vehicle = models.ForeignKey(
        Vehicle,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )
    vehicle_snapshot = models.JSONField(default=dict)

    scheduled_date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    total_duration_minutes = models.PositiveIntegerField()

    assigned_bay = models.ForeignKey(
        "operations.ServiceBay",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )
    assigned_staff = models.ForeignKey(
        "accounts.Staff",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_index=True,
    )
    pickup_drop_preference = models.CharField(
        max_length=24,
        choices=PICKUP_CHOICES,
        default=PICKUP_DROP_OFF,
    )
    problem_description = models.TextField(blank=True)
    customer_notes = models.TextField(blank=True)
    internal_notes = models.TextField(blank=True)
    rejection_reason = models.TextField(blank=True)

    reschedule_requested_date = models.DateField(null=True, blank=True)
    reschedule_requested_time = models.TimeField(null=True, blank=True)
    reschedule_request_note = models.TextField(blank=True)

    subtotal = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    applied_offer = models.ForeignKey(
        "loyalty.Offer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )
    applied_customer_offer = models.ForeignKey(
        "loyalty.CustomerOffer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bookings",
    )
    offer_snapshot = models.JSONField(default=dict, blank=True)
    offer_discount_amount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    credits_redeemed = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    credits_discount_amount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    credits_earned = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    loyalty_config_snapshot = models.JSONField(default=dict, blank=True)
    tax_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    total_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))

    payment_method = models.CharField(
        max_length=20,
        choices=PAYMENT_METHOD_CHOICES,
        default=PAYMENT_AT_GARAGE,
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default=PAY_STATUS_PENDING,
    )

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["scheduled_date", "status"]),
            models.Index(fields=["customer", "-created_at"]),
        ]

    @classmethod
    def generate_reference(cls) -> str:
        date_part = timezone.localdate().strftime("%Y%m%d")
        for _ in range(10):
            suffix = uuid.uuid4().hex[:4].upper()
            ref = f"AXN-{date_part}-{suffix}"
            if not cls.objects.filter(booking_reference=ref).exists():
                return ref
        return f"AXN-{date_part}-{uuid.uuid4().hex[:6].upper()}"

    def __str__(self) -> str:
        return f"{self.booking_reference} ({self.status})"


class BookingService(models.Model):
    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="items",
    )
    service = models.ForeignKey(
        "catalog.Service",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="booking_items",
    )
    service_name_snapshot = models.CharField(max_length=160)
    unit_price_snapshot = models.DecimalField(max_digits=10, decimal_places=2)
    duration_minutes_snapshot = models.PositiveIntegerField()
    selected_addons_snapshot = models.JSONField(default=list)
    line_total = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self) -> str:
        return f"{self.service_name_snapshot} x {self.booking.booking_reference}"


class BookingActivity(models.Model):
    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="activities",
    )
    actor = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    action = models.CharField(max_length=80)
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24, blank=True)
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name_plural = "Booking Activities"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.booking.booking_reference}: {self.action}"
