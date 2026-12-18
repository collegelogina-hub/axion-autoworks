from rest_framework import serializers
from apps.notifications.models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(
        source="booking.booking_reference", read_only=True, default=None
    )

    class Meta:
        model = Notification
        fields = [
            "id",
            "booking_reference",
            "recipient_email",
            "recipient_phone",
            "event_type",
            "channel",
            "status",
            "subject",
            "body",
            "error_message",
            "created_at",
        ]
