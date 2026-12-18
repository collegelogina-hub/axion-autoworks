from django.contrib import admin
from apps.catalog.models import Service, ServiceAddOn, ServiceCategory, VehicleType

admin.site.register(VehicleType)
admin.site.register(ServiceCategory)
admin.site.register(Service)
admin.site.register(ServiceAddOn)
