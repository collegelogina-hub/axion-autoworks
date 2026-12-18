from decimal import Decimal
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from apps.operations.validators import validate_image_file


def default_opening_hours():
    return {
        "0": {"open": "09:00", "close": "20:00", "is_closed": False},
        "1": {"open": "09:00", "close": "20:00", "is_closed": False},
        "2": {"open": "09:00", "close": "20:00", "is_closed": False},
        "3": {"open": "09:00", "close": "20:00", "is_closed": False},
        "4": {"open": "09:00", "close": "20:00", "is_closed": False},
        "5": {"open": "09:00", "close": "20:00", "is_closed": False},
        "6": {"open": "10:00", "close": "17:00", "is_closed": False},
    }


def default_booking_rules():
    return {
        "max_advance_days": 30,
        "allow_guest_booking": True,
        "allow_pickup_drop": True,
        "sound_notifications_enabled": True,
        "free_cancellation_hours": 4,
    }


def default_payment_methods():
    return ["PAY_AT_GARAGE"]


def default_notification_settings():
    return {
        "email_enabled": True,
        "owner_notify_email": "owner@axionautoworks.local",
        "reminder_hours_before": 24,
        "whatsapp_enabled": False,
        "auto_send_whatsapp_invoice": False,
    }


class BusinessSettings(models.Model):
    garage_name = models.CharField(max_length=120, default="Axion Autoworks")
    tagline = models.CharField(
        max_length=200,
        default="Precision Detailing, Diagnostics & Mechanical Care",
    )
    logo = models.ImageField(
        upload_to="branding/",
        blank=True,
        null=True,
        validators=[validate_image_file],
    )
    address = models.TextField(
        default="Plot 42, Motorcraft Tech Park, Indiranagar, Bengaluru 560038"
    )
    google_maps_url = models.URLField(
        blank=True,
        default="https://maps.google.com/?q=Indiranagar+Bengaluru",
    )
    phone = models.CharField(max_length=32, default="+91 98450 24680")
    email = models.EmailField(default="concierge@axionautoworks.local")

    currency_symbol = models.CharField(max_length=8, default="₹")
    currency_code = models.CharField(max_length=8, default="INR")
    tax_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("18.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )

    opening_hours = models.JSONField(default=default_opening_hours)
    holidays = models.JSONField(default=list)
    slot_interval_minutes = models.PositiveIntegerField(default=30)
    max_concurrent_bookings = models.PositiveIntegerField(default=3)
    booking_lead_time_minutes = models.PositiveIntegerField(default=30)

    enabled_payment_methods = models.JSONField(default=default_payment_methods)
    require_payment_before_booking = models.BooleanField(default=False)
    deposit_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("25.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )

    cancellation_policy = models.TextField(
        default="Free cancellation or rescheduling up to 4 hours before the scheduled slot."
    )
    booking_rules = models.JSONField(default=default_booking_rules)
    notification_settings = models.JSONField(default=default_notification_settings)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Business Settings"
        verbose_name_plural = "Business Settings"

    @classmethod
    def get_solo(cls) -> "BusinessSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self) -> str:
        return self.garage_name


class ServiceBay(models.Model):
    name = models.CharField(max_length=80)
    code = models.CharField(max_length=24, unique=True)
    supported_vehicle_types = models.ManyToManyField(
        "catalog.VehicleType",
        blank=True,
        related_name="service_bays",
    )
    is_active = models.BooleanField(default=True)
    notes = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class BlockedSlot(models.Model):
    date = models.DateField(db_index=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    service_bay = models.ForeignKey(
        ServiceBay,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="blocked_slots",
    )
    reason = models.CharField(max_length=200)
    is_holiday = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date", "start_time"]

    def __str__(self) -> str:
        return f"{self.date} ({self.reason})"


class Review(models.Model):
    booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviews",
    )
    customer_name = models.CharField(max_length=120)
    vehicle_label = models.CharField(max_length=120)
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    comment = models.TextField()
    is_published = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.customer_name} ({self.rating}/5)"


class AuditLog(models.Model):
    actor = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=80)
    target_id = models.CharField(max_length=80, blank=True)
    details = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.action} on {self.target_type}:{self.target_id}"
