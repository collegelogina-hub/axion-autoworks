from django.core.exceptions import ValidationError
from apps.bookings.models import Booking


ALLOWED_TRANSITIONS = {
    Booking.STATUS_PENDING: {
        Booking.STATUS_ACCEPTED,
        Booking.STATUS_REJECTED,
        Booking.STATUS_RESCHEDULED,
        Booking.STATUS_CANCELLED,
    },
    Booking.STATUS_ACCEPTED: {
        Booking.STATUS_ARRIVED,
        Booking.STATUS_RESCHEDULED,
        Booking.STATUS_CANCELLED,
    },
    Booking.STATUS_RESCHEDULED: {
        Booking.STATUS_ACCEPTED,
        Booking.STATUS_ARRIVED,
        Booking.STATUS_IN_PROGRESS,
        Booking.STATUS_REJECTED,
        Booking.STATUS_CANCELLED,
    },
    Booking.STATUS_ARRIVED: {
        Booking.STATUS_IN_PROGRESS,
        Booking.STATUS_CANCELLED,
    },
    Booking.STATUS_IN_PROGRESS: {
        Booking.STATUS_COMPLETED,
        Booking.STATUS_CANCELLED,
    },
    Booking.STATUS_COMPLETED: set(),
    Booking.STATUS_REJECTED: set(),
    Booking.STATUS_CANCELLED: set(),
}


def validate_status_transition(current_status: str, target_status: str) -> None:
    allowed = ALLOWED_TRANSITIONS.get(current_status, set())
    if target_status not in allowed:
        raise ValidationError(
            f"Invalid booking status transition from '{current_status}' to '{target_status}'."
        )
