from django.contrib import admin
from apps.billing.models import Invoice, Payment

admin.site.register(Payment)
admin.site.register(Invoice)
