from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.operations.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.bookings.urls")),
    path("api/v1/", include("apps.billing.urls")),
    path("api/v1/", include("apps.notifications.urls")),
    path("api/v1/", include("apps.loyalty.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
