import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Edit3, Eye, EyeOff, Plus, Power, Search, Trash2, X } from "lucide-react";
import { apiRequest } from "../../api/client";
import { PhotoCropUploader } from "../../components/PhotoCropUploader";
import type { Service, ServiceCategory, VehicleType } from "../../types";

export const OwnerCatalogTab: React.FC<{ currency: string }> = ({ currency }) => {
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState<number>(1);
  const [description, setDescription] = useState("");
  const [pricingType, setPricingType] = useState<"FIXED" | "STARTING_FROM">("FIXED");
  const [basePrice, setBasePrice] = useState("999.00");
  const [duration, setDuration] = useState("60");
  const [selectedVts, setSelectedVts] = useState<number[]>([]);
  const [includedText, setIncludedText] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [isPopular, setIsPopular] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showList, setShowList] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ENABLED" | "DISABLED">("ALL");
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const hasInitializedDefaults = useRef(false);

  const loadCatalog = useCallback(async () => {
    const [svcs, cats, vts] = await Promise.all([
      apiRequest<Service[]>("/admin/services/"),
      apiRequest<ServiceCategory[]>("/admin/categories/"),
      apiRequest<VehicleType[]>("/admin/vehicle-types/"),
    ]);
    setServices(svcs);
    setCategories(cats);
    setVehicleTypes(vts);
    if (!hasInitializedDefaults.current) {
      hasInitializedDefaults.current = true;
      if (cats.length > 0) setCategoryId(cats[0].id);
      if (vts.length > 0) setSelectedVts([vts[0].id]);
    }
  }, []);

  useEffect(() => {
    loadCatalog().catch(() => {});
  }, [loadCatalog]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setBasePrice("999.00");
    setDuration("60");
    setIncludedText("");
    setImageUrl("");
    setIsPopular(false);
    setError("");
    setShowForm(false);
  };

  const startEdit = (svc: Service) => {
    setEditingId(svc.id);
    setShowForm(true);
    setName(svc.name);
    setCategoryId(svc.category);
    setDescription(svc.description);
    setPricingType(svc.pricing_type);
    setBasePrice(svc.base_price);
    setDuration(String(svc.estimated_duration_minutes));
    setSelectedVts(svc.compatible_vehicle_types);
    setIncludedText((svc.included_work || []).join("\n"));
    setImageUrl(svc.image_url || "");
    setIsPopular(svc.is_popular);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (selectedVts.length === 0) {
      setError("Select at least one compatible vehicle type.");
      return;
    }
    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`;

    const payload = {
      category: categoryId,
      name: name.trim(),
      slug: editingId ? undefined : `${slug}-${Date.now().toString().slice(-4)}`,
      description: description.trim(),
      compatible_vehicle_types: selectedVts,
      pricing_type: pricingType,
      base_price: basePrice,
      estimated_duration_minutes: Number(duration),
      included_work: includedText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      image_url: imageUrl.trim(),
      is_popular: isPopular,
      is_active: true,
    };

    try {
      if (editingId) {
        await apiRequest(`/admin/services/${editingId}/`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setMessage("Service package updated.");
      } else {
        await apiRequest("/admin/services/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setMessage("New service package created.");
      }
      try { sessionStorage.removeItem("axion_nav_catalog_v1"); } catch {}
      resetForm();
      loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save service.");
    }
  };

  const toggleActive = async (svc: Service) => {
    setError("");
    setMessage("");
    try {
      await apiRequest(`/admin/services/${svc.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !svc.is_active }),
      });
      try { sessionStorage.removeItem("axion_nav_catalog_v1"); } catch {}
      setMessage(`${svc.name} ${svc.is_active ? "disabled" : "enabled"}.`);
      loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle service.");
    }
  };

  const deleteService = async (id: number) => {
    if (!window.confirm("Delete this service package from the catalogue?")) return;
    setError("");
    setMessage("");
    try {
      await apiRequest(`/admin/services/${id}/`, { method: "DELETE" });
      try { sessionStorage.removeItem("axion_nav_catalog_v1"); } catch {}
      setMessage("Service package deleted.");
      loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot delete service referenced by existing bookings.");
    }
  };

  const filteredServices = services.filter((svc) => {
    if (statusFilter === "ENABLED" && !svc.is_active) return false;
    if (statusFilter === "DISABLED" && svc.is_active) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q && !svc.name.toLowerCase().includes(q) && !(svc.category_name || "").toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const groupedServices = filteredServices.reduce<Record<string, Service[]>>((acc, svc) => {
    const key = svc.category_name || "Uncategorized";
    if (!acc[key]) acc[key] = [];
    acc[key].push(svc);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <div className="editorial-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (showForm) {
                resetForm();
              } else {
                setEditingId(null);
                setShowForm(true);
              }
            }}
            className="btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showForm ? "Close Form" : "Add New Service"}
          </button>
          <button
            type="button"
            onClick={() => setShowList((v) => !v)}
            className="btn-outline flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            {showList ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showList ? "Hide Services List" : `Show Services List (${services.length})`}
          </button>
          {showList && Object.keys(groupedServices).length > 1 && (
            <button
              type="button"
              onClick={() => {
                const keys = Object.keys(groupedServices);
                const allCollapsed = keys.every((k) => collapsedCats[k]);
                const next: Record<string, boolean> = {};
                keys.forEach((k) => {
                  next[k] = !allCollapsed;
                });
                setCollapsedCats(next);
              }}
              className="btn-outline flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              {Object.keys(groupedServices).every((k) => collapsedCats[k]) ? "Expand All" : "Collapse All"}
            </button>
          )}
        </div>

        {showList && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7075]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search service or category..."
                className="input-editorial py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
            <div className="flex gap-1">
              {(["ALL", "ENABLED", "DISABLED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    statusFilter === st
                      ? "border-[#0F172A] bg-[#0F172A] text-white"
                      : "border-white/10 bg-[#151820] text-[#94A3B8] hover:border-slate-300"
                  }`}
                >
                  {st === "ALL" ? "All" : st === "ENABLED" ? "Enabled" : "Disabled"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {message && !showForm && <p className="text-xs font-medium text-emerald-300">{message}</p>}
      {error && !showForm && <p className="text-xs font-medium text-rose-600">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-12">
        {showForm && (
          <form onSubmit={handleSubmit} className="editorial-card space-y-3.5 p-5 lg:col-span-5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#F8FAFC]">
                <Plus className="h-4 w-4 text-[#F8FAFC]" />
          {editingId ? "Edit Service" : "Add New Service"}
              </h3>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-white/10 p-1 text-[#94A3B8] hover:text-white"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
        {message && <p className="text-xs font-medium text-emerald-300">{message}</p>}
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        <input
          type="text"
          required
          placeholder="Service Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input-editorial py-2"
        />
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(Number(e.target.value))}
          className="input-editorial py-2"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <textarea
          rows={2}
          required
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input-editorial py-2"
        />
        <div className="grid grid-cols-3 gap-2">
          <select
            value={pricingType}
            onChange={(e) => setPricingType(e.target.value as "FIXED" | "STARTING_FROM")}
            className="input-editorial px-2 py-2 text-xs"
          >
            <option value="FIXED">Fixed</option>
            <option value="STARTING_FROM">Starting</option>
          </select>
          <input
            type="number"
            step="0.01"
            required
            value={basePrice}
            onChange={(e) => setBasePrice(e.target.value)}
            placeholder="Price"
            className="input-editorial px-2.5 py-2 font-mono-num text-xs"
          />
          <input
            type="number"
            min={10}
            required
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Mins"
            className="input-editorial px-2.5 py-2 font-mono-num text-xs"
          />
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase text-[#6B7075]">Compatible Vehicles</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {vehicleTypes.map((vt) => (
              <label key={vt.id} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={selectedVts.includes(vt.id)}
                  onChange={(e) =>
                    setSelectedVts((prev) =>
                      e.target.checked ? [...prev, vt.id] : prev.filter((id) => id !== vt.id)
                    )
                  }
                  className="accent-[#0F172A]"
                />
                {vt.name}
              </label>
            ))}
          </div>
        </div>
        <textarea
          rows={3}
          placeholder="Included work (one bullet per line)"
          value={includedText}
          onChange={(e) => setIncludedText(e.target.value)}
          className="input-editorial py-2 text-xs"
        />
        <PhotoCropUploader
          label="Service Photo (16:9 Auto-Crop)"
          imageUrl={imageUrl}
          altText={name || "Service preview"}
          onChange={setImageUrl}
          onError={setError}
        />
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
          <input
            type="checkbox"
            checked={isPopular}
            onChange={(e) => setIsPopular(e.target.checked)}
            className="accent-[#0F172A]"
          />
          Highlight as Popular Package
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            className="btn-primary flex-1 py-2.5 text-xs"
          >
            {editingId ? "Update Service" : "Create Service"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="btn-outline px-4 py-2.5 text-xs"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
        )}

        {showList && (
          <div className={`space-y-4 ${showForm ? "lg:col-span-7" : "lg:col-span-12"}`}>
            {Object.keys(groupedServices).length === 0 ? (
              <div className="editorial-card p-6 text-center text-xs text-[#94A3B8]">
                No matching services found.
              </div>
            ) : (
              Object.entries(groupedServices).map(([catName, catServices]) => {
                const isCollapsed = !!collapsedCats[catName];
                return (
                  <div key={catName} className="editorial-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedCats((prev) => ({ ...prev, [catName]: !prev[catName] }))
                      }
                      className="flex w-full items-center justify-between border-b border-white/10 px-4 py-3 text-left transition-colors hover:bg-white/5"
                    >
                      <div className="flex items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
                        )}
                        <span className="font-display text-sm font-bold text-[#F8FAFC]">
                          {catName}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#94A3B8]">
                          {catServices.length}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-[#94A3B8]">
                        {isCollapsed ? "Show" : "Hide"}
                      </span>
                    </button>
                    {!isCollapsed && (
                      <div className={`grid gap-3 p-3.5 ${showForm || catServices.length === 1 ? "grid-cols-1" : "md:grid-cols-2"}`}>
                        {catServices.map((svc) => (
                          <div
                            key={svc.id}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#151820] p-3.5 ${
                              svc.is_active ? "" : "opacity-60"
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              {svc.image_url ? (
                                <img
                                  src={svc.image_url}
                                  alt={svc.name}
                                  className="h-12 w-20 shrink-0 rounded-lg border border-white/10 object-cover"
                                />
                              ) : null}
                              <div className="min-w-0">
                                <h4 className="truncate font-display text-sm font-bold text-[#F8FAFC]">
                                  {svc.name}
                                </h4>
                                <p className="font-mono-num text-xs text-[#94A3B8]">
                                  {currency}
                                  {Number(svc.base_price).toLocaleString()} &bull;{" "}
                                  {svc.estimated_duration_minutes}m &bull;{" "}
                                  {svc.is_active ? "Enabled" : "Disabled"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEdit(svc)}
                                className="rounded-lg border border-white/10 bg-[#090A0D] p-2 text-[#CBD5E1] hover:border-[#17191B]"
                                title="Edit"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleActive(svc)}
                                className="rounded-lg border border-white/10 bg-[#090A0D] p-2 text-[#CBD5E1] hover:border-[#17191B]"
                                title={svc.is_active ? "Disable" : "Enable"}
                              >
                                <Power className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteService(svc.id)}
                                className="rounded-lg border border-rose-500/30 bg-rose-500/15 p-2 text-rose-600 hover:bg-rose-100"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
