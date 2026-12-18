from django.contrib import admin
from apps.operations.models import AuditLog, BlockedSlot, BusinessSettings, Review, ServiceBay

admin.site.register(BusinessSettings)
admin.site.register(ServiceBay)
admin.site.register(BlockedSlot)
admin.site.register(Review)
admin.site.register(AuditLog)
