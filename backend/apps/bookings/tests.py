from datetime import date, time, timedelta
from decimal import Decimal
import hashlib
import hmac
from channels.testing import WebsocketCommunicator
from django.core.management import call_command
from django.test import TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import AccessToken
from apps.accounts.models import User
from apps.billing.models import Invoice, Payment
from apps.bookings.models import Booking
from apps.catalog.models import Service
from apps.notifications.models import Notification
from apps.operations.models import BlockedSlot, BusinessSettings, ServiceBay
from config.asgi import application


class GaragePlatformAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_garage")

    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_superuser(
            username="owner_test",
            email="owner@axion.test",
            password="StrongOwnerPassword123!",
            role=User.ROLE_OWNER,
            phone="+919900000001",
        )
        self.customer_a = User.objects.create_user(
            username="cust_a",
            email="a@cust.test",
            password="CustomerPass123!",
            role=User.ROLE_CUSTOMER,
            first_name="Alice",
            phone="+919900000010",
        )
        self.customer_b = User.objects.create_user(
            username="cust_b",
            email="b@cust.test",
            password="CustomerPass123!",
            role=User.ROLE_CUSTOMER,
            first_name="Bob",
            phone="+919900000020",
        )
        self.wash_service = Service.objects.get(slug="precision-snow-foam-car-wash")
        self.target_date = (timezone.localdate() + timedelta(days=2)).isoformat()

    def _auth(self, user: User):
        token = str(AccessToken.for_user(user))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_customer_registration_and_login(self):
        reg = self.client.post(
            "/api/v1/auth/register/",
            {
                "first_name": "Charlie",
                "email": "charlie@test.com",
                "phone": "+919888877777",
                "password": "StrongPassword99!",
                "role": "OWNER",  # Must be ignored; always CUSTOMER
            },
            format="json",
        )
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        self.assertEqual(reg.data["user"]["role"], User.ROLE_CUSTOMER)

        login = self.client.post(
            "/api/v1/auth/login/",
            {"identifier": "charlie@test.com", "password": "StrongPassword99!"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.assertIn("access", login.data)

    def test_owner_permissions_and_rbac(self):
        self._auth(self.customer_a)
        for endpoint in (
            "/api/v1/admin/overview/",
            "/api/v1/admin/bookings/",
            "/api/v1/admin/services/",
            "/api/v1/admin/settings/",
        ):
            resp = self.client.get(endpoint)
            self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

        self._auth(self.owner)
        resp_owner = self.client.get("/api/v1/admin/overview/")
        self.assertEqual(resp_owner.status_code, status.HTTP_200_OK)

    def test_service_creation_and_editing_by_owner(self):
        self._auth(self.owner)
        cat_id = self.wash_service.category_id
        vt_id = self.wash_service.compatible_vehicle_types.first().id

        created = self.client.post(
            "/api/v1/admin/services/",
            {
                "category": cat_id,
                "name": "Ceramic Spray Seal",
                "slug": "ceramic-spray-seal",
                "description": "Quick ceramic protection.",
                "compatible_vehicle_types": [vt_id],
                "pricing_type": "FIXED",
                "base_price": "1250.00",
                "estimated_duration_minutes": 40,
                "included_work": ["Wash", "Sealant"],
                "is_active": True,
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        svc_id = created.data["id"]

        patched = self.client.patch(
            f"/api/v1/admin/services/{svc_id}/",
            {"base_price": "1399.00"},
            format="json",
        )
        self.assertEqual(patched.status_code, status.HTTP_200_OK)
        self.assertEqual(patched.data["base_price"], "1399.00")

    def test_availability_and_double_booking_prevention(self):
        # Verify availability returns open slots
        avail = self.client.get(
            f"/api/v1/bookings/availability/?date={self.target_date}&duration=45&vehicle_type=car"
        )
        self.assertEqual(avail.status_code, status.HTTP_200_OK)
        self.assertFalse(avail.data["is_closed"])
        self.assertGreater(len(avail.data["slots"]), 0)
        slot_time = avail.data["slots"][0]["start_time"]

        # Compatible bays for 'car' are BAY-01, BAY-02, BAY-03 (3 bays).
        # Book 3 times at the same slot; the 4th MUST fail with 409 Conflict.
        payload = {
            "vehicle_type_slug": "car",
            "brand": "Honda",
            "model": "City",
            "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
            "scheduled_date": self.target_date,
            "start_time": slot_time,
            "guest_name": "Guest Driver",
            "guest_phone": "+919876543210",
            "guest_email": "guest@driver.test",
            "payment_method": "PAY_AT_GARAGE",
        }
        for i in range(3):
            res = self.client.post("/api/v1/bookings/", payload, format="json")
            self.assertEqual(res.status_code, status.HTTP_201_CREATED, msg=f"Booking {i+1} failed")

        conflict = self.client.post("/api/v1/bookings/", payload, format="json")
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)

        # BlockedSlot for whole day clears all availability
        BlockedSlot.objects.create(
            date=date.fromisoformat(self.target_date),
            reason="Public Holiday Test",
            is_holiday=True,
        )
        avail_after = self.client.get(
            f"/api/v1/bookings/availability/?date={self.target_date}&duration=45&vehicle_type=car"
        )
        self.assertTrue(avail_after.data["is_closed"])
        self.assertEqual(avail_after.data["slots"], [])

    def test_booking_snapshot_accept_reject_reschedule_and_invalid_transitions(self):
        self._auth(self.customer_a)
        res = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "BMW",
                "model": "330i",
                "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "11:00",
                "guest_name": "Alice",
                "guest_phone": "+919900000010",
                "guest_email": "a@cust.test",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        booking_id = res.data["id"]
        original_total = res.data["total_amount"]

        # Owner updates service price later -> existing booking total MUST remain unchanged
        self._auth(self.owner)
        self.client.patch(
            f"/api/v1/admin/services/{self.wash_service.id}/",
            {"base_price": "9999.00"},
            format="json",
        )
        booking_detail = self.client.get(f"/api/v1/admin/bookings/{booking_id}/").data
        self.assertEqual(booking_detail["total_amount"], original_total)

        # Invalid transition PENDING -> COMPLETED must fail with 400
        bad_jump = self.client.post(
            f"/api/v1/admin/bookings/{booking_id}/transition/",
            {"action": "complete"},
            format="json",
        )
        self.assertEqual(bad_jump.status_code, status.HTTP_400_BAD_REQUEST)

        # Accept -> Reschedule -> Arrive -> Start -> Complete
        self.assertEqual(
            self.client.post(
                f"/api/v1/admin/bookings/{booking_id}/transition/",
                {"action": "accept"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        new_day = (timezone.localdate() + timedelta(days=3)).isoformat()
        resched = self.client.post(
            f"/api/v1/admin/bookings/{booking_id}/transition/",
            {"action": "reschedule", "scheduled_date": new_day, "start_time": "14:00"},
            format="json",
        )
        self.assertEqual(resched.status_code, status.HTTP_200_OK)
        self.assertEqual(resched.data["status"], Booking.STATUS_RESCHEDULED)

        self.assertEqual(
            self.client.post(
                f"/api/v1/admin/bookings/{booking_id}/transition/",
                {"action": "arrive"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/admin/bookings/{booking_id}/transition/",
                {"action": "start"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        completed = self.client.post(
            f"/api/v1/admin/bookings/{booking_id}/transition/",
            {"action": "complete"},
            format="json",
        )
        self.assertEqual(completed.status_code, status.HTTP_200_OK)
        self.assertEqual(completed.data["status"], Booking.STATUS_COMPLETED)
        self.assertTrue(Invoice.objects.filter(booking_id=booking_id).exists())
        self.assertTrue(
            Notification.objects.filter(
                booking_id=booking_id, event_type=Notification.EVENT_SERVICE_COMPLETED
            ).exists()
        )

        # Rejecting a new booking requires a reason
        self._auth(self.customer_b)
        b2 = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Kia",
                "model": "Seltos",
                "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "12:00",
                "guest_name": "Bob",
                "guest_phone": "+919900000020",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        ).data
        self._auth(self.owner)
        rej_no_reason = self.client.post(
            f"/api/v1/admin/bookings/{b2['id']}/transition/",
            {"action": "reject"},
            format="json",
        )
        self.assertEqual(rej_no_reason.status_code, status.HTTP_400_BAD_REQUEST)
        rej_ok = self.client.post(
            f"/api/v1/admin/bookings/{b2['id']}/transition/",
            {"action": "reject", "reason": "Bay under maintenance"},
            format="json",
        )
        self.assertEqual(rej_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(rej_ok.data["status"], Booking.STATUS_REJECTED)

    def test_customer_data_isolation_and_cancellation(self):
        self._auth(self.customer_a)
        created = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Audi",
                "model": "A4",
                "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "15:00",
                "guest_name": "Alice",
                "guest_phone": "+919900000010",
                "guest_email": "a@cust.test",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        )
        ref = created.data["booking_reference"]

        # Customer B cannot access or cancel Customer A's booking
        self._auth(self.customer_b)
        self.assertEqual(
            self.client.get(f"/api/v1/customer/bookings/{ref}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/customer/bookings/{ref}/cancel/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Guest tracking fails with wrong phone
        self.client.credentials()
        bad_track = self.client.post(
            "/api/v1/bookings/track/",
            {"booking_reference": ref, "verification_contact": "+910000000000"},
            format="json",
        )
        self.assertEqual(bad_track.status_code, status.HTTP_404_NOT_FOUND)

        good_track = self.client.post(
            "/api/v1/bookings/track/",
            {"booking_reference": ref, "verification_contact": "+919900000010"},
            format="json",
        )
        self.assertEqual(good_track.status_code, status.HTTP_200_OK)

        # Customer A cancels own booking
        self._auth(self.customer_a)
        cancelled = self.client.post(
            f"/api/v1/customer/bookings/{ref}/cancel/",
            {"reason": "Plans changed"},
            format="json",
        )
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK)
        self.assertEqual(cancelled.data["status"], Booking.STATUS_CANCELLED)

    @override_settings(RAZORPAY_KEY_ID="rzp_test_123", RAZORPAY_KEY_SECRET="secret_test_xyz")
    def test_payment_signature_verification(self):
        self._auth(self.customer_a)
        created = self.client.post(
            "/api/v1/bookings/",
            {
                "vehicle_type_slug": "car",
                "brand": "Volvo",
                "model": "XC60",
                "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
                "scheduled_date": self.target_date,
                "start_time": "16:00",
                "guest_name": "Alice",
                "guest_phone": "+919900000010",
                "payment_method": "PAY_AT_GARAGE",
            },
            format="json",
        ).data
        booking = Booking.objects.get(id=created["id"])
        payment = Payment.objects.create(
            booking=booking,
            amount=booking.total_amount,
            currency="INR",
            method="ONLINE",
            provider=Payment.PROVIDER_RAZORPAY,
            idempotency_key="idem-test-1",
            provider_order_id="order_test_999",
            status=Payment.STATUS_INITIATED,
        )

        # Tampered signature fails
        bad_sig = self.client.post(
            "/api/v1/payments/verify/",
            {
                "razorpay_order_id": "order_test_999",
                "razorpay_payment_id": "pay_test_111",
                "razorpay_signature": "tampered",
            },
            format="json",
        )
        self.assertEqual(bad_sig.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid HMAC signature succeeds
        valid_sig = hmac.new(
            b"secret_test_xyz", b"order_test_999|pay_test_111", hashlib.sha256
        ).hexdigest()
        good_sig = self.client.post(
            "/api/v1/payments/verify/",
            {
                "razorpay_order_id": "order_test_999",
                "razorpay_payment_id": "pay_test_111",
                "razorpay_signature": valid_sig,
            },
            format="json",
        )
        self.assertEqual(good_sig.status_code, status.HTTP_200_OK)
        payment.refresh_from_db()
        booking.refresh_from_db()
        self.assertTrue(payment.verified_on_backend)
        self.assertEqual(booking.payment_status, Booking.PAY_STATUS_PAID)


class RealtimeWebSocketTests(TransactionTestCase):
    def setUp(self):
        call_command("seed_garage")
        self.owner = User.objects.create_superuser(
            username="ws_owner",
            email="ws_owner@axion.test",
            password="OwnerPassword123!",
            role=User.ROLE_OWNER,
        )
        self.customer = User.objects.create_user(
            username="ws_cust",
            email="ws_cust@axion.test",
            password="CustPassword123!",
            role=User.ROLE_CUSTOMER,
        )
        self.wash_service = Service.objects.get(slug="precision-snow-foam-car-wash")

    async def test_owner_websocket_auth_and_realtime_booking_event(self):
        # Customer token MUST be rejected from owner WebSocket
        cust_token = str(AccessToken.for_user(self.customer))
        cust_comm = WebsocketCommunicator(
            application, f"/ws/owner/bookings/?token={cust_token}"
        )
        connected, _ = await cust_comm.connect()
        self.assertFalse(connected)

        # Owner token connects and receives live booking.created when booking API runs
        owner_token = str(AccessToken.for_user(self.owner))
        owner_comm = WebsocketCommunicator(
            application, f"/ws/owner/bookings/?token={owner_token}"
        )
        connected, _ = await owner_comm.connect()
        self.assertTrue(connected)
        hello = await owner_comm.receive_json_from()
        self.assertEqual(hello["event"], "connected")

        # Create booking via sync API client inside sync_to_async
        from asgiref.sync import sync_to_async

        def create_booking():
            c = APIClient()
            target_date = (timezone.localdate() + timedelta(days=2)).isoformat()
            return c.post(
                "/api/v1/bookings/",
                {
                    "vehicle_type_slug": "car",
                    "brand": "Porsche",
                    "model": "Macan",
                    "services": [{"service_id": self.wash_service.id, "addon_ids": []}],
                    "scheduled_date": target_date,
                    "start_time": "10:30",
                    "guest_name": "Live Guest",
                    "guest_phone": "+919911223344",
                    "payment_method": "PAY_AT_GARAGE",
                },
                format="json",
            )

        res = await sync_to_async(create_booking)()
        self.assertEqual(res.status_code, 201)

        event_msg = await owner_comm.receive_json_from()
        self.assertEqual(event_msg["event"], "booking.created")
        self.assertEqual(
            event_msg["booking"]["booking_reference"], res.data["booking_reference"]
        )
        await owner_comm.disconnect()
