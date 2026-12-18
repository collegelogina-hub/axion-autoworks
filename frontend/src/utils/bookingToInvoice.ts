import type { Booking, Invoice, PublicBusinessSettings } from "../types";

export function bookingToInvoice(
  booking: Booking,
  settings: PublicBusinessSettings | null
): Invoice & {
  scheduled_date?: string;
  start_time?: string;
  assigned_bay_name?: string;
  booking_status?: string;
} {
  const totalAmt = Number(booking.total_amount || 0);
  const paidAmt = booking.payment_status === "PAID" ? totalAmt : 0;
  const balanceDue = Math.max(0, totalAmt - paidAmt);

  return {
    id: String(booking.id),
    invoice_number: `INV-${booking.booking_reference}`,
    booking_reference: booking.booking_reference,
    customer_name: booking.guest_name || "Valued Customer",
    customer_phone: booking.guest_phone || "",
    customer_snapshot: {
      name: booking.guest_name || "Valued Customer",
      phone: booking.guest_phone || "",
      email: booking.guest_email || "",
    },
    vehicle_snapshot: booking.vehicle_snapshot as unknown as Record<string, string>,
    scheduled_date: booking.scheduled_date,
    start_time: booking.start_time,
    assigned_bay_name: booking.assigned_bay_name || "Standard Bay",
    booking_status: booking.status,
    payment_status: booking.payment_status,
    payment_method: booking.payment_method,
    line_items_snapshot: [
      ...(booking.items || []).map((it) => ({
        service_name: it.service_name_snapshot,
        unit_price: it.base_price_snapshot || it.unit_price_snapshot || it.line_total,
        duration_minutes: it.duration_snapshot || it.duration_minutes_snapshot || 30,
        addons: (it.addons_snapshot || it.selected_addons_snapshot || []).map((a) => ({
          name: String(a.name || ""),
          price: String(a.price || "0"),
        })),
        line_total: it.line_total,
      })),
      ...(Number(booking.pickup_fee || 0) > 0
        ? [
            {
              service_name: "Pickup & Drop Service",
              unit_price: String(booking.pickup_fee),
              duration_minutes: 0,
              addons: [],
              line_total: String(booking.pickup_fee),
            },
          ]
        : []),
    ],
    subtotal: booking.subtotal_amount || booking.subtotal || "0.00",
    offer_discount: booking.offer_discount_amount || booking.discount_amount || "0.00",
    credits_redeemed: booking.credits_redeemed || "0.00",
    credits_discount_amount: booking.credits_discount_amount || "0.00",
    tax_rate: String(settings?.tax_percentage || "18"),
    tax_amount: booking.tax_amount || "0.00",
    total_amount: booking.total_amount || "0.00",
    amount_paid: paidAmt.toFixed(2),
    balance_due: balanceDue.toFixed(2),
    credits_earned: String(booking.credits_earned || "0"),
    is_finalized: booking.status === "COMPLETED",
    finalized_at:
      booking.status === "COMPLETED"
        ? booking.updated_at || booking.created_at || new Date().toISOString()
        : null,
    issued_at: booking.created_at || new Date().toISOString(),
  };
}
