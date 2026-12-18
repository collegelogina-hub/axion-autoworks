import React from "react";
import { Link } from "react-router-dom";
import { FileCheck2, Lock, RefreshCw } from "lucide-react";
import { useSettings } from "../../context/SettingsContext";

export type LegalDocType = "privacy" | "terms" | "refund";

interface Props {
  type: LegalDocType;
}

export const LegalPage: React.FC<Props> = ({ type }) => {
  const { settings } = useSettings();
  const garageName = settings?.garage_name || "Axion Autoworks";
  const address =
    settings?.address || "Plot 42, Motorcraft Tech Park, Indiranagar, Bengaluru 560038";
  const phone = settings?.phone || "+91 98450 24680";
  const email = settings?.email || "concierge@axionautoworks.local";
  const gstin = settings?.gstin || "";
  const freeCancelHours = settings?.booking_rules?.free_cancellation_hours ?? 4;

  const meta = {
    privacy: {
      eyebrow: "Privacy & Data Protection",
      title: "Privacy Policy",
      icon: Lock,
    },
    terms: {
      eyebrow: "Service Agreement",
      title: "Terms & Conditions",
      icon: FileCheck2,
    },
    refund: {
      eyebrow: "Scheduling & Billing",
      title: "Cancellation & Refund Policy",
      icon: RefreshCw,
    },
  }[type];

  const Icon = meta.icon;

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      <section className="border-b border-white/10 bg-[#101214]">
        <div className="mx-auto max-w-[1000px] px-4 py-12 sm:px-6 lg:px-10">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#EF233C]">
            <Icon className="h-3.5 w-3.5" />
            <span>{meta.eyebrow}</span>
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {meta.title}
          </h1>
          <p className="mt-2 text-xs text-[#94A3B8]">
            Effective for all workshop bookings and digital services operated by{" "}
            <span className="font-semibold text-[#F8FAFC]">{garageName}</span>
            {gstin ? ` (GSTIN: ${gstin})` : ""}.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-[1000px] px-4 py-10 sm:px-6 lg:px-10">
        <div className="editorial-card space-y-6 p-6 text-sm leading-relaxed text-[#CBD5E1] sm:p-8">
          {type === "privacy" && (
            <>
              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  1. Information We Collect
                </h2>
                <p>
                  When you book a service, request a callback, or create a customer profile with{" "}
                  {garageName}, we collect your name, phone number, email address, pickup/drop
                  address (if requested), and vehicle details (make, model, registration number, and
                  service history).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  2. How We Use Your Data
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>To schedule bay capacity, assign technicians, and complete vehicle care.</li>
                  <li>To send booking confirmations, live status updates, and GST tax invoices.</li>
                  <li>To track periodic maintenance reminders and loyalty credit balances.</li>
                  <li>To respond to support or callback requests initiated by you.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  3. Data Security &amp; Retention
                </h2>
                <p>
                  Account passwords are stored using salted cryptographic hashing. We never sell or
                  rent customer contact or vehicle data to third parties. Booking and invoice records
                  are retained for statutory billing and warranty verification.
                </p>
              </section>
            </>
          )}

          {type === "terms" && (
            <>
              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  1. Workshop Appointments &amp; Estimates
                </h2>
                <p>
                  Online bookings reserve a dedicated service bay and technician slot. Catalogue prices
                  cover standard labour/consumables as listed; any additional parts or mechanical
                  repairs identified during physical inspection are quoted and approved by you before
                  execution.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  2. Vehicle Drop-Off, Valuables &amp; Road Tests
                </h2>
                <p>
                  Customers are requested to remove personal valuables before vehicle handover. By
                  authorizing a mechanical or diagnostic job, you permit certified {garageName}{" "}
                  technicians to perform necessary road/bay tests for quality verification.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  3. Billing, Taxes &amp; Loyalty Credits
                </h2>
                <p>
                  Applicable GST is itemized on every digital and PDF invoice. Loyalty credits earned
                  from completed visits may be redeemed on eligible future bookings according to active
                  studio rules and cannot be encashed.
                </p>
              </section>
            </>
          )}

          {type === "refund" && (
            <>
              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  1. Free Cancellation &amp; Rescheduling Window
                </h2>
                <p>
                  {settings?.cancellation_policy ||
                    `Free cancellation or rescheduling is available up to ${freeCancelHours} hours before your scheduled slot.`}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  2. Loyalty Credits &amp; Offer Restoral
                </h2>
                <p>
                  If a pending or confirmed booking is cancelled or declined by the workshop before
                  bay work begins, any loyalty credits redeemed during checkout are automatically
                  refunded to your {garageName} wallet.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  3. Pre-Paid Deposits &amp; Dispute Resolution
                </h2>
                <p>
                  For any pre-paid online deposit cancelled within the eligible window, refunds are
                  processed back to the original payment source within 5&ndash;7 business days.
                  Special-order non-stock parts procured on customer confirmation are non-refundable
                  once dispatched.
                </p>
              </section>
            </>
          )}

          <div className="border-t border-white/10 pt-5 text-xs text-[#94A3B8]">
            <p className="font-semibold text-[#F8FAFC]">Workshop Contact</p>
            <p className="mt-1">
              {garageName} &bull; {address}
            </p>
            <p className="mt-0.5 font-mono-num">
              Phone: {phone} &bull; Email: {email}
              {gstin ? ` • GSTIN: ${gstin}` : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs">
              <Link to="/privacy-policy" className="text-[#CBD5E1] hover:text-[#EF233C]">
                Privacy Policy
              </Link>
              <Link to="/terms" className="text-[#CBD5E1] hover:text-[#EF233C]">
                Terms &amp; Conditions
              </Link>
              <Link to="/refund-policy" className="text-[#CBD5E1] hover:text-[#EF233C]">
                Cancellation &amp; Refund Policy
              </Link>
              <Link to="/book" className="text-[#EF233C] hover:underline">
                Book an Appointment &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
