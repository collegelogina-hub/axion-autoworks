from rest_framework import generics, permissions, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.permissions import CanManageBookings, CanManageSettings, IsOwnerOrStaff
from apps.operations.models import (
    AuditLog,
    BlockedSlot,
    BusinessSettings,
    Review,
    ServiceBay,
)
from apps.operations.serializers import (
    AdminBusinessSettingsSerializer,
    AuditLogSerializer,
    BlockedSlotSerializer,
    PublicBusinessSettingsSerializer,
    ReviewSerializer,
    ServiceBaySerializer,
)


class PublicBusinessSettingsView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        settings_obj = BusinessSettings.get_solo()
        return Response(
            PublicBusinessSettingsSerializer(settings_obj, context={"request": request}).data
        )


class AdminBusinessSettingsView(APIView):
    permission_classes = [CanManageSettings]

    def get(self, request):
        settings_obj = BusinessSettings.get_solo()
        return Response(
            AdminBusinessSettingsSerializer(settings_obj, context={"request": request}).data
        )

    def patch(self, request):
        settings_obj = BusinessSettings.get_solo()
        serializer = AdminBusinessSettingsSerializer(
            settings_obj,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        AuditLog.objects.create(
            actor=request.user,
            action="SETTINGS_UPDATED",
            target_type="BusinessSettings",
            target_id=str(settings_obj.id),
            details={"fields": list(request.data.keys())},
        )
        return Response(serializer.data)


class PublicReviewListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = ReviewSerializer
    queryset = Review.objects.filter(is_published=True)


class AdminServiceBayViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageBookings]
    serializer_class = ServiceBaySerializer
    queryset = ServiceBay.objects.prefetch_related("supported_vehicle_types").all()


class AdminBlockedSlotViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageBookings]
    serializer_class = BlockedSlotSerializer
    queryset = BlockedSlot.objects.select_related("service_bay").all()

    def perform_create(self, serializer):
        slot = serializer.save(created_by=self.request.user)
        AuditLog.objects.create(
            actor=self.request.user,
            action="SLOT_BLOCKED",
            target_type="BlockedSlot",
            target_id=str(slot.id),
            details={"date": str(slot.date), "reason": slot.reason},
        )


class AdminReviewViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = ReviewSerializer
    queryset = Review.objects.all()


class AdminAuditLogListView(generics.ListAPIView):
    permission_classes = [IsOwnerOrStaff]
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.select_related("actor").all()[:200]
