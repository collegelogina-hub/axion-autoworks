import React, { useMemo } from "react";
import { Download, Printer, ShieldCheck, X } from "lucide-react";
import { downloadInvoicePdf } from "../api/client";
import { AxionLogo } from "./AxionLogo";
import { VehicleIcon } from "./VehicleIcon";
import { generateQrMatrix } from "../utils/qr";
import type { Invoice, PublicBusinessSettings } from "../types";

interface Props {
  invoice: Invoice & {
    scheduled_date?: string;
    start_time?: string;
    assigned_bay_name?: string;
    booking_status?: string;
  };
  settings: PublicBusinessSettings | null;
  currency: string;
  onClose: () => void;
}

export const CorporateInvoiceModal: React.FC<Props> = ({
  invoice,
  settings,
  currency,
  onClose,
}) => {
  const [pdfError, setPdfError] = React.useState("");
  const veh = invoice.vehicle_snapshot || {};
  const vehType = String(veh.vehicle_type || veh.vehicle_type_name || "car").toLowerCase();
  const isTwoWheeler =
    vehType.includes("bike") || vehType.includes("scooter") || vehType.includes("moto");
  const vehicleImg = isTwoWheeler ? "/images/service-bike.jpg" : "/images/hero-studio-car.jpg";

  const qrMatrix = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://axion-autoworks.vercel.app";
    return generateQrMatrix(`${origin}/track?ref=${invoice.booking_reference}`);
  }, [invoice.booking_reference]);

  const payStatus = String(invoice.payment_status || "PENDING").toUpperCase();
  const payBadgeClass =
    payStatus === "PAID"
      ? "bg-emerald-500 text-[#090A0D]"
      : payStatus === "PARTIAL"
      ? "bg-sky-400 text-[#090A0D]"
      : "bg-amber-400 text-[#090A0D]";

  const custName = invoice.customer_snapshot?.name || invoice.customer_name || "Valued Customer";
  const custPhone = invoice.customer_snapshot?.phone || invoice.customer_phone || "N/A";
  const custEmail = invoice.customer_snapshot?.email || "";

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-xs sm:p-6 print:static print:bg-white print:p-0"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] overflow-hidden rounded-2xl border border-white/15 bg-white text-[#090A0D] shadow-2xl print:max-w-none print:rounded-none print:border-0 print:shadow-none"
      >
        {/* Top Action Bar (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#111318] px-5 py-3 text-white print:hidden">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
            Corporate Tax Invoice Preview &bull; A4 Print-Ready
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPdfError("");
                downloadInvoicePdf(invoice.booking_reference).catch((err) =>
                  setPdfError(err instanceof Error ? err.message : "Could not download PDF invoice.")
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF233C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D91B33]"
            >
              <Download className="h-3.5 w-3.5" /> Download A4 PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="border-b border-rose-300 bg-rose-50 px-6 py-2.5 text-xs font-semibold text-rose-700 print:hidden">
            {pdfError}
          </div>
        )}

        {/* Branded Black-Red-White Header */}
        <div className="border-b-4 border-[#EF233C] bg-[#090A0D] px-6 py-6 text-white sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <AxionLogo
                variant="dark"
                size="md"
                brandName={settings?.garage_name || "Axion Autoworks"}
              />
              <p className="mt-2.5 text-xs text-[#CBD5E1]">
                {settings?.phone || "+91 80 4123 9900"} &bull;{" "}
                {settings?.email || "concierge@axionautoworks.local"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                {settings?.address || "42 Motorsport Boulevard, Indiranagar, Bengaluru 560038"}
              </p>
              {settings?.gstin && (
                <p className="mt-0.5 font-mono-num text-[11px] font-semibold text-[#CBD5E1]">
                  GSTIN: {settings.gstin}
                </p>
              )}
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#EF233C]">
                Tax Invoice
              </p>
              <h2 className="mt-0.5 font-mono-num text-xl font-bold text-white">
                {invoice.invoice_number}
              </h2>
              <p className="font-mono-num text-xs text-[#CBD5E1]">
                Booking Ref: {invoice.booking_reference}
              </p>
              <p className="mt-0.5 font-mono-num text-[11px] text-[#94A3B8]">
                Issued: {new Date(invoice.issued_at).toLocaleString()}
              </p>
              <span
                className={`mt-2 inline-block rounded px-2.5 py-0.5 font-mono-num text-[11px] font-bold uppercase tracking-wider ${payBadgeClass}`}
              >
                PAY: {payStatus}
              </span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-6 p-6 sm:p-8">
          {/* Customer & Vehicle Grid */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="border-l-2 border-[#EF233C] pl-2 text-[11px] font-bold uppercase tracking-wider text-[#EF233C]">
                Billed To
              </p>
              <p className="mt-2 text-base font-bold text-[#090A0D]">{custName}</p>
              <p className="mt-1 font-mono-num text-xs text-slate-700">Phone: {custPhone}</p>
              {custEmail && <p className="text-xs text-slate-700">Email: {custEmail}</p>}
              <p className="mt-2 text-xs font-semibold text-[#090A0D]">
                Payment Mode:{" "}
                <span className="font-mono-num uppercase">
                  {String(invoice.payment_method || "PAY_AT_GARAGE").replaceAll("_", " ")}
                </span>
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="min-w-0">
                <p className="border-l-2 border-[#EF233C] pl-2 text-[11px] font-bold uppercase tracking-wider text-[#EF233C]">
                  Vehicle &amp; Service Bay
                </p>
                <div className="mt-2 flex items-center gap-1.5">
                  <VehicleIcon type={vehType} className="h-4 w-4 shrink-0 text-[#EF233C]" />
                  <p className="truncate text-sm font-bold text-[#090A0D]">
                    {veh.brand || "Vehicle"} {veh.model || ""}
                  </p>
                </div>
                <p className="font-mono-num text-xs font-semibold text-[#EF233C]">
                  Reg: {veh.registration_number || "N/A"} &bull;{" "}
                  {(veh.vehicle_type_name || veh.vehicle_type || "Car").toUpperCase()}
                </p>
                {invoice.scheduled_date && (
                  <p className="mt-1 font-mono-num text-xs text-slate-600">
                    Slot: {invoice.scheduled_date} {String(invoice.start_time || "").slice(0, 5)}
                  </p>
                )}
                {invoice.assigned_bay_name && (
                  <p className="text-xs text-slate-600">Bay: {invoice.assigned_bay_name}</p>
                )}
              </div>
              <img
                src={vehicleImg}
                alt={isTwoWheeler ? "Two-Wheeler" : "Car"}
                className="h-16 w-24 shrink-0 rounded-lg border border-slate-200 object-cover"
              />
            </div>
          </div>

          {/* Service Breakdown Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090A0D] text-white">
                <tr>
                  <th className="px-4 py-2.5 font-semibold uppercase tracking-wider">#</th>
                  <th className="px-4 py-2.5 font-semibold uppercase tracking-wider">
                    Service Description &amp; Add-ons
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold uppercase tracking-wider">
                    Duration
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold uppercase tracking-wider">
                    Base
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold uppercase tracking-wider">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.line_items_snapshot.map((line, idx) => (
                  <tr key={idx} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                    <td className="px-4 py-3 font-mono-num text-slate-500">
                      {String(idx + 1).padStart(2, "0")}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#090A0D]">{line.service_name}</p>
                      {line.addons && line.addons.length > 0 && (
                        <p className="mt-0.5 text-[11px] italic text-slate-500">
                          {line.addons
                            .map((a) => `+ ${a.name} (${currency}${Number(a.price).toLocaleString()})`)
                            .join(", ")}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-600">
                      {line.duration_minutes || 30} min
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-600">
                      {currency}
                      {Number(line.unit_price || line.line_total).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-[#090A0D]">
                      {currency}
                      {Number(line.line_total).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* QR Code & Financial Summary */}
          <div className="grid gap-6 sm:grid-cols-12">
            <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-5">
              <svg
                viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                className="h-24 w-24 shrink-0 rounded border border-slate-200 bg-white p-1.5"
                aria-label="Invoice verification QR code"
              >
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#090A0D" />
                    ) : null
                  )
                )}
              </svg>
              <div className="min-w-0 text-xs">
                <p className="flex items-center gap-1 font-bold uppercase tracking-wider text-[#EF233C]">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verify Online
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  Scan QR code to track live workshop status &amp; verify invoice authenticity.
                </p>
                <p className="mt-1.5 truncate font-mono-num text-[11px] font-bold text-[#090A0D]">
                  {invoice.booking_reference}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs sm:col-span-7">
              <div className="flex justify-between text-slate-600">
                <span>Services Subtotal</span>
                <span className="font-mono-num font-medium text-[#090A0D]">
                  {currency}
                  {Number(invoice.subtotal).toLocaleString()}
                </span>
              </div>
              {Number(invoice.offer_discount || 0) > 0 && (
                <div className="flex justify-between font-semibold text-emerald-700">
                  <span>Promotional Offer Discount</span>
                  <span className="font-mono-num">
                    -{currency}
                    {Number(invoice.offer_discount).toLocaleString()}
                  </span>
                </div>
              )}
              {Number(invoice.credits_discount_amount || 0) > 0 && (
                <div className="flex justify-between font-semibold text-[#EF233C]">
                  <span>Wallet / Loyalty Credits ({invoice.credits_redeemed} pts)</span>
                  <span className="font-mono-num">
                    -{currency}
                    {Number(invoice.credits_discount_amount).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>GST / Tax ({invoice.tax_rate}%)</span>
                <span className="font-mono-num font-medium text-[#090A0D]">
                  {currency}
                  {Number(invoice.tax_amount).toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-lg border-l-4 border-[#EF233C] bg-[#090A0D] px-4 py-2.5 text-white">
                <span className="text-xs font-bold uppercase tracking-wider">
                  Grand Total (Incl. Tax)
                </span>
                <span className="font-mono-num text-base font-bold">
                  {currency}
                  {Number(invoice.total_amount).toLocaleString()}
                </span>
              </div>

              <div className="flex justify-between pt-1 font-semibold text-emerald-700">
                <span>Amount Paid</span>
                <span className="font-mono-num">
                  {currency}
                  {Number(invoice.amount_paid || 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-slate-700">
                <span>Balance Due</span>
                <span className="font-mono-num">
                  {currency}
                  {Number(invoice.balance_due || 0).toLocaleString()}
                </span>
              </div>
              {Number(invoice.credits_earned || 0) > 0 && (
                <div className="flex justify-between font-semibold text-emerald-700">
                  <span>Loyalty Credits Earned</span>
                  <span className="font-mono-num">+{invoice.credits_earned} pts</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Premium Branded Footer */}
        <div className="border-t-2 border-[#EF233C] bg-slate-50 px-6 py-4 text-[11px] text-slate-600 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#090A0D]">
              {settings?.garage_name || "Axion Autoworks"} &bull;{" "}
              {settings?.address || "42 Motorsport Boulevard, Indiranagar, Bengaluru 560038"}
            </p>
            <p className="italic">
              Authorized Digital Tax Invoice &bull; Thank you for trusting us with your machine.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
