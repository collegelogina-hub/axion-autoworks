import uuid
from django.db import models


class Notification(models.Model):
    EVENT_BOOKING_REQUESTED = "BOOKING_REQUESTED"
    EVENT_BOOKING_ACCEPTED = "BOOKING_ACCEPTED"
    EVENT_BOOKING_REJECTED = "BOOKING_REJECTED"
    EVENT_BOOKING_RESCHEDULED = "BOOKING_RESCHEDULED"
    EVENT_BOOKING_CANCELLED = "BOOKING_CANCELLED"
    EVENT_SERVICE_COMPLETED = "SERVICE_COMPLETED"
    EVENT_APPOINTMENT_REMINDER = "APPOINTMENT_REMINDER"

    EVENT_CHOICES = [
        (EVENT_BOOKING_REQUESTED, "Booking Requested (Owner)"),
        (EVENT_BOOKING_ACCEPTED, "Booking Accepted"),
        (EVENT_BOOKING_REJECTED, "Booking Rejected"),
        (EVENT_BOOKING_RESCHEDULED, "Booking Rescheduled"),
        (EVENT_BOOKING_CANCELLED, "Booking Cancelled"),
        (EVENT_SERVICE_COMPLETED, "Service Completed"),
        (EVENT_APPOINTMENT_REMINDER, "Appointment Reminder"),
    ]

    CHANNEL_EMAIL = "EMAIL"
    CHANNEL_WHATSAPP = "WHATSAPP"
    CHANNEL_CHOICES = [
        (CHANNEL_EMAIL, "Email"),
        (CHANNEL_WHATSAPP, "WhatsApp"),
    ]

    STATUS_PENDING = "PENDING"
    STATUS_SENT = "SENT"
    STATUS_FAILED = "FAILED"
    STATUS_DISABLED = "DISABLED"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_SENT, "Sent"),
        (STATUS_FAILED, "Failed"),
        (STATUS_DISABLED, "Disabled / Unconfigured"),
    ]

    recipient_user = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notifications",
    )
    recipient_email = models.EmailField(blank=True)
    recipient_phone = models.CharField(max_length=24, blank=True)
    booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    event_type = models.CharField(max_length=40, choices=EVENT_CHOICES, db_index=True)
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default=CHANNEL_EMAIL)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    subject = models.CharField(max_length=200)
    body = models.TextField()
    error_message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.channel} {self.event_type} ({self.status})"


class WhatsAppMessageLog(models.Model):
    STATUS_QUEUED = "QUEUED"
    STATUS_SENT = "SENT"
    STATUS_FAILED = "FAILED"
    STATUS_UNCONFIGURED = "UNCONFIGURED"
    STATUS_CHOICES = [
        (STATUS_QUEUED, "Queued"),
        (STATUS_SENT, "Sent"),
        (STATUS_FAILED, "Failed"),
        (STATUS_UNCONFIGURED, "Provider Unconfigured"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.CASCADE,
        related_name="whatsapp_logs",
    )
    invoice = models.ForeignKey(
        "billing.Invoice",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="whatsapp_logs",
    )
    recipient_phone = models.CharField(max_length=24)
    template_name = models.CharField(max_length=120)
    payload_snapshot = models.JSONField(default=dict)
    status = models.CharField(
        max_length=24,
        choices=STATUS_CHOICES,
        default=STATUS_QUEUED,
        db_index=True,
    )
    provider = models.CharField(max_length=40, default="META_CLOUD_API")
    provider_message_id = models.CharField(max_length=140, blank=True, db_index=True)
    error_message = models.TextField(blank=True)
    attempt_count = models.PositiveIntegerField(default=1)
    idempotency_key = models.CharField(max_length=140, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"WhatsApp {self.recipient_phone} ({self.status})"
