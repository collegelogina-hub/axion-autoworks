from django.urls import path
from apps.billing.views import (
    AdminInvoiceAdjustmentView,
    CreatePaymentIntentView,
    InvoiceDetailView,
    InvoicePdfDownloadView,
    PublicSecureInvoicePdfView,
    VerifyPaymentView,
)

urlpatterns = [
    path("payments/create-intent/", CreatePaymentIntentView.as_view(), name="payment-create-intent"),
    path("payments/verify/", VerifyPaymentView.as_view(), name="payment-verify"),
    path("customer/invoices/<str:booking_reference>/", InvoiceDetailView.as_view(), name="invoice-detail"),
    path("customer/invoices/<str:booking_reference>/pdf/", InvoicePdfDownloadView.as_view(), name="invoice-pdf"),
    path("invoices/secure/<str:invoice_number>/pdf/", PublicSecureInvoicePdfView.as_view(), name="public-invoice-pdf"),
    path("admin/invoices/<str:booking_reference>/adjust/", AdminInvoiceAdjustmentView.as_view(), name="admin-invoice-adjust"),
]
