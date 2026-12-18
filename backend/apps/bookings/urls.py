from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.bookings.views import (
    AdminBookingDetailView,
    AdminBookingListView,
    AdminBookingNotesView,
    AdminBookingPaymentView,
    AdminBookingTransitionView,
    AdminOverviewView,
    AvailabilityView,
    CheckoutPreviewView,
    CreateBookingView,
    CustomerBookingDetailView,
    CustomerBookingListView,
    CustomerCancelBookingView,
    CustomerMaintenanceRemindersView,
    CustomerRequestRescheduleView,
    CustomerVehicleViewSet,
    TrackBookingView,
)

router = DefaultRouter()
router.register("customer/vehicles", CustomerVehicleViewSet, basename="customer-vehicles")

urlpatterns = [
    path("bookings/availability/", AvailabilityView.as_view(), name="booking-availability"),
    path("bookings/checkout-preview/", CheckoutPreviewView.as_view(), name="booking-checkout-preview"),
    path("bookings/", CreateBookingView.as_view(), name="booking-create"),
    path("bookings/track/", TrackBookingView.as_view(), name="booking-track"),
    path("customer/bookings/", CustomerBookingListView.as_view(), name="customer-bookings"),
    path(
        "customer/bookings/<str:booking_reference>/",
        CustomerBookingDetailView.as_view(),
        name="customer-booking-detail",
    ),
    path(
        "customer/bookings/<str:booking_reference>/cancel/",
        CustomerCancelBookingView.as_view(),
        name="customer-booking-cancel",
    ),
    path(
        "customer/bookings/<str:booking_reference>/request-reschedule/",
        CustomerRequestRescheduleView.as_view(),
        name="customer-booking-reschedule",
    ),
    path(
        "customer/reminders/",
        CustomerMaintenanceRemindersView.as_view(),
        name="customer-reminders",
    ),
    path("admin/overview/", AdminOverviewView.as_view(), name="admin-overview"),
    path("admin/bookings/", AdminBookingListView.as_view(), name="admin-bookings"),
    path("admin/bookings/<uuid:pk>/", AdminBookingDetailView.as_view(), name="admin-booking-detail"),
    path(
        "admin/bookings/<uuid:pk>/transition/",
        AdminBookingTransitionView.as_view(),
        name="admin-booking-transition",
    ),
    path(
        "admin/bookings/<uuid:pk>/notes/",
        AdminBookingNotesView.as_view(),
        name="admin-booking-notes",
    ),
    path(
        "admin/bookings/<uuid:pk>/payment/",
        AdminBookingPaymentView.as_view(),
        name="admin-booking-payment",
    ),
    path("", include(router.urls)),
]
