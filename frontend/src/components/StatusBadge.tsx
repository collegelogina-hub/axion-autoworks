import React from "react";
import type { BookingStatus, PaymentStatus } from "../types";

const STATUS_STYLES: Record<BookingStatus, string> = {
  PENDING: "border-amber-500/35 bg-amber-500/15 text-amber-300",
  ACCEPTED: "border-sky-500/35 bg-sky-500/15 text-sky-300",
  RESCHEDULED: "border-indigo-500/35 bg-indigo-500/15 text-indigo-300",
  ARRIVED: "border-cyan-500/35 bg-cyan-500/15 text-cyan-300",
  IN_PROGRESS: "border-[#EF233C]/45 bg-[#EF233C]/15 text-[#FF6B7D]",
  COMPLETED: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  REJECTED: "border-rose-500/40 bg-rose-500/20 text-rose-300",
  CANCELLED: "border-white/15 bg-white/5 text-[#9CA3AF]",
};

const PAY_STYLES: Record<PaymentStatus, string> = {
  PENDING: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  PARTIAL: "border-sky-500/35 bg-sky-500/15 text-sky-300",
  PAID: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  REFUNDED: "border-white/15 bg-white/5 text-[#9CA3AF]",
};

export const StatusBadge: React.FC<{ status: BookingStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
      STATUS_STYLES[status] || "border-white/15 bg-white/5 text-[#9CA3AF]"
    }`}
  >
    {status.replace("_", " ")}
  </span>
);

export const PaymentBadge: React.FC<{ status: PaymentStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
      PAY_STYLES[status] || "border-white/15 bg-white/5 text-[#9CA3AF]"
    }`}
  >
    Pay: {status}
  </span>
);
