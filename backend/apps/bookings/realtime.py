from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer


def broadcast_booking_event(event_type: str, booking_data: dict) -> None:
    channel_layer = get_channel_layer()
    if not channel_layer:
        return

    payload = {
        "type": "booking.event",
        "event": event_type,
        "booking": booking_data,
    }
    async_to_sync(channel_layer.group_send)("owner_bookings", payload)

    ref = booking_data.get("booking_reference")
    if ref:
        async_to_sync(channel_layer.group_send)(f"booking_{ref}", payload)
