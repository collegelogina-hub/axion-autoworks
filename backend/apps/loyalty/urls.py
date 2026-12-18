from django.urls import include, path
from rest_framework.routers import DefaultRouter
from apps.loyalty.views import (
    AdminCreditAdjustmentView,
    AdminCustomerWalletLookupView,
    AdminLoyaltyConfigView,
    AdminOfferViewSet,
    CustomerWalletView,
    PublicCustomerOffersView,
)

router = DefaultRouter()
router.register("admin/offers", AdminOfferViewSet, basename="admin-offers")

urlpatterns = [
    path("offers/", PublicCustomerOffersView.as_view(), name="public-offers"),
    path("customer/credits/", CustomerWalletView.as_view(), name="customer-credits"),
    path("admin/loyalty-config/", AdminLoyaltyConfigView.as_view(), name="admin-loyalty-config"),
    path("admin/credits/adjust/", AdminCreditAdjustmentView.as_view(), name="admin-credit-adjust"),
    path("admin/credits/customers/", AdminCustomerWalletLookupView.as_view(), name="admin-credit-customers"),
    path("", include(router.urls)),
]
