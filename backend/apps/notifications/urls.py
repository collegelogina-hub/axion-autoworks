from django.urls import path
from apps.notifications.views import (
    AdminNotificationListView,
    AdminRetryWhatsAppLogView,
    AdminSendReminderView,
    AdminSendWhatsAppInvoiceView,
    AdminWhatsAppLogListView,
)

urlpatterns = [
    path("admin/notifications/", AdminNotificationListView.as_view(), name="admin-notifications"),
    path("admin/notifications/remind/<uuid:booking_id>/", AdminSendReminderView.as_view(), name="admin-send-reminder"),
    path(
        "admin/bookings/<uuid:booking_id>/send-whatsapp-invoice/",
        AdminSendWhatsAppInvoiceView.as_view(),
        name="admin-send-whatsapp-invoice",
    ),
    path(
        "admin/whatsapp-logs/",
        AdminWhatsAppLogListView.as_view(),
        name="admin-whatsapp-logs",
    ),
    path(
        "admin/whatsapp-logs/<uuid:log_id>/retry/",
        AdminRetryWhatsAppLogView.as_view(),
        name="admin-retry-whatsapp-log",
    ),
]
