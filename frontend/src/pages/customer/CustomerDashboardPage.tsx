import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  Calendar,
  Car,
  Coins,
  FileText,
  Gift,
  Plus,
  RefreshCw,
  Trash2,
  User as UserIcon,
  XCircle,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { AxionMark } from "../../components/AxionLogo";
import { CorporateInvoiceModal } from "../../components/CorporateInvoiceModal";
import { SpotlightCard, SpringTabs } from "../../components/FramerUI";
import { PaymentBadge, StatusBadge } from "../../components/StatusBadge";
import { VehicleIcon } from "../../components/VehicleIcon";
import { enableMobilePushAlerts, isPushSupported } from "../../utils/pushNotifications";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import type { Booking, Invoice, MaintenanceReminder, Vehicle } from "../../types";

export const CustomerDashboardPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { settings, vehicleTypes } = useSettings();
  const [tab, setTab] = useState<"bookings" | "vehicles" | "reminders" | "profile">("bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Reschedule modal
  const [rescheduleRef, setRescheduleRef] = useState<string | null>(null);
  const [reqDate, setReqDate] = useState("");
  const [reqTime, setReqTime] = useState("10:00");
  const [reqNote, setReqNote] = useState("");

  // Invoice modal
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; booking_reference: string; action: string; message: string; created_at: string }>
  >([]);
  const [reviewRef, setReviewRef] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [extraNotes, setExtraNotes] = useState<Record<number, string>>({});
  const [gReviewNames, setGReviewNames] = useState<Record<string, string>>({});
  const [photoPreview, setPhotoPreview] = useState<{ src: string; label: string } | null>(null);
  const [selectedVehicleHistoryId, setSelectedVehicleHistoryId] = useState<number | null>(null);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportMessage, setSupportMessage] = useState("");
  const [confirmCancelRef, setConfirmCancelRef] = useState<string | null>(null);
  const [confirmDeleteVehId, setConfirmDeleteVehId] = useState<number | null>(null);

  // New Vehicle form
  const [vTypeId, setVTypeId] = useState<number>(vehicleTypes[0]?.id || 1);
  const [vBrand, setVBrand] = useState("");
  const [vModel, setVModel] = useState("");
  const [vReg, setVReg] = useState("");
  const [vFuel, setVFuel] = useState("");
  const [vMileage, setVMileage] = useState("");

  // Profile form
  const [pFirstName, setPFirstName] = useState(user?.first_name || "");
  const [pLastName, setPLastName] = useState(user?.last_name || "");
  const [pPhone, setPPhone] = useState(user?.phone || "");
  const [pAddress, setPAddress] = useState(user?.customer_profile?.address || "");
  const [pWhatsappPhone, setPWhatsappPhone] = useState(
    user?.customer_profile?.whatsapp_phone || user?.phone || ""
  );
  const [pWhatsappOptIn, setPWhatsappOptIn] = useState(
    user?.customer_profile?.whatsapp_opt_in ?? true
  );
  const [pReminders, setPReminders] = useState(
    user?.customer_profile?.maintenance_reminders_enabled ?? true
  );

  const currency = settings?.currency_symbol || "₹";
  const [showPastBookings, setShowPastBookings] = useState(true);
  const [showAllPastBookings, setShowAllPastBookings] = useState(false);
  const reviewBonus = Math.max(10, Number(settings?.google_review_bonus_credits || 50));

  useEffect(() => {
    if (vehicleTypes.length > 0 && !vTypeId) {
      setVTypeId(vehicleTypes[0].id);
    }
  }, [vehicleTypes, vTypeId]);

  useEffect(() => {
    if (user) {
      setPFirstName(user.first_name);
      setPLastName(user.last_name);
      setPPhone(user.phone);
      setPAddress(user.customer_profile?.address || "");
      setPWhatsappPhone(user.customer_profile?.whatsapp_phone || user.phone || "");
      setPWhatsappOptIn(user.customer_profile?.whatsapp_opt_in ?? true);
      setPReminders(user.customer_profile?.maintenance_reminders_enabled ?? true);
    }
  }, [user]);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [bks, vehs, rems, notifs] = await Promise.all([
        apiRequest<Booking[]>("/customer/bookings/"),
        apiRequest<Vehicle[]>("/customer/vehicles/"),
        apiRequest<MaintenanceReminder[]>("/customer/reminders/"),
        apiRequest<Array<{ id: string; booking_reference: string; action: string; message: string; created_at: string }>>("/customer/notifications/").catch(() => []),
      ]);
      setBookings((prev) => (JSON.stringify(prev) === JSON.stringify(bks) ? prev : bks));
      setVehicles((prev) => (JSON.stringify(prev) === JSON.stringify(vehs) ? prev : vehs));
      setReminders((prev) => (JSON.stringify(prev) === JSON.stringify(rems) ? prev : rems));
      setNotifications((prev) => (JSON.stringify(prev) === JSON.stringify(notifs) ? prev : notifs));
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadAll(true).catch(() => {});
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const handleCancelBooking = async (ref: string) => {
    setError("");
    setMessage("");
    try {
      await apiRequest(`/customer/bookings/${ref}/cancel/`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by customer from dashboard" }),
      });
      setMessage(`Booking ${ref} cancelled.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel booking.");
    }
  };

  const handleRequestReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleRef) return;
    setError("");
    try {
      await apiRequest(`/customer/bookings/${rescheduleRef}/request-reschedule/`, {
        method: "POST",
        body: JSON.stringify({
          requested_date: reqDate,
          requested_time: reqTime,
          note: reqNote,
        }),
      });
      setMessage(`Reschedule request sent for ${rescheduleRef}.`);
      setRescheduleRef(null);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit reschedule request.");
    }
  };

  const handleRegeneratePin = async (ref: string, pinType: "pickup" | "drop") => {
    setError("");
    try {
      await apiRequest(`/customer/bookings/${ref}/regenerate-pin/`, {
        method: "POST",
        body: JSON.stringify({ pin_type: pinType }),
      });
      setMessage(`New ${pinType === "drop" ? "Drop-Off Delivery" : "Pickup Handover"} PIN generated for ${ref}.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not regenerate PIN.");
    }
  };

  const handleRespondExtraItem = async (
    ref: string,
    reqId: number,
    decision: "APPROVE" | "REJECT"
  ) => {
    setError("");
    try {
      await apiRequest(`/customer/bookings/${ref}/extra-items/${reqId}/respond/`, {
        method: "POST",
        body: JSON.stringify({ decision, note: (extraNotes[reqId] || "").trim() }),
      });
      setMessage(
        decision === "APPROVE"
          ? `Approved extra work for ${ref}. Bill updated.`
          : `Rejected extra work request for ${ref}.`
      );
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit response.");
    }
  };

  const handleClaimGoogleReview = async (ref: string) => {
    const reviewerName = (gReviewNames[ref] || "").trim();
    if (!reviewerName) {
      setError("Enter your Google Reviewer name to claim coins.");
      return;
    }
    setError("");
    try {
      await apiRequest(`/customer/bookings/${ref}/claim-google-review/`, {
        method: "POST",
        body: JSON.stringify({ reviewer_name: reviewerName }),
      });
      setMessage(`Google Review claim submitted for ${ref}! Coins will be credited after verification.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit Google Review claim.");
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRef) return;
    setError("");
    try {
      await apiRequest(`/customer/bookings/${reviewRef}/review/`, {
        method: "POST",
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setMessage(`Thank you! Your ${reviewRating}-star review for ${reviewRef} was published.`);
      setReviewRef(null);
      setReviewComment("");
      loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit review.");
    }
  };

  const handleViewInvoice = async (ref: string) => {
    try {
      const inv = await apiRequest<Invoice>(`/customer/invoices/${ref}/`);
      setInvoice(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoice.");
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/customer/vehicles/", {
        method: "POST",
        body: JSON.stringify({
          vehicle_type: vTypeId,
          brand: vBrand,
          model: vModel,
          registration_number: vReg,
          fuel_type: vFuel,
          mileage_km: vMileage ? Number(vMileage) : null,
        }),
      });
      setVBrand("");
      setVModel("");
      setVReg("");
      setVFuel("");
      setVMileage("");
      setMessage("Vehicle profile added.");
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save vehicle.");
    }
  };

  const handleDeleteVehicle = async (id: number) => {
    try {
      await apiRequest(`/customer/vehicles/${id}/`, { method: "DELETE" });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete vehicle.");
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/auth/me/", {
        method: "PATCH",
        body: JSON.stringify({
          first_name: pFirstName,
          last_name: pLastName,
          phone: pPhone,
          address: pAddress,
          whatsapp_phone: pWhatsappPhone,
          whatsapp_opt_in: pWhatsappOptIn,
          maintenance_reminders_enabled: pReminders,
        }),
      });
      await refreshUser();
      setMessage("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profile update failed.");
    }
  };

  const activeBookings = bookings.filter(
    (b) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)
  );
  const pastBookings = bookings.filter((b) =>
    ["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)
  );

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      {/* Charcoal Header Band */}
      <section className="border-b border-[#25282C] bg-[#101214] text-[#F4F1EA]">
        <div className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#EF233C]">
                <AxionMark variant="dark" className="h-3.5 w-auto" />
                <span>Your Personal Garage</span>
              </p>
              <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white">
                Welcome back, {user?.first_name || user?.username}
              </h1>
              <p className="mt-1 text-xs text-[#9A9FA6]">
                Manage your upcoming bay visits, saved vehicles, service reminders, and invoices.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {isPushSupported() && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await enableMobilePushAlerts({ phone: user?.phone || "" });
                    if (res.ok) setMessage(res.message);
                    else setError(res.message);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 py-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <Bell className="h-4 w-4 text-sky-300" /> Mobile Alerts
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSupportModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#151820]/5 px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:bg-[#151820]/10"
              >
                Need Help?
              </button>
              <Link
                to="/offers"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#151820]/5 px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:bg-[#151820]/10"
              >
                <Gift className="h-4 w-4 text-[#EF233C]" /> My Offers
              </Link>
              <Link
                to="/credits"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#151820]/5 px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:bg-[#151820]/10"
              >
                <Coins className="h-4 w-4 text-[#EF233C]" /> My Credits
              </Link>
              <Link
                to="/book"
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                <Plus className="h-4 w-4" /> New Booking
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10">
        {/* Quick Garage Overview Strip */}
        <div className="grid gap-4 sm:grid-cols-3">
          <SpotlightCard hoverLift={false} className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
              Active Visits
            </p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-[#EF233C]">
              {activeBookings.length}
            </p>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {activeBookings[0]
                ? `Next: ${activeBookings[0].scheduled_date} at ${activeBookings[0].start_time.slice(0, 5)}`
                : "No upcoming bays reserved"}
            </p>
          </SpotlightCard>
          <SpotlightCard hoverLift={false} className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
              Completed Services
            </p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-[#F8FAFC]">
              {pastBookings.filter((b) => b.status === "COMPLETED").length}
            </p>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {pastBookings.length} total recorded visits
            </p>
          </SpotlightCard>
          <SpotlightCard hoverLift={false} className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
              Saved Vehicles
            </p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-[#F8FAFC]">{vehicles.length}</p>
            <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
              {vehicles[0]
                ? `${vehicles[0].brand} ${vehicles[0].model}`
                : "Add a vehicle for 1-click booking"}
            </p>
          </SpotlightCard>
        </div>

        {/* Tabs */}
        <div className="mt-6">
          <SpringTabs
            layoutId="customer-dashboard-pill"
            activeId={tab}
            onChange={setTab}
            items={[
              { id: "bookings", label: "Bookings & Status", icon: Calendar },
              { id: "vehicles", label: "My Vehicles", icon: Car },
              { id: "reminders", label: "Maintenance Reminders", icon: Bell },
              { id: "profile", label: "Profile Settings", icon: UserIcon },
            ]}
          />
        </div>

        {message && (
          <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-500/12 p-3 text-xs font-medium text-emerald-300">
            {message}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-rose-500/15 p-3 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {tab === "bookings" && (
          <div className="mt-6 space-y-8">
            <div>
              <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                Upcoming &amp; Active Bookings ({activeBookings.length})
              </h2>
              {loading ? (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {[1, 2].map((sk) => (
                    <div key={sk} className="h-48 animate-pulse rounded-xl border border-white/10 bg-[#12141A]" />
                  ))}
                </div>
              ) : activeBookings.length === 0 ? (
                <div className="editorial-card mt-3 p-6 text-sm text-[#94A3B8]">
                  No active appointments.{" "}
                  <Link to="/book" className="font-semibold text-[#FF4D63] underline">
                    Schedule your next service
                  </Link>
                  .
                </div>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {activeBookings.map((b) => {
                    const stageIdx = ["PENDING", "ACCEPTED", "ARRIVED", "IN_PROGRESS", "COMPLETED"].indexOf(b.status);
                    return (
                    <SpotlightCard key={b.id} hoverLift={false} className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono-num text-sm font-bold text-[#FF4D63]">
                            {b.booking_reference}
                          </p>
                          <p className="font-display text-base font-bold text-[#F8FAFC]">
                            {b.vehicle_snapshot.brand} {b.vehicle_snapshot.model}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <StatusBadge status={b.status} />
                          <PaymentBadge status={b.payment_status} />
                        </div>
                      </div>

                      {stageIdx >= 0 && (
                        <div className="mt-3.5 grid grid-cols-5 gap-1.5">
                          {["Requested", "Confirmed", "Arrived", "In Bay", "Ready"].map((label, idx) => (
                            <div key={label} className="text-center">
                              <div
                                className={`h-1 rounded-full ${
                                  idx <= stageIdx ? "bg-[#EF233C]" : "bg-[#E6DFD3]"
                                }`}
                              />
                              <span
                                className={`mt-1 block text-[10px] ${
                                  idx <= stageIdx ? "font-semibold text-[#F8FAFC]" : "text-[#7A7E84]"
                                }`}
                              >
                                {label}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3.5 space-y-1 text-xs text-[#CBD5E1]">
                        <p>
                          <strong>Appointment:</strong>{" "}
                          <span className="font-mono-num">
                            {b.scheduled_date} at {b.start_time.slice(0, 5)} ({b.total_duration_minutes} mins)
                          </span>
                          {b.assigned_bay_name ? ` • Bay: ${b.assigned_bay_name}` : ""}
                        </p>
                        <p>
                          <strong>Services:</strong>{" "}
                          {b.items.map((i) => i.service_name_snapshot).join(", ")}
                        </p>
                        {(b.pickup_drop_preference === "PICKUP_AND_DROP" || b.pickup_dispatch) && (
                          <div className="mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[11px] text-sky-100 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold uppercase tracking-wider text-sky-300">
                                Pickup &amp; Drop
                              </span>
                              {b.pickup_pin && (
                                <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono-num font-bold text-amber-200">
                                  PIN: {b.pickup_pin}
                                </span>
                              )}
                            </div>
                            {b.pickup_address && (
                              <p className="text-[#CBD5E1] truncate">{b.pickup_address}</p>
                            )}
                            {b.pickup_dispatch ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <span>
                                  {b.pickup_dispatch.stage.replaceAll("_", " ")} &bull;{" "}
                                  <strong>{b.pickup_dispatch.driver_name}</strong>
                                </span>
                                {b.pickup_dispatch.driver_phone && (
                                  <a
                                    href={`tel:${b.pickup_dispatch.driver_phone}`}
                                    className="rounded bg-sky-600 px-2 py-0.5 font-semibold text-white hover:bg-sky-500"
                                  >
                                    Call Driver
                                  </a>
                                )}
                              </div>
                            ) : (
                              <p className="text-sky-200/80">Driver assignment pending</p>
                            )}
                          </div>
                        )}
                        <p>
                          <strong>Bill Total:</strong>{" "}
                          <span className="font-mono-num font-bold text-[#F8FAFC]">
                            {currency}
                            {Number(b.total_amount).toLocaleString()}
                          </span>
                        </p>
                      </div>

                      {b.pickup_drop_preference === "PICKUP_AND_DROP" && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                          {b.pickup_pin && ["PENDING", "ACCEPTED", "RESCHEDULED"].includes(b.status) && (
                            <>
                              <span className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-mono-num font-bold text-sky-300">
                                Pickup PIN: {b.pickup_pin}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRegeneratePin(b.booking_reference, "pickup")}
                                className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:bg-white/10"
                              >
                                Regenerate PIN
                              </button>
                              {b.pickup_pin_locked_until && Date.parse(b.pickup_pin_locked_until) > Date.now() && (
                                <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-300">
                                  Alert: PIN locked after 5 wrong attempts — tap Regenerate PIN
                                </span>
                              )}
                            </>
                          )}
                          {b.pickup_dispatch?.stage === "OUT_FOR_PICKUP" && (
                            <span className="inline-flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-200">
                              Driver {b.pickup_dispatch.driver_name || "Axion"} on the way
                              {b.pickup_dispatch.driver_phone && (
                                <a
                                  href={`tel:${b.pickup_dispatch.driver_phone}`}
                                  className="underline text-amber-300 hover:text-white"
                                >
                                  Call Driver
                                </a>
                              )}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                        <Link
                          to={`/track?ref=${b.booking_reference}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#17191B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#EF233C]"
                        >
                          Track Live
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleRef(b.booking_reference);
                            setReqDate(b.scheduled_date);
                            setReqTime(b.start_time.slice(0, 5));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151820] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:border-[#17191B]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelRef(b.booking_reference)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/25"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleViewInvoice(b.booking_reference)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151820] px-3 py-1.5 text-xs font-medium text-[#FF4D63] hover:border-slate-400"
                        >
                          <FileText className="h-3.5 w-3.5" /> Invoice
                        </button>
                      </div>
                    </SpotlightCard>
                  );
                  })}
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  Service History ({pastBookings.length})
                </h2>
                {pastBookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPastBookings((v) => !v)}
                    className="rounded-lg border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
                  >
                    {showPastBookings ? "Hide History" : `Show History (${pastBookings.length})`}
                  </button>
                )}
              </div>
              {showPastBookings && (
              pastBookings.length === 0 ? (
                <div className="editorial-card mt-3 p-6 text-sm text-[#94A3B8]">
                  No completed or past bookings yet. Completed, cancelled, or rejected services will appear here.
                </div>
              ) : (
              <div className="mt-3 space-y-3">
                {(showAllPastBookings ? pastBookings : pastBookings.slice(0, 5)).map((b) => (
                  <div
                    key={b.id}
                    className="editorial-card flex flex-wrap items-center justify-between gap-4 p-4 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-num font-bold text-[#F8FAFC]">
                          {b.booking_reference}
                        </span>
                        <StatusBadge status={b.status} />
                        <PaymentBadge status={b.payment_status} />
                      </div>
                      <p className="mt-1 text-xs text-[#94A3B8]">
                        {b.vehicle_snapshot.brand} {b.vehicle_snapshot.model} &bull;{" "}
                        {b.scheduled_date} &bull;{" "}
                        {b.items.map((i) => i.service_name_snapshot).join(", ")}
                        {b.items.some((i) => i.warranty_label) && (
                          <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {b.items.find((i) => i.warranty_label)?.warranty_label}
                          </span>
                        )}
                      </p>
                      {b.pickup_drop_preference === "PICKUP_AND_DROP" && b.status === "COMPLETED" && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          {b.drop_pin && b.pickup_dispatch?.stage !== "DELIVERED" && (
                            <>
                              <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-mono-num font-bold text-emerald-300">
                                Drop-Off Delivery PIN: {b.drop_pin}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRegeneratePin(b.booking_reference, "drop")}
                                className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:bg-white/10"
                              >
                                Regenerate PIN
                              </button>
                              {b.drop_pin_locked_until && Date.parse(b.drop_pin_locked_until) > Date.now() && (
                                <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-300">
                                  Alert: Drop PIN locked after 5 wrong attempts — tap Regenerate PIN
                                </span>
                              )}
                            </>
                          )}
                          {b.pickup_dispatch?.stage === "DELIVERED" && (
                            <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                              Delivered ✓
                            </span>
                          )}
                        </div>
                      )}
                      {(b.extra_item_requests || []).length > 0 && (
                        <div className="mt-3 space-y-2">
                          {(b.extra_item_requests || []).map((req) => (
                            <div
                              key={req.id}
                              className={`rounded-lg border px-3 py-2 text-xs ${
                                req.status === "PENDING"
                                  ? "border-amber-500/40 bg-amber-500/10"
                                  : "border-white/10 bg-[#151820]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-[#F8FAFC]">
                                  Extra Work: {req.name} ({currency}
                                  {Number(req.price).toLocaleString()})
                                  {req.warranty_label ? ` • ${req.warranty_label}` : ""}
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
                                  {req.status === "PENDING" ? "APPROVAL NEEDED" : req.status}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#94A3B8]">Reason: {req.reason}</p>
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
                                  className="mt-1.5 h-20 w-28 rounded border border-white/15 object-cover"
                                />
                              )}
                              {req.customer_note && (
                                <p className="mt-1 text-[11px] text-[#CBD5E1]">Your note: {req.customer_note}</p>
                              )}
                              {req.status === "PENDING" && (
                                <div className="mt-2 space-y-2">
                                  <input
                                    type="text"
                                    value={extraNotes[req.id] || ""}
                                    onChange={(e) =>
                                      setExtraNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                                    }
                                    placeholder="Optional note (e.g. Next service me karwayenge)"
                                    className="input-editorial w-full py-1 text-[11px]"
                                  />
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRespondExtraItem(b.booking_reference, req.id, "APPROVE")
                                      }
                                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                                    >
                                      Approve &amp; Add to Bill
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRespondExtraItem(b.booking_reference, req.id, "REJECT")
                                      }
                                      className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25"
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
                      {(b.before_photo || b.after_photo) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {b.before_photo && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  src: b.before_photo || "",
                                  label: `${b.booking_reference} — Before Service`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-2 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
                            >
                              <img
                                src={b.before_photo}
                                alt="Before"
                                className="h-6 w-8 rounded object-cover"
                              />
                              <span>Before</span>
                            </button>
                          )}
                          {b.after_photo && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  src: b.after_photo || "",
                                  label: `${b.booking_reference} — After Service`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:border-emerald-400"
                            >
                              <img
                                src={b.after_photo}
                                alt="After"
                                className="h-6 w-8 rounded object-cover"
                              />
                              <span>After</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num font-bold text-[#F8FAFC]">
                        {currency}
                        {Number(b.total_amount).toLocaleString()}
                      </span>
                      {b.status === "COMPLETED" && !(b as Booking & { has_review?: boolean }).has_review && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewRef(b.booking_reference);
                            setReviewRating(5);
                            setReviewComment("");
                          }}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                        >
                          Rate Service
                        </button>
                      )}
                      {b.status === "COMPLETED" && b.payment_status !== "PAID" && (
                        <Link
                          to={`/track?ref=${b.booking_reference}&pay=1`}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-[#090A0D] hover:bg-amber-400"
                        >
                          Pay Now
                        </Link>
                      )}
                      {b.status === "COMPLETED" && (settings?.google_review_url || settings?.google_maps_url) && (
                        <a
                          href={settings.google_review_url || settings.google_maps_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Google Review
                        </a>
                      )}
                      {b.status === "COMPLETED" && b.payment_status === "PAID" && (
                        b.google_review_claim ? (
                          <span
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                              b.google_review_claim.status === "APPROVED"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : b.google_review_claim.status === "REVOKED" ||
                                  b.google_review_claim.status === "REJECTED"
                                ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                                : "border-amber-500/35 bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {b.google_review_claim.status === "APPROVED"
                              ? `Thanks for review! +${b.google_review_claim.reward_credits} Coins ✓`
                              : `Review Coins: ${b.google_review_claim.status}`}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={gReviewNames[b.booking_reference] || ""}
                              onChange={(e) =>
                                setGReviewNames((prev) => ({
                                  ...prev,
                                  [b.booking_reference]: e.target.value,
                                }))
                              }
                              placeholder="Google Reviewer Name"
                              className="input-editorial w-36 py-1 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleClaimGoogleReview(b.booking_reference)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Claim +{reviewBonus} Coins
                            </button>
                          </div>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => handleViewInvoice(b.booking_reference)}
                        className="rounded-lg border border-white/10 bg-[#151820] px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] hover:border-slate-400"
                      >
                        View Invoice
                      </button>
                    </div>
                  </div>
                ))}
                {pastBookings.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllPastBookings((v) => !v)}
                    className="w-full rounded-lg border border-white/10 bg-[#151820] py-2 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400"
                  >
                    {showAllPastBookings ? "Show Latest 5" : `Show All History (${pastBookings.length})`}
                  </button>
                )}
              </div>
              )
              )}
            </div>
          </div>
        )}

        {tab === "vehicles" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleAddVehicle} className="editorial-card space-y-4 p-6 lg:col-span-5">
              <h2 className="font-display text-lg font-bold text-[#F8FAFC]">Add Vehicle Profile</h2>
              <select
                value={vTypeId}
                onChange={(e) => setVTypeId(Number(e.target.value))}
                className="input-editorial"
              >
                {vehicleTypes.map((vt) => (
                  <option key={vt.id} value={vt.id}>
                    {vt.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Brand (e.g. Honda)"
                value={vBrand}
                onChange={(e) => setVBrand(e.target.value)}
                className="input-editorial"
              />
              <input
                type="text"
                required
                placeholder="Model (e.g. Civic)"
                value={vModel}
                onChange={(e) => setVModel(e.target.value)}
                className="input-editorial"
              />
              <input
                type="text"
                placeholder="Registration Number"
                value={vReg}
                onChange={(e) => setVReg(e.target.value)}
                className="input-editorial font-mono-num uppercase"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Fuel (Petrol/EV)"
                  value={vFuel}
                  onChange={(e) => setVFuel(e.target.value)}
                  className="input-editorial"
                />
                <input
                  type="number"
                  placeholder="Mileage km"
                  value={vMileage}
                  onChange={(e) => setVMileage(e.target.value)}
                  className="input-editorial font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="btn-primary w-full py-2.5 text-sm"
              >
                Save Vehicle
              </button>
            </form>

            <div className="space-y-3 lg:col-span-7">
              {vehicles.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  No saved vehicles yet.
                </div>
              ) : (
                vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="editorial-card flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-base font-bold text-[#F8FAFC]">
                          {v.brand} {v.model}
                        </p>
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#090A0D] px-2 py-0.5 text-[11px] font-medium text-[#F8FAFC]">
                          <VehicleIcon type={v.vehicle_type_slug || v.vehicle_type_name} className="h-3.5 w-3.5 text-[#EF233C]" />
                          {v.vehicle_type_name}
                        </span>
                        {v.registration_number && (
                          <span className="rounded border border-white/10 bg-[#151820] px-2 py-0.5 font-mono-num text-[11px] font-semibold tracking-wider text-[#FF4D63] uppercase">
                            {v.registration_number}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#94A3B8]">
                        {v.fuel_type || "Fuel not specified"}
                        {v.mileage_km ? ` • ${v.mileage_km.toLocaleString()} km odometer` : ""}
                      </p>
                      {(() => {
                        const completedForVeh = bookings
                          .filter(
                            (b) =>
                              b.status === "COMPLETED" &&
                              (b.vehicle === v.id ||
                                (v.registration_number &&
                                  b.vehicle_snapshot?.registration_number?.toUpperCase() ===
                                    v.registration_number.toUpperCase()))
                          )
                          .sort(
                            (a, b) =>
                              new Date(b.scheduled_date).getTime() - new Date(a.scheduled_date).getTime()
                          );
                        const latest = completedForVeh[0];
                        if (!latest) return null;
                        const daysSince = Math.max(
                          0,
                          Math.floor(
                            (Date.now() - new Date(latest.scheduled_date).getTime()) / (1000 * 60 * 60 * 24)
                          )
                        );
                        const dueIn = 90 - daysSince;
                        return (
                          <p className="mt-1 inline-flex items-center gap-1.5 rounded border border-white/10 bg-[#090A0D] px-2 py-0.5 text-[10px] text-[#CBD5E1]">
                            <span>Last Serviced: {new Date(latest.scheduled_date).toLocaleDateString()}</span>
                            <span>&bull;</span>
                            <span className={dueIn <= 0 ? "font-semibold text-amber-300" : "text-emerald-300"}>
                              {dueIn <= 0 ? "Next Care Due Now" : `Next Care in ${dueIn}d`}
                            </span>
                          </p>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedVehicleHistoryId((prev) => (prev === v.id ? null : v.id))
                        }
                        className="rounded-lg border border-white/10 bg-[#151820] px-3 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                      >
                        {selectedVehicleHistoryId === v.id ? "Hide History" : "Service History"}
                      </button>
                      <Link
                        to={`/book?vehicle_type=${encodeURIComponent(v.vehicle_type_slug || "car")}`}
                        className="rounded-lg border border-[#EF233C]/40 bg-[#EF233C]/12 px-3 py-1.5 text-xs font-semibold text-[#FF4D63] hover:bg-[#EF233C]/25"
                      >
                        Book Service
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteVehId(v.id)}
                        aria-label="Remove vehicle"
                        className="rounded-lg p-2 text-[#6B7075] hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {selectedVehicleHistoryId === v.id && (
                      <div className="mt-3 w-full border-t border-white/10 pt-3 text-xs">
                        {(() => {
                          const vReg = (v.registration_number || "").trim().toLowerCase();
                          const vModel = `${v.brand} ${v.model}`.trim().toLowerCase();
                          const vHist = bookings.filter((b) => {
                            const bReg = (b.vehicle_snapshot?.registration_number || "").trim().toLowerCase();
                            const bModel = `${b.vehicle_snapshot?.brand || ""} ${b.vehicle_snapshot?.model || ""}`.trim().toLowerCase();
                            return (vReg && bReg && vReg === bReg) || (vModel && bModel && vModel === bModel);
                          });
                          if (vHist.length === 0) {
                            return <p className="text-[#94A3B8]">No workshop visits recorded for this vehicle yet.</p>;
                          }
                          return (
                            <ul className="space-y-2">
                              {vHist.map((hb) => (
                                <li key={hb.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] px-3 py-2">
                                  <div>
                                    <span className="font-mono-num font-bold text-[#FF4D63]">{hb.booking_reference}</span>
                                    <span className="ml-2 text-[#CBD5E1]">{hb.scheduled_date} &bull; {hb.items.map((i) => i.service_name_snapshot).join(", ")}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <StatusBadge status={hb.status} />
                                    <button
                                      type="button"
                                      onClick={() => handleViewInvoice(hb.booking_reference)}
                                      className="font-semibold text-[#FF4D63] underline"
                                    >
                                      Invoice
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "reminders" && (
          <div className="mt-6 space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              {reminders.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  Save a vehicle in My Vehicles to see recommended wash and servicing dates here.
                </div>
              ) : (
                reminders.map((r) => (
                  <div key={r.vehicle_id} className="editorial-card p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-[#F8FAFC]">{r.vehicle_label}</h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          r.due_status === "DUE_SOON"
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                            : "border-emerald-500/40 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        {r.due_status.replace("_", " ")}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[#CBD5E1]">{r.message}</p>
                    {r.last_service_date && (
                      <p className="mt-2 font-mono-num text-xs text-[#6B7075]">
                        Last recorded service: {r.last_service_date} ({r.days_since_service} days ago)
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            <div id="notifications" className="editorial-card p-5">
              <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                Notification Centre ({notifications.length})
              </h3>
              {notifications.length === 0 ? (
                <p className="mt-2 text-xs text-[#94A3B8]">
                  No booking or payment notifications yet. Updates will appear here automatically.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5 text-xs">
                  {notifications.map((n) => (
                    <li
                      key={n.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] px-3.5 py-2.5"
                    >
                      <div>
                        <span className="font-mono-num font-bold text-[#FF4D63]">
                          {n.booking_reference}
                        </span>{" "}
                        <span className="font-semibold text-[#F8FAFC]">
                          &bull; {n.action.replaceAll("_", " ")}
                        </span>
                        <p className="mt-0.5 text-[#94A3B8]">{n.message}</p>
                      </div>
                      <span className="font-mono-num text-[10px] text-[#6B7075]">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === "profile" && (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleSaveProfile} className="editorial-card space-y-4 p-6 lg:col-span-7">
              <h2 className="font-display text-lg font-bold text-[#F8FAFC]">Customer Profile</h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={pFirstName}
                  onChange={(e) => setPFirstName(e.target.value)}
                  placeholder="First Name"
                  className="input-editorial px-3 py-2.5 text-sm"
                />
                <input
                  type="text"
                  value={pLastName}
                  onChange={(e) => setPLastName(e.target.value)}
                  placeholder="Last Name"
                  className="input-editorial px-3 py-2.5 text-sm"
                />
              </div>
              <input
                type="tel"
                value={pPhone}
                onChange={(e) => setPPhone(e.target.value)}
                placeholder="Phone"
                className="input-editorial px-3 py-2.5 font-mono-num text-sm"
              />
              <textarea
                rows={2}
                value={pAddress}
                onChange={(e) => setPAddress(e.target.value)}
                placeholder="Pickup / Drop Address"
                className="input-editorial px-3 py-2.5 text-sm"
              />
              <input
                type="tel"
                value={pWhatsappPhone}
                onChange={(e) => setPWhatsappPhone(e.target.value)}
                placeholder="WhatsApp Phone (for PDF invoices)"
                className="input-editorial px-3 py-2.5 font-mono-num text-sm"
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={pWhatsappOptIn}
                  onChange={(e) => setPWhatsappOptIn(e.target.checked)}
                  className="accent-[#0F172A]"
                />
                Receive invoices and booking alerts via WhatsApp
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={pReminders}
                  onChange={(e) => setPReminders(e.target.checked)}
                  className="accent-[#0F172A]"
                />
                Enable periodic maintenance reminders
              </label>
              <button
                type="submit"
                className="btn-primary px-6 py-2.5 text-sm"
              >
                Save Changes
              </button>
            </form>

            <div className="editorial-card space-y-4 p-6 lg:col-span-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#EF233C]">
                Help &amp; Studio Support
              </p>
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Need Assistance With a Visit?
              </h3>
              <p className="text-xs leading-relaxed text-[#94A3B8]">
                Reach our floor desk directly for pickup coordination, reschedule requests, or
                service recommendations.
              </p>
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0D0F14] p-4 text-xs">
                <p className="text-[#CBD5E1]">
                  <span className="text-[#94A3B8]">Studio Address:</span>{" "}
                  {settings?.address || "Plot 42, Motorcraft Tech Park, Indiranagar, Bengaluru"}
                </p>
                <p className="font-mono-num text-[#CBD5E1]">
                  <span className="font-sans text-[#94A3B8]">Desk Phone:</span>{" "}
                  {settings?.phone || "+91 80 4123 9900"}
                </p>
                <p className="text-[#CBD5E1]">
                  <span className="text-[#94A3B8]">Support Email:</span>{" "}
                  {settings?.email || "support@axionautoworks.local"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <Link to="/advisor" className="btn-outline px-4 py-2 text-xs">
                  Open AI Service Advisor
                </Link>
                <Link to="/track" className="btn-primary px-4 py-2 text-xs">
                  Track Active Booking
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Reschedule Modal */}
        {rescheduleRef && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleRequestReschedule}
              className="editorial-card w-full max-w-md space-y-4 p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Request Reschedule ({rescheduleRef})
              </h3>
              <input
                type="date"
                required
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                className="input-editorial font-mono-num"
              />
              <input
                type="time"
                required
                value={reqTime}
                onChange={(e) => setReqTime(e.target.value)}
                className="input-editorial font-mono-num"
              />
              <textarea
                rows={2}
                placeholder="Reason or preferred window"
                value={reqNote}
                onChange={(e) => setReqNote(e.target.value)}
                className="input-editorial"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleRef(null)}
                  className="btn-outline px-4 py-2 text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="btn-primary px-4 py-2 text-xs"
                >
                  Send Request
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Corporate Tax Invoice Modal */}
        {invoice && (
          <CorporateInvoiceModal
            invoice={invoice}
            settings={settings}
            currency={currency}
            onClose={() => setInvoice(null)}
          />
        )}

        {/* Review Modal */}
        {reviewRef && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleSubmitReview}
              className="editorial-card w-full max-w-md space-y-4 p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Rate Your Service ({reviewRef})
              </h3>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className={`rounded-lg border px-3 py-1.5 font-mono-num text-xs font-bold ${
                      reviewRating >= star
                        ? "border-[#EF233C] bg-[#EF233C] text-white"
                        : "border-white/15 bg-[#151820] text-[#94A3B8]"
                    }`}
                  >
                    {star} ★
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                required
                placeholder="Share how your vehicle looks and runs..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                className="input-editorial"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewRef(null)}
                  className="btn-outline px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary px-4 py-2 text-xs">
                  Submit Review
                </button>
              </div>
            </form>
          </div>
        )}
        {/* Cancel Booking Confirmation Modal */}
        {confirmCancelRef && (
          <div
            onClick={() => setConfirmCancelRef(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="editorial-card w-full max-w-sm space-y-4 p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Cancel Booking {confirmCancelRef}?
              </h3>
              <p className="text-xs text-[#94A3B8]">
                Any redeemed loyalty credits will be automatically refunded to your wallet. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancelRef(null)}
                  className="btn-outline px-4 py-2 text-xs"
                >
                  Keep Booking
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ref = confirmCancelRef;
                    setConfirmCancelRef(null);
                    handleCancelBooking(ref);
                  }}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500"
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Vehicle Confirmation Modal */}
        {confirmDeleteVehId !== null && (
          <div
            onClick={() => setConfirmDeleteVehId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="editorial-card w-full max-w-sm space-y-4 p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Remove Saved Vehicle?
              </h3>
              <p className="text-xs text-[#94A3B8]">
                This removes the vehicle from your quick-book garage. Past bookings and invoices will remain intact.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteVehId(null)}
                  className="btn-outline px-4 py-2 text-xs"
                >
                  Keep Vehicle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmDeleteVehId;
                    setConfirmDeleteVehId(null);
                    handleDeleteVehicle(id);
                  }}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Support / Callback Modal */}
        {showSupportModal && (
          <div
            onClick={() => setShowSupportModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!supportMessage.trim()) return;
                try {
                  await apiRequest("/support/callback/", {
                    method: "POST",
                    body: JSON.stringify({
                      name: `${user?.first_name || ""} ${user?.last_name || ""}`.trim(),
                      phone: user?.phone || pPhone,
                      email: user?.email,
                      message: supportMessage.trim(),
                    }),
                  });
                  setMessage("Callback request sent! Our workshop team will contact you shortly.");
                  setSupportMessage("");
                  setShowSupportModal(false);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Unable to submit request.");
                }
              }}
              className="editorial-card w-full max-w-md space-y-4 p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Customer Support &amp; Callback
              </h3>
              <p className="text-xs text-[#94A3B8]">
                Studio Hotline: {settings?.phone || "+91 80 4123 9900"} &bull; Need help with a booking or invoice? Send us a quick message below.
              </p>
              <textarea
                rows={3}
                required
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Describe how we can assist you..."
                className="input-editorial"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  className="btn-outline px-4 py-2 text-xs"
                >
                  Close
                </button>
                <button type="submit" className="btn-primary px-4 py-2 text-xs">
                  Request Callback
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
      {photoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0F1117] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#F8FAFC]">{photoPreview.label}</p>
              <div className="flex items-center gap-2">
                <a
                  href={photoPreview.src}
                  download="axion-workshop-photo.jpg"
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPhotoPreview(null)}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-[#CBD5E1] hover:text-white"
                >
                  Close
                </button>
              </div>
            </div>
            <img
              src={photoPreview.src}
              alt={photoPreview.label}
              className="max-h-[75vh] w-full rounded-xl bg-black object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
