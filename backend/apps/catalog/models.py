from decimal import Decimal
from django.core.validators import MinValueValidator
from django.db import models
from apps.operations.validators import validate_image_file


class VehicleType(models.Model):
    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=60, unique=True)
    icon = models.CharField(max_length=40, default="car")
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self) -> str:
        return self.name


class ServiceCategory(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    icon = models.CharField(max_length=40, default="wrench")
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        verbose_name_plural = "Service Categories"
        ordering = ["sort_order", "name"]

    def __str__(self) -> str:
        return self.name


class Service(models.Model):
    PRICING_FIXED = "FIXED"
    PRICING_STARTING = "STARTING_FROM"
    PRICING_CHOICES = [
        (PRICING_FIXED, "Fixed Price"),
        (PRICING_STARTING, "Starting From"),
    ]

    category = models.ForeignKey(
        ServiceCategory,
        on_delete=models.PROTECT,
        related_name="services",
    )
    name = models.CharField(max_length=140)
    slug = models.SlugField(max_length=140, unique=True)
    description = models.TextField()
    compatible_vehicle_types = models.ManyToManyField(
        VehicleType,
        related_name="services",
    )
    pricing_type = models.CharField(
        max_length=20,
        choices=PRICING_CHOICES,
        default=PRICING_FIXED,
    )
    base_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    estimated_duration_minutes = models.PositiveIntegerField(
        validators=[MinValueValidator(10)]
    )
    included_work = models.JSONField(default=list)
    image = models.ImageField(
        upload_to="services/",
        blank=True,
        null=True,
        validators=[validate_image_file],
    )
    image_url = models.CharField(max_length=500, blank=True)
    is_popular = models.BooleanField(default=False, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["category__sort_order", "base_price", "name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.category.name})"


class ServiceAddOn(models.Model):
    service = models.ForeignKey(
        Service,
        on_delete=models.CASCADE,
        related_name="addons",
    )
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=255, blank=True)
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    duration_minutes = models.PositiveIntegerField(default=15)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["price", "name"]

    def __str__(self) -> str:
        return f"{self.name} (+{self.price})"
