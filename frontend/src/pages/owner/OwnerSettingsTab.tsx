import React, { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Save } from "lucide-react";
import { apiRequest } from "../../api/client";
import { useSettings } from "../../context/SettingsContext";
import { compressImageFile } from "../../utils/imageCompress";
import type { NotificationLog, ServiceBay, StaffProfile } from "../../types";

interface AdminSettingsShape {
  garage_name: string;
  tagline: string;
  logo_url?: string;
  brand_color?: string;
  default_theme?: "dark" | "light";
  address: string;
  google_maps_url: string;
  google_review_url?: string;
  google_review_bonus_credits?: string | number;
  gstin?: string;
  phone: string;
  email: string;
  tax_percentage: string;
  slot_interval_minutes: number;
  max_concurrent_bookings: number;
  enabled_payment_methods: string[];
  require_payment_before_booking: boolean;
  deposit_percentage: string;
  upi_id?: string;
  upi_payee_name?: string;
  cancellation_policy: string;
  pickup_drop_fee?: string;
  free_pickup_min_bill?: string;
  garage_lat?: string;
  garage_lng?: string;
  garage_pincode?: string;
  pickup_base_fee?: string;
  pickup_base_km?: string;
  pickup_per_km_rate?: string;
  pickup_max_radius_km?: string;
  pickup_road_factor?: string;
  pickup_allowed_pincodes?: string;
  free_pickup_for_pass_holders?: boolean;
  require_pickup_pin_for_arrived?: boolean;
  booking_rules?: {
    allow_pickup_drop?: boolean;
    allow_guest_booking?: boolean;
    max_advance_days?: number;
    sound_notifications_enabled?: boolean;
    free_cancellation_hours?: number;
  };
  notification_settings?: {
    email_enabled?: boolean;
    owner_notify_email?: string;
    whatsapp_enabled?: boolean;
    auto_send_whatsapp_invoice?: boolean;
  };
}

export const OwnerSettingsTab: React.FC = () => {
  const { reloadSettings } = useSettings();
  const [form, setForm] = useState<AdminSettingsShape | null>(null);
  const [bays, setBays] = useState<ServiceBay[]>([]);
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [showNotificationLog, setShowNotificationLog] = useState(false);
  const [showPickupDistance, setShowPickupDistance] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // New bay
  const [bayName, setBayName] = useState("");
  const [bayCode, setBayCode] = useState("");
  // New staff
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffRole, setStaffRole] = useState<"TECHNICIAN" | "MANAGER">("TECHNICIAN");
  const [staffPassword, setStaffPassword] = useState("");

  const loadData = useCallback(async () => {
    const [s, b, st, notifs] = await Promise.all([
      apiRequest<AdminSettingsShape>("/admin/settings/"),
      apiRequest<ServiceBay[]>("/admin/bays/"),
      apiRequest<StaffProfile[]>("/auth/staff/").catch(() => []),
      apiRequest<NotificationLog[]>("/admin/notifications/"),
    ]);
    setForm(s);
    setBays(b);
    setStaffList(st);
    setNotifications(notifs);
  }, []);

  useEffect(() => {
    loadData().catch((e) => setErr(e instanceof Error ? e.message : "Unable to load settings."));
  }, [loadData]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setMsg("");
    setErr("");
    try {
      await apiRequest("/admin/settings/", {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      await reloadSettings();
      setMsg("Garage business settings updated.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save settings.");
    }
  };

  const handleAddBay = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiRequest("/admin/bays/", {
        method: "POST",
        body: JSON.stringify({ name: bayName.trim(), code: bayCode.trim().toUpperCase(), is_active: true }),
      });
      setBayName("");
      setBayCode("");
      setMsg("Service bay added.");
      loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add service bay.");
    }
  };

  const handleToggleBay = async (bay: ServiceBay) => {
    setMsg("");
    setErr("");
    try {
      await apiRequest(`/admin/bays/${bay.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !bay.is_active }),
      });
      setMsg(`Bay ${bay.code} ${bay.is_active ? "deactivated" : "activated"}.`);
      loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update bay status.");
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiRequest("/auth/staff/", {
        method: "POST",
        body: JSON.stringify({
          display_name: staffName.trim(),
          email: staffEmail.trim(),
          role: staffRole,
          password: staffPassword,
        }),
      });
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("");
      setMsg("Staff member added.");
      loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add staff member.");
    }
  };

  const togglePaymentMethod = (m: string) => {
    if (!form) return;
    const exists = form.enabled_payment_methods.includes(m);
    const next = exists
      ? form.enabled_payment_methods.filter((x) => x !== m)
      : [...form.enabled_payment_methods, m];
    if (next.length === 0) return;
    setForm({ ...form, enabled_payment_methods: next });
  };

  if (!form) {
    return <p className="text-sm text-[#94A3B8]">Loading garage administration settings...</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form onSubmit={handleSaveSettings} className="editorial-card space-y-4 p-6 lg:col-span-7">
        <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
          Garage Identity, Tax &amp; Booking Rules
        </h3>
        {msg && <p className="text-xs font-medium text-emerald-300">{msg}</p>}
        {err && <p className="text-xs font-medium text-rose-300">{err}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-[#0D0F14] p-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-[#17191B]">
              {form.logo_url ? (
                <img
                  src={form.logo_url}
                  alt={form.garage_name || "Garage logo"}
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <span className="font-display text-sm font-extrabold text-white">
                  {(form.garage_name || "AA")
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || "")
                    .join("") || "AA"}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-[200px]">
              <p className="text-xs font-semibold text-[#F8FAFC]">Garage Logo (Optional)</p>
              <p className="text-[11px] text-[#94A3B8]">
                Upload your studio logo for Navbar, Owner Console &amp; Invoice. Blank uses your Garage Name initials.
              </p>
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/10 bg-[#151820] px-2.5 py-1 text-[10px] text-[#CBD5E1]">
                {form.logo_url ? (
                  <img src={form.logo_url} alt="" className="h-3.5 w-3.5 rounded-sm object-contain" />
                ) : (
                  <span
                    className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm text-[8px] font-extrabold text-white"
                    style={{ backgroundColor: form.brand_color || "#EF233C" }}
                  >
                    {(form.garage_name || "AA")
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase() || "")
                      .join("") || "AA"}
                  </span>
                )}
                <span className="max-w-[160px] truncate font-medium">
                  {form.garage_name || "Axion Autoworks"} — Tab Preview
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white">
                {form.logo_url ? "Change Logo" : "Upload Logo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const compressed = await compressImageFile(file, 400, 120 * 1024);
                      setForm({ ...form, logo_url: compressed });
                    } catch {
                      setErr("Could not process logo image.");
                    }
                  }}
                />
              </label>
              {form.logo_url && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, logo_url: "" })}
                  className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Garage Name</label>
            <input
              type="text"
              value={form.garage_name}
              onChange={(e) => setForm({ ...form, garage_name: e.target.value })}
              className="input-editorial mt-1 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Business Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="concierge@yourgarage.com"
              className="input-editorial mt-1 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Brand Accent Color</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {[
                { hex: "#EF233C", label: "Crimson" },
                { hex: "#2563EB", label: "Blue" },
                { hex: "#10B981", label: "Emerald" },
                { hex: "#F59E0B", label: "Amber" },
              ].map((c) => {
                const active = (form.brand_color || "#EF233C").toUpperCase() === c.hex;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setForm({ ...form, brand_color: c.hex })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      active
                        ? "border-white bg-white/10 text-white"
                        : "border-white/10 bg-[#0D0F14] text-[#94A3B8] hover:border-white/25"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: c.hex }}
                    />
                    {c.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-3">
              <label className="text-xs font-medium text-[#94A3B8]">Default Website Theme</label>
              <select
                value={form.default_theme || "light"}
                onChange={(e) => setForm({ ...form, default_theme: e.target.value as "dark" | "light" })}
                className="input-editorial mt-1 py-2 text-xs"
              >
                <option value="light">White (Light Mode — Default)</option>
                <option value="dark">Black (Dark Mode)</option>
              </select>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-medium text-[#94A3B8]">Tagline</label>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="input-editorial mt-1 py-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-medium text-[#94A3B8]">Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="input-editorial mt-1 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">GSTIN (Optional)</label>
            <input
              type="text"
              value={form.gstin || ""}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              placeholder="29ABCDE1234F1Z5"
              className="input-editorial mt-1 py-2 font-mono-num uppercase"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Google Review URL (Optional)</label>
            <input
              type="url"
              value={form.google_review_url || ""}
              onChange={(e) => setForm({ ...form, google_review_url: e.target.value })}
              placeholder="https://g.page/r/..."
              className="input-editorial mt-1 py-2"
            />
            {!form.google_review_url?.trim() && (
              <p className="mt-1 text-[10px] text-amber-300">
                Add your Google Maps review link so customers land directly on your review box.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Google Review Bonus (Coins)</label>
            <input
              type="number"
              min={10}
              step={5}
              value={form.google_review_bonus_credits ?? 50}
              onChange={(e) => setForm({ ...form, google_review_bonus_credits: e.target.value })}
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Tax %</label>
            <input
              type="number"
              step="0.01"
              value={form.tax_percentage}
              onChange={(e) => setForm({ ...form, tax_percentage: e.target.value })}
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Max Concurrent Bookings (Fallback)</label>
            <input
              type="number"
              min={1}
              value={form.max_concurrent_bookings}
              onChange={(e) =>
                setForm({ ...form, max_concurrent_bookings: Number(e.target.value) })
              }
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Pickup &amp; Drop Fee (₹)</label>
            <input
              type="number"
              min={0}
              value={form.pickup_drop_fee ?? "99.00"}
              onChange={(e) => setForm({ ...form, pickup_drop_fee: e.target.value })}
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#94A3B8]">Free Pickup Above Bill (₹)</label>
            <input
              type="number"
              min={0}
              value={form.free_pickup_min_bill ?? "1999.00"}
              onChange={(e) => setForm({ ...form, free_pickup_min_bill: e.target.value })}
              className="input-editorial mt-1 py-2 font-mono-num"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={form.booking_rules?.allow_pickup_drop !== false}
                onChange={(e) =>
                  setForm({
                    ...form,
                    booking_rules: { ...(form.booking_rules || {}), allow_pickup_drop: e.target.checked },
                  })
                }
                className="accent-[#0F172A]"
              />
              Enable Pickup &amp; Drop Service on Customer Booking Page
            </label>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-white/10 bg-[#151820] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowPickupDistance((v) => !v)}
              className="flex items-center gap-2 text-left text-xs font-semibold text-[#F8FAFC]"
            >
              <span>Distance-Based Pickup &amp; Drop Pricing (Per-KM &amp; Pincode Rules)</span>
              <span className="rounded border border-white/10 px-2 py-0.5 text-[10px] text-[#94A3B8]">
                {showPickupDistance ? "Hide" : "Configure"}
              </span>
            </button>
            {showPickupDistance && (
            <button
              type="button"
              onClick={() => {
                if (!navigator.geolocation) return;
                navigator.geolocation.getCurrentPosition((pos) => {
                  setForm({
                    ...form,
                    garage_lat: pos.coords.latitude.toFixed(6),
                    garage_lng: pos.coords.longitude.toFixed(6),
                  });
                });
              }}
              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
            >
              Detect Garage GPS
            </button>
            )}
          </div>
          {showPickupDistance && (
          <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Garage Pincode</label>
              <input
                type="text"
                maxLength={6}
                value={form.garage_pincode ?? "390007"}
                onChange={(e) =>
                  setForm({ ...form, garage_pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })
                }
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Garage Latitude</label>
              <input
                type="text"
                value={form.garage_lat ?? "22.3072"}
                onChange={(e) => setForm({ ...form, garage_lat: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Garage Longitude</label>
              <input
                type="text"
                value={form.garage_lng ?? "73.1812"}
                onChange={(e) => setForm({ ...form, garage_lng: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Base Pickup Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={form.pickup_base_fee ?? form.pickup_drop_fee ?? "49"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pickup_base_fee: e.target.value,
                    pickup_drop_fee: e.target.value,
                  })
                }
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Base Included (KM)</label>
              <input
                type="number"
                min={0}
                value={form.pickup_base_km ?? "2"}
                onChange={(e) => setForm({ ...form, pickup_base_km: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Extra Charge (₹/KM)</label>
              <input
                type="number"
                min={0}
                value={form.pickup_per_km_rate ?? "15"}
                onChange={(e) => setForm({ ...form, pickup_per_km_rate: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Max Radius (KM)</label>
              <input
                type="number"
                min={1}
                value={form.pickup_max_radius_km ?? "25"}
                onChange={(e) => setForm({ ...form, pickup_max_radius_km: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">
                Allowed Pincodes (comma-separated, leave blank to allow all within radius)
              </label>
              <input
                type="text"
                value={form.pickup_allowed_pincodes ?? ""}
                onChange={(e) => setForm({ ...form, pickup_allowed_pincodes: e.target.value })}
                placeholder="e.g. 390001, 390007, 390020"
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">
                Road Distance Multiplier (1.25x recommended)
              </label>
              <input
                type="number"
                step="0.05"
                min={1}
                max={2}
                value={form.pickup_road_factor ?? "1.25"}
                onChange={(e) => setForm({ ...form, pickup_road_factor: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={form.free_pickup_for_pass_holders !== false}
              onChange={(e) =>
                setForm({ ...form, free_pickup_for_pass_holders: e.target.checked })
              }
              className="accent-[#0F172A]"
            />
            Free Pickup &amp; Drop for Active Care Pass Holders
          </label>
          <label className="block cursor-pointer text-xs font-medium text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={form.require_pickup_pin_for_arrived !== false}
              onChange={(e) =>
                setForm({ ...form, require_pickup_pin_for_arrived: e.target.checked })
              }
              className="mr-2 accent-[#0F172A]"
            />
            Require Customer Pickup Handover PIN before marking Arrived
          </label>
          </>
          )}
        </div>

        <div>
          <p className="text-xs font-semibold text-[#F8FAFC]">Enabled Payment Methods</p>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            {["PAY_AT_GARAGE", "ONLINE", "DEPOSIT"].map((m) => (
              <label key={m} className="inline-flex cursor-pointer items-center gap-1.5 text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={form.enabled_payment_methods.includes(m)}
                  onChange={() => togglePaymentMethod(m)}
                  className="accent-[#0F172A]"
                />
                {m.replaceAll("_", " ")}
              </label>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Garage UPI ID (VPA)</label>
              <input
                type="text"
                value={form.upi_id ?? "axionautoworks@okaxis"}
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                placeholder="yourgarage@okaxis"
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">UPI Payee Name</label>
              <input
                type="text"
                value={form.upi_payee_name ?? form.garage_name ?? "Axion Autoworks"}
                onChange={(e) => setForm({ ...form, upi_payee_name: e.target.value })}
                placeholder="Axion Autoworks"
                className="input-editorial mt-1 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-[#94A3B8]">Deposit Percentage (%)</label>
              <input
                type="number"
                min={5}
                max={90}
                value={form.deposit_percentage || "25"}
                onChange={(e) => setForm({ ...form, deposit_percentage: e.target.value })}
                className="input-editorial mt-1 px-3 py-1.5 font-mono-num text-xs"
              />
            </div>
          </div>
          {(form.upi_id ?? "axionautoworks@okaxis") === "axionautoworks@okaxis" && (
            <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
              Update your real Garage UPI ID before going live so customer payments reach your bank account.
            </p>
          )}

          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={form.require_payment_before_booking}
              onChange={(e) =>
                setForm({ ...form, require_payment_before_booking: e.target.checked })
              }
              className="accent-[#0F172A]"
            />
            Require online payment/deposit before confirming booking
          </label>
          <label className="mt-2 block cursor-pointer text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              className="mr-2 accent-[#0F172A]"
              checked={Boolean(form.notification_settings?.auto_send_whatsapp_invoice)}
              onChange={(e) =>
                setForm({
                  ...form,
                  notification_settings: {
                    ...(form.notification_settings || {}),
                    auto_send_whatsapp_invoice: e.target.checked,
                  },
                })
              }
            />
            Automatically send WhatsApp invoice after payment confirmation (when credentials configured)
          </label>
        </div>

        <div>
          <label className="text-xs font-medium text-[#94A3B8]">Cancellation Policy</label>
          <textarea
            rows={2}
            value={form.cancellation_policy}
            onChange={(e) => setForm({ ...form, cancellation_policy: e.target.value })}
            className="input-editorial mt-1 py-2 text-xs"
          />
        </div>

        <button
          type="submit"
          className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-xs"
        >
          <Save className="h-4 w-4" /> Save Settings
        </button>
      </form>

      <div className="min-w-0 space-y-5 lg:col-span-5">
        <div className="editorial-card p-5">
          <h3 className="font-display text-base font-bold text-[#F8FAFC]">Service Bays ({bays.length})</h3>
          <ul className="mt-3 space-y-2 text-xs">
            {bays.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between rounded-lg border border-white/10 bg-[#151820] px-3 py-2"
              >
                <span className="font-semibold text-[#F8FAFC]">
                  <span className="font-mono-num">{b.code}</span> — {b.name}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleBay(b)}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    b.is_active
                      ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      : "bg-white/10 text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {b.is_active ? "Active" : "Inactive"}
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={handleAddBay} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
            <input
              type="text"
              required
              placeholder="BAY-04"
              value={bayCode}
              onChange={(e) => setBayCode(e.target.value)}
              className="input-editorial w-full min-w-0 px-2.5 py-1.5 font-mono-num text-xs uppercase"
            />
            <input
              type="text"
              required
              placeholder="New Bay Name"
              value={bayName}
              onChange={(e) => setBayName(e.target.value)}
              className="input-editorial w-full min-w-0 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="btn-primary shrink-0 px-3 py-1.5 text-xs"
            >
              Add
            </button>
          </form>
        </div>

        <div className="editorial-card p-5">
          <h3 className="font-display text-base font-bold text-[#F8FAFC]">
            Staff Roster ({staffList.length})
          </h3>
          <ul className="mt-3 space-y-2 text-xs">
            {staffList.map((st) => (
              <li
                key={st.id}
                className="flex items-center justify-between rounded-lg border border-white/10 bg-[#151820] px-3 py-2"
              >
                <div>
                  <p className="font-semibold text-[#F8FAFC]">{st.display_name}</p>
                  <p className="text-[#94A3B8]">{st.email || st.specialty}</p>
                </div>
                <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-[#CBD5E1]">
                  {st.role}
                </span>
              </li>
            ))}
          </ul>
          <form onSubmit={handleAddStaff} autoComplete="off" className="mt-3 space-y-2 border-t border-white/10 pt-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                autoComplete="off"
                placeholder="Technician / Manager Name"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="input-editorial px-2.5 py-1.5 text-xs"
              />
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as "TECHNICIAN" | "MANAGER")}
                className="input-editorial px-2.5 py-1.5 text-xs"
              >
                <option value="TECHNICIAN">Technician</option>
                <option value="MANAGER">Manager</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="email"
                required
                autoComplete="off"
                placeholder="staff@axion.local"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                className="input-editorial px-2.5 py-1.5 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Password (8+ chars)"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="input-editorial px-2.5 py-1.5 text-xs"
              />
              <button type="submit" className="btn-primary shrink-0 px-3 py-1.5 text-xs">
                Add Staff
              </button>
            </div>
          </form>
        </div>

        <div className="editorial-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#F8FAFC]">
              Recent Notification Dispatch Log
            </h3>
            <button
              type="button"
              onClick={() => setShowNotificationLog((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
            >
              {showNotificationLog ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showNotificationLog ? "Hide Log" : `Show Log (${notifications.length})`}
            </button>
          </div>
          {showNotificationLog && (
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
            {notifications.slice(0, 10).map((n) => (
              <li key={n.id} className="rounded-lg border border-white/10 bg-[#151820] p-2.5">
                <div className="flex justify-between">
                  <span className={`font-semibold ${n.event_type.includes("PAID") ? "text-emerald-400" : "text-[#F8FAFC]"}`}>
                    {n.event_type}
                  </span>
                  <span className="font-mono-num text-[#6B7075]">
                    {n.channel} • {n.status}
                  </span>
                </div>
                <p className="truncate text-[#CBD5E1]">{n.subject}</p>
              </li>
            ))}
          </ul>
          )}
        </div>
      </div>
    </div>
  );
};
