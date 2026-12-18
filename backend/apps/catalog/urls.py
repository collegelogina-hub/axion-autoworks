from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.catalog.views import (
    AdminCategoryViewSet,
    AdminServiceAddOnViewSet,
    AdminServiceViewSet,
    AdminVehicleTypeViewSet,
    PublicCategoryListView,
    PublicServiceListView,
    PublicVehicleTypeListView,
    ServiceRecommendationView,
)

router = DefaultRouter()
router.register("admin/vehicle-types", AdminVehicleTypeViewSet, basename="admin-vehicle-types")
router.register("admin/categories", AdminCategoryViewSet, basename="admin-categories")
router.register("admin/services", AdminServiceViewSet, basename="admin-services")
router.register("admin/addons", AdminServiceAddOnViewSet, basename="admin-addons")

urlpatterns = [
    path("catalog/vehicle-types/", PublicVehicleTypeListView.as_view(), name="public-vehicle-types"),
    path("catalog/categories/", PublicCategoryListView.as_view(), name="public-categories"),
    path("catalog/services/", PublicServiceListView.as_view(), name="public-services"),
    path("catalog/recommendations/", ServiceRecommendationView.as_view(), name="catalog-recommendations"),
    path("", include(router.urls)),
]
