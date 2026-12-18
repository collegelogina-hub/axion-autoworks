import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Clock, Filter, Search, Sparkles } from "lucide-react";
import { apiRequest } from "../../api/client";
import { cardRevealVariants, PREMIUM_EASE, staggerGridVariants } from "../../components/MotionPrimitives";
import { VehicleIcon } from "../../components/VehicleIcon";
import { useSettings } from "../../context/SettingsContext";
import type { Service, ServiceCategory } from "../../types";

export const ServicesPage: React.FC = () => {
  const { settings, vehicleTypes } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get("category") || "");
  const [selectedVehicleType, setSelectedVehicleType] = useState(
    searchParams.get("vehicle_type") || ""
  );

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<ServiceCategory[]>("/catalog/categories/", {
      skipAuth: true,
      signal: controller.signal,
    })
      .then(setCategories)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (selectedCategory) params.set("category", selectedCategory);
    if (selectedVehicleType) params.set("vehicle_type", selectedVehicleType);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

    setSearchParams(params, { replace: true });

    apiRequest<Service[]>(`/catalog/services/?${params.toString()}`, {
      skipAuth: true,
      signal: controller.signal,
    })
      .then((data) => {
        if (active) setServices(data);
      })
      .catch((err) => {
        if (active && (err as { name?: string })?.name !== "AbortError") {
          setError(err instanceof Error ? err.message : "Failed to load services.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCategory, selectedVehicleType, debouncedSearch, setSearchParams]);

  const currency = settings?.currency_symbol || "₹";

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      {/* Dark Charcoal Editorial Header */}
      <div className="border-b border-[#24272B] bg-[#101214] text-[#F4F1EA]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-6 px-4 py-12 sm:px-6 lg:px-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
              Live Workshop Menu
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold text-[#F4F1EA] sm:text-4xl">
              Services &amp; Packages
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#A3A7AC]">
              Every price, included check, and duration is synced directly from our studio
              operations board for cars and two-wheelers.
            </p>
          </div>
          <Link
            to="/advisor"
            className="inline-flex items-center gap-2 rounded-md border border-[#2F3338] bg-[#17191B] px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:border-slate-400 transition-colors"
          >
            <Sparkles className="h-4 w-4 text-[#CBD5E1]" />
            Need help choosing? Open Service Advisor
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:px-10">
        {/* Filter Bar */}
        <div className="editorial-card p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#85898D]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search washing, ceramic, AC, brakes, oil..."
                className="input-editorial py-2.5 pr-4 pl-10 text-sm"
              />
            </div>

            <div className="md:col-span-4">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter by service category"
                className="input-editorial px-3.5 py-2.5 text-sm"
              >
                <option value="">All Service Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name} ({c.service_count})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <div className="relative">
                <Filter className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#85898D]" />
                <select
                  value={selectedVehicleType}
                  onChange={(e) => setSelectedVehicleType(e.target.value)}
                  aria-label="Filter by vehicle type"
                  className="input-editorial py-2.5 pr-4 pl-10 text-sm"
                >
                  <option value="">All Vehicle Types</option>
                  {vehicleTypes.map((vt) => (
                    <option key={vt.id} value={vt.slug}>
                      {vt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {vehicleTypes.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => setSelectedVehicleType("")}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedVehicleType === ""
                    ? "bg-[#0F172A] text-white"
                    : "bg-[#12141A] text-[#CBD5E1] hover:text-white"
                }`}
              >
                All Vehicles
              </button>
              {vehicleTypes.map((vt) => (
                <button
                  key={vt.id}
                  type="button"
                  onClick={() => setSelectedVehicleType(vt.slug)}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedVehicleType === vt.slug
                      ? "bg-[#0F172A] text-white"
                      : "bg-[#12141A] text-[#CBD5E1] hover:text-white"
                  }`}
                >
                  <VehicleIcon type={vt.slug} className="h-3.5 w-3.5" />
                  {vt.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="mt-6 rounded-md border border-rose-300 bg-rose-500/15 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-96 animate-pulse rounded-lg bg-[#E9E4DA]" />
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="editorial-card mt-8 p-10 text-center">
            <p className="text-base font-semibold text-[#F8FAFC]">No services match those filters.</p>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Try clearing the category or vehicle type filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSelectedCategory("");
                setSelectedVehicleType("");
              }}
              className="btn-primary mt-4 px-5 py-2 text-xs"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <motion.div
            key={`${selectedCategory}-${selectedVehicleType}-${search}`}
            variants={staggerGridVariants}
            initial="hidden"
            animate="visible"
            transition={{ duration: 0.2, ease: PREMIUM_EASE }}
            className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3"
          >
            {services.map((svc, idx) => (
              <motion.article
                key={svc.id}
                variants={cardRevealVariants}
                className={`editorial-card editorial-card-hover group flex flex-col overflow-hidden ${
                  idx === 0 && services.length > 2 ? "md:col-span-2 lg:col-span-2" : ""
                }`}
              >
                <div
                  className={`flex h-full flex-col ${
                    idx === 0 && services.length > 2 ? "md:grid md:grid-cols-12" : ""
                  }`}
                >
                  <div
                    className={`relative overflow-hidden bg-[#17191B] ${
                      idx === 0 && services.length > 2
                        ? "aspect-[16/10] md:col-span-6 md:aspect-auto"
                        : "aspect-[16/9]"
                    }`}
                  >
                    <img
                      src={svc.resolved_image_url || "/images/hero-garage.jpg"}
                      alt={svc.name}
                      className="photo-editorial h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallback) {
                          img.dataset.fallback = "1";
                          img.src = "/images/hero-garage.jpg";
                        }
                      }}
                    />
                  </div>

                  <div
                    className={`flex flex-1 flex-col p-6 ${
                      idx === 0 && services.length > 2 ? "md:col-span-6" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-[#94A3B8]">
                        {svc.category_name}
                      </span>
                      <span className="font-mono-num inline-flex items-center gap-1 text-[#94A3B8]">
                        <Clock className="h-3 w-3" />
                        {svc.estimated_duration_minutes} mins
                      </span>
                    </div>

                    <h2 className="mt-2 font-display text-xl font-bold text-[#F8FAFC]">
                      {svc.name}
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
                      {svc.description}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {svc.compatible_vehicle_type_details.map((vt) => (
                        <span
                          key={vt.id}
                          className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-[#E2E8F0]"
                        >
                          <VehicleIcon type={vt.slug} className="h-3 w-3" />
                          {vt.name}
                        </span>
                      ))}
                    </div>

                    <ul className="mt-4 space-y-1.5 text-xs text-[#CBD5E1]">
                      {(svc.included_work || []).slice(0, 3).map((work, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{work}</span>
                        </li>
                      ))}
                      {(svc.included_work || []).length > 3 && (
                        <li className="text-[11px] font-medium text-[#94A3B8]">
                          + {(svc.included_work || []).length - 3} more included checks
                        </li>
                      )}
                    </ul>

                    {svc.addons.length > 0 && (
                      <p className="mt-3 text-[11px] font-medium text-[#94A3B8]">
                        + {svc.addons.length} optional add-on{svc.addons.length > 1 ? "s" : ""}{" "}
                        available at checkout
                      </p>
                    )}

                    <div className="mt-auto flex items-end justify-between border-t border-white/10 pt-4 mt-5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#85898D]">
                          {svc.pricing_type === "STARTING_FROM" ? "Starting From" : "Fixed Price"}
                        </p>
                        <p className="font-mono-num text-xl font-bold text-[#F8FAFC]">
                          {currency}
                          {Number(svc.base_price).toLocaleString()}
                        </p>
                      </div>
                      <Link
                        to={`/book?service=${svc.id}`}
                        className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                      >
                        Book Service{" "}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                      </Link>
                    </div>
                  </div>
                </div>
              </motion.article>
            ))}
          </motion.div>
        )}
      </div>
    </div>
  );
};
