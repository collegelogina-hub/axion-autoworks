from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.operations.views import (
    AdminAuditLogListView,
    AdminBlockedSlotViewSet,
    AdminBusinessSettingsView,
    AdminReviewViewSet,
    AdminServiceBayViewSet,
    PublicBusinessSettingsView,
    PublicReviewListView,
)

router = DefaultRouter()
router.register("admin/bays", AdminServiceBayViewSet, basename="admin-bays")
router.register("admin/blocked-slots", AdminBlockedSlotViewSet, basename="admin-blocked-slots")
router.register("admin/reviews", AdminReviewViewSet, basename="admin-reviews")

urlpatterns = [
    path("settings/public/", PublicBusinessSettingsView.as_view(), name="public-settings"),
    path("reviews/", PublicReviewListView.as_view(), name="public-reviews"),
    path("admin/settings/", AdminBusinessSettingsView.as_view(), name="admin-settings"),
    path("admin/audit-logs/", AdminAuditLogListView.as_view(), name="admin-audit-logs"),
    path("", include(router.urls)),
]
