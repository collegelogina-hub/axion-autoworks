from datetime import timedelta
from decimal import Decimal
import hashlib
import hmac
import io
import json
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import AccessToken
from apps.accounts.models import CustomerProfile, User
from apps.billing.models import Invoice, InvoiceAdjustment, Payment
from apps.bookings.models import Booking
from apps.catalog.models import Service
from apps.loyalty.models import (
    CreditReservation,
    CreditTransaction,
    CustomerCreditAccount,
    CustomerOffer,
    LoyaltyConfiguration,
    Offer,
)
from apps.notifications.models import WhatsAppMessageLog


class LoyaltyOffersWhatsAppTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_garage")

    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_superuser(
            username="owner_loy",
            email="owner_loy@axion.test",
            password="OwnerStrongPassword123!",
            role=User.ROLE_OWNER,
            phone="+919900110011",
        )
        self.cust_a = User.objects.create_user(
            username="cust_loy_a",
            email="cust_a@axion.test",
            password="CustStrongPassword123!",
            role=User.ROLE_CUSTOMER,
            first_name="Aarav",
            phone="+919900220022",
        )
        CustomerProfile.objects.create(user=self.cust_a, whatsapp_opt_in=True)

        self.cust_b = User.objects.create_user(
            username="cust_loy_b",
            email="cust_b@axion.test",
            password="CustStrongPassword123!",
            role=User.ROLE_CUSTOMER,
            first_name="Neha",
            phone="+919900330033",
        )
        CustomerProfile.objects.create(user=self.cust_b, whatsapp_opt_in=True)

        self.car_wash = Service.objects.get(slug="precision-snow-foam-car-wash")
        self.detailing = Service.objects.get(slug="two-stage-paint-correction")
        self.next_wash_offer = Offer.objects.get(slug="next-car-wash-30-off")
        self.target_date = (timezone.localdate() + timedelta(days=2)).isoformat()

    def _auth(self, user: User):
        token = str(AccessToken.for_user(user))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_offer_crud_activation_expiry_and_rbac(self):
        self._auth(self.cust_a)
        forbidden = self.client.post(
            "/api/v1/admin/offers/",
            {"title": "Hack Offer"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self._auth(self.owner)
        now = timezone.now()
        created = self.client.post(
            "/api/v1/admin/offers/",
            {
                "title": "Weekend 15% Wash",
                "slug": "weekend-15-wash",
                "description": "15% off weekend wash.",
                "offer_type": "PERCENTAGE",
                "discount_type": "PERCENTAGE",
                "discount_value": "15.00",
                "min_bill_amount": "500.00",
                "start_at": (now - timedelta(days=1)).isoformat(),
                "end_at": (now + timedelta(days=5)).isoformat(),
                "is_active": True,
                "per_customer_limit": 1,
                "customer_eligibility_rule": "ALL",
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        offer_id = created.data["id"]
        self.assertEqual(created.data["lifecycle_status"], "ACTIVE")

        # Deactivate
        deact = self.client.patch(
            f"/api/v1/admin/offers/{offer_id}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deact.data["lifecycle_status"], "INACTIVE")

        # Expire
        exp = self.client.patch(
            f"/api/v1/admin/offers/{offer_id}/",
            {"is_active": True, "end_at": (now - timedelta(hours=1)).isoformat()},
            format="json",
        )
        self.assertEqual(exp.data["lifecycle_status"], "EXPIRED")

        # Public offers lists expired separately and excludes inactive
        self._auth(self.cust_a)
        pub = self.client.get("/api/v1/offers/")
        self.assertEqual(pub.status_code, status.HTTP_200_OK)
        expired_ids = [o["id"] for o in pub.data["expired_offers"]]
        self.assertIn(offer_id, expired_ids)

    @patch("apps.notifications.whatsapp.urlopen")
    @override_settings(
        WHATSAPP_PROVIDER="meta_cloud",
        WHATSAPP_API_TOKEN="wa_test_token",
        WHATSAPP_PHONE_NUMBER_ID="1234567890",
    )
    def test_full_first_wash_to_second_wash_credits_invoice_and_whatsapp_flow(self, mock_urlopen):
        # Mock Meta Graph API 200 OK
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps({"messages": [{"id": "wamid.HBgMtest123"}]}).encode()
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        # Enable auto-send WhatsApp invoice on payment
        self._auth(self.owner)
        self.client.patch(
            "/api/v1/admin/settings/",
            {"notification_settings": {"email_enabled": True, "auto_send_whatsapp_invoice": True}},
            format="json",
        )

        # 1. Customer A books 1st Car Wash (₹799 + 18% tax = ₹942.82)
        self._auth(self.cust_a)
        b1_res = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Honda",
                "model": "Civic",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "10:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "guest_email": "cust_a@axion.test",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        )
        self.assertEqual(b1_res.status_code, status.HTTP_201_CREATED)
        b1_id = b1_res.data["id"]
        b1_ref = b1_res.data["booking_reference"]

        # 2. Owner accepts, arrives, starts, completes, and marks PAID
        self._auth(self.owner)
        for act in ("accept", "arrive", "start", "complete"):
            r = self.client.post(
                f"/api/v1/admin/bookings/{b1_id}/transition/",
                {"action": act},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_200_OK)

        paid = self.client.post(
            f"/api/v1/admin/bookings/{b1_id}/payment/",
            {"payment_status": "PAID"},
            format="json",
        )
        self.assertEqual(paid.status_code, status.HTTP_200_OK)

        # Credits earned: ₹799 -> 7 units of ₹100 * 5 = 35 credits
        self.assertEqual(Decimal(paid.data["credits_earned"]), Decimal("35.00"))
        inv1 = Invoice.objects.get(booking_id=b1_id)
        self.assertTrue(inv1.is_finalized)
        self.assertEqual(inv1.credits_earned, Decimal("35.00"))

        # Duplicate payment confirmation call does NOT duplicate credits or invoices
        self.client.post(
            f"/api/v1/admin/bookings/{b1_id}/payment/",
            {"payment_status": "PAID"},
            format="json",
        )
        self.assertEqual(Invoice.objects.filter(booking_id=b1_id).count(), 1)
        acct = CustomerCreditAccount.objects.get(customer=self.cust_a)
        self.assertEqual(acct.available_balance, Decimal("35.00"))

        # Auto-sent WhatsApp invoice logged & duplicate send prevented
        wa_logs = WhatsAppMessageLog.objects.filter(booking_id=b1_id, status=WhatsAppMessageLog.STATUS_SENT)
        self.assertEqual(wa_logs.count(), 1)
        self.assertEqual(wa_logs.first().provider_message_id, "wamid.HBgMtest123")
        # Triggering manual send on already-sent invoice does not call Graph API again
        self.client.post(f"/api/v1/admin/bookings/{b1_id}/send-whatsapp-invoice/")
        self.assertEqual(mock_urlopen.call_count, 1)

        # Verify secure PDF token download works and wrong token fails
        pdf_url = wa_logs.first().payload_snapshot["pdf_url"]
        token_param = pdf_url.split("token=")[1]
        self.client.credentials()
        bad_pdf = self.client.get(f"/api/v1/invoices/secure/{inv1.invoice_number}/pdf/?token=wrong")
        self.assertEqual(bad_pdf.status_code, status.HTTP_403_FORBIDDEN)
        ok_pdf = self.client.get(f"/api/v1/invoices/secure/{inv1.invoice_number}/pdf/?token={token_param}")
        self.assertEqual(ok_pdf.status_code, status.HTTP_200_OK)
        self.assertTrue(ok_pdf.content.startswith(b"%PDF"))

        # Owner changes future loyalty rate -> previously earned 35 credits & inv1 MUST NOT change
        self._auth(self.owner)
        self.client.patch(
            "/api/v1/admin/loyalty-config/",
            {"credits_per_unit": "20.00"},
            format="json",
        )
        acct.refresh_from_db()
        inv1.refresh_from_db()
        self.assertEqual(acct.available_balance, Decimal("35.00"))
        self.assertEqual(inv1.credits_earned, Decimal("35.00"))

        # 3. Customer A checks /offers/ -> automatically qualified for 30% Off Next Car Wash!
        self._auth(self.cust_a)
        offers_resp = self.client.get("/api/v1/offers/")
        self.assertEqual(offers_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(offers_resp.data["qualified_offers"]), 1)
        self.assertEqual(
            offers_resp.data["qualified_offers"][0]["offer"]["id"], self.next_wash_offer.id
        )

        # Customer B is NOT qualified
        self._auth(self.cust_b)
        b_offers = self.client.get("/api/v1/offers/")
        self.assertEqual(len(b_offers.data["qualified_offers"]), 0)

        # 4. Customer A checks preview & books 2nd Car Wash applying 30% Offer + 35 Credits!
        self._auth(self.cust_a)
        preview = self.client.post(
            "/api/v1/bookings/checkout-preview/",
            {
                "vehicle_type_slug": "car",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "offer_id": self.next_wash_offer.id,
                "credits_to_redeem": "35.00",
            },
            format="json",
        )
        self.assertEqual(preview.status_code, status.HTTP_200_OK)
        # Subtotal 799 - 30% (239.70) = 559.30; Max 20% of 559.30 = 111.86 >= 35 -> 35 credits allowed
        self.assertEqual(preview.data["offer_discount_amount"], "239.70")
        self.assertEqual(preview.data["credits_discount_amount"], "35.00")
        # Taxable = 799 - 239.70 - 35 = 524.30; Tax 18% = 94.37; Final = 618.67
        self.assertEqual(preview.data["tax_amount"], "94.37")
        self.assertEqual(preview.data["total_amount"], "618.67")

        b2_res = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Honda",
                "model": "Civic",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "12:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "offer_id": self.next_wash_offer.id,
                "credits_to_redeem": "35.00",
            },
            format="json",
        )
        self.assertEqual(b2_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b2_res.data["total_amount"], "618.67")

        # Concurrent/second booking trying to spend the same 35 reserved credits MUST fail!
        b_dup_credit = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Honda",
                "model": "Civic",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "13:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "credits_to_redeem": "35.00",
            },
            format="json",
        )
        self.assertEqual(b_dup_credit.status_code, status.HTTP_400_BAD_REQUEST)

        # Trying to reuse the same 30% offer again MUST fail (per_customer_limit = 1)
        b_dup_offer = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Honda",
                "model": "Civic",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "13:30",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "offer_id": self.next_wash_offer.id,
            },
            format="json",
        )
        self.assertEqual(b_dup_offer.status_code, status.HTTP_400_BAD_REQUEST)

        # Confirming payment on b2 confirms the CreditReservation and finalizes invoice 2
        b2_id = b2_res.data["id"]
        self._auth(self.owner)
        self.client.post(
            f"/api/v1/admin/bookings/{b2_id}/payment/",
            {"payment_status": "PAID"},
            format="json",
        )
        res_obj = CreditReservation.objects.get(booking_id=b2_id)
        self.assertEqual(res_obj.status, CreditReservation.STATUS_CONFIRMED)
        self.assertTrue(
            CreditTransaction.objects.filter(
                booking_id=b2_id, transaction_type=CreditTransaction.TYPE_REDEEMED
            ).exists()
        )

        # Authenticated PDF invoice download works for Customer A and fails (403) for Customer B
        self._auth(self.cust_b)
        self.assertEqual(
            self.client.get(f"/api/v1/customer/invoices/{b1_ref}/pdf/").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self._auth(self.cust_a)
        cust_pdf = self.client.get(f"/api/v1/customer/invoices/{b1_ref}/pdf/")
        self.assertEqual(cust_pdf.status_code, status.HTTP_200_OK)
        self.assertTrue(cust_pdf.content.startswith(b"%PDF"))

    def test_max_redemption_cap_cancellation_and_refund_reversal(self):
        # Give Customer A 500 credits via owner adjustment
        self._auth(self.owner)
        self.client.post(
            "/api/v1/admin/credits/adjust/",
            {"customer_id": self.cust_a.id, "amount": "500.00", "reason": "Test grant"},
            format="json",
        )

        # Car wash is ₹799 -> max 20% = 159.80 credits. Requesting 300 MUST fail!
        self._auth(self.cust_a)
        over_cap = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "VW",
                "model": "Virtus",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "14:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "credits_to_redeem": "300.00",
            },
            format="json",
        )
        self.assertEqual(over_cap.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid redemption of 150 credits reserves them
        ok_bk = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "VW",
                "model": "Virtus",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "14:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "credits_to_redeem": "150.00",
            },
            format="json",
        )
        self.assertEqual(ok_bk.status_code, status.HTTP_201_CREATED)
        acct = CustomerCreditAccount.objects.get(customer=self.cust_a)
        self.assertEqual(acct.available_balance, Decimal("350.00"))
        self.assertEqual(acct.reserved_balance, Decimal("150.00"))

        # Cancelling booking releases reserved credits back to 500
        ref = ok_bk.data["booking_reference"]
        self.client.post(f"/api/v1/customer/bookings/{ref}/cancel/", {"reason": "Cancel"})
        acct.refresh_from_db()
        self.assertEqual(acct.available_balance, Decimal("500.00"))
        self.assertEqual(acct.reserved_balance, Decimal("0.00"))

        # Create another booking, pay it (redeems 150, earns 30 on post-discount ₹649), then REFUND
        bk2 = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "VW",
                "model": "Virtus",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "15:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "credits_to_redeem": "150.00",
            },
            format="json",
        ).data
        self._auth(self.owner)
        self.client.post(
            f"/api/v1/admin/bookings/{bk2['id']}/payment/",
            {"payment_status": "PAID"},
            format="json",
        )
        acct.refresh_from_db()
        # 500 - 150 + 30 (649 // 100 * 5 = 30) = 380
        self.assertEqual(acct.available_balance, Decimal("380.00"))

        # Refund restores 150 redeemed credits and reverses 30 earned credits -> back to 500
        # And creates an InvoiceAdjustment while preserving historical finalized invoice total!
        inv_before = Invoice.objects.get(booking_id=bk2["id"])
        orig_total = inv_before.total_amount
        self.client.post(
            f"/api/v1/admin/bookings/{bk2['id']}/payment/",
            {"payment_status": "REFUNDED"},
            format="json",
        )
        acct.refresh_from_db()
        inv_before.refresh_from_db()
        self.assertEqual(acct.available_balance, Decimal("500.00"))
        self.assertEqual(inv_before.total_amount, orig_total)
        self.assertTrue(InvoiceAdjustment.objects.filter(invoice=inv_before).exists())

    @override_settings(RAZORPAY_KEY_ID="rzp_test", RAZORPAY_KEY_SECRET="rzp_sec")
    def test_failed_payment_releases_reserved_credits(self):
        self._auth(self.owner)
        self.client.post(
            "/api/v1/admin/credits/adjust/",
            {"customer_id": self.cust_a.id, "amount": "200.00", "reason": "Test"},
            format="json",
        )
        self._auth(self.cust_a)
        bk = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Tata",
                "model": "Harrier",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "16:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
                "credits_to_redeem": "100.00",
            },
            format="json",
        ).data
        booking = Booking.objects.get(id=bk["id"])
        Payment.objects.create(
            booking=booking,
            amount=booking.total_amount,
            currency="INR",
            method="ONLINE",
            provider=Payment.PROVIDER_RAZORPAY,
            idempotency_key="fail-idem-1",
            provider_order_id="order_fail_1",
            status=Payment.STATUS_INITIATED,
        )
        res = self.client.post(
            "/api/v1/payments/verify/",
            {
                "razorpay_order_id": "order_fail_1",
                "razorpay_payment_id": "pay_fail_1",
                "razorpay_signature": "bad_sig",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        acct = CustomerCreditAccount.objects.get(customer=self.cust_a)
        self.assertEqual(acct.available_balance, Decimal("200.00"))
        self.assertEqual(acct.reserved_balance, Decimal("0.00"))

    @patch("apps.notifications.whatsapp.urlopen")
    @override_settings(
        WHATSAPP_PROVIDER="meta_cloud",
        WHATSAPP_API_TOKEN="wa_test_token",
        WHATSAPP_PHONE_NUMBER_ID="1234567890",
    )
    def test_whatsapp_failure_and_retry(self, mock_urlopen):
        self._auth(self.cust_a)
        bk = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Kia",
                "model": "EV6",
                "services": [{"service_id": self.car_wash.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "17:00",
                "guest_name": "Aarav",
                "guest_phone": "+919900220022",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        ).data

        # First call raises HTTPError 500 -> FAILED
        mock_urlopen.side_effect = HTTPError(
            url="https://graph.facebook.com",
            code=500,
            msg="Server Error",
            hdrs=None,
            fp=io.BytesIO(b'{"error":"temporary"}'),
        )
        self._auth(self.owner)
        fail_res = self.client.post(f"/api/v1/admin/bookings/{bk['id']}/send-whatsapp-invoice/")
        self.assertEqual(fail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(fail_res.data["status"], WhatsAppMessageLog.STATUS_FAILED)
        log_id = fail_res.data["id"]

        # Retry succeeds -> SENT, attempt_count == 2
        mock_urlopen.side_effect = None
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps({"messages": [{"id": "wamid.retry999"}]}).encode()
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        retry_res = self.client.post(f"/api/v1/admin/whatsapp-logs/{log_id}/retry/")
        self.assertEqual(retry_res.status_code, status.HTTP_200_OK)
        self.assertEqual(retry_res.data["status"], WhatsAppMessageLog.STATUS_SENT)
        self.assertEqual(retry_res.data["attempt_count"], 2)
        self.assertEqual(retry_res.data["provider_message_id"], "wamid.retry999")
