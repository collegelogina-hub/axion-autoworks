import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from django.conf import settings
from apps.notifications.models import WhatsAppMessageLog
from apps.operations.models import BusinessSettings


def _normalize_phone(raw_phone: str) -> str:
    cleaned = "".join(ch for ch in (raw_phone or "") if ch.isdigit())
    if len(cleaned) == 10:
        cleaned = f"91{cleaned}"
    return cleaned


def is_whatsapp_configured() -> bool:
    return bool(
        settings.WHATSAPP_PROVIDER
        and settings.WHATSAPP_API_TOKEN
        and settings.WHATSAPP_PHONE_NUMBER_ID
    )


def send_whatsapp_invoice(
    *,
    booking,
    invoice,
    force_retry: bool = False,
) -> WhatsAppMessageLog:
    """
    Sends an invoice notification + secure PDF link via WhatsApp Business Cloud API.
    Prevents duplicate sends per invoice unless `force_retry=True` on failed logs.
    Never claims delivery succeeded when credentials are missing or transport fails.
    """
    existing_sent = WhatsAppMessageLog.objects.filter(
        invoice=invoice, status=WhatsAppMessageLog.STATUS_SENT
    ).first()
    if existing_sent:
        return existing_sent

    if booking.customer:
        profile = getattr(booking.customer, "customer_profile", None)
        if profile and not profile.whatsapp_opt_in:
            return WhatsAppMessageLog.objects.create(
                booking=booking,
                invoice=invoice,
                recipient_phone="",
                template_name=settings.WHATSAPP_INVOICE_TEMPLATE_NAME,
                payload_snapshot={},
                status=WhatsAppMessageLog.STATUS_FAILED,
                error_message="Customer has opted out of WhatsApp notifications.",
                idempotency_key=f"wa-optout-{invoice.invoice_number}-{invoice.id}",
            )
        raw_phone = (profile.whatsapp_phone if profile and profile.whatsapp_phone else "") or booking.guest_phone
    else:
        raw_phone = booking.guest_phone

    phone_digits = _normalize_phone(raw_phone)
    if len(phone_digits) < 10:
        return WhatsAppMessageLog.objects.create(
            booking=booking,
            invoice=invoice,
            recipient_phone=raw_phone or "",
            template_name=settings.WHATSAPP_INVOICE_TEMPLATE_NAME,
            payload_snapshot={},
            status=WhatsAppMessageLog.STATUS_FAILED,
            error_message="Customer phone number is missing or invalid for WhatsApp.",
            idempotency_key=f"wa-badphone-{invoice.invoice_number}-{invoice.id}",
        )

    raw_token = invoice.issue_access_token()
    base_url = settings.PUBLIC_BASE_URL.rstrip("/")
    pdf_url = f"{base_url}/api/v1/invoices/secure/{invoice.invoice_number}/pdf/?token={raw_token}"

    biz = BusinessSettings.get_solo()
    payload_snapshot = {
        "invoice_number": invoice.invoice_number,
        "booking_reference": booking.booking_reference,
        "final_payable_amount": f"{biz.currency_code} {invoice.total_amount}",
        "payment_status": booking.payment_status,
        "credits_earned": str(invoice.credits_earned),
        "pdf_url": pdf_url,
    }

    idem_key = f"wa-inv-{invoice.invoice_number}"
    existing_log = WhatsAppMessageLog.objects.filter(idempotency_key=idem_key).first()
    if existing_log and not force_retry and existing_log.status != WhatsAppMessageLog.STATUS_UNCONFIGURED:
        return existing_log

    if existing_log:
        log = existing_log
        log.attempt_count += 1
        log.recipient_phone = phone_digits
        log.payload_snapshot = payload_snapshot
    else:
        log = WhatsAppMessageLog(
            booking=booking,
            invoice=invoice,
            recipient_phone=phone_digits,
            template_name=settings.WHATSAPP_INVOICE_TEMPLATE_NAME,
            payload_snapshot=payload_snapshot,
            idempotency_key=idem_key,
        )

    if not is_whatsapp_configured():
        log.status = WhatsAppMessageLog.STATUS_UNCONFIGURED
        log.error_message = (
            "WhatsApp provider credentials (WHATSAPP_PROVIDER, WHATSAPP_API_TOKEN, "
            "WHATSAPP_PHONE_NUMBER_ID) are not configured."
        )
        log.save()
        return log

    # Official Meta WhatsApp Business Cloud API v21.0 Document + Template payload
    api_url = f"https://graph.facebook.com/v21.0/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    body = {
        "messaging_product": "whatsapp",
        "to": phone_digits,
        "type": "template",
        "template": {
            "name": settings.WHATSAPP_INVOICE_TEMPLATE_NAME,
            "language": {"code": "en"},
            "components": [
                {
                    "type": "header",
                    "parameters": [
                        {
                            "type": "document",
                            "document": {
                                "link": pdf_url,
                                "filename": f"{invoice.invoice_number}.pdf",
                            },
                        }
                    ],
                },
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": booking.guest_name},
                        {"type": "text", "text": invoice.invoice_number},
                        {"type": "text", "text": f"{biz.currency_symbol}{invoice.total_amount}"},
                        {"type": "text", "text": booking.payment_status},
                        {"type": "text", "text": str(invoice.credits_earned)},
                    ],
                },
            ],
        },
    }

    req = Request(
        api_url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {settings.WHATSAPP_API_TOKEN}",
        },
        method="POST",
    )
    try:
        with urlopen(req, timeout=15) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))
            msg_id = ""
            messages = resp_data.get("messages") or []
            if messages:
                msg_id = messages[0].get("id", "")
            log.status = WhatsAppMessageLog.STATUS_SENT
            log.provider_message_id = msg_id
            log.error_message = ""
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        log.status = WhatsAppMessageLog.STATUS_FAILED
        log.error_message = f"HTTP {exc.code}: {err_body[:400]}"
    except (URLError, Exception) as exc:
        log.status = WhatsAppMessageLog.STATUS_FAILED
        log.error_message = str(exc)[:400]

    log.save()
    return log


def maybe_auto_send_whatsapp_invoice(booking, invoice) -> WhatsAppMessageLog | None:
    biz = BusinessSettings.get_solo()
    notif_cfg = biz.notification_settings or {}
    if not notif_cfg.get("auto_send_whatsapp_invoice", False):
        return None
    return send_whatsapp_invoice(booking=booking, invoice=invoice)
