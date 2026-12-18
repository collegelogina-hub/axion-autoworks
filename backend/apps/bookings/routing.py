from django.urls import re_path
from apps.bookings.consumers import CustomerBookingConsumer, OwnerBookingConsumer

websocket_urlpatterns = [
    re_path(r"^ws/owner/bookings/$", OwnerBookingConsumer.as_asgi()),
    re_path(
        r"^ws/customer/bookings/(?P<booking_reference>[A-Za-z0-9\-]+)/$",
        CustomerBookingConsumer.as_asgi(),
    ),
]
