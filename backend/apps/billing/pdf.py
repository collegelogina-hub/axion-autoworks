from io import BytesIO
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from apps.operations.models import BusinessSettings


def generate_invoice_pdf_bytes(invoice) -> bytes:
    """Renders a branded garage PDF invoice from historical Invoice & Booking snapshots."""
    buf = BytesIO()
    biz = BusinessSettings.get_solo()
    booking = invoice.booking
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4
    currency = "INR " if biz.currency_symbol == "₹" else f"{biz.currency_code} "

    # Header Banner (Black-Red-White Corporate Theme)
    c.setFillColor(colors.HexColor("#090A0D"))
    c.rect(0, height - 38 * mm, width, 38 * mm, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#EF233C"))
    c.rect(0, height - 39.2 * mm, width, 1.2 * mm, fill=1, stroke=0)

    c.setFillColor(colors.HexColor("#EF233C"))
    c.setFont("Helvetica-Bold", 18)
    c.drawString(18 * mm, height - 15 * mm, biz.garage_name.upper())

    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.setFont("Helvetica", 9)
    c.drawString(18 * mm, height - 21.5 * mm, biz.tagline[:80])
    c.drawString(18 * mm, height - 27.5 * mm, f"{biz.phone}  |  {biz.email}")
    c.setFillColor(colors.HexColor("#94A3B8"))
    c.setFont("Helvetica", 8)
    c.drawString(18 * mm, height - 33 * mm, biz.address[:85])

    c.setFillColor(colors.HexColor("#EF233C"))
    c.setFont("Helvetica-Bold", 15)
    c.drawRightString(width - 18 * mm, height - 15 * mm, "TAX INVOICE")
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9)
    c.drawRightString(width - 18 * mm, height - 21.5 * mm, f"No: {invoice.invoice_number}")
    c.setFont("Helvetica", 8.5)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawRightString(
        width - 18 * mm,
        height - 27.5 * mm,
        f"Date: {invoice.issued_at.strftime('%Y-%m-%d %H:%M')}",
    )
    c.drawRightString(
        width - 18 * mm,
        height - 33 * mm,
        f"Pay Status: {booking.payment_status} ({booking.payment_method})",
    )

    y = height - 48 * mm
    cust = invoice.customer_snapshot or {}
    veh = invoice.vehicle_snapshot or {}

    # Customer & Vehicle Info
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(18 * mm, y, "BILLED TO")
    c.drawString(110 * mm, y, "VEHICLE & APPOINTMENT")

    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawString(18 * mm, y - 5.5 * mm, cust.get("name") or booking.guest_name)
    c.drawString(18 * mm, y - 10.5 * mm, f"Phone: {cust.get('phone') or booking.guest_phone}")
    if cust.get("email") or booking.guest_email:
        c.drawString(18 * mm, y - 15.5 * mm, f"Email: {cust.get('email') or booking.guest_email}")

    veh_label = f"{veh.get('brand', '')} {veh.get('model', '')} ({veh.get('vehicle_type', '')})".strip()
    c.drawString(110 * mm, y - 5.5 * mm, f"Vehicle: {veh_label}")
    c.drawString(
        110 * mm,
        y - 10.5 * mm,
        f"Reg: {veh.get('registration_number') or 'N/A'}  |  Ref: {booking.booking_reference}",
    )
    c.drawString(
        110 * mm,
        y - 15.5 * mm,
        f"Slot: {booking.scheduled_date} {booking.start_time.strftime('%H:%M')}  |  Status: {booking.payment_status}",
    )

    y -= 28 * mm

    # Table Header
    c.setFillColor(colors.HexColor("#090A0D"))
    c.rect(18 * mm, y - 2 * mm, width - 36 * mm, 8 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(21 * mm, y + 0.5 * mm, "SERVICE DESCRIPTION")
    c.drawRightString(145 * mm, y + 0.5 * mm, "BASE PRICE")
    c.drawRightString(width - 21 * mm, y + 0.5 * mm, "LINE TOTAL")

    y -= 8 * mm
    c.setFont("Helvetica", 9)
    for item in invoice.line_items_snapshot or []:
        c.setFillColor(colors.HexColor("#0F172A"))
        c.drawString(21 * mm, y, str(item.get("service_name", "Service"))[:55])
        c.drawRightString(145 * mm, y, f"{currency}{item.get('unit_price', '0.00')}")
        c.drawRightString(width - 21 * mm, y, f"{currency}{item.get('line_total', '0.00')}")
        y -= 5.5 * mm

        addons = item.get("addons") or []
        if addons:
            c.setFillColor(colors.HexColor("#64748B"))
            c.setFont("Helvetica-Oblique", 8)
            addon_names = ", ".join(f"+ {a.get('name')} ({currency}{a.get('price')})" for a in addons)
            c.drawString(24 * mm, y, addon_names[:85])
            y -= 5 * mm
            c.setFont("Helvetica", 9)

        c.setStrokeColor(colors.HexColor("#E2E8F0"))
        c.line(18 * mm, y + 1 * mm, width - 18 * mm, y + 1 * mm)
        y -= 3 * mm

    # Totals Breakdown
    y -= 4 * mm
    rows = [
        ("Services Subtotal", f"{currency}{invoice.subtotal}"),
    ]
    if float(invoice.offer_discount or 0) > 0:
        rows.append(("Promotional Offer Discount", f"- {currency}{invoice.offer_discount}"))
    if float(invoice.credits_discount_amount or 0) > 0:
        rows.append(
            (
                f"Loyalty Credits Redeemed ({invoice.credits_redeemed} pts)",
                f"- {currency}{invoice.credits_discount_amount}",
            )
        )
    rows.extend(
        [
            (f"Taxes ({invoice.tax_rate}%)", f"{currency}{invoice.tax_amount}"),
            ("Final Payable Amount", f"{currency}{invoice.total_amount}"),
            ("Amount Paid", f"{currency}{invoice.amount_paid}"),
            ("Outstanding Balance", f"{currency}{invoice.balance_due}"),
            ("New Loyalty Credits Earned", f"{invoice.credits_earned} pts"),
        ]
    )

    for label, val in rows:
        is_total = label == "Final Payable Amount"
        c.setFont("Helvetica-Bold" if is_total else "Helvetica", 10 if is_total else 9)
        c.setFillColor(colors.HexColor("#0F172A") if is_total else colors.HexColor("#334155"))
        c.drawString(105 * mm, y, label)
        c.drawRightString(width - 21 * mm, y, val)
        y -= 6 * mm

    # Footer
    c.setStrokeColor(colors.HexColor("#EF233C"))
    c.setLineWidth(1.2)
    c.line(18 * mm, 24 * mm, width - 18 * mm, 24 * mm)
    c.setFont("Helvetica", 8)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(18 * mm, 18 * mm, f"{biz.garage_name} — {biz.address[:90]}")
    c.drawString(18 * mm, 13 * mm, "Thank you for trusting us with your vehicle.")

    c.showPage()
    c.save()
    return buf.getvalue()
