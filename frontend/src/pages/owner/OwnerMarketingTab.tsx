import React, { useCallback, useEffect, useState } from "react";
import { Coins, Copy, Edit3, Gift, Plus, Power, Save, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { apiRequest } from "../../api/client";
import { PhotoCropUploader } from "../../components/PhotoCropUploader";
import { useSettings } from "../../context/SettingsContext";
import type {
  AmcPlan,
  FlagshipOfferConfig,
  LoyaltyConfiguration,
  Offer,
  OfferType,
  Service,
  ServiceCategory,
  VehicleType,
} from "../../types";

interface OfferStats {
  total_offers: number;
  active_offers: number;
  total_redemptions: number;
  total_offer_discount: string;
}

interface CustomerWalletRow {
  id: number;
  email: string;
  name: string;
  phone: string;
  available_balance: string;
}

export const OwnerMarketingTab: React.FC<{ currency: string }> = ({ currency }) => {
  const { reloadSettings } = useSettings();
  const [subTab, setSubTab] = useState<"offers" | "passes" | "flagship" | "loyalty" | "adjustments">("offers");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [amcPlans, setAmcPlans] = useState<AmcPlan[]>([]);
  const [flagship, setFlagship] = useState<FlagshipOfferConfig>({
    is_active: true,
    badge: "Flagship Studio Offer",
    line1: "BUY 1 SERVICE",
    line2: "GET 2ND SERVICE",
    highlight: "50% OFF",
    subtitle: "Valid on Car & Bike Washing, Detailing, and Periodic Services.",
    cta_label: "Apply & Book Now",
    cta_to: "/book",
  });

  // Care Pass form
  const [showPassForm, setShowPassForm] = useState(false);
  const [editingPassId, setEditingPassId] = useState<number | null>(null);
  const [passName, setPassName] = useState("");
  const [passBadge, setPassBadge] = useState("");
  const [passPrice, setPassPrice] = useState("2499");
  const [passDuration, setPassDuration] = useState("12");
  const [passPerks, setPassPerks] = useState("");
  const [passActive, setPassActive] = useState(true);
  const [stats, setStats] = useState<OfferStats | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [loyaltyCfg, setLoyaltyCfg] = useState<LoyaltyConfiguration | null>(null);
  const [customers, setCustomers] = useState<CustomerWalletRow[]>([]);

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Offer form
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("/images/service-wash.jpg");
  const [offerType, setOfferType] = useState<OfferType>("PERCENTAGE");
  const [discountType, setDiscountType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState("20");
  const [minBill, setMinBill] = useState("0");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [startAt, setStartAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return d.toISOString().slice(0, 16);
  });
  const [totalLimit, setTotalLimit] = useState("");
  const [perCustomerLimit, setPerCustomerLimit] = useState("1");
  const [validityDays, setValidityDays] = useState("30");
  const [eligibilityRule, setEligibilityRule] = useState<
    "ALL" | "NEW_CUSTOMERS" | "RETURNING_CUSTOMERS" | "QUALIFIED_ONLY"
  >("ALL");
  const [selectedServices, setSelectedServices] = useState<number[]>([]);
  const [selectedVts, setSelectedVts] = useState<number[]>([]);
  const [selectedTriggerCats, setSelectedTriggerCats] = useState<number[]>([]);

  // Credit adjustment form
  const [adjCustomerId, setAdjCustomerId] = useState<number>(0);
  const [adjAmount, setAdjAmount] = useState("50");
  const [adjReason, setAdjReason] = useState("");

  const loadAll = useCallback(async () => {
    const [oList, oStats, svcs, cats, vts, cfg, custs, plans, settingsRes] = await Promise.all([
      apiRequest<Offer[]>(`/admin/offers/${statusFilter ? `?status=${statusFilter}` : ""}`),
      apiRequest<OfferStats>("/admin/offers/stats/"),
      apiRequest<Service[]>("/admin/services/"),
      apiRequest<ServiceCategory[]>("/admin/categories/"),
      apiRequest<VehicleType[]>("/admin/vehicle-types/"),
      apiRequest<LoyaltyConfiguration>("/admin/loyalty-config/"),
      apiRequest<CustomerWalletRow[]>("/admin/credits/customers/"),
      apiRequest<AmcPlan[]>("/admin/amc-plans/").catch(() => []),
      apiRequest<{ flagship_offer?: FlagshipOfferConfig }>("/settings/public/").catch(
        () => ({} as { flagship_offer?: FlagshipOfferConfig })
      ),
    ]);
    setOffers(oList);
    setStats(oStats);
    setServices(svcs);
    setCategories(cats);
    setVehicleTypes(vts);
    setLoyaltyCfg(cfg);
    setCustomers(custs);
    setAmcPlans(plans || []);
    if (settingsRes?.flagship_offer) {
      setFlagship(settingsRes.flagship_offer);
    }
    if (custs.length > 0 && !adjCustomerId) {
      setAdjCustomerId(custs[0].id);
    }
  }, [statusFilter, adjCustomerId]);

  useEffect(() => {
    loadAll().catch((e) => setErr(e instanceof Error ? e.message : "Failed to load marketing."));
  }, [loadAll]);

  const resetOfferForm = () => {
    setEditingId(null);
    setTitle("");
    setCouponCode("");
    setDescription("");
    setImageUrl("/images/service-wash.jpg");
    setOfferType("PERCENTAGE");
    setDiscountType("PERCENTAGE");
    setDiscountValue("20");
    setMinBill("0");
    setMaxDiscount("");
    setTotalLimit("");
    setPerCustomerLimit("1");
    setValidityDays("30");
    setEligibilityRule("ALL");
    setSelectedServices([]);
    setSelectedVts([]);
    setSelectedTriggerCats([]);
    setShowOfferForm(false);
  };

  const startEditOffer = (o: Offer) => {
    setEditingId(o.id);
    setShowOfferForm(true);
    setTitle(o.title);
    setCouponCode(o.coupon_code || "");
    setDescription(o.description);
    setImageUrl(o.image_url || "/images/service-wash.jpg");
    setOfferType(o.offer_type);
    setDiscountType(o.discount_type);
    setDiscountValue(o.discount_value);
    setMinBill(o.min_bill_amount);
    setMaxDiscount(o.max_discount_amount || "");
    setStartAt(o.start_at.slice(0, 16));
    setEndAt(o.end_at.slice(0, 16));
    setTotalLimit(o.total_usage_limit ? String(o.total_usage_limit) : "");
    setPerCustomerLimit(String(o.per_customer_limit));
    setValidityDays(o.qualification_validity_days ? String(o.qualification_validity_days) : "");
    setEligibilityRule(o.customer_eligibility_rule);
    setSelectedServices(o.eligible_services);
    setSelectedVts(o.eligible_vehicle_types);
    setSelectedTriggerCats(o.trigger_service_categories);
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    const slugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const payload = {
      title: title.trim(),
      slug: editingId ? undefined : `${slugBase}-${Date.now().toString().slice(-4)}`,
      coupon_code: couponCode.trim().toUpperCase(),
      description: description.trim(),
      image_url: imageUrl.trim(),
      offer_type: offerType,
      discount_type: discountType,
      discount_value: discountValue,
      min_bill_amount: minBill || "0.00",
      max_discount_amount: maxDiscount ? maxDiscount : null,
      start_at: new Date(startAt).toISOString(),
      end_at: new Date(endAt).toISOString(),
      is_active: true,
      total_usage_limit: totalLimit ? Number(totalLimit) : null,
      per_customer_limit: Number(perCustomerLimit || 1),
      qualification_validity_days: validityDays ? Number(validityDays) : null,
      customer_eligibility_rule: eligibilityRule,
      eligible_services: selectedServices,
      eligible_vehicle_types: selectedVts,
      trigger_service_categories: selectedTriggerCats,
    };

    try {
      if (editingId) {
        await apiRequest(`/admin/offers/${editingId}/`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setMsg("Offer updated.");
      } else {
        await apiRequest("/admin/offers/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setMsg("Offer created.");
      }
      resetOfferForm();
      loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save offer.");
    }
  };

  const toggleOfferActive = async (o: Offer) => {
    setErr("");
    setMsg("");
    const currentlyActive = o.is_active !== false;
    try {
      await apiRequest(`/admin/offers/${o.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !currentlyActive }),
      });
      setMsg(currentlyActive ? `Offer "${o.title}" disabled.` : `Offer "${o.title}" enabled.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update offer status.");
    }
  };

  const extendOffer30Days = async (o: Offer) => {
    setErr("");
    setMsg("");
    try {
      const nextEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await apiRequest(`/admin/offers/${o.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: true, end_at: nextEnd }),
      });
      setMsg(`Offer "${o.title}" extended by 30 days and activated.`);
      loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to extend offer.");
    }
  };

  const duplicateOffer = (o: Offer) => {
    startEditOffer(o);
    setEditingId(null);
    setTitle(`${o.title} (Copy)`);
    setCouponCode("");
    setErr("");
    setMsg(`Duplicated "${o.title}" into form — adjust details and click Create Offer.`);
  };

  const deleteOffer = async (id: number) => {
    if (!window.confirm("Delete this promotional offer?")) return;
    setErr("");
    try {
      await apiRequest(`/admin/offers/${id}/`, { method: "DELETE" });
      loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to delete offer.");
    }
  };

  const handleSaveLoyalty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loyaltyCfg) return;
    setMsg("");
    setErr("");
    try {
      const updated = await apiRequest<LoyaltyConfiguration>("/admin/loyalty-config/", {
        method: "PATCH",
        body: JSON.stringify(loyaltyCfg),
      });
      setLoyaltyCfg(updated);
      setMsg("Loyalty credit configuration updated.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save loyalty settings.");
    }
  };

  const handleAdjustCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiRequest("/admin/credits/adjust/", {
        method: "POST",
        body: JSON.stringify({
          customer_id: adjCustomerId,
          amount: adjAmount,
          reason: adjReason,
        }),
      });
      setAdjReason("");
      setMsg("Customer wallet adjusted & recorded in audit ledger.");
      loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to adjust credits.");
    }
  };

  const resetPassForm = () => {
    setEditingPassId(null);
    setPassName("");
    setPassBadge("");
    setPassPrice("2499");
    setPassDuration("12");
    setPassPerks("");
    setPassActive(true);
  };

  const handleSavePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const payload = {
        name: passName.trim(),
        badge: passBadge.trim(),
        price: Number(passPrice),
        duration_months: Number(passDuration || 12),
        perks: passPerks
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
        is_active: passActive,
      };
      if (editingPassId) {
        await apiRequest(`/admin/amc-plans/${editingPassId}/`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setMsg(`Care Pass "${payload.name}" updated.`);
      } else {
        await apiRequest("/admin/amc-plans/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setMsg(`Care Pass "${payload.name}" created.`);
      }
      resetPassForm();
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save Care Pass.");
    }
  };

  const handleTogglePass = async (p: AmcPlan) => {
    setMsg("");
    setErr("");
    try {
      await apiRequest(`/admin/amc-plans/${p.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: p.is_active === false }),
      });
      setMsg(`Care Pass "${p.name}" ${p.is_active === false ? "enabled" : "paused"}.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to toggle Care Pass.");
    }
  };

  const handleDeletePass = async (p: AmcPlan) => {
    setMsg("");
    setErr("");
    try {
      await apiRequest(`/admin/amc-plans/${p.id}/`, { method: "DELETE" });
      if (editingPassId === p.id) resetPassForm();
      setMsg(`Care Pass "${p.name}" deleted.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to delete Care Pass.");
    }
  };

  const handleSaveFlagship = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiRequest("/admin/settings/", {
        method: "PATCH",
        body: JSON.stringify({ flagship_offer: flagship }),
      });
      await reloadSettings();
      setMsg("Flagship Offer Banner saved & synced to Home and Offers pages.");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save Flagship Offer Banner.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "offers", label: "Offers & Campaigns", icon: Gift },
            { id: "passes", label: `Care Passes (${amcPlans.length})`, icon: ShieldCheck },
            { id: "flagship", label: "Flagship Banner", icon: Sparkles },
            { id: "loyalty", label: "Loyalty Credits Rules", icon: Coins },
            { id: "adjustments", label: "Wallet Adjustments", icon: Edit3 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id as typeof subTab)}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                  subTab === item.id
                    ? "border-[#17191B] bg-[#17191B] text-white"
                    : "border-white/10 bg-[#151820] text-[#CBD5E1] hover:border-[#17191B]"
                }`}
              >
                <Icon className={`h-4 w-4 ${subTab === item.id ? "text-[#EF233C]" : "text-[#94A3B8]"}`} />
                {item.label}
              </button>
            );
          })}
        </div>

        {stats && (
          <div className="flex flex-wrap gap-4 font-mono-num text-xs text-[#94A3B8]">
            <span>
              Total Offers: <strong className="text-[#F8FAFC]">{stats.total_offers}</strong>
            </span>
            <span>
              Active: <strong className="text-emerald-300">{stats.active_offers}</strong>
            </span>
            <span>
              Redemptions: <strong className="text-[#FF4D63]">{stats.total_redemptions}</strong>
            </span>
            <span>
              Discounts Given:{" "}
              <strong className="text-[#F8FAFC]">
                {currency}
                {Number(stats.total_offer_discount).toLocaleString()}
              </strong>
            </span>
          </div>
        )}
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 p-3 text-xs font-medium text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 p-3 text-xs font-medium text-rose-300">
          {err}
        </div>
      )}

      {subTab === "offers" && (
        <div className="space-y-4">
          <div className="editorial-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap gap-2">
              {["", "ACTIVE", "SCHEDULED", "EXPIRED", "INACTIVE"].map((st) => (
                <button
                  key={st || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusFilter === st
                      ? "border-[#17191B] bg-[#17191B] text-white"
                      : "border-white/10 bg-[#151820] text-[#94A3B8] hover:border-[#17191B]"
                  }`}
                >
                  {st || "ALL"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                if (showOfferForm) {
                  resetOfferForm();
                } else {
                  setEditingId(null);
                  setShowOfferForm(true);
                }
              }}
              className="btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              {showOfferForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showOfferForm ? "Close Form" : "Create Promotional Offer"}
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {showOfferForm && (
              <form onSubmit={handleSaveOffer} className="editorial-card space-y-3 p-5 lg:col-span-5 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F8FAFC]">
                    <Plus className="h-4 w-4 text-[#F8FAFC]" />
                    {editingId ? "Edit Offer" : "Create Promotional Offer"}
                  </h3>
                  <button
                    type="button"
                    onClick={resetOfferForm}
                    className="rounded-lg border border-white/10 p-1 text-[#94A3B8] hover:text-white"
                    title="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
            <input
              type="text"
              required
              placeholder="Offer Title (e.g. 30% Off Second Car Wash)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-editorial py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Promo / Coupon Code (Optional, e.g. WASH30)"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              className="input-editorial py-2 font-mono-num text-xs uppercase"
            />
            <textarea
              rows={2}
              required
              placeholder="Offer description & terms"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-editorial py-2 text-xs"
            />
            <PhotoCropUploader
              label="Offer Banner (16:9 Auto-Crop)"
              imageUrl={imageUrl}
              altText={title || "Offer banner preview"}
              onChange={setImageUrl}
              onError={setErr}
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={offerType}
                onChange={(e) => setOfferType(e.target.value as OfferType)}
                className="input-editorial px-2.5 py-2 text-xs"
              >
                <option value="PERCENTAGE">Percentage Discount</option>
                <option value="FIXED_AMOUNT">Fixed Amount Discount</option>
                <option value="FIRST_SERVICE_REWARD">First Service Reward</option>
                <option value="NEXT_SERVICE_DISCOUNT">Next Service Discount</option>
                <option value="LOYALTY_REWARD">Customer Loyalty Reward</option>
                <option value="CAMPAIGN">Promotional Campaign</option>
              </select>
              <select
                value={eligibilityRule}
                onChange={(e) =>
                  setEligibilityRule(e.target.value as typeof eligibilityRule)
                }
                className="input-editorial px-2.5 py-2 text-xs"
              >
                <option value="ALL">All Customers</option>
                <option value="NEW_CUSTOMERS">New Customers Only</option>
                <option value="RETURNING_CUSTOMERS">Returning Customers</option>
                <option value="QUALIFIED_ONLY">Qualified Customers Only</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as "PERCENTAGE" | "FIXED")}
                className="input-editorial px-2 py-2 text-xs"
              >
                <option value="PERCENTAGE">% Discount</option>
                <option value="FIXED">Fixed ({currency})</option>
              </select>
              <input
                type="number"
                step="0.01"
                required
                placeholder="Value"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="input-editorial px-2.5 py-2 font-mono-num text-xs"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Max Discount"
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(e.target.value)}
                className="input-editorial px-2.5 py-2 font-mono-num text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-medium text-[#6B7075]">Min Bill</label>
                <input
                  type="number"
                  step="0.01"
                  value={minBill}
                  onChange={(e) => setMinBill(e.target.value)}
                  className="input-editorial px-2 py-1.5 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-medium text-[#6B7075]">Per Customer</label>
                <input
                  type="number"
                  min={1}
                  value={perCustomerLimit}
                  onChange={(e) => setPerCustomerLimit(e.target.value)}
                  className="input-editorial px-2 py-1.5 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-medium text-[#6B7075]">Qual. Valid Days</label>
                <input
                  type="number"
                  placeholder="30"
                  value={validityDays}
                  onChange={(e) => setValidityDays(e.target.value)}
                  className="input-editorial px-2 py-1.5 font-mono-num text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-medium text-[#6B7075]">Start</label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="input-editorial px-2 py-1.5 font-mono-num text-[11px]"
                />
              </div>
              <div>
                <label className="text-[10px] font-medium text-[#6B7075]">End</label>
                <input
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className="input-editorial px-2 py-1.5 font-mono-num text-[11px]"
                />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#F8FAFC]">
                Eligible Services (leave unchecked for all)
              </p>
              <div className="mt-1 max-h-24 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-[#151820] p-2">
                {services.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={selectedServices.includes(s.id)}
                      onChange={(e) =>
                        setSelectedServices((p) =>
                          e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)
                        )
                      }
                      className="accent-[#0F172A]"
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#F8FAFC]">
                Auto-Qualify After 1st Paid Service in Categories (optional)
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                {categories.slice(0, 6).map((c) => (
                  <label key={c.id} className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={selectedTriggerCats.includes(c.id)}
                      onChange={(e) =>
                        setSelectedTriggerCats((p) =>
                          e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)
                        )
                      }
                      className="accent-[#0F172A]"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#F8FAFC]">Vehicle Types (optional)</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {vehicleTypes.map((vt) => (
                  <label key={vt.id} className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={selectedVts.includes(vt.id)}
                      onChange={(e) =>
                        setSelectedVts((p) =>
                          e.target.checked ? [...p, vt.id] : p.filter((x) => x !== vt.id)
                        )
                      }
                      className="accent-[#0F172A]"
                    />
                    {vt.name}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                className="btn-primary flex-1 py-2.5 text-xs"
              >
                {editingId ? "Update Offer" : "Save Offer"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetOfferForm}
                  className="btn-outline px-3 py-2 text-xs"
                >
                  Cancel
                </button>
              )}
            </div>
            </form>
            )}

          <div className={showOfferForm ? "space-y-3 lg:col-span-7" : "grid gap-4 md:grid-cols-2 lg:col-span-12"}>

            {offers.map((o) => {
              const statusLabel = o.lifecycle_status || (o.is_active === false ? "INACTIVE" : "ACTIVE");
              const statusClass =
                statusLabel === "ACTIVE"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  : statusLabel === "INACTIVE"
                    ? "border-rose-500/35 bg-rose-500/15 text-rose-300"
                    : statusLabel === "SCHEDULED"
                      ? "border-amber-500/35 bg-amber-500/15 text-amber-300"
                      : "border-white/10 bg-[#090A0D] text-[#94A3B8]";
              const isEnabled = o.is_active !== false;
              const endMs = o.end_at ? new Date(o.end_at).getTime() : null;
              const daysLeft = endMs ? Math.ceil((endMs - Date.now()) / (1000 * 60 * 60 * 24)) : null;
              const thumbSrc = o.resolved_image_url || o.image_url;
              return (
              <div key={o.id} className={`editorial-card p-4 ${isEnabled ? "" : "opacity-80"}`}>
                <div className="flex items-start gap-3">
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={o.title}
                      className="h-14 w-24 shrink-0 rounded-lg border border-white/10 object-cover"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusClass}`}>
                        {statusLabel}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#FF4D63]">
                        {o.discount_type === "PERCENTAGE"
                          ? `${o.discount_value}%`
                          : `${currency}${o.discount_value}`}
                      </span>
                      {o.coupon_code && (
                        <span className="font-mono-num rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-[#F8FAFC]">
                          CODE: {o.coupon_code}
                        </span>
                      )}
                      <span className="text-[11px] text-[#6B7075]">
                        &bull; {o.customer_eligibility_rule}
                      </span>
                    </div>
                    <h4 className="mt-1 font-display text-base font-bold text-[#F8FAFC]">{o.title}</h4>
                    <p className="text-xs text-[#94A3B8]">{o.description}</p>
                    <p className="mt-1 font-mono-num text-[11px] text-[#94A3B8]">
                      Used: <strong className="text-[#F8FAFC]">{o.times_used ?? 0}</strong>
                      {o.total_usage_limit ? ` / ${o.total_usage_limit}` : ""} &bull; Qualified:{" "}
                      {o.qualified_count ?? 0} &bull; Redeemed: {o.redeemed_count ?? 0}
                      {daysLeft !== null && (
                        <span className={daysLeft <= 0 ? " text-rose-400" : " text-emerald-300"}>
                          {" "}&bull; {daysLeft <= 0 ? "Expired" : `${daysLeft}d left`}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  <div>
                    {(!isEnabled || (o.end_at && new Date(o.end_at).getTime() < Date.now())) && (
                      <button
                        type="button"
                        onClick={() => extendOffer30Days(o)}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                        title="Activate and extend validity by 30 days"
                      >
                        Extend +30d
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => duplicateOffer(o)}
                      title="Duplicate offer"
                      className="rounded-lg border border-white/10 bg-[#151820] p-2 text-[#CBD5E1] hover:border-[#17191B]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditOffer(o)}
                      title="Edit offer"
                      className="rounded-lg border border-white/10 bg-[#151820] p-2 text-[#CBD5E1] hover:border-[#17191B]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleOfferActive(o)}
                      title={isEnabled ? "Disable offer" : "Enable offer"}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        isEnabled
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                          : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{isEnabled ? "Disable" : "Enable"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteOffer(o.id)}
                      title="Delete offer"
                      className="rounded-lg border border-rose-500/30 bg-rose-500/15 p-2 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
            </div>
          </div>
        </div>
      )}

      {subTab === "loyalty" && loyaltyCfg && (
        <form onSubmit={handleSaveLoyalty} className="editorial-card max-w-3xl space-y-4 p-6">
          <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
            Loyalty Credit Earning &amp; Redemption Rules
          </h3>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#F8FAFC]">
            <input
              type="checkbox"
              checked={loyaltyCfg.is_enabled}
              onChange={(e) => setLoyaltyCfg({ ...loyaltyCfg, is_enabled: e.target.checked })}
              className="accent-[#0F172A]"
            />
            Enable Loyalty Credits Program
          </label>

          <div className="grid gap-4 text-xs sm:grid-cols-3">
            <div>
              <label className="font-medium text-[#94A3B8]">Spend Unit ({currency})</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.spend_unit_amount}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, spend_unit_amount: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Credits Earned / Unit</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.credits_per_unit}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, credits_per_unit: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">1 Credit Value ({currency})</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.credit_monetary_value}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, credit_monetary_value: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Max Redemption % of Bill</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.max_redemption_percent}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, max_redemption_percent: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Min Qualifying Bill</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.min_qualifying_transaction}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, min_qualifying_transaction: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Min Balance to Redeem</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.min_redemption_balance}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, min_redemption_balance: e.target.value })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Max Credits / Tx (optional)</label>
              <input
                type="number"
                step="0.01"
                value={loyaltyCfg.max_credits_per_transaction || ""}
                onChange={(e) =>
                  setLoyaltyCfg({
                    ...loyaltyCfg,
                    max_credits_per_transaction: e.target.value || null,
                  })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="font-medium text-[#94A3B8]">Credit Expiry (days)</label>
              <input
                type="number"
                value={loyaltyCfg.credit_expiry_days || ""}
                onChange={(e) =>
                  setLoyaltyCfg({
                    ...loyaltyCfg,
                    credit_expiry_days: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="input-editorial mt-1 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-[#CBD5E1]">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={loyaltyCfg.allow_combine_with_offers}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, allow_combine_with_offers: e.target.checked })
                }
                className="accent-[#0F172A]"
              />
              Allow combining credits with promotional offers
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={loyaltyCfg.earn_on_discounted_bills}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, earn_on_discounted_bills: e.target.checked })
                }
                className="accent-[#0F172A]"
              />
              Calculate earned credits on post-discount bill
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={loyaltyCfg.earn_on_taxes}
                onChange={(e) =>
                  setLoyaltyCfg({ ...loyaltyCfg, earn_on_taxes: e.target.checked })
                }
                className="accent-[#0F172A]"
              />
              Include taxes in credit-earning spend
            </label>
          </div>

          <button
            type="submit"
            className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-xs"
          >
            <Save className="h-4 w-4" /> Save Loyalty Settings
          </button>
        </form>
      )}

      {subTab === "adjustments" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleAdjustCredits} className="editorial-card space-y-3 p-5 lg:col-span-5">
            <h3 className="font-display text-base font-bold text-[#F8FAFC]">
              Manual Customer Wallet Adjustment
            </h3>
            <select
              value={adjCustomerId}
              onChange={(e) => setAdjCustomerId(Number(e.target.value))}
              className="input-editorial py-2 text-xs"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email}) — Bal: {c.available_balance}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              required
              placeholder="Credit delta (+50 or -25)"
              value={adjAmount}
              onChange={(e) => setAdjAmount(e.target.value)}
              className="input-editorial py-2 font-mono-num text-xs"
            />
            <input
              type="text"
              required
              placeholder="Audit reason (mandatory)"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="input-editorial py-2 text-xs"
            />
            <button
              type="submit"
              disabled={!adjCustomerId}
              className="btn-primary w-full py-2.5 text-xs disabled:opacity-50"
            >
              Apply Adjustment
            </button>
          </form>

          <div className="editorial-card p-5 lg:col-span-7">
            <h3 className="font-display text-base font-bold text-[#F8FAFC]">Customer Wallets</h3>
            <div className="mt-3 space-y-2 text-xs">
              {customers.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-[#151820] px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-[#F8FAFC]">{c.name}</p>
                    <p className="text-[#94A3B8]">
                      {c.email} &bull; {c.phone}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-[#FF4D63]">
                    {c.available_balance} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CARE PASSES (AMC PLANS) */}
      {subTab === "passes" && (
        <div className="space-y-4">
          <div className="editorial-card flex flex-wrap items-center justify-between gap-3 p-4">
            <h3 className="font-display text-base font-bold text-[#F8FAFC]">
              Active &amp; Saved Care Passes ({amcPlans.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                if (showPassForm) {
                  resetPassForm();
                  setShowPassForm(false);
                } else {
                  setShowPassForm(true);
                }
              }}
              className="btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              {showPassForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showPassForm ? "Close Pass Form" : "Create Care Pass"}
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {showPassForm && (
            <form onSubmit={handleSavePass} className="editorial-card space-y-3 p-5 text-xs lg:col-span-5 h-fit">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                  {editingPassId ? "Edit Care Pass" : "Create Annual Care Pass"}
                </h3>
                {editingPassId && (
                  <button type="button" onClick={resetPassForm} className="text-[#F8FAFC] hover:underline">
                    + New Pass
                  </button>
                )}
              </div>
            <div>
              <label className="text-[11px] font-semibold text-[#94A3B8]">Pass Name *</label>
              <input
                required
                value={passName}
                onChange={(e) => setPassName(e.target.value)}
                placeholder="e.g. Platinum Studio Pass"
                className="input-editorial mt-1 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#94A3B8]">Badge</label>
                <input
                  value={passBadge}
                  onChange={(e) => setPassBadge(e.target.value)}
                  placeholder="Most Popular"
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#94A3B8]">Price ({currency}) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={passPrice}
                  onChange={(e) => setPassPrice(e.target.value)}
                  className="input-editorial mt-1 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#94A3B8]">Months *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={passDuration}
                  onChange={(e) => setPassDuration(e.target.value)}
                  className="input-editorial mt-1 py-2 font-mono-num text-xs"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#94A3B8]">Perks (1 per line)</label>
              <textarea
                rows={4}
                value={passPerks}
                onChange={(e) => setPassPerks(e.target.value)}
                placeholder={"4 Foam & Interior Express Washes\n2x 40-Point Inspections\n10% Off Labour"}
                className="input-editorial mt-1 py-2 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={passActive}
                onChange={(e) => setPassActive(e.target.checked)}
                className="accent-[#0F172A]"
              />
              Visible on public Offers page
            </label>
            <button type="submit" className="btn-primary w-full py-2.5 text-xs">
              <Save className="h-3.5 w-3.5" /> {editingPassId ? "Save Care Pass" : "Create Care Pass"}
            </button>
          </form>
            )}

          <div className={showPassForm ? "space-y-3 lg:col-span-7" : "grid gap-4 md:grid-cols-2 lg:col-span-12"}>
            {amcPlans.map((p) => (
              <div key={p.id} className="editorial-card p-4 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-white">{p.name}</span>
                    {p.badge && (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#F8FAFC]">
                        {p.badge}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        p.is_active !== false ? "bg-emerald-500/20 text-emerald-300" : "bg-neutral-700 text-neutral-300"
                      }`}
                    >
                      {p.is_active !== false ? "LIVE" : "PAUSED"}
                    </span>
                  </div>
                  <p className="font-mono-num text-sm font-bold text-amber-300">
                    {currency}
                    {Number(p.price).toLocaleString()} / {p.duration_months} months
                  </p>
                  <ul className="space-y-0.5 text-[#CBD5E1] list-disc pl-4">
                    {(p.perks || []).map((pk, idx) => (
                      <li key={idx}>{pk}</li>
                    ))}
                  </ul>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPassId(p.id);
                      setShowPassForm(true);
                      setPassName(p.name);
                      setPassBadge(p.badge || "");
                      setPassPrice(String(p.price));
                      setPassDuration(String(p.duration_months));
                      setPassPerks((p.perks || []).join("\n"));
                      setPassActive(p.is_active !== false);
                    }}
                    className="rounded-md border border-white/15 bg-[#151820] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-slate-400"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePass(p)}
                    title={p.is_active !== false ? "Pause Care Pass" : "Enable Care Pass"}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
                      p.is_active !== false
                        ? "border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{p.is_active !== false ? "Pause" : "Enable"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePass(p)}
                    title="Delete Care Pass"
                    className="rounded-md border border-rose-800/50 bg-rose-950/60 p-1.5 text-rose-300 hover:bg-rose-900/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          </div>
        </div>
      )}

      {/* FLAGSHIP OFFER BANNER EDITOR */}
      {subTab === "flagship" && (
        <div className="space-y-5">
          {/* Live Preview */}
          <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#EAB308] via-[#DC2626] to-[#11131A] p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200">
                  <Sparkles className="h-3 w-3" /> {flagship.badge || "Flagship Studio Offer"}
                </span>
                <h2 className="mt-2.5 font-display text-2xl font-black leading-tight text-black">
                  {flagship.line1}
                  <br />
                  {flagship.line2} <span className="text-white drop-shadow">{flagship.highlight}</span>
                </h2>
                <p className="mt-1.5 text-xs font-semibold text-black/80">{flagship.subtitle}</p>
              </div>
              <span className="rounded-xl bg-[#090A0D] px-5 py-2.5 text-xs font-bold text-white">
                {flagship.cta_label} &rarr;
              </span>
            </div>
          </div>

          <form onSubmit={handleSaveFlagship} className="editorial-card space-y-4 p-5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                Customize Flagship Banner (Home &amp; Offers)
              </h3>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={flagship.is_active}
                  onChange={(e) => setFlagship({ ...flagship, is_active: e.target.checked })}
                  className="accent-[#0F172A]"
                />
                Show Banner Publicly
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="text-[11px] text-[#94A3B8]">Badge Text</label>
                <input
                  value={flagship.badge}
                  onChange={(e) => setFlagship({ ...flagship, badge: e.target.value })}
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#94A3B8]">Line 1</label>
                <input
                  value={flagship.line1}
                  onChange={(e) => setFlagship({ ...flagship, line1: e.target.value })}
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#94A3B8]">Line 2</label>
                <input
                  value={flagship.line2}
                  onChange={(e) => setFlagship({ ...flagship, line2: e.target.value })}
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#94A3B8]">Highlight Discount</label>
                <input
                  value={flagship.highlight}
                  onChange={(e) => setFlagship({ ...flagship, highlight: e.target.value })}
                  placeholder="50% OFF"
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] text-[#94A3B8]">Subtitle / Validity Text</label>
                <input
                  value={flagship.subtitle}
                  onChange={(e) => setFlagship({ ...flagship, subtitle: e.target.value })}
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#94A3B8]">CTA Button Label</label>
                <input
                  value={flagship.cta_label}
                  onChange={(e) => setFlagship({ ...flagship, cta_label: e.target.value })}
                  className="input-editorial mt-1 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-[#94A3B8]">CTA Target:</label>
                <select
                  value={flagship.cta_to}
                  onChange={(e) => setFlagship({ ...flagship, cta_to: e.target.value })}
                  className="input-editorial w-auto py-1.5 text-xs"
                >
                  <option value="/book">/book (Quick Book)</option>
                  <option value="/services">/services (Services)</option>
                  <option value="/offers">/offers (Offers Page)</option>
                </select>
              </div>
              <button type="submit" className="btn-primary px-5 py-2.5 text-xs">
                <Save className="h-3.5 w-3.5" /> Save Flagship Banner
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
