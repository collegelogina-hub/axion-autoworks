import hashlib
import hmac
import json
from decimal import Decimal
from urllib.request import Request, urlopen
import base64
from django.conf import settings


class PaymentGatewayNotConfiguredError(Exception):
    """Raised when online payment is requested without configured gateway credentials."""


class PaymentVerificationError(Exception):
    """Raised when server-side payment signature or status verification fails."""


class RazorpayGatewayAdapter:
    """Backend Razorpay adapter. Requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."""

    API_BASE = "https://api.razorpay.com/v1"

    def is_configured(self) -> bool:
        return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)

    def create_order(self, amount: Decimal, currency: str, receipt: str) -> dict:
        if not self.is_configured():
            raise PaymentGatewayNotConfiguredError(
                "Online payment gateway is not configured. Provide RAZORPAY_KEY_ID and "
                "RAZORPAY_KEY_SECRET in backend environment variables to enable online checkout."
            )
        amount_subunits = int((amount * 100).quantize(Decimal("1")))
        payload = json.dumps(
            {
                "amount": amount_subunits,
                "currency": currency,
                "receipt": receipt[:40],
                "payment_capture": 1,
            }
        ).encode("utf-8")
        creds = base64.b64encode(
            f"{settings.RAZORPAY_KEY_ID}:{settings.RAZORPAY_KEY_SECRET}".encode("utf-8")
        ).decode("ascii")
        req = Request(
            f"{self.API_BASE}/orders",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Basic {creds}",
            },
            method="POST",
        )
        with urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def verify_signature(
        self,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> bool:
        if not self.is_configured():
            raise PaymentGatewayNotConfiguredError(
                "Online payment gateway credentials are not configured."
            )
        if not razorpay_order_id or not razorpay_payment_id or not razorpay_signature:
            raise PaymentVerificationError("Missing payment verification parameters.")
        message = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        expected = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
            message,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, razorpay_signature):
            raise PaymentVerificationError("Payment signature verification failed.")
        return True
