from django.contrib import admin
from apps.bookings.models import Booking, BookingActivity, BookingService, Vehicle

admin.site.register(Vehicle)
admin.site.register(Booking)
admin.site.register(BookingService)
admin.site.register(BookingActivity)
