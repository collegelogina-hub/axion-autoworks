from django.conf import settings
from django.core.mail import send_mail
from apps.notifications.models import Notification
from apps.operations.models import BusinessSettings


def _send_email_notification(
    *,
    recipient_user=None,
    recipient_email: str,
    booking=None,
    event_type: str,
    subject: str,
    body: str,
) -> Notification:
    biz = BusinessSettings.get_solo()
    notif_cfg = biz.notification_settings or {}
    email_enabled = notif_cfg.get("email_enabled", True)

    if not email_enabled or not recipient_email:
        return Notification.objects.create(
            recipient_user=recipient_user,
            recipient_email=recipient_email or "",
            booking=booking,
            event_type=event_type,
            channel=Notification.CHANNEL_EMAIL,
            status=Notification.STATUS_DISABLED,
            subject=subject,
            body=body,
            error_message="Email notifications disabled or recipient email missing.",
        )

    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[recipient_email],
            fail_silently=False,
        )
        return Notification.objects.create(
            recipient_user=recipient_user,
            recipient_email=recipient_email,
            booking=booking,
            event_type=event_type,
            channel=Notification.CHANNEL_EMAIL,
            status=Notification.STATUS_SENT,
            subject=subject,
            body=body,
        )
    except Exception as exc:
        return Notification.objects.create(
            recipient_user=recipient_user,
            recipient_email=recipient_email,
            booking=booking,
            event_type=event_type,
            channel=Notification.CHANNEL_EMAIL,
            status=Notification.STATUS_FAILED,
            subject=subject,
            body=body,
            error_message=str(exc),
        )


def dispatch_whatsapp_if_configured(*, recipient_phone: str, booking, event_type: str, body: str) -> None:
    """Extensible WhatsApp adapter. Remains explicitly unconfigured until provider credentials exist."""
    configured = bool(
        settings.WHATSAPP_PROVIDER
        and settings.WHATSAPP_API_TOKEN
        and settings.WHATSAPP_PHONE_NUMBER_ID
    )
    if not configured:
        return
    # Placeholder for future Meta Cloud API / Twilio client call once credentials are supplied.
    Notification.objects.create(
        recipient_phone=recipient_phone,
        booking=booking,
        event_type=event_type,
        channel=Notification.CHANNEL_WHATSAPP,
        status=Notification.STATUS_DISABLED,
        subject=f"WhatsApp {event_type}",
        body=body,
        error_message="WhatsApp integration hook ready; provider HTTP transport pending credentials verification.",
    )


def notify_booking_created(booking) -> None:
    biz = BusinessSettings.get_solo()
    owner_email = (biz.notification_settings or {}).get("owner_notify_email") or biz.email
    vehicle_label = f"{booking.vehicle_snapshot.get('brand', '')} {booking.vehicle_snapshot.get('model', '')}".strip()
    subject = f"[{biz.garage_name}] New Booking Request {booking.booking_reference}"
    body = (
        f"New booking request received.\n"
        f"Reference: {booking.booking_reference}\n"
        f"Customer: {booking.guest_name} ({booking.guest_phone})\n"
        f"Vehicle: {vehicle_label}\n"
        f"Slot: {booking.scheduled_date} at {booking.start_time.strftime('%H:%M')}\n"
        f"Total: {biz.currency_symbol}{booking.total_amount}\n"
    )
    _send_email_notification(
        recipient_email=owner_email,
        booking=booking,
        event_type=Notification.EVENT_BOOKING_REQUESTED,
        subject=subject,
        body=body,
    )


def notify_booking_status_change(booking, event_type: str, extra_note: str = "") -> None:
    biz = BusinessSettings.get_solo()
    customer_email = booking.guest_email or (booking.customer.email if booking.customer else "")
    subject_map = {
        Notification.EVENT_BOOKING_ACCEPTED: f"[{biz.garage_name}] Booking Confirmed — {booking.booking_reference}",
        Notification.EVENT_BOOKING_REJECTED: f"[{biz.garage_name}] Booking Declined — {booking.booking_reference}",
        Notification.EVENT_BOOKING_RESCHEDULED: f"[{biz.garage_name}] Booking Rescheduled — {booking.booking_reference}",
        Notification.EVENT_BOOKING_CANCELLED: f"[{biz.garage_name}] Booking Cancelled — {booking.booking_reference}",
        Notification.EVENT_SERVICE_COMPLETED: f"[{biz.garage_name}] Vehicle Ready — {booking.booking_reference}",
        Notification.EVENT_APPOINTMENT_REMINDER: f"[{biz.garage_name}] Upcoming Appointment Reminder — {booking.booking_reference}",
    }
    subject = subject_map.get(
        event_type, f"[{biz.garage_name}] Booking Update — {booking.booking_reference}"
    )
    body = (
        f"Hello {booking.guest_name},\n\n"
        f"Your booking {booking.booking_reference} status is now: {booking.status}.\n"
        f"Scheduled Appointment: {booking.scheduled_date} at {booking.start_time.strftime('%H:%M')}\n"
    )
    if extra_note:
        body += f"Details: {extra_note}\n"
    body += f"\nThank you,\n{biz.garage_name}\n{biz.phone}"

    _send_email_notification(
        recipient_user=booking.customer,
        recipient_email=customer_email,
        booking=booking,
        event_type=event_type,
        subject=subject,
        body=body,
    )
    dispatch_whatsapp_if_configured(
        recipient_phone=booking.guest_phone,
        booking=booking,
        event_type=event_type,
        body=body,
    )
