from django.db.models import Q
from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.permissions import CanManageCatalog
from apps.catalog.models import Service, ServiceAddOn, ServiceCategory, VehicleType
from apps.catalog.recommendation import RecommendationInput, RuleBasedRecommendationEngine
from apps.catalog.serializers import (
    RecommendationRequestSerializer,
    ServiceAddOnSerializer,
    ServiceCategorySerializer,
    ServiceSerializer,
    VehicleTypeSerializer,
)
from apps.operations.models import AuditLog


class PublicVehicleTypeListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = VehicleTypeSerializer
    queryset = VehicleType.objects.filter(is_active=True)


class PublicCategoryListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = ServiceCategorySerializer
    queryset = ServiceCategory.objects.filter(is_active=True)


class PublicServiceListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = ServiceSerializer

    def get_queryset(self):
        qs = (
            Service.objects.filter(is_active=True, category__is_active=True)
            .select_related("category")
            .prefetch_related("compatible_vehicle_types", "addons")
        )
        category_slug = self.request.query_params.get("category")
        vehicle_type = self.request.query_params.get("vehicle_type")
        search = self.request.query_params.get("search")
        popular = self.request.query_params.get("popular")

        if category_slug:
            qs = qs.filter(category__slug=category_slug)
        if vehicle_type:
            qs = qs.filter(compatible_vehicle_types__slug=vehicle_type).distinct()
        if popular in ("1", "true", "True"):
            qs = qs.filter(is_popular=True)
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(category__name__icontains=search)
            )
        return qs


class ServiceRecommendationView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = RecommendationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        engine = RuleBasedRecommendationEngine()
        result = engine.recommend(
            RecommendationInput(
                vehicle_type_slug=data.get("vehicle_type", ""),
                desired_service=data.get("desired_service", ""),
                problem_description=data.get("problem_description", ""),
                last_serviced_at=data.get("last_serviced_at"),
                mileage_km=data.get("mileage_km"),
            )
        )
        return Response(
            {
                "disclaimer": result["disclaimer"],
                "engine": result["engine"],
                "recommendations": [
                    {
                        "service": ServiceSerializer(
                            item["service"], context={"request": request}
                        ).data,
                        "score": item["score"],
                        "reasons": item["reasons"],
                    }
                    for item in result["recommendations"]
                ],
            },
            status=status.HTTP_200_OK,
        )


class AdminVehicleTypeViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageCatalog]
    serializer_class = VehicleTypeSerializer
    queryset = VehicleType.objects.all()


class AdminCategoryViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageCatalog]
    serializer_class = ServiceCategorySerializer
    queryset = ServiceCategory.objects.all()


class AdminServiceViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageCatalog]
    serializer_class = ServiceSerializer
    queryset = Service.objects.select_related("category").prefetch_related(
        "compatible_vehicle_types", "addons"
    )

    def perform_create(self, serializer):
        svc = serializer.save()
        AuditLog.objects.create(
            actor=self.request.user,
            action="SERVICE_CREATED",
            target_type="Service",
            target_id=str(svc.id),
            details={"name": svc.name, "base_price": str(svc.base_price)},
        )

    def perform_update(self, serializer):
        svc = serializer.save()
        AuditLog.objects.create(
            actor=self.request.user,
            action="SERVICE_UPDATED",
            target_type="Service",
            target_id=str(svc.id),
            details={"name": svc.name, "base_price": str(svc.base_price), "is_active": svc.is_active},
        )

    def perform_destroy(self, instance):
        AuditLog.objects.create(
            actor=self.request.user,
            action="SERVICE_DELETED",
            target_type="Service",
            target_id=str(instance.id),
            details={"name": instance.name},
        )
        instance.delete()


class AdminServiceAddOnViewSet(viewsets.ModelViewSet):
    permission_classes = [CanManageCatalog]
    serializer_class = ServiceAddOnSerializer
    queryset = ServiceAddOn.objects.select_related("service").all()
