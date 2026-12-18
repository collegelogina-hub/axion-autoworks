from rest_framework import generics, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.permissions import CanManageBookings, IsOwnerOrStaff
from apps.billing.views import ensure_invoice_for_booking
from apps.bookings.models import Booking, BookingActivity
from apps.notifications.dispatcher import notify_booking_status_change
from apps.notifications.models import Notification, WhatsAppMessageLog
from apps.notifications.serializers import NotificationSerializer
from apps.notifications.whatsapp import send_whatsapp_invoice


class WhatsAppMessageLogSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(source="booking.booking_reference", read_only=True)
    invoice_number = serializers.CharField(
        source="invoice.invoice_number", read_only=True, default=None
    )

    class Meta:
        model = WhatsAppMessageLog
        fields = [
            "id",
            "booking_reference",
            "invoice_number",
            "recipient_phone",
            "template_name",
            "payload_snapshot",
            "status",
            "provider",
            "provider_message_id",
            "error_message",
            "attempt_count",
            "created_at",
            "updated_at",
        ]


class AdminNotificationListView(generics.ListAPIView):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = NotificationSerializer
    queryset = Notification.objects.select_related("booking").all()[:200]


class AdminSendReminderView(APIView):
    permission_classes = [IsOwnerOrStaff]

    def post(self, request, booking_id):
        booking = Booking.objects.filter(id=booking_id).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        notify_booking_status_change(
            booking,
            Notification.EVENT_APPOINTMENT_REMINDER,
            extra_note="Friendly reminder for your upcoming service appointment.",
        )
        return Response({"detail": "Reminder dispatched."}, status=status.HTTP_200_OK)


class AdminSendWhatsAppInvoiceView(APIView):
    permission_classes = [CanManageBookings]
    throttle_scope = "whatsapp_send"

    def post(self, request, booking_id):
        booking = Booking.objects.filter(id=booking_id).first()
        if not booking:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)
        invoice = ensure_invoice_for_booking(booking)
        log = send_whatsapp_invoice(booking=booking, invoice=invoice, force_retry=False)
        BookingActivity.objects.create(
            booking=booking,
            actor=request.user,
            action="WHATSAPP_INVOICE_TRIGGERED",
            note=f"WhatsApp invoice dispatch status: {log.status}",
        )
        return Response(WhatsAppMessageLogSerializer(log).data, status=status.HTTP_200_OK)


class AdminRetryWhatsAppLogView(APIView):
    permission_classes = [CanManageBookings]
    throttle_scope = "whatsapp_send"

    def post(self, request, log_id):
        log = WhatsAppMessageLog.objects.select_related("booking", "invoice").filter(id=log_id).first()
        if not log:
            return Response({"detail": "WhatsApp log not found."}, status=status.HTTP_404_NOT_FOUND)
        invoice = log.invoice or ensure_invoice_for_booking(log.booking)
        updated = send_whatsapp_invoice(booking=log.booking, invoice=invoice, force_retry=True)
        return Response(WhatsAppMessageLogSerializer(updated).data, status=status.HTTP_200_OK)


class AdminWhatsAppLogListView(generics.ListAPIView):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = WhatsAppMessageLogSerializer

    def get_queryset(self):
        qs = WhatsAppMessageLog.objects.select_related("booking", "invoice").all()
        booking_id = self.request.query_params.get("booking_id")
        if booking_id:
            qs = qs.filter(booking_id=booking_id)
        return qs[:100]
