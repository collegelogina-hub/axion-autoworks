import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Activity, Bell, Camera, Check, ClipboardCheck, Clock, Download, FileText, MessageCircle, RefreshCw, X } from "lucide-react";
import { apiRequest, downloadInvoicePdf } from "../../api/client";
import { CorporateInvoiceModal } from "../../components/CorporateInvoiceModal";
import { PREMIUM_EASE } from "../../components/MotionPrimitives";
import { PaymentBadge, StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { bookingToInvoice } from "../../utils/bookingToInvoice";
import type { AvailabilityResponse, AvailableSlot, Booking, StaffProfile, WhatsAppMessageLog } from "../../types";

const DEFAULT_INSPECTION_ITEMS: Array<{
  item: string;
  status: "PENDING" | "OK" | "ATTENTION" | "REPLACED";
  note: string;
}> = [
  { item: "Engine Oil & Filter", status: "PENDING", note: "" },
  { item: "Brake Pads & Fluid", status: "PENDING", note: "" },
  { item: "Battery & Charging", status: "PENDING", note: "" },
  { item: "Tyres & Pressure", status: "PENDING", note: "" },
  { item: "AC & Cabin Filter", status: "PENDING", note: "" },
  { item: "Suspension & Lights", status: "PENDING", note: "" },
];

type BookingWithPhotos = Booking & {
  before_photo?: string;
  after_photo?: string;
  photo_note?: string;
};

async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 800;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

interface Props {
  booking: Booking;
  currency: string;
  onClose: () => void;
  onUpdated: (updated: Booking) => void;
}

export const OwnerBookingModal: React.FC<Props> = ({
  booking,
  currency,
  onClose,
  onUpdated,
}) => {
  const { user } = useAuth();
  const isTechOnly = user?.role === "TECHNICIAN";
  const { settings } = useSettings();
  const [modalTab, setModalTab] = useState<"job" | "parts" | "photos">("job");
  const [noteText, setNoteText] = useState(booking.internal_notes || "");
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [showRescheduleBox, setShowRescheduleBox] = useState(false);
  const [pickupPinInput, setPickupPinInput] = useState("");
  const [odometerKm, setOdometerKm] = useState(booking.pickup_dispatch?.odometer_km || "");
  const [fuelLevel, setFuelLevel] = useState(booking.pickup_dispatch?.fuel_level || "");
  const [dropPinInput, setDropPinInput] = useState("");
  const [newDate, setNewDate] = useState(booking.scheduled_date);
  const [newTime, setNewTime] = useState(booking.start_time.slice(0, 5));
  const [rescheduleSlots, setRescheduleSlots] = useState<AvailableSlot[]>([]);
  const [loadingRescheduleSlots, setLoadingRescheduleSlots] = useState(false);
  const [collectMethod, setCollectMethod] = useState<"CASH" | "UPI" | "CARD">("CASH");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>("");
  const [showInvoicePreview, setShowInvoicePreview] = useState(false);
  const bookingWithPhotos = booking as BookingWithPhotos;
  const [beforePhoto, setBeforePhoto] = useState(bookingWithPhotos.before_photo || "");
  const [afterPhoto, setAfterPhoto] = useState(bookingWithPhotos.after_photo || "");
  const [photoNote, setPhotoNote] = useState(bookingWithPhotos.photo_note || "");
  const [extraName, setExtraName] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [extraWarranty, setExtraWarranty] = useState("");
  const [extraReason, setExtraReason] = useState("");
  const [extraPhoto, setExtraPhoto] = useState("");
  const [inventoryList, setInventoryList] = useState<
    Array<{ id: number; name: string; sku: string; stock_qty: number; unit_price: string }>
  >([]);
  const [selectedInvId, setSelectedInvId] = useState<string>("");
  const [driverName, setDriverName] = useState(booking.pickup_dispatch?.driver_name || "");
  const [driverPhone, setDriverPhone] = useState(booking.pickup_dispatch?.driver_phone || "");
  const [dispatchStage, setDispatchStage] = useState(booking.pickup_dispatch?.stage || "ASSIGNED");
  const [checklist, setChecklist] = useState<
    Array<{ item: string; status: "PENDING" | "OK" | "ATTENTION" | "REPLACED"; note: string }>
  >(() =>
    booking.inspection_checklist && booking.inspection_checklist.length > 0
      ? booking.inspection_checklist.map((c) => ({
          item: c.item,
          status: c.status,
          note: c.note || "",
        }))
      : DEFAULT_INSPECTION_ITEMS.map((c) => ({ ...c }))
  );

  useEffect(() => {
    apiRequest<StaffProfile[]>("/auth/staff/")
      .then((list) => {
        if (Array.isArray(list)) setStaffList(list);
      })
      .catch(() => {});
    if (!isTechOnly) {
      apiRequest<Array<{ id: number; name: string; sku: string; stock_qty: number; unit_price: string }>>(
        "/admin/inventory/"
      )
        .then((inv) => {
          if (Array.isArray(inv)) setInventoryList(inv);
        })
        .catch(() => {});
    }
  }, [isTechOnly]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const hasPending = (booking.extra_item_requests || []).some((r) => r.status === "PENDING");
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      apiRequest<Booking>(`/admin/bookings/${booking.id}/`)
        .then((fresh) => {
          if (fresh && fresh.id === booking.id) onUpdated(fresh);
        })
        .catch(() => {});
    }, 12000);
    return () => window.clearInterval(timer);
  }, [booking.id, booking.extra_item_requests, onUpdated]);

  useEffect(() => {
    if (!showRescheduleBox || !newDate) return;
    let active = true;
    setLoadingRescheduleSlots(true);
    const dur = booking.total_duration_minutes || 45;
    const vt = booking.vehicle_snapshot?.vehicle_type_slug || "car";
    apiRequest<AvailabilityResponse>(
      `/bookings/availability/?date=${newDate}&duration=${dur}&vehicle_type=${encodeURIComponent(
        vt
      )}&exclude_booking_id=${encodeURIComponent(String(booking.id))}`,
      { skipAuth: true }
    )
      .then((res) => {
        if (!active) return;
        setRescheduleSlots(res.slots || []);
      })
      .catch(() => {
        if (active) setRescheduleSlots([]);
      })
      .finally(() => {
        if (active) setLoadingRescheduleSlots(false);
      });
    return () => {
      active = false;
    };
  }, [showRescheduleBox, newDate, booking.id, booking.total_duration_minutes, booking.vehicle_snapshot?.vehicle_type_slug]);

  const runTransition = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/transition/`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      onUpdated(updated);
      setShowRejectBox(false);
      setShowRescheduleBox(false);
      setSuccessMsg(`Booking status updated to ${updated.status}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const runPickupDispatch = async (action: "out_for_pickup" | "mark_delivered") => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/pickup-dispatch/`, {
        method: "POST",
        body: JSON.stringify(
          action === "out_for_pickup"
            ? { action, driver_name: driverName.trim() || "Garage Driver", driver_phone: driverPhone.trim() }
            : { action, drop_pin: dropPinInput.trim() }
        ),
      });
      onUpdated(updated);
      setSuccessMsg(
        action === "out_for_pickup"
          ? "Driver dispatched for pickup!"
          : "Vehicle marked Delivered (Drop PIN verified)."
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Pickup dispatch update failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveInternalNotes = async () => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/notes/`, {
        method: "POST",
        body: JSON.stringify({ internal_notes: noteText }),
      });
      onUpdated(updated);
      setSuccessMsg("Internal garage notes saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save note.");
    } finally {
      setBusy(false);
    }
  };

  const updatePayment = async (payment_status: "PAID" | "PENDING") => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/payment/`, {
        method: "POST",
        body: JSON.stringify({
          payment_status,
          ...(payment_status === "PAID" ? { payment_method: collectMethod } : {}),
        }),
      });
      onUpdated(updated);
      setSuccessMsg(
        payment_status === "PAID"
          ? `Payment collected via ${collectMethod} and marked PAID.`
          : "Payment status reset to PENDING."
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update payment.");
    } finally {
      setBusy(false);
    }
  };

  const sendReminder = async () => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const res = await apiRequest<{ detail?: string; booking?: Booking }>(
        `/admin/notifications/remind/${booking.id}/`,
        { method: "POST" }
      );
      if (res?.booking) {
        onUpdated(res.booking);
      }
      setSuccessMsg(res?.detail || "Reminder sent to customer.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to send reminder.");
    } finally {
      setBusy(false);
    }
  };

  const sendWhatsAppInvoice = async () => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const res = await apiRequest<WhatsAppMessageLog & { booking?: Booking }>(
        `/admin/bookings/${booking.id}/send-whatsapp-invoice/`,
        { method: "POST" }
      );
      if (res?.booking) {
        onUpdated(res.booking);
      } else {
        const refreshed = await apiRequest<Booking>(`/admin/bookings/${booking.id}/`);
        onUpdated(refreshed);
      }
      setSuccessMsg("WhatsApp invoice dispatched and logged.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to send WhatsApp invoice.");
    } finally {
      setBusy(false);
    }
  };

  const retryWhatsApp = async (logId: string) => {
    setBusy(true);
    setErr("");
    try {
      await apiRequest<WhatsAppMessageLog>(`/admin/whatsapp-logs/${logId}/retry/`, {
        method: "POST",
      });
      const refreshed = await apiRequest<Booking>(`/admin/bookings/${booking.id}/`);
      onUpdated(refreshed);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to retry WhatsApp delivery.");
    } finally {
      setBusy(false);
    }
  };

  const assignStaff = async (staffId: string) => {
    if (!staffId) return;
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/assign-staff/`, {
        method: "POST",
        body: JSON.stringify({ staff_id: Number(staffId) }),
      });
      onUpdated(updated);
      setSuccessMsg(`Technician assigned: ${updated.assigned_staff_name || "Staff"}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to assign technician.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setErr("");
    try {
      await downloadInvoicePdf(booking.booking_reference);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to download PDF invoice.");
    }
  };

  const handleSavePhotos = async () => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/photos/`, {
        method: "POST",
        body: JSON.stringify({
          before_photo: beforePhoto,
          after_photo: afterPhoto,
          photo_note: photoNote,
        }),
      });
      onUpdated(updated);
      setSuccessMsg("Technician Before & After inspection photos saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save photos.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInspection = async () => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/inspection/`, {
        method: "POST",
        body: JSON.stringify({ inspection_checklist: checklist }),
      });
      onUpdated(updated);
      setSuccessMsg("Digital job card inspection checklist saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save inspection checklist.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddExtraItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const numPrice = Number(extraPrice);
    if (!extraName.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      setErr("Enter a valid part/service name and positive price.");
      return;
    }
    if (!extraReason.trim()) {
      setErr("Enter a brief reason/inspection note for customer approval.");
      return;
    }
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/add-item/`, {
        method: "POST",
        body: JSON.stringify({
          name: extraName.trim(),
          price: numPrice,
          warranty_label: extraWarranty.trim(),
          reason: extraReason.trim(),
          ...(extraPhoto ? { photo: extraPhoto } : {}),
          ...(selectedInvId ? { inventory_item_id: Number(selectedInvId) } : {}),
        }),
      });
      onUpdated(updated);
      setExtraName("");
      setExtraPrice("");
      setExtraWarranty("");
      setExtraReason("");
      setExtraPhoto("");
      setSelectedInvId("");
      setSuccessMsg("Customer approval request sent. Bill & stock update once customer approves.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to send extra work request.");
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawExtraItem = async (reqId: number) => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(
        `/admin/bookings/${booking.id}/extra-items/${reqId}/withdraw/`,
        { method: "POST", body: JSON.stringify({}) }
      );
      onUpdated(updated);
      setSuccessMsg("Pending extra work request withdrawn.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to withdraw request.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyGoogleReview = async (decision: "APPROVE" | "REJECT" | "REVOKE") => {
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(
        `/admin/bookings/${booking.id}/verify-google-review/`,
        { method: "POST", body: JSON.stringify({ decision }) }
      );
      onUpdated(updated);
      setSuccessMsg(
        decision === "APPROVE"
          ? "Google Review verified and loyalty coins credited!"
          : decision === "REVOKE"
          ? "Google Review reward revoked and coins deducted."
          : "Google Review claim rejected."
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to verify Google Review claim.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim()) {
      setErr("Enter pickup driver name.");
      return;
    }
    setBusy(true);
    setErr("");
    setSuccessMsg("");
    try {
      const updated = await apiRequest<Booking>(`/admin/bookings/${booking.id}/pickup-dispatch/`, {
        method: "POST",
        body: JSON.stringify({
          driver_name: driverName.trim(),
          driver_phone: driverPhone.trim(),
          stage: dispatchStage,
        }),
      });
      onUpdated(updated);
      setSuccessMsg("Pickup & drop driver dispatch updated.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update pickup dispatch.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: PREMIUM_EASE }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.18, ease: PREMIUM_EASE }}
        onClick={(e) => e.stopPropagation()}
        className="editorial-card my-2 max-h-[92vh] w-full max-w-3xl overflow-y-auto p-4 text-[#F8FAFC] sm:my-8 sm:p-6"
      >
        <div className="flex items-start justify-between border-b border-white/10 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-mono-num text-2xl font-bold text-[#F8FAFC]">
                {booking.booking_reference}
              </h2>
              <StatusBadge status={booking.status} />
              <PaymentBadge status={booking.payment_status} />
            </div>
            <p className="mt-1 font-mono-num text-xs text-[#94A3B8]">
              {booking.scheduled_date} &bull; {booking.start_time.slice(0, 5)} –{" "}
              {booking.end_time.slice(0, 5)} &bull; {booking.assigned_bay_name || "Standard Bay"}
            </p>
            {booking.payment_reference && (
              <p className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-emerald-300">
                Customer UPI/UTR Ref: {booking.payment_reference}
              </p>
            )}
            {booking.payment_method === "DEPOSIT" && booking.payment_status !== "PAID" && (
              <p className="mt-1 font-mono-num text-[11px] font-semibold text-amber-300">
                {booking.payment_status === "PARTIAL"
                  ? `Deposit Paid • Collect Remaining ${currency}${Math.max(
                      0,
                      Number(booking.total_amount) * (1 - Number(settings?.deposit_percentage || 25) / 100)
                    ).toFixed(2)}`
                  : `Deposit (${Number(settings?.deposit_percentage || 25)}%): ${currency}${(
                      Number(booking.total_amount) *
                      (Number(settings?.deposit_percentage || 25) / 100)
                    ).toFixed(2)} • Full Total: ${currency}${Number(booking.total_amount).toFixed(2)}`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#E8E2D7] hover:text-[#F8FAFC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {err && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-medium text-rose-200">
            {err}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-medium text-emerald-200">
            {successMsg}
          </div>
        )}

        {/* Modal Section Tabs */}
        <div className="mt-4 flex flex-wrap gap-2 border-b border-white/10 pb-3">
          {[
            { id: "job" as const, label: "Job & Actions" },
            { id: "parts" as const, label: `Services & Inspection (${booking.items.length})` },
            { id: "photos" as const, label: "Photos & Logs" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setModalTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                modalTab === t.id
                  ? "bg-[#0F172A] text-white"
                  : "border border-white/10 bg-[#151820] text-[#94A3B8] hover:border-slate-400"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Customer & Vehicle */}
        <div className="mt-5 grid gap-4 text-xs md:grid-cols-2">
          {modalTab === "job" && (
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#151820] p-4">
            <p className="font-semibold uppercase tracking-wider text-[#94A3B8]">Customer</p>
            <p className="text-sm font-bold text-[#F8FAFC]">{booking.guest_name}</p>
            <p className="font-mono-num text-[#CBD5E1]">Phone: {booking.guest_phone}</p>
            {booking.guest_email && <p className="text-[#CBD5E1]">Email: {booking.guest_email}</p>}
            <p className="text-[#94A3B8]">
              Pickup/Drop: {booking.pickup_drop_preference.replaceAll("_", " ")}
              {(booking.has_pickup_pin || booking.pickup_pin) ? (
                <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  PIN Protected (Ask Customer)
                </span>
              ) : booking.pickup_pin_verified ? (
                <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  Pickup PIN Verified ✓
                </span>
              ) : null}
              <span
                className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  booking.customer_push_enabled
                    ? "bg-sky-500/20 text-sky-300"
                    : "bg-white/5 text-[#94A3B8]"
                }`}
              >
                {booking.customer_push_enabled ? "Mobile Push: Enabled ✓" : "Mobile Push: Not Enabled"}
              </span>
            </p>
            {booking.pickup_address && (
              <p className="text-[#CBD5E1] flex flex-wrap items-center gap-2">
                <span>
                  <strong>Pickup Address:</strong> {booking.pickup_address}
                  {booking.pickup_pincode ? ` (${booking.pickup_pincode})` : ""}
                  {booking.pickup_distance_km != null ? ` • ${booking.pickup_distance_km} km` : ""}
                </span>
                <a
                  href={
                    booking.pickup_lat && booking.pickup_lng
                      ? `https://maps.google.com/?q=${booking.pickup_lat},${booking.pickup_lng}`
                      : `https://maps.google.com/?q=${encodeURIComponent(booking.pickup_address)}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded bg-sky-600/25 border border-sky-500/40 px-2 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-600/40"
                >
                  Open in Maps &rarr;
                </a>
              </p>
            )}
            {booking.problem_description && (
              <p className="pt-1 font-medium text-amber-300">Problem: {booking.problem_description}</p>
            )}
            {booking.customer_notes && (
              <p className="text-[#CBD5E1]">Notes: {booking.customer_notes}</p>
            )}
          </div>
          )}

          {modalTab === "parts" && (
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#151820] p-4 md:col-span-2">
            <p className="font-semibold uppercase tracking-wider text-[#94A3B8]">
              Vehicle &amp; Services
            </p>
            <p className="text-sm font-bold text-[#F8FAFC]">
              {booking.vehicle_snapshot.brand} {booking.vehicle_snapshot.model} (
              {booking.vehicle_snapshot.vehicle_type})
            </p>
            {booking.vehicle_snapshot.registration_number && (
              <p className="font-mono-num font-semibold text-[#F8FAFC]">
                Reg: {booking.vehicle_snapshot.registration_number}
              </p>
            )}
            <ul className="mt-2 space-y-1 border-t border-white/10 pt-2">
              {booking.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-2 text-[#CBD5E1]">
                  <span>
                    {item.service_name_snapshot}
                    {item.warranty_label && (
                      <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {item.warranty_label}
                      </span>
                    )}
                  </span>
                  {!isTechOnly && (
                    <span className="font-mono-num font-medium text-[#F8FAFC]">
                      {currency}
                      {Number(item.line_total).toLocaleString()}
                    </span>
                  )}
                </li>
              ))}
              {!isTechOnly && Number(booking.offer_discount_amount || 0) > 0 && (
                <li className="flex justify-between text-emerald-300">
                  <span>Offer ({booking.offer_snapshot?.title || "Promo"})</span>
                  <span className="font-mono-num">
                    -{currency}
                    {Number(booking.offer_discount_amount).toLocaleString()}
                  </span>
                </li>
              )}
              {!isTechOnly && Number(booking.credits_discount_amount || 0) > 0 && (
                <li className="flex justify-between text-[#FF4D63]">
                  <span>Credits Redeemed ({booking.credits_redeemed} pts)</span>
                  <span className="font-mono-num">
                    -{currency}
                    {Number(booking.credits_discount_amount).toLocaleString()}
                  </span>
                </li>
              )}
              {!isTechOnly && (
                <li className="flex justify-between border-t border-white/10 pt-1.5 font-bold text-[#F8FAFC]">
                  <span>Total (incl. tax)</span>
                  <span className="font-mono-num">
                    {currency}
                    {Number(booking.total_amount).toLocaleString()}
                  </span>
                </li>
              )}
              {!isTechOnly && Number(booking.credits_earned || 0) > 0 && (
                <li className="flex justify-between text-emerald-300">
                  <span>Credits Earned</span>
                  <span className="font-mono-num">+{booking.credits_earned} pts</span>
                </li>
              )}
            </ul>
            {!isTechOnly && (
              <form onSubmit={handleAddExtraItem} className="mt-3 space-y-2 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Add Extra Work / Parts
                </p>
                {inventoryList.length > 0 && (
                  <select
                    value={selectedInvId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedInvId(val);
                      const picked = inventoryList.find((i) => String(i.id) === val);
                      if (picked) {
                        setExtraName(picked.name);
                        setExtraPrice(String(Number(picked.unit_price || 0)));
                      }
                    }}
                    className="input-editorial py-1.5 text-xs"
                  >
                    <option value="">Quick pick from Stock (optional, deducts 1 qty)...</option>
                    {inventoryList
                      .filter((i) => i.stock_qty > 0)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.stock_qty} left) — {currency}
                          {Number(i.unit_price).toLocaleString()}
                        </option>
                      ))}
                  </select>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={extraName}
                    onChange={(e) => setExtraName(e.target.value)}
                    placeholder="e.g. Front Brake Pads"
                    className="input-editorial col-span-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={extraPrice}
                    onChange={(e) => setExtraPrice(e.target.value)}
                    placeholder={`Price (${currency})`}
                    className="input-editorial py-1.5 text-xs font-mono-num"
                  />
                  <input
                    type="text"
                    value={extraWarranty}
                    onChange={(e) => setExtraWarranty(e.target.value)}
                    placeholder="Warranty (e.g. 6 Months)"
                    className="input-editorial py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={extraReason}
                    onChange={(e) => setExtraReason(e.target.value)}
                    placeholder="Reason for customer (e.g. Pads 85% worn)"
                    className="input-editorial col-span-2 py-1.5 text-xs"
                  />
                  <div className="col-span-2 flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:bg-white/10">
                      {extraPhoto ? "Change Damage Photo" : "Attach Damage Photo (optional)"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            setExtraPhoto(await compressImageFile(file));
                          } catch {
                            setErr("Could not process damage photo.");
                          }
                        }}
                      />
                    </label>
                    {extraPhoto && (
                      <div className="flex items-center gap-1.5">
                        <img
                          src={extraPhoto}
                          alt="Damage proof"
                          className="h-7 w-7 rounded object-cover border border-white/20"
                        />
                        <button
                          type="button"
                          onClick={() => setExtraPhoto("")}
                          className="text-[10px] text-rose-300 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <button type="submit" disabled={busy} className="btn-outline w-full py-1.5 text-xs">
                  + Request Customer Approval
                </button>
              </form>
            )}
            {(booking.extra_item_requests || []).length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Extra Work Requests
                </p>
                {(booking.extra_item_requests || []).map((req) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-white/10 bg-[#0F1117] px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8FAFC]">
                        {req.name} ({currency}
                        {Number(req.price).toLocaleString()})
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          req.status === "APPROVED"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : req.status === "REJECTED"
                            ? "bg-rose-500/20 text-rose-300"
                            : req.status === "WITHDRAWN"
                            ? "bg-slate-500/20 text-slate-300"
                            : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#94A3B8]">Reason: {req.reason}</p>
                    {req.photo && (
                      <img
                        src={req.photo}
                        alt={req.name}
                        className="mt-1.5 h-16 w-24 rounded border border-white/15 object-cover"
                      />
                    )}
                    {req.customer_note && (
                      <p className="mt-0.5 text-[10px] text-amber-200">
                        Customer note: {req.customer_note}
                      </p>
                    )}
                    {req.status === "PENDING" && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {req.requested_at && (
                          <span className="text-[10px] text-[#94A3B8]">
                            Waiting{" "}
                            {Math.max(
                              0,
                              Math.floor((Date.now() - Date.parse(req.requested_at)) / 60000)
                            )}{" "}
                            min
                          </span>
                        )}
                        {booking.guest_phone && (
                          <a
                            href={`https://wa.me/${(() => {
                              const d = booking.guest_phone.replace(/\D/g, "");
                              return d.length === 10 ? `91${d}` : d;
                            })()}?text=${encodeURIComponent(
                              `Hi ${booking.guest_name}, we found extra work needed on your vehicle (${booking.booking_reference}): ${req.name} (${currency}${Number(req.price).toLocaleString()}). Reason: ${req.reason}. Please Approve or Reject here: ${window.location.origin}/track?ref=${booking.booking_reference}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            WhatsApp Approval Link
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleWithdrawExtraItem(req.id)}
                          className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#CBD5E1] hover:bg-white/10"
                        >
                          Withdraw
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </div>

        {/* Workflow Actions */}
        {modalTab === "job" && (
        <>
        <div className="mt-5 rounded-xl border border-white/10 bg-[#151820] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7075]">
              Workflow Actions
            </p>
            {booking.status === "COMPLETED" && booking.payment_status !== "PAID" && (
              <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                Service completed — select Cash, UPI, or Card below and click Collect &amp; Mark Paid
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(booking.status === "PENDING" || booking.status === "RESCHEDULED") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runTransition("accept")}
                className="btn-primary px-3.5 py-2 text-xs"
              >
                Accept Booking
              </button>
            )}
            {(booking.status === "PENDING" || booking.status === "RESCHEDULED") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowRejectBox((v) => !v)}
                className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                Reject
              </button>
            )}
            {(booking.status === "PENDING" ||
              booking.status === "ACCEPTED" ||
              booking.status === "RESCHEDULED") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowRescheduleBox((v) => !v)}
                className="rounded-lg border border-white/10 bg-[#090A0D] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-[#17191B]"
              >
                Reschedule
              </button>
            )}
            {(booking.status === "ACCEPTED" || booking.status === "RESCHEDULED") && (
              <div className="flex flex-wrap items-center gap-1.5">
                {booking.pickup_drop_preference === "PICKUP_AND_DROP" && (
                  <>
                    <input
                      type="text"
                      value={odometerKm}
                      onChange={(e) => setOdometerKm(e.target.value.replace(/\D/g, ""))}
                      placeholder="Odo (km)"
                      className="input-editorial w-20 px-2 py-1.5 font-mono-num text-xs"
                    />
                    <select
                      value={fuelLevel}
                      onChange={(e) => setFuelLevel(e.target.value)}
                      className="input-editorial w-20 px-2 py-1.5 text-xs"
                    >
                      <option value="">Fuel</option>
                      <option value="25%">25%</option>
                      <option value="50%">50%</option>
                      <option value="75%">75%</option>
                      <option value="Full">Full</option>
                    </select>
                  </>
                )}
                {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
                  (booking.has_pickup_pin || booking.pickup_pin) && (
                  <input
                    type="text"
                    maxLength={6}
                    value={pickupPinInput}
                    onChange={(e) => setPickupPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Pickup PIN"
                    className="input-editorial w-28 px-2 py-1.5 font-mono-num text-xs"
                  />
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runTransition("arrive", {
                      ...(pickupPinInput.trim() ? { pickup_pin: pickupPinInput.trim() } : {}),
                      ...(odometerKm.trim() ? { odometer_km: odometerKm.trim() } : {}),
                      ...(fuelLevel ? { fuel_level: fuelLevel } : {}),
                    })
                  }
                  className="btn-dark px-3.5 py-2 text-xs"
                >
                  Mark Arrived
                </button>
                {booking.pickup_drop_preference === "PICKUP_AND_DROP" && !beforePhoto && (
                  <span className="text-[10px] font-medium text-amber-300">
                    Tip: Upload a Before photo below to record pickup condition.
                  </span>
                )}
              </div>
            )}
            {(booking.status === "ARRIVED" || booking.status === "RESCHEDULED") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runTransition("start")}
                className="btn-primary px-3.5 py-2 text-xs"
              >
                Start Service
              </button>
            )}
            {booking.status === "IN_PROGRESS" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runTransition("complete")}
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Mark Completed
              </button>
            )}
            {!["COMPLETED", "REJECTED", "CANCELLED"].includes(booking.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runTransition("cancel", { note: "Cancelled by garage desk" })}
                className="btn-outline px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
            )}

            {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
              (booking.status === "ACCEPTED" || booking.status === "RESCHEDULED") && (
                <div className="mt-2 flex w-full flex-wrap items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs">
                  <span className="font-semibold text-sky-200">
                    {booking.pickup_dispatch?.stage === "OUT_FOR_PICKUP"
                      ? `Out for Pickup (${booking.pickup_dispatch.driver_name})`
                      : "Dispatch Driver:"}
                  </span>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="Driver Name"
                    className="input-editorial w-32 px-2.5 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="Driver Phone"
                    className="input-editorial w-32 px-2.5 py-1 font-mono-num text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runPickupDispatch("out_for_pickup")}
                    className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                  >
                    Out for Pickup
                  </button>
                  {booking.guest_phone && (
                    <a
                      href={`https://wa.me/${(() => {
                        const d = booking.guest_phone.replace(/\D/g, "");
                        return d.length === 10 ? `91${d}` : d;
                      })()}?text=${encodeURIComponent(
                        `Hi ${booking.guest_name}, our driver ${
                          driverName.trim() || booking.pickup_dispatch?.driver_name || "from Axion Autoworks"
                        }${
                          (driverPhone.trim() || booking.pickup_dispatch?.driver_phone)
                            ? ` (${driverPhone.trim() || booking.pickup_dispatch?.driver_phone})`
                            : ""
                        } is on the way to pick up your vehicle (${booking.booking_reference}). Track live & check your Pickup PIN: https://axion-autoworks.vercel.app/track?ref=${booking.booking_reference}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp Driver Details
                    </a>
                  )}
                </div>
              )}

            {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
              booking.status === "COMPLETED" &&
              booking.pickup_dispatch?.stage !== "DELIVERED" && (
                <div className="mt-2 w-full space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
                  {booking.payment_status !== "PAID" && (
                    <p className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                      Payment still {booking.payment_status} ({currency}
                      {Number(booking.total_amount).toLocaleString()} bill) — collect Cash/UPI before verifying Drop PIN &amp; returning keys.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-emerald-200">Return Delivery Handover:</span>
                    <input
                      type="text"
                      maxLength={6}
                      value={dropPinInput}
                      onChange={(e) => setDropPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="Drop PIN"
                      className="input-editorial w-28 px-2.5 py-1 font-mono-num text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !dropPinInput.trim() || booking.payment_status !== "PAID"}
                      onClick={() => runPickupDispatch("mark_delivered")}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      Verify Drop PIN &amp; Deliver
                    </button>
                  </div>
                  {(booking.drop_pin_locked_until && Date.parse(booking.drop_pin_locked_until) > Date.now()) ? (
                    <p className="text-[11px] font-semibold text-rose-300">
                      Drop PIN verification locked for 15 min after 5 wrong attempts. Ask customer to regenerate their PIN.
                    </p>
                  ) : (booking.drop_pin_attempts || 0) > 0 ? (
                    <p className="text-[11px] font-semibold text-amber-300">
                      Failed Drop PIN attempts: {booking.drop_pin_attempts}/5
                    </p>
                  ) : null}
                </div>
              )}

            {booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
              booking.pickup_dispatch?.stage === "DELIVERED" && (
                <span className="mt-2 inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                  Delivered to Customer ✓ (Drop PIN Verified)
                </span>
              )}

            {staffList.length > 0 && !["COMPLETED", "REJECTED", "CANCELLED"].includes(booking.status) && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#090A0D] px-2 py-1">
                <select
                  aria-label="Assign technician"
                  value={selectedStaffId}
                  onChange={(e) => {
                    setSelectedStaffId(e.target.value);
                    assignStaff(e.target.value);
                  }}
                  disabled={busy}
                  className="bg-transparent text-xs font-medium text-[#F8FAFC] outline-none"
                >
                  <option value="" className="bg-[#090A0D]">
                    {booking.assigned_staff_name ? `Tech: ${booking.assigned_staff_name}` : "Assign Technician..."}
                  </option>
                  {staffList.map((st) => (
                    <option key={st.id} value={String(st.id)} className="bg-[#090A0D]">
                      {st.display_name} ({st.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {booking.payment_status !== "PAID" ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-1">
                  <select
                    aria-label="Payment collection mode"
                    value={collectMethod}
                    onChange={(e) => setCollectMethod(e.target.value as "CASH" | "UPI" | "CARD")}
                    className="rounded bg-[#0D0F14] px-2 py-1 text-xs font-semibold text-white outline-none"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updatePayment("PAID")}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <Check className="h-3.5 w-3.5" /> Collect &amp; Mark Paid
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updatePayment("PENDING")}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300"
                >
                  Paid ({booking.payment_method || "PAID"}) &bull; Mark Unpaid
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={sendReminder}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-medium text-[#F8FAFC] hover:border-[#17191B]"
              >
                <Bell className="h-3.5 w-3.5" /> Send Reminder
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowInvoicePreview(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#090A0D] px-3 py-2 text-xs font-semibold text-white hover:border-slate-400"
              >
                <FileText className="h-3.5 w-3.5 text-[#F8FAFC]" /> Preview Invoice
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1 rounded-lg border border-[#EF233C]/40 bg-[#EF233C]/15 px-3 py-2 text-xs font-semibold text-[#FF4D63] hover:bg-[#EF233C]/25"
              >
                <Download className="h-3.5 w-3.5" /> PDF Invoice
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={sendWhatsAppInvoice}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Invoice
              </button>
              {booking.status === "COMPLETED" &&
                booking.payment_status !== "PAID" &&
                booking.guest_phone && (
                  <a
                    href={`https://wa.me/${(() => {
                      const d = booking.guest_phone.replace(/\D/g, "");
                      return d.length === 10 ? `91${d}` : d;
                    })()}?text=${encodeURIComponent(
                      `Hi ${booking.guest_name}, your vehicle service (${booking.booking_reference}) is complete! Total Bill: ${currency}${Number(
                        booking.total_amount
                      ).toLocaleString()}. Pay easily via UPI here: ${window.location.origin}/track?ref=${encodeURIComponent(
                        booking.booking_reference
                      )}&pay=1`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Payment Link
                  </a>
                )}
            </div>
          </div>

          {booking.google_review_claim && (
            <div className="mt-4 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-amber-200">
                  Google Review Coin Claim (+{booking.google_review_claim.reward_credits} Coins)
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                    booking.google_review_claim.status === "APPROVED"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : booking.google_review_claim.status === "REJECTED"
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-amber-500/25 text-amber-200"
                  }`}
                >
                  {booking.google_review_claim.status}
                </span>
              </div>
              <p className="mt-1 text-[#CBD5E1]">
                Google Reviewer Name: <strong>{booking.google_review_claim.reviewer_name}</strong>
              </p>
              {booking.google_review_claim.screenshot && (
                <img
                  src={booking.google_review_claim.screenshot}
                  alt="Google Review screenshot"
                  className="mt-2 h-20 w-32 rounded border border-white/15 object-cover"
                />
              )}
              {booking.google_review_claim.status === "APPROVED" && !isTechOnly && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyGoogleReview("REVOKE")}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    Revoke Coins
                  </button>
                </div>
              )}
              {booking.google_review_claim.status === "PENDING" && !isTechOnly && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyGoogleReview("APPROVE")}
                    className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Approve &amp; Credit +{booking.google_review_claim.reward_credits} Coins
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyGoogleReview("REJECT")}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          )}

          {showRejectBox && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Required rejection reason..."
                className="input-editorial flex-1 py-2 text-xs"
              />
              <button
                type="button"
                disabled={busy || !rejectReason.trim()}
                onClick={() => runTransition("reject", { reason: rejectReason })}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          )}

          {showRescheduleBox && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="input-editorial w-auto py-2 font-mono-num text-xs"
                />
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="input-editorial w-auto py-2 font-mono-num text-xs"
                />
                <button
                  type="button"
                  disabled={busy || !newTime}
                  onClick={() =>
                    runTransition("reschedule", {
                      scheduled_date: newDate,
                      start_time: newTime,
                      note: "Rescheduled by garage owner",
                    })
                  }
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  Apply New Slot
                </button>
              </div>
              {loadingRescheduleSlots ? (
                <p className="text-[11px] text-[#9CA3AF]">Checking live bay availability...</p>
              ) : rescheduleSlots.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {rescheduleSlots.map((slot) => {
                    const isBooked = slot.is_available === false || slot.status === "booked";
                    const slotShort = slot.start_time.slice(0, 5);
                    const picked = !isBooked && newTime.slice(0, 5) === slotShort;
                    return (
                      <button
                        key={slot.start_time}
                        type="button"
                        disabled={isBooked}
                        onClick={() => {
                          if (!isBooked) setNewTime(slotShort);
                        }}
                        className={`rounded-lg border px-2 py-1.5 font-mono-num text-[11px] font-semibold transition ${
                          isBooked
                            ? "cursor-not-allowed border-[#EF233C]/40 bg-[#EF233C]/10 text-red-300/70 line-through"
                            : picked
                            ? "border-emerald-400 bg-emerald-500 text-white"
                            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        }`}
                      >
                        {slotShort} {isBooked ? "(Booked)" : ""}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-amber-300">No open slots on {newDate}.</p>
              )}
            </div>
          )}
        </div>

        {/* Internal Notes & Activity Log */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#6B7075]">
              Internal Garage Notes
            </label>
            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Technician observations, parts ordered..."
              className="input-editorial mt-2 p-3 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={saveInternalNotes}
              className="btn-outline mt-2 px-3.5 py-1.5 text-xs"
            >
              Save Notes
            </button>
          </div>

          <div className="max-h-48 overflow-y-auto rounded-xl border border-white/10 bg-[#151820] p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B7075]">
              <Activity className="h-3.5 w-3.5 text-[#94A3B8]" /> Booking Activity Log
            </p>
            <ul className="mt-2.5 space-y-2 text-xs">
              {booking.activities.map((act) => (
                <li key={`${act.id}-${act.created_at}`} className="border-l-2 border-slate-500 pl-2.5">
                  <p className="font-semibold text-[#F8FAFC]">{act.action}</p>
                  <p className="text-[#94A3B8]">{act.note}</p>
                  <p className="flex items-center gap-1 font-mono-num text-[10px] text-[#7A7E84]">
                    <Clock className="h-3 w-3" /> {act.actor_name} &bull;{" "}
                    {new Date(act.created_at).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {booking.pickup_drop_preference === "PICKUP_AND_DROP" && (
          <form onSubmit={handleSaveDispatch} className="mt-4 rounded-xl border border-white/10 bg-[#151820] p-4 text-xs">
            <p className="font-semibold uppercase tracking-wider text-[#FF4D63]">
              Pickup &amp; Drop Driver Dispatch
            </p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                required
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Driver Name"
                className="input-editorial py-1.5 text-xs"
              />
              <input
                type="tel"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                placeholder="Driver Phone"
                className="input-editorial py-1.5 text-xs font-mono-num"
              />
              <select
                value={dispatchStage}
                onChange={(e) => setDispatchStage(e.target.value)}
                className="input-editorial py-1.5 text-xs"
              >
                <option value="ASSIGNED">Driver Assigned</option>
                <option value="OUT_FOR_PICKUP">Out for Pickup</option>
                <option value="PICKED_UP">Vehicle Picked Up</option>
                <option value="OUT_FOR_DROP">Out for Drop</option>
                <option value="DELIVERED">Delivered Back</option>
              </select>
              <button type="submit" disabled={busy} className="btn-primary py-1.5 text-xs">
                Update Dispatch
              </button>
            </div>
          </form>
        )}

        {/* Digital Job Card Inspection Checklist */}
        </>
        )}

        {modalTab === "parts" && (
        <div className="mt-4 rounded-xl border border-white/10 bg-[#151820] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#94A3B8]">
              <ClipboardCheck className="h-3.5 w-3.5 text-[#F8FAFC]" /> Digital Job Card Inspection
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveInspection}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              Save Job Card
            </button>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {checklist.map((row, idx) => (
              <div
                key={row.item}
                className="rounded-lg border border-white/10 bg-[#0F1117] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#F8FAFC]">{row.item}</span>
                  <select
                    value={row.status}
                    onChange={(e) => {
                      const val = e.target.value as "PENDING" | "OK" | "ATTENTION" | "REPLACED";
                      setChecklist((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, status: val } : c))
                      );
                    }}
                    className="rounded border border-white/15 bg-[#151820] px-2 py-1 text-[11px] font-semibold text-[#F8FAFC]"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="OK">OK</option>
                    <option value="ATTENTION">NEEDS ATTENTION</option>
                    <option value="REPLACED">REPLACED</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={row.note}
                  onChange={(e) => {
                    const val = e.target.value;
                    setChecklist((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, note: val } : c))
                    );
                  }}
                  placeholder="Optional technician note..."
                  className="input-editorial py-1 text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Technician Before / After Inspection Photos */}
        {modalTab === "photos" && (
        <>
        <div className="mt-4 rounded-xl border border-white/10 bg-[#151820] p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#94A3B8]">
            <Camera className="h-3.5 w-3.5 text-[#F8FAFC]" /> Before &amp; After Inspection Photos
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1]">Before Photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setBeforePhoto(await compressImageFile(file));
                }}
                className="mt-1 block w-full text-[11px] text-[#94A3B8] file:mr-2 file:rounded file:border-0 file:bg-[#0F172A] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-white"
              />
              {beforePhoto && (
                <img src={beforePhoto} alt="Before work" className="mt-2 h-24 w-full rounded-lg border border-white/10 object-cover" />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#CBD5E1]">After Photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setAfterPhoto(await compressImageFile(file));
                }}
                className="mt-1 block w-full text-[11px] text-[#94A3B8] file:mr-2 file:rounded file:border-0 file:bg-emerald-600 file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-white"
              />
              {afterPhoto && (
                <img src={afterPhoto} alt="After work" className="mt-2 h-24 w-full rounded-lg border border-white/10 object-cover" />
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={photoNote}
              onChange={(e) => setPhotoNote(e.target.value)}
              placeholder="Inspection photo note (optional)..."
              className="input-editorial flex-1 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleSavePhotos}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              Save Photos
            </button>
          </div>
        </div>

        {/* WhatsApp Invoice Delivery Logs */}
        {booking.whatsapp_logs && booking.whatsapp_logs.length > 0 && (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#151820] p-4 text-xs">
            <p className="font-semibold uppercase tracking-wider text-emerald-800">
              WhatsApp Invoice Delivery Log
            </p>
            <div className="mt-2 space-y-2">
              {booking.whatsapp_logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-[#F8FAFC]">{log.status}</span> &bull;{" "}
                    <span className="font-mono-num text-[#CBD5E1]">{log.recipient_phone || "No phone"}</span>
                    {log.provider_message_id && (
                      <span className="text-[#94A3B8]"> • ID: {log.provider_message_id}</span>
                    )}
                    {log.error_message && (
                      <p className="text-[11px] text-amber-800">{log.error_message}</p>
                    )}
                  </div>
                  {log.status !== "SENT" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => retryWhatsApp(log.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#FF4D63] hover:border-slate-400"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        </>
        )}
      </motion.div>

      {showInvoicePreview && (
        <CorporateInvoiceModal
          invoice={bookingToInvoice(booking, settings)}
          settings={settings}
          currency={currency}
          onClose={() => setShowInvoicePreview(false)}
        />
      )}
    </motion.div>
  );
};
