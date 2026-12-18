from rest_framework import serializers
from apps.catalog.models import Service, ServiceAddOn, ServiceCategory, VehicleType


class VehicleTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = VehicleType
        fields = ["id", "name", "slug", "icon", "is_active", "sort_order"]


class ServiceCategorySerializer(serializers.ModelSerializer):
    service_count = serializers.SerializerMethodField()

    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "slug", "description", "icon", "sort_order", "is_active", "service_count"]

    def get_service_count(self, obj):
        return obj.services.filter(is_active=True).count()


class ServiceAddOnSerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceAddOn
        fields = ["id", "service", "name", "description", "price", "duration_minutes", "is_active"]


class ServiceSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    compatible_vehicle_type_details = VehicleTypeSerializer(
        source="compatible_vehicle_types", many=True, read_only=True
    )
    addons = serializers.SerializerMethodField()
    resolved_image_url = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            "category",
            "category_name",
            "category_slug",
            "name",
            "slug",
            "description",
            "compatible_vehicle_types",
            "compatible_vehicle_type_details",
            "pricing_type",
            "base_price",
            "estimated_duration_minutes",
            "included_work",
            "image",
            "image_url",
            "resolved_image_url",
            "addons",
            "is_popular",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def get_addons(self, obj):
        request = self.context.get("request")
        include_inactive = bool(
            request and request.user.is_authenticated and request.user.is_garage_staff
        )
        qs = obj.addons.all() if include_inactive else obj.addons.filter(is_active=True)
        return ServiceAddOnSerializer(qs, many=True).data

    def get_resolved_image_url(self, obj):
        if obj.image:
            request = self.context.get("request")
            return request.build_absolute_uri(obj.image.url) if request else obj.image.url
        return obj.image_url or None


class RecommendationRequestSerializer(serializers.Serializer):
    vehicle_type = serializers.CharField(required=False, allow_blank=True, default="")
    desired_service = serializers.CharField(required=False, allow_blank=True, default="")
    problem_description = serializers.CharField(required=False, allow_blank=True, default="")
    last_serviced_at = serializers.DateField(required=False, allow_null=True, default=None)
    mileage_km = serializers.IntegerField(required=False, allow_null=True, min_value=0, default=None)
