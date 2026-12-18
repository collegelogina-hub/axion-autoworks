from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from apps.bookings.models import Booking


class OwnerBookingConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        user = self.scope.get("user")
        if not user or not user.is_authenticated or not user.is_garage_staff:
            await self.close(code=4403)
            return
        self.group_name = "owner_bookings"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json({"event": "connected", "channel": "owner_bookings"})

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def booking_event(self, event):
        await self.send_json({"event": event["event"], "booking": event["booking"]})


class CustomerBookingConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        ref = self.scope["url_route"]["kwargs"]["booking_reference"].upper()
        user = self.scope.get("user")
        params = self.scope.get("query_params", {})
        contact = (params.get("contact") or [""])[0].strip()

        authorized = await self._is_authorized(ref, user, contact)
        if not authorized:
            await self.close(code=4403)
            return

        self.group_name = f"booking_{ref}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json({"event": "connected", "booking_reference": ref})

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def booking_event(self, event):
        await self.send_json({"event": event["event"], "booking": event["booking"]})

    @database_sync_to_async
    def _is_authorized(self, ref: str, user, contact: str) -> bool:
        booking = Booking.objects.filter(booking_reference=ref).first()
        if not booking:
            return False
        if user and user.is_authenticated and (
            user.is_garage_staff or booking.customer_id == user.id
        ):
            return True
        if contact:
            digits = "".join(c for c in contact if c.isdigit())
            phone_digits = "".join(c for c in booking.guest_phone if c.isdigit())
            if digits and phone_digits and digits == phone_digits:
                return True
            if booking.guest_email and contact.lower() == booking.guest_email.lower():
                return True
        return False
