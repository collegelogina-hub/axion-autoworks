import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, Bell, Clock, Copy, Download, FileText, Maximize2, PhoneCall, QrCode, Search, ShieldCheck, X } from "lucide-react";
import { apiRequest, buildWsUrl, downloadInvoicePdf } from "../../api/client";
import { BeforeAfterSlider } from "../../components/BeforeAfterSlider";
import { CorporateInvoiceModal } from "../../components/CorporateInvoiceModal";
import { LiveRadarDot } from "../../components/FramerUI";
import { PaymentBadge, StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { bookingToInvoice } from "../../utils/bookingToInvoice";
import {
  enableMobilePushAlerts,
  isIosBrowserWithoutPush,
  isPushSupported,
  playForegroundAlertChime,
} from "../../utils/pushNotifications";
import type { Booking } from "../../types";

const TIMELINE_STAGES = [
  { key: "PENDING", label: "Booking Confirmed" },
  { key: "ACCEPTED", label: "Vehicle Received" },
  { key: "ARRIVED", label: "Inspection" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "READY", label: "Ready for Pickup" },
  { key: "COMPLETED", label: "Completed" },
];
const PROGRESS_CHAIN = ["PENDING", "ACCEPTED", "ARRIVED", "IN_PROGRESS", "COMPLETED"];

export const TrackBookingPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { settings } = useSettings();
  const [refCode, setRefCode] = useState(searchParams.get("ref") || "");
  const [contact, setContact] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [wsLive, setWsLive] = useState(false);
  const [showInvoicePreview, setShowInvoicePreview] = useState(false);
  const [supportMsg, setSupportMsg] = useState("");
  const [supportSent, setSupportSent] = useState("");
  const [showPayQr, setShowPayQr] = useState(false);
  const [trackQrData, setTrackQrData] = useState<{
    upi_id: string;
    amount: string;
    upi_uri: string;
    qr_svg_data_url: string;
  } | null>(null);
  const [trackUtr, setTrackUtr] = useState("");
  const [utrMsg, setUtrMsg] = useState("");
  const [utrErr, setUtrErr] = useState("");
  const [utrBusy, setUtrBusy] = useState(false);
  const [extraBusyId, setExtraBusyId] = useState<number | null>(null);
  const [extraFeedback, setExtraFeedback] = useState("");
  const [extraNotes, setExtraNotes] = useState<Record<number, string>>({});
  const [pushMsg, setPushMsg] = useState("");
  const [pushBusy, setPushBusy] = useState(false);
  const [gReviewName, setGReviewName] = useState("");
  const [gReviewShot, setGReviewShot] = useState("");
  const [gReviewBusy, setGReviewBusy] = useState(false);
  const [gReviewMsg, setGReviewMsg] = useState("");
  const [gReviewClicked, setGReviewClicked] = useState(false);
  const [photoLightbox, setPhotoLightbox] = useState<"before" | "after" | null>(null);
  const [showActivityLog, setShowActivityLog] = useState(false);
  const [copiedTrackUpi, setCopiedTrackUpi] = useState(false);
  const [qrVerified, setQrVerified] = useState<{
    verified: boolean;
    invoice_number: string;
    booking_reference: string;
    status: string;
    payment_status: string;
    total_amount: string;
    garage_name: string;
  } | null>(null);
  const autoTrackedRef = useRef(false);

  const currency = settings?.currency_symbol || "₹";
  const reviewBonus = Math.max(10, Number(settings?.google_review_bonus_credits || 50));

  const applyBookingUpdate = useCallback((next: Booking) => {
    setBooking((prev) => {
      if (!prev) return next;
      if (prev.booking_reference !== next.booking_reference) return next;
      const terminal = ["COMPLETED", "CANCELLED", "REJECTED"];
      if (terminal.includes(prev.status) && !terminal.includes(next.status)) {
        return prev;
      }
      if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
      if (
        prev.status !== next.status ||
        prev.pickup_dispatch?.stage !== next.pickup_dispatch?.stage
      ) {
        playForegroundAlertChime();
      }
      return next;
    });
  }, []);

  const fetchStatus = useCallback(async (ref: string, verifyContact: string) => {
    const data = await apiRequest<Booking>("/bookings/track/", {
      method: "POST",
      body: JSON.stringify({
        booking_reference: ref.trim().replace(/^#/, "").toUpperCase(),
        verification_contact: verifyContact.trim(),
      }),
    });
    applyBookingUpdate(data);
    return data;
  }, [applyBookingUpdate]);

  useEffect(() => {
    const urlRef = searchParams.get("ref") || "";
    if (urlRef && !booking) {
      const cleanRef = urlRef.trim().replace(/^#/, "").toUpperCase();
      apiRequest<{
        verified: boolean;
        invoice_number: string;
        booking_reference: string;
        status: string;
        payment_status: string;
        total_amount: string;
        garage_name: string;
      }>(`/invoices/verify/${encodeURIComponent(cleanRef)}/`, { skipAuth: true })
        .then(setQrVerified)
        .catch(() => setQrVerified(null));
    }
    const autoContact = user?.phone || user?.email || "";
    if (!autoTrackedRef.current && urlRef && autoContact && !contact) {
      autoTrackedRef.current = true;
      setRefCode(urlRef);
      setContact(autoContact);
      setLoading(true);
      fetchStatus(urlRef, autoContact)
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [searchParams, user, contact, booking, fetchStatus]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await fetchStatus(refCode, contact);
    } catch (err) {
      setBooking(null);
      setError(err instanceof Error ? err.message : "Unable to verify booking.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!booking || !contact) return;
    if (
      ["COMPLETED", "CANCELLED", "REJECTED"].includes(booking.status) &&
      booking.google_review_claim?.status !== "PENDING"
    ) {
      setWsLive(false);
      return;
    }

    let ws: WebSocket | null = null;
    let pollTimer: number | null = null;
    const isLocalWs =
      typeof window !== "undefined" &&
      (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");
    const canUseWs = Boolean(import.meta.env.VITE_WS_BASE) || isLocalWs;

    if (canUseWs) {
      try {
        const wsUrl = buildWsUrl(
          `/ws/customer/bookings/${booking.booking_reference}/?contact=${encodeURIComponent(contact)}`
        );
        ws = new WebSocket(wsUrl);
        ws.onopen = () => setWsLive(true);
        ws.onclose = () => setWsLive(false);
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.booking) {
              applyBookingUpdate(msg.booking);
            }
          } catch {
            // ignore malformed WS frames
          }
        };
      } catch {
        setWsLive(false);
      }
    }

    pollTimer = window.setInterval(() => {
      fetchStatus(booking.booking_reference, contact).catch(() => {});
    }, 8000);

    return () => {
      if (ws) ws.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [booking?.booking_reference, booking?.status, contact, fetchStatus, applyBookingUpdate]);

  useEffect(() => {
    if (
      searchParams.get("pay") === "1" &&
      booking &&
      booking.payment_status !== "PAID" &&
      !["CANCELLED", "REJECTED"].includes(booking.status) &&
      !showPayQr
    ) {
      const totalNum = Number(booking.total_amount || 0);
      const depPct = Number(settings?.deposit_percentage || 25) / 100;
      const remainingAmt =
        booking.payment_status === "PARTIAL" && booking.payment_method === "DEPOSIT"
          ? Math.max(0, Number((totalNum * (1 - depPct)).toFixed(2)))
          : totalNum;
      setShowPayQr(true);
      if (remainingAmt > 0) {
        apiRequest<{
          upi_id: string;
          amount: string;
          upi_uri: string;
          qr_svg_data_url: string;
        }>(
          `/payments/upi-qr/?amount=${remainingAmt.toFixed(2)}&note=${encodeURIComponent(
            `Axion ${booking.booking_reference}`
          )}`,
          { skipAuth: true }
        )
          .then((d) => setTrackQrData(d))
          .catch(() => {});
      }
    }
  }, [searchParams, booking, settings?.deposit_percentage, showPayQr]);

  useEffect(() => {
    if (!photoLightbox || !booking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPhotoLightbox(null);
      } else if (e.key === "ArrowLeft" && booking.before_photo) {
        setPhotoLightbox("before");
      } else if (e.key === "ArrowRight" && booking.after_photo) {
        setPhotoLightbox("after");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [photoLightbox, booking]);

  const currentIdx = booking ? PROGRESS_CHAIN.indexOf(booking.status) : -1;

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      <div className="border-b border-[#24272B] bg-[#101214] text-[#F4F1EA]">
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#EF233C]">
            Live Workshop Status
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#F4F1EA] sm:text-4xl">
            Where Is Your Vehicle Right Now?
          </h1>
          <p className="mt-2 text-sm text-[#A3A7AC]">
            Enter your booking reference and the phone number or email you used to book.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-10">
        <form onSubmit={handleTrack} className="editorial-card grid gap-4 p-6 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-[#CBD5E1]">Booking Reference</label>
            <input
              type="text"
              required
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="AXN-20261202-XXXX"
              className="input-editorial font-mono-num mt-1.5 px-3.5 py-2.5 text-sm uppercase"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-[#CBD5E1]">
              Phone Number or Email
            </label>
            <input
              type="text"
              required
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Verification phone or email"
              className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-sm disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              {loading ? "..." : "Track"}
            </button>
          </div>
        </form>

        {!booking && !qrVerified && (
          <p className="mt-2.5 text-xs text-[#94A3B8]">
            Tip: Enter your <span className="font-mono-num text-[#CBD5E1]">AXN-YYYYMMDD-XXXX</span> reference from your confirmation screen or Customer Dashboard along with your registered phone or email.
          </p>
        )}

        {qrVerified && !booking && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong>Verified Digital Record:</strong> {qrVerified.invoice_number} ({qrVerified.garage_name}) &bull; Job: {qrVerified.status} &bull; Pay: {qrVerified.payment_status} ({currency}{Number(qrVerified.total_amount).toLocaleString()})
              </span>
            </div>
            <span className="text-[11px] text-[#94A3B8]">
              Enter phone or email above to view full details &amp; download PDF.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-lg border border-rose-500/35 bg-rose-500/15 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {booking && (
          <div className="mt-8 space-y-6">
            <div className="editorial-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-mono-num text-2xl font-bold text-[#F8FAFC]">
                      {booking.booking_reference}
                    </h2>
                    <StatusBadge status={booking.status} />
                    <PaymentBadge status={booking.payment_status} />
                  </div>
                  <p className="mt-1 text-sm text-[#94A3B8]">
                    {booking.vehicle_snapshot.brand} {booking.vehicle_snapshot.model} &bull;{" "}
                    <span className="font-mono-num">
                      {booking.scheduled_date} at {booking.start_time.slice(0, 5)}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#CBD5E1]">
                    <LiveRadarDot active={wsLive} />
                    <span>{wsLive ? "Live Workshop Feed" : "Auto-Checking Status"}</span>
                  </div>
                  {isPushSupported() ? (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={async () => {
                        setPushBusy(true);
                        try {
                          const res = await enableMobilePushAlerts({
                            bookingReference: booking.booking_reference,
                            phone: booking.guest_phone || contact,
                          });
                          setPushMsg(res.message);
                        } finally {
                          setPushBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                    >
                      <Bell className="h-3.5 w-3.5 text-sky-300" />
                      {pushBusy ? "Enabling..." : "Mobile Alerts"}
                    </button>
                  ) : isIosBrowserWithoutPush() ? (
                    <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-200">
                      iPhone: Share &rarr; Add to Home Screen for alerts
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowInvoicePreview(true)}
                    className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#EF233C]" />
                    Preview Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadInvoicePdf(booking.booking_reference, contact).catch((err) =>
                        setError(err instanceof Error ? err.message : "Could not download PDF invoice.")
                      )
                    }
                    className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5 text-[#EF233C]" />
                    Invoice PDF
                  </button>
                </div>
              </div>

              {pushMsg && (
                <div className="mt-3 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200">
                  {pushMsg}
                </div>
              )}

              {currentIdx >= 0 && (
                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {TIMELINE_STAGES.map((stage, idx) => {
                    const mappedIdx =
                      booking.status === "COMPLETED"
                        ? 5
                        : currentIdx >= 3
                        ? 3
                        : currentIdx;
                    const reached = idx <= mappedIdx;
                    return (
                      <div key={stage.key} className="text-center">
                        <div
                          className={`h-2 rounded-full transition-all duration-500 ${
                            reached
                              ? "bg-[#EF233C] shadow-[0_0_12px_rgba(239,35,60,0.65)]"
                              : "bg-white/10"
                          }`}
                        />
                        <p
                          className={`mt-2 text-[11px] font-semibold ${
                            reached ? "text-[#F8FAFC]" : "text-[#64748B]"
                          }`}
                        >
                          {stage.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {(booking.pickup_drop_preference === "PICKUP_AND_DROP" || booking.pickup_dispatch) && (
                <div className="mt-5 rounded-xl border border-sky-500/35 bg-sky-500/10 p-4 text-xs text-sky-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wider text-sky-300">
                      Pickup &amp; Drop Details
                    </span>
                    {booking.pickup_pin && (
                      <span className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 font-mono-num font-bold text-amber-200">
                        Handover PIN: {booking.pickup_pin}
                      </span>
                    )}
                  </div>
                  {booking.pickup_address && (
                    <p className="text-[#CBD5E1]">
                      <strong>Pickup Address:</strong> {booking.pickup_address}
                    </p>
                  )}
                  {booking.pickup_dispatch ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-sky-400/20">
                      <div>
                        Stage: <strong>{booking.pickup_dispatch.stage.replaceAll("_", " ")}</strong> &bull; Driver:{" "}
                        <strong>{booking.pickup_dispatch.driver_name}</strong>
                        {booking.pickup_dispatch.driver_phone ? ` (${booking.pickup_dispatch.driver_phone})` : ""}
                      </div>
                      {booking.pickup_dispatch.driver_phone && (
                        <a
                          href={`tel:${booking.pickup_dispatch.driver_phone}`}
                          className="rounded-md bg-sky-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-500"
                        >
                          Call Driver
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-sky-200/80">
                      Driver will be assigned shortly before your scheduled pickup slot.
                    </p>
                  )}
                </div>
              )}

              {booking.rejection_reason && (
                <div className="mt-5 rounded-lg border border-rose-500/35 bg-rose-500/15 p-4 text-sm text-rose-200">
                  <strong>Rejection Reason:</strong> {booking.rejection_reason}
                </div>
              )}

              {(booking.before_photo || booking.after_photo) && (
                <div className="mt-6 rounded-md border border-white/10 bg-[#12141A] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Technician Workshop Photos
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoLightbox(booking.after_photo ? "after" : "before")
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                    >
                      <Maximize2 className="h-3 w-3" /> Fullscreen Zoom
                    </button>
                  </div>
                  <div className="mt-3 grid gap-5 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                      {booking.before_photo && booking.after_photo ? (
                        <BeforeAfterSlider
                          beforeSrc={booking.before_photo}
                          afterSrc={booking.after_photo}
                          beforeLabel="Before Service"
                          afterLabel="After Service"
                        />
                      ) : booking.before_photo ? (
                        <img
                          src={booking.before_photo}
                          alt="Before service"
                          onClick={() => setPhotoLightbox("before")}
                          className="h-64 w-full cursor-pointer rounded-xl border border-white/10 object-cover"
                        />
                      ) : booking.after_photo ? (
                        <img
                          src={booking.after_photo}
                          alt="After service"
                          onClick={() => setPhotoLightbox("after")}
                          className="h-64 w-full cursor-pointer rounded-xl border border-white/10 object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="flex flex-col justify-between gap-3 lg:col-span-5">
                      <div className="grid grid-cols-2 gap-2.5">
                        {booking.before_photo && (
                          <button
                            type="button"
                            onClick={() => setPhotoLightbox("before")}
                            className="group overflow-hidden rounded-lg border border-white/10 bg-[#090A0D] text-left transition hover:border-slate-400"
                          >
                            <img
                              src={booking.before_photo}
                              alt="Before service thumbnail"
                              className="h-24 w-full object-cover transition group-hover:scale-105"
                            />
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#CBD5E1]">
                              Before (Zoom)
                            </div>
                          </button>
                        )}
                        {booking.after_photo && (
                          <button
                            type="button"
                            onClick={() => setPhotoLightbox("after")}
                            className="group overflow-hidden rounded-lg border border-white/10 bg-[#090A0D] text-left transition hover:border-emerald-400"
                          >
                            <img
                              src={booking.after_photo}
                              alt="After service thumbnail"
                              className="h-24 w-full object-cover transition group-hover:scale-105"
                            />
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                              After (Zoom)
                            </div>
                          </button>
                        )}
                      </div>
                      {booking.photo_note && (
                        <div className="rounded-lg border border-white/10 bg-[#090A0D]/70 p-3 text-xs">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                            Technician Note
                          </p>
                          <p className="mt-1 text-[#F8FAFC]">{booking.photo_note}</p>
                        </div>
                      )}
                      <div className="rounded-lg border border-white/10 bg-[#090A0D]/50 p-3 text-[11px] text-[#94A3B8] space-y-1">
                        <p className="font-semibold uppercase tracking-wider text-[#CBD5E1]">
                          Workshop Proof Summary
                        </p>
                        {booking.assigned_staff_name && (
                          <p>
                            Technician:{" "}
                            <strong className="text-white">{booking.assigned_staff_name}</strong>
                          </p>
                        )}
                        {booking.pickup_dispatch?.odometer_km && (
                          <p>
                            Odometer:{" "}
                            <strong className="font-mono-num text-white">
                              {booking.pickup_dispatch.odometer_km} km
                            </strong>
                            {booking.pickup_dispatch.fuel_level
                              ? ` • Fuel: ${booking.pickup_dispatch.fuel_level}`
                              : ""}
                          </p>
                        )}
                        {booking.photos_updated_at && (
                          <p>
                            Uploaded:{" "}
                            <strong className="text-white">
                              {new Date(booking.photos_updated_at).toLocaleString()}
                            </strong>
                          </p>
                        )}
                        <p className="text-[10px] text-[#6B7075]">
                          Tap any photo above or drag the slider to inspect service quality.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {booking.inspection_checklist && booking.inspection_checklist.length > 0 && (
                <div className="mt-6 rounded-md border border-white/10 bg-[#12141A] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Digital Job Card Inspection
                  </p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {booking.inspection_checklist.map((chk) => {
                      const badgeCls =
                        chk.status === "OK"
                          ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                          : chk.status === "ATTENTION"
                          ? "border-amber-500/35 bg-amber-500/15 text-amber-300"
                          : chk.status === "REPLACED"
                          ? "border-sky-500/35 bg-sky-500/15 text-sky-300"
                          : "border-white/15 bg-white/5 text-[#94A3B8]";
                      return (
                        <div
                          key={chk.item}
                          className="rounded-lg border border-white/10 bg-[#151820] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#F8FAFC]">{chk.item}</span>
                            <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                              {chk.status}
                            </span>
                          </div>
                          {chk.note && (
                            <p className="mt-1 text-[11px] text-[#94A3B8]">{chk.note}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                booking.pickup_dispatch?.stage === "OUT_FOR_PICKUP" &&
                ["PENDING", "ACCEPTED", "RESCHEDULED"].includes(booking.status) && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-amber-200">
                        Driver {booking.pickup_dispatch.driver_name || "from Axion"} is on the way for pickup
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        Keep your vehicle keys &amp; Pickup PIN ready.
                      </p>
                    </div>
                    {booking.pickup_dispatch.driver_phone && (
                      <a
                        href={`tel:${booking.pickup_dispatch.driver_phone}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-[#090A0D] hover:bg-amber-400"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Call Driver
                      </a>
                    )}
                  </div>
                )}

              {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                booking.pickup_pin &&
                ["PENDING", "ACCEPTED", "RESCHEDULED"].includes(booking.status) && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/35 bg-sky-500/10 px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-sky-200">Vehicle Pickup Handover PIN</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        Share this 6-digit PIN with our driver only when handing over your vehicle.
                      </p>
                      {booking.pickup_pin_locked_until && Date.parse(booking.pickup_pin_locked_until) > Date.now() && (
                        <p className="mt-1 text-[11px] font-semibold text-rose-300">
                          Alert: Verification temporarily locked after 5 wrong attempts. Regenerate PIN from your Customer Dashboard.
                        </p>
                      )}
                    </div>
                    <span className="rounded-lg border border-sky-400/50 bg-[#090A0D] px-3.5 py-1.5 font-mono-num text-base font-extrabold tracking-widest text-sky-300">
                      {booking.pickup_pin}
                    </span>
                  </div>
                )}

              {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                (booking.pickup_dispatch?.odometer_km || booking.pickup_dispatch?.fuel_level) && (
                  <div className="mt-4 flex flex-wrap gap-3 rounded-lg border border-white/10 bg-[#151820] px-4 py-2.5 text-xs text-[#CBD5E1]">
                    {booking.pickup_dispatch.odometer_km && (
                      <span>
                        Pickup Odometer:{" "}
                        <strong className="font-mono-num text-white">
                          {booking.pickup_dispatch.odometer_km} km
                        </strong>
                      </span>
                    )}
                    {booking.pickup_dispatch.fuel_level && (
                      <span>
                        Fuel Level: <strong className="text-white">{booking.pickup_dispatch.fuel_level}</strong>
                      </span>
                    )}
                  </div>
                )}

              {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                booking.status === "COMPLETED" &&
                booking.drop_pin &&
                booking.pickup_dispatch?.stage !== "DELIVERED" && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-emerald-200">Drop-Off Delivery PIN</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        Share this 6-digit PIN with our driver only when receiving your vehicle back.
                      </p>
                      {booking.drop_pin_locked_until && Date.parse(booking.drop_pin_locked_until) > Date.now() && (
                        <p className="mt-1 text-[11px] font-semibold text-rose-300">
                          Alert: Verification temporarily locked after 5 wrong attempts. Regenerate PIN from your Customer Dashboard.
                        </p>
                      )}
                    </div>
                    <span className="rounded-lg border border-emerald-400/50 bg-[#090A0D] px-3.5 py-1.5 font-mono-num text-base font-extrabold tracking-widest text-emerald-300">
                      {booking.drop_pin}
                    </span>
                  </div>
                )}

              {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                booking.pickup_dispatch?.stage === "DELIVERED" && (
                  <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-300">
                    Vehicle Safely Delivered ✓ (Drop-Off PIN Verified)
                  </div>
                )}

              {(booking.extra_item_requests || []).length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Extra Work / Parts Requests
                  </p>
                  {extraFeedback && (
                    <p className="text-xs font-semibold text-emerald-300">{extraFeedback}</p>
                  )}
                  {(booking.extra_item_requests || []).map((req) => (
                    <div
                      key={req.id}
                      className={`rounded-lg border px-4 py-3 text-xs ${
                        req.status === "PENDING"
                          ? "border-amber-500/40 bg-amber-500/10"
                          : "border-white/10 bg-[#151820]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#F8FAFC]">
                          {req.name} — {currency}
                          {Number(req.price).toLocaleString()}
                          {req.warranty_label ? ` (${req.warranty_label})` : ""}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            req.status === "APPROVED"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : req.status === "REJECTED"
                              ? "bg-rose-500/20 text-rose-300"
                              : req.status === "WITHDRAWN"
                              ? "bg-slate-500/20 text-slate-300"
                              : "bg-amber-500/20 text-amber-200"
                          }`}
                        >
                          {req.status === "PENDING" ? "APPROVAL NEEDED" : req.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#94A3B8]">Reason: {req.reason}</p>
                      <p className="mt-0.5 text-[11px] text-amber-200/90">
                        Bill impact: +{currency}
                        {Number(req.price).toLocaleString()} + {Number(settings?.tax_percentage || 18)}% GST ={" "}
                        <strong>
                          {currency}
                          {(Number(req.price) * (1 + Number(settings?.tax_percentage || 18) / 100)).toFixed(2)}
                        </strong>
                      </p>
                      {req.photo && (
                        <img
                          src={req.photo}
                          alt={req.name}
                          className="mt-2 h-24 w-32 rounded border border-white/15 object-cover"
                        />
                      )}
                      {req.customer_note && (
                        <p className="mt-1 text-[11px] text-[#CBD5E1]">Your note: {req.customer_note}</p>
                      )}
                      {req.status === "PENDING" && (
                        <div className="mt-2.5 space-y-2">
                          <input
                            type="text"
                            value={extraNotes[req.id] || ""}
                            onChange={(e) =>
                              setExtraNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            placeholder="Optional note (e.g. Next service me karwayenge)"
                            className="input-editorial w-full py-1.5 text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={extraBusyId === req.id}
                              onClick={async () => {
                                setExtraBusyId(req.id);
                                setExtraFeedback("");
                                setError("");
                                try {
                                  const updated = await apiRequest<Booking>(
                                    "/bookings/track/respond-extra-item/",
                                    {
                                      method: "POST",
                                      body: JSON.stringify({
                                        booking_reference: booking.booking_reference,
                                        verification_contact: contact.trim(),
                                        request_id: req.id,
                                        decision: "APPROVE",
                                        note: (extraNotes[req.id] || "").trim(),
                                      }),
                                    }
                                  );
                                  applyBookingUpdate(updated);
                                  setExtraFeedback(`Approved "${req.name}" — bill updated.`);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Failed to approve.");
                                } finally {
                                  setExtraBusyId(null);
                                }
                              }}
                              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Approve &amp; Add to Bill
                            </button>
                            <button
                              type="button"
                              disabled={extraBusyId === req.id}
                              onClick={async () => {
                                setExtraBusyId(req.id);
                                setExtraFeedback("");
                                setError("");
                                try {
                                  const updated = await apiRequest<Booking>(
                                    "/bookings/track/respond-extra-item/",
                                    {
                                      method: "POST",
                                      body: JSON.stringify({
                                        booking_reference: booking.booking_reference,
                                        verification_contact: contact.trim(),
                                        request_id: req.id,
                                        decision: "REJECT",
                                        note: (extraNotes[req.id] || "").trim(),
                                      }),
                                    }
                                  );
                                  applyBookingUpdate(updated);
                                  setExtraFeedback(`Rejected "${req.name}".`);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Failed to reject.");
                                } finally {
                                  setExtraBusyId(null);
                                }
                              }}
                              className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                            >
                              Reject (Don&apos;t Do This)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {booking.status === "COMPLETED" && (
                booking.google_review_claim?.status === "APPROVED" ? (
                  <div className="mt-6 rounded-xl border border-emerald-500/45 bg-emerald-500/15 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-emerald-200">
                          Thanks for your review! You got +{booking.google_review_claim.reward_credits} Loyalty Coins reward!
                        </p>
                        <p className="mt-0.5 text-[11px] text-emerald-100/80">
                          Reviewer: <strong>{booking.google_review_claim.reviewer_name}</strong> &bull; Credited to your Axion Loyalty Wallet. Share your referral code to earn ₹200 bonus!
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/book"
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          Use Coins on Next Booking &rarr;
                        </Link>
                        <Link
                          to="/credits"
                          className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                        >
                          Refer &amp; Earn ₹200
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-6 space-y-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-amber-200">
                          Leave a Google Review &amp; Earn +{reviewBonus} Loyalty Coins!
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#CBD5E1]">
                          {gReviewClicked
                            ? "Step 1 ✓ Reviewed on Google — now enter your Reviewer Name below to get your instant reward!"
                            : "Step 1: Post your review on Google → Step 2: Enter your reviewer name to get instant coins."}
                        </p>
                      </div>
                      <a
                        href={settings?.google_review_url || settings?.google_maps_url || "https://g.page/r/"}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setGReviewClicked(true)}
                        className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-[#090A0D] hover:bg-amber-400"
                      >
                        {gReviewClicked ? "Google Review Opened ✓" : "Leave a Google Review →"}
                      </a>
                    </div>

                    {booking.google_review_claim ? (
                      <div className="rounded-md border border-white/10 bg-[#090A0D]/70 px-3 py-2">
                        <span className="font-semibold text-[#F8FAFC]">
                          Claim Status:{" "}
                          <span
                            className={
                              booking.google_review_claim.status === "REJECTED" ||
                              booking.google_review_claim.status === "REVOKED"
                                ? "text-rose-300"
                                : "text-amber-300"
                            }
                          >
                            {booking.google_review_claim.status === "PENDING"
                              ? "PENDING VERIFICATION"
                              : booking.google_review_claim.status === "REVOKED"
                              ? "REVOKED (Review could not be verified)"
                              : booking.google_review_claim.status}
                          </span>
                        </span>{" "}
                        <span className="text-[#94A3B8]">
                          (Reviewer: {booking.google_review_claim.reviewer_name} • +
                          {booking.google_review_claim.reward_credits} Coins)
                        </span>
                      </div>
                    ) : booking.payment_status === "PAID" ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={gReviewName}
                          onChange={(e) => setGReviewName(e.target.value)}
                          placeholder="Your Google Reviewer Name *"
                          className="input-editorial flex-1 min-w-[180px] py-1.5 text-xs"
                        />
                        <label className="cursor-pointer rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-[#CBD5E1] hover:bg-white/10">
                          {gReviewShot ? "Screenshot Attached ✓" : "Screenshot (optional)"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file || file.size > 350 * 1024) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === "string") setGReviewShot(reader.result);
                              };
                              reader.readAsDataURL(file);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={gReviewBusy || !gReviewName.trim() || !gReviewClicked}
                          title={!gReviewClicked ? "Click 'Leave a Google Review' first (Step 1)" : undefined}
                          onClick={async () => {
                            setGReviewBusy(true);
                            setGReviewMsg("");
                            setError("");
                            try {
                              const updated = await apiRequest<Booking>(
                                "/bookings/track/claim-google-review/",
                                {
                                  method: "POST",
                                  body: JSON.stringify({
                                    booking_reference: booking.booking_reference,
                                    verification_contact: contact.trim(),
                                    reviewer_name: gReviewName.trim(),
                                    ...(gReviewShot ? { screenshot: gReviewShot } : {}),
                                  }),
                                }
                              );
                              applyBookingUpdate(updated);
                              setGReviewMsg(
                                `Thanks for your review! +${updated.google_review_claim?.reward_credits || reviewBonus} Coins rewarded!`
                              );
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Could not submit claim.");
                            } finally {
                              setGReviewBusy(false);
                            }
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {gReviewBusy ? "Crediting..." : `Claim +${reviewBonus} Coins`}
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#94A3B8]">
                        Complete payment above to unlock Google Review Coin rewards.
                      </p>
                    )}
                    {gReviewMsg && <p className="text-[11px] font-semibold text-emerald-300">{gReviewMsg}</p>}
                  </div>
                )
              )}

              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div className="rounded-md border border-white/10 bg-[#12141A] p-4 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Services Snapshot
                  </p>
                  <ul className="mt-3 space-y-2">
                    {booking.items.map((item) => (
                      <li key={item.id} className="flex justify-between gap-2 text-[#F8FAFC]">
                        <span>
                          {item.service_name_snapshot}
                          {item.warranty_label && (
                            <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              {item.warranty_label}
                            </span>
                          )}
                        </span>
                        <span className="font-mono-num">
                          {currency}
                          {Number(item.line_total).toLocaleString()}
                        </span>
                      </li>
                    ))}
                    <li className="flex justify-between border-t border-white/10 pt-2 font-bold text-[#F8FAFC]">
                      <span>Total (incl. tax)</span>
                      <span className="font-mono-num">
                        {currency}
                        {Number(booking.total_amount).toLocaleString()}
                      </span>
                    </li>
                  </ul>

                  {booking.payment_status !== "PAID" &&
                    booking.status !== "CANCELLED" &&
                    booking.status !== "REJECTED" && (() => {
                      const totalNum = Number(booking.total_amount || 0);
                      const depPct = Number(settings?.deposit_percentage || 25) / 100;
                      const remainingAmt =
                        booking.payment_status === "PARTIAL" && booking.payment_method === "DEPOSIT"
                          ? Math.max(0, Number((totalNum * (1 - depPct)).toFixed(2)))
                          : totalNum;
                      return (
                        <div className="mt-4 space-y-3 border-t border-white/10 pt-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs">
                              <span className="text-[#94A3B8]">
                                {booking.payment_status === "PARTIAL" ? "Remaining Balance:" : "Amount Due:"}
                              </span>{" "}
                              <strong className="font-mono-num text-emerald-300">
                                {currency}
                                {remainingAmt.toLocaleString()}
                              </strong>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const next = !showPayQr;
                                setShowPayQr(next);
                                if (next && remainingAmt > 0) {
                                  apiRequest<{
                                    upi_id: string;
                                    amount: string;
                                    upi_uri: string;
                                    qr_svg_data_url: string;
                                  }>(
                                    `/payments/upi-qr/?amount=${remainingAmt.toFixed(2)}&note=${encodeURIComponent(
                                      booking.booking_reference
                                    )}`,
                                    { skipAuth: true }
                                  )
                                    .then(setTrackQrData)
                                    .catch(() => {});
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              {showPayQr ? "Hide UPI QR" : "Pay Balance via UPI QR"}
                            </button>
                          </div>

                          {booking.payment_reference && (
                            <p className="font-mono-num text-[11px] text-emerald-300">
                              Submitted UTR Ref: <strong>{booking.payment_reference}</strong> (Pending verification)
                            </p>
                          )}

                          {showPayQr && (
                            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-[#0D0F14] p-3 text-xs">
                              <div className="flex flex-col items-center gap-3 sm:flex-row">
                                {trackQrData?.qr_svg_data_url && (
                                  <div className="shrink-0 rounded-lg bg-white p-1.5">
                                    <img
                                      src={trackQrData.qr_svg_data_url}
                                      alt="Balance UPI QR Code"
                                      className="h-28 w-28 object-contain"
                                    />
                                  </div>
                                )}
                                <div className="flex-1 space-y-2">
                                  <p className="font-semibold text-white">
                                    Scan &amp; Pay {currency}
                                    {remainingAmt.toLocaleString()}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded border border-white/10 bg-[#141720] px-2 py-1 font-mono-num text-[11px] text-white">
                                      {trackQrData?.upi_id || settings?.upi_id || "axionautoworks@okaxis"}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const idCopy =
                                          trackQrData?.upi_id || settings?.upi_id || "axionautoworks@okaxis";
                                        navigator.clipboard?.writeText(idCopy).catch(() => {});
                                        setCopiedTrackUpi(true);
                                        window.setTimeout(() => setCopiedTrackUpi(false), 1800);
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-[#CBD5E1]"
                                    >
                                      <Copy className="h-3 w-3" />
                                      {copiedTrackUpi ? "Copied" : "Copy"}
                                    </button>
                                    {trackQrData?.upi_uri && (
                                      <a
                                        href={trackQrData.upi_uri}
                                        className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300"
                                      >
                                        Open UPI App
                                      </a>
                                    )}
                                  </div>
                                  <div className="flex gap-2">
                                    <input
                                      type="text"
                                      value={trackUtr}
                                      onChange={(e) => setTrackUtr(e.target.value.toUpperCase())}
                                      placeholder="Enter 12-digit UTR Ref"
                                      className="input-editorial flex-1 px-2.5 py-1.5 font-mono-num text-xs uppercase"
                                    />
                                    <button
                                      type="button"
                                      disabled={utrBusy || !trackUtr.trim()}
                                      onClick={async () => {
                                        setUtrErr("");
                                        setUtrMsg("");
                                        setUtrBusy(true);
                                        try {
                                          const updated = await apiRequest<Booking>("/bookings/track/submit-utr/", {
                                            method: "POST",
                                            skipAuth: true,
                                            body: JSON.stringify({
                                              booking_reference: booking.booking_reference,
                                              verification_contact:
                                                contact || user?.phone || user?.email || booking.guest_phone,
                                              payment_reference: trackUtr.trim(),
                                            }),
                                          });
                                          applyBookingUpdate(updated);
                                          setUtrMsg("UTR submitted! Garage owner will verify shortly.");
                                          setTrackUtr("");
                                        } catch (err) {
                                          setUtrErr(err instanceof Error ? err.message : "Could not submit UTR.");
                                        } finally {
                                          setUtrBusy(false);
                                        }
                                      }}
                                      className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40"
                                    >
                                      {utrBusy ? "Saving..." : "Submit UTR"}
                                    </button>
                                  </div>
                                  {utrErr && <p className="text-[11px] text-rose-400">{utrErr}</p>}
                                  {utrMsg && <p className="text-[11px] text-emerald-300">{utrMsg}</p>}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>

                <div className="rounded-md border border-white/10 bg-[#12141A] p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                      <Activity className="h-3.5 w-3.5 text-[#F8FAFC]" />
                      Activity Log ({booking.activities.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowActivityLog((v) => !v)}
                      className="rounded-md border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
                    >
                      {showActivityLog ? "Hide" : "Show"}
                    </button>
                  </div>
                  {showActivityLog && (
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {booking.activities.map((act) => (
                      <li key={`${act.id}-${act.created_at}`} className="border-l-2 border-slate-500 pl-3">
                        <p className="font-semibold text-[#F8FAFC]">
                          {act.action.replaceAll("_", " ")}
                        </p>
                        <p className="text-[#94A3B8]">{act.note}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#85898D]">
                          <Clock className="h-3 w-3" />
                          {new Date(act.created_at).toLocaleString()}
                        </p>
                      </li>
                    ))}
                  </ul>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#F8FAFC]" />
                <span>
                  Private lookup &mdash; only visible with your booking reference and phone or email.
                </span>
              </div>
            </div>

            {/* Quick Customer Support / Callback */}
            <div className="editorial-card p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#FF4D63]">
                <PhoneCall className="h-3.5 w-3.5" /> Need Help With This Service?
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!supportMsg.trim()) return;
                  try {
                    await apiRequest("/support/callback/", {
                      method: "POST",
                      skipAuth: true,
                      body: JSON.stringify({
                        name: booking.guest_name,
                        phone: booking.guest_phone || contact,
                        booking_reference: booking.booking_reference,
                        message: supportMsg.trim(),
                      }),
                    });
                    setSupportSent("Callback request received. Our workshop advisor will reach out shortly.");
                    setSupportMsg("");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not send support request.");
                  }
                }}
                className="mt-3 flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  required
                  value={supportMsg}
                  onChange={(e) => setSupportMsg(e.target.value)}
                  placeholder="Ask a question or request a callback from the workshop desk..."
                  className="input-editorial flex-1 py-2 text-xs"
                />
                <button type="submit" className="btn-primary px-4 py-2 text-xs">
                  Request Callback
                </button>
              </form>

        {!booking && !qrVerified && (
          <p className="mt-2.5 text-xs text-[#94A3B8]">
            Tip: Enter your <span className="font-mono-num text-[#CBD5E1]">AXN-YYYYMMDD-XXXX</span> reference from your confirmation screen or Customer Dashboard along with your registered phone or email.
          </p>
        )}
              {supportSent && <p className="mt-2 text-xs font-medium text-emerald-300">{supportSent}</p>}
            </div>
          </div>
        )}
      </div>

      {showInvoicePreview && booking && (
        <CorporateInvoiceModal
          invoice={bookingToInvoice(booking, settings)}
          settings={settings}
          currency={currency}
          onClose={() => setShowInvoicePreview(false)}
        />
      )}

      {photoLightbox && booking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPhotoLightbox(null)}
        >
          <div
            className="relative w-full max-w-3xl rounded-2xl border border-white/15 bg-[#0F1117] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {booking.before_photo && (
                  <button
                    type="button"
                    onClick={() => setPhotoLightbox("before")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      photoLightbox === "before"
                        ? "bg-[#EF233C] text-white"
                        : "border border-white/15 bg-white/5 text-[#CBD5E1]"
                    }`}
                  >
                    Before Service
                  </button>
                )}
                {booking.after_photo && (
                  <button
                    type="button"
                    onClick={() => setPhotoLightbox("after")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      photoLightbox === "after"
                        ? "bg-emerald-600 text-white"
                        : "border border-white/15 bg-white/5 text-[#CBD5E1]"
                    }`}
                  >
                    After Service
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={
                    photoLightbox === "before"
                      ? booking.before_photo || booking.after_photo
                      : booking.after_photo || booking.before_photo
                  }
                  download={`${booking.booking_reference}-${photoLightbox}.jpg`}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  aria-label="Close photo zoom"
                  onClick={() => setPhotoLightbox(null)}
                  className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-[#CBD5E1] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={
                photoLightbox === "before"
                  ? booking.before_photo || booking.after_photo
                  : booking.after_photo || booking.before_photo
              }
              alt={`${photoLightbox} service fullscreen`}
              className="max-h-[75vh] w-full rounded-xl object-contain bg-black"
            />
            {booking.photo_note && (
              <p className="mt-2.5 text-center text-xs text-[#CBD5E1]">{booking.photo_note}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
