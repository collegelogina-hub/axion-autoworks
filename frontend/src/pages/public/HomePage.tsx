import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bell,
  Bike,
  CalendarCheck2,
  Car,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Sparkles,
  Wrench,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { PREMIUM_EASE } from "../../components/MotionPrimitives";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import type { Booking, CustomerWalletResponse, Offer, PublicOffersResponse } from "../../types";

/**
 * Compact Single-Screen Automotive App Home Dashboard.
 * No excess scrolling — direct Quick Book, 4 service categories, Active Booking,
 * Special Offers banner, and Loyalty Credits wallet strip.
 */
const HERO_SLIDES = [
  {
    src: "/images/service-detailing.jpg",
    alt: "Luxury car undergoing professional paint correction and detailing",
    label: "PRECISION DETAILING",
    subtitle: "Restore the shine. Protect the beauty.",
    to: "/services?category=exterior-detailing",
    objectPos: "object-center",
  },
  {
    src: "/images/service-wash.jpg",
    alt: "Luxury vehicle covered in snow foam inside a washing studio",
    label: "PREMIUM CAR WASH",
    subtitle: "Deep cleaning. Showroom shine.",
    to: "/services?category=car-washing",
    objectPos: "object-center",
  },
  {
    src: "/images/hero-mechanic-bay.jpg",
    alt: "Professional mechanic inspecting and repairing a luxury vehicle",
    label: "EXPERT MECHANICAL CARE",
    subtitle: "Advanced diagnostics. Expert repairs.",
    to: "/services?category=general-vehicle-servicing",
    objectPos: "object-[70%_30%]",
  },
] as const;

export const HomePage: React.FC = () => {
  const { user, isAuthenticated, isGarageStaff } = useAuth();
  const { settings } = useSettings();
  const [featuredOffer, setFeaturedOffer] = useState<Offer | null>(null);
  const [walletData, setWalletData] = useState<CustomerWalletResponse | null>(null);
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [activeBookingsCount, setActiveBookingsCount] = useState(0);
  const [slideIdx, setSlideIdx] = useState(0);
  const [isHeroHovered, setIsHeroHovered] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (isHeroHovered || prefersReducedMotion) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [isHeroHovered, prefersReducedMotion]);

  const goPrevSlide = () => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  const goNextSlide = () => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);

  useEffect(() => {
    apiRequest<PublicOffersResponse>("/offers/", { skipAuth: true })
      .then((res) => setFeaturedOffer(res.available_offers?.[0] || null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setWalletData(null);
      setActiveBooking(null);
      return;
    }
    apiRequest<CustomerWalletResponse>("/customer/credits/")
      .then(setWalletData)
      .catch(() => {});
    apiRequest<Booking[]>("/customer/bookings/")
      .then((list) => {
        const activeList = list.filter(
          (b) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)
        );
        setActiveBookingsCount(activeList.length);
        const current = activeList[0] || list[0] || null;
        setActiveBooking(current);
      })
      .catch(() => {});
  }, [isAuthenticated]);

  const displayName =
    user?.first_name?.trim() || user?.username || "Driver";
  const initials = displayName.slice(0, 2).toUpperCase();
  const creditsBalance = walletData ? Number(walletData.wallet.available_balance) : 0;
  const profilePath = isGarageStaff ? "/owner" : isAuthenticated ? "/dashboard" : "/login";

  return (
    <div className="min-h-[calc(100vh-4rem)] overflow-x-hidden bg-[#090A0D] text-[#F8FAFC]">
      <div className="mx-auto max-w-6xl px-4 pt-4 pb-8 sm:px-6 lg:px-8 lg:py-8">
        {/* Top Greeting Bar */}
        <div className="flex items-center justify-between gap-3 pb-4">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Hello, {displayName} <span aria-hidden="true">👋</span>
            </h1>
            <p className="text-xs text-[#94A3B8] sm:text-sm">
              {settings?.tagline || "Drive Better. Service Smarter."}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to={isAuthenticated ? "/dashboard#notifications" : "/track"}
              aria-label="Booking alerts and live status"
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-[#CBD5E1] transition hover:border-slate-400/50 hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {activeBookingsCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF233C] px-1 font-mono-num text-[9px] font-bold text-white">
                  {activeBookingsCount}
                </span>
              )}
            </Link>
            <Link
              to={profilePath}
              aria-label="Account profile"
              className="axion-dark-surface flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#EF233C]/60 bg-gradient-to-br from-[#EF233C] to-[#990F22] font-display text-xs font-bold text-white shadow-[0_0_16px_-4px_rgba(239,35,60,0.65)]"
            >
              <span className="text-white">{initials}</span>
            </Link>
          </div>
        </div>

        {/* Main Compact Dashboard Grid (Single Screen on Desktop, Compact Stack on Mobile) */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Hero Car Banner + Quick Book + 4 Core Categories */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            {/* Hero Sports Car Card + Full-Width Quick Book CTA */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: PREMIUM_EASE }}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#11131A] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]"
            >
              <div
                className="group relative aspect-[16/8.5] w-full overflow-hidden bg-[#0D0F14] sm:aspect-[16/7.5]"
                onMouseEnter={() => setIsHeroHovered(true)}
                onMouseLeave={() => setIsHeroHovered(false)}
                onTouchStart={(e) => {
                  touchStartX.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (touchStartX.current === null) return;
                  const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
                  touchStartX.current = null;
                  if (Math.abs(delta) >= 40) {
                    if (delta < 0) goNextSlide();
                    else goPrevSlide();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") goPrevSlide();
                  if (e.key === "ArrowRight") goNextSlide();
                }}
                tabIndex={0}
                role="region"
                aria-roledescription="carousel"
                aria-label="Axion Autoworks featured services"
              >
                {HERO_SLIDES.map((slide, idx) => {
                  const isActive = idx === slideIdx;
                  return (
                    <div
                      key={slide.label}
                      aria-hidden={!isActive}
                      className={`absolute inset-0 transition-opacity duration-[800ms] ease-out ${
                        isActive ? "z-10 opacity-100" : "z-0 opacity-0 pointer-events-none"
                      }`}
                    >
                      <img
                        src={slide.src}
                        alt={slide.alt}
                        loading={idx === 0 ? "eager" : "lazy"}
                        decoding="async"
                        fetchPriority={idx === 0 ? "high" : "auto"}
                        className={`photo-editorial h-full w-full object-cover ${slide.objectPos} ${
                          prefersReducedMotion
                            ? ""
                            : `transition-transform duration-[6000ms] ease-out ${
                                isActive ? "scale-[1.06]" : "scale-100"
                              }`
                        }`}
                      />
                    </div>
                  );
                })}

                {/* Subtle Drifting Studio Smoke Overlays (GPU-accelerated, low-opacity) */}
                <div aria-hidden="true" className="smoke-layer-a pointer-events-none absolute inset-0 z-10" />
                <div aria-hidden="true" className="smoke-layer-b pointer-events-none absolute inset-0 z-10" />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-[#11131A] via-[#11131A]/40 to-transparent"
                />

                {/* Manual Prev/Next Controls on Desktop Hover */}
                <button
                  type="button"
                  onClick={goPrevSlide}
                  aria-label="Previous slide"
                  className="absolute left-3 top-1/2 z-30 hidden -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 p-1.5 text-white/80 opacity-0 backdrop-blur-xs transition hover:border-slate-400/60 hover:text-white group-hover:opacity-100 sm:flex"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={goNextSlide}
                  aria-label="Next slide"
                  className="absolute right-3 top-1/2 z-30 hidden -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 p-1.5 text-white/80 opacity-0 backdrop-blur-xs transition hover:border-slate-400/60 hover:text-white group-hover:opacity-100 sm:flex"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {/* Slide Overlay Label & Supporting Text */}
                <div className="axion-dark-surface pointer-events-none absolute inset-x-4 bottom-9 z-30 flex items-end justify-between gap-2 sm:bottom-10">
                  <div className="transition-all duration-500 ease-out" aria-live="polite">
                    <span className="inline-block rounded bg-[#EF233C]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white shadow-sm">
                      {HERO_SLIDES[slideIdx].label}
                    </span>
                    <p className="mt-1 font-display text-sm font-semibold text-white/95 drop-shadow sm:text-base">
                      {HERO_SLIDES[slideIdx].subtitle}
                    </p>
                  </div>
                  <Link
                    to={HERO_SLIDES[slideIdx].to}
                    className="pointer-events-auto shrink-0 rounded-md border border-white/15 bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition hover:border-slate-400/70 hover:bg-[#EF233C]/20"
                  >
                    Explore →
                  </Link>
                </div>

                {/* Bottom Bar: Existing Live Bays Indicator + Minimal 3 Indicator Dots */}
                <div className="axion-dark-surface absolute inset-x-4 bottom-3 z-30 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#EF233C] shadow-[0_0_10px_#EF233C]" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E2E8F0]">
                      {settings?.max_concurrent_bookings || 3} Dedicated Bays Live
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5" role="tablist" aria-label="Hero slides">
                    {HERO_SLIDES.map((slide, idx) => {
                      const active = idx === slideIdx;
                      return (
                        <button
                          key={slide.label}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`Show ${slide.label}`}
                          onClick={() => setSlideIdx(idx)}
                          className={`h-1.5 rounded-full transition-all duration-300 ${
                            active
                              ? "w-5 bg-[#EF233C] shadow-[0_0_8px_rgba(239,35,60,0.8)]"
                              : "w-1.5 bg-white/35 hover:bg-white/65"
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <Link
                  to="/book"
                  className="btn-primary flex w-full items-center justify-center gap-2.5 py-3.5 text-sm font-bold tracking-wide"
                >
                  <CalendarCheck2 className="h-4 w-4" />
                  <span>Quick Book</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </motion.div>

            {/* 4-Column Quick Service Row */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {[
                { label: "Car Service", to: "/book?vehicle_type=car", icon: Car },
                { label: "Bike Service", to: "/book?vehicle_type=bike", icon: Bike },
                { label: "Car Washing", to: "/services?vehicle_type=car&category=car-washing", icon: Droplets },
                { label: "Bike Washing", to: "/services?vehicle_type=bike&category=bike-washing", icon: Wrench },
              ].map((cat) => {
                const Icon = cat.icon;
                return (
                  <Link
                    key={cat.label}
                    to={cat.to}
                    className="group flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#141720] px-1.5 py-3 text-center transition hover:border-slate-400/50 hover:bg-[#191D28]"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0C0E13] text-[#F8FAFC] transition group-hover:border-slate-400/50 group-hover:text-[#EF233C]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="mt-2 text-[10.5px] font-semibold leading-tight text-[#E2E8F0] sm:text-xs">
                      {cat.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Right Column: Active Booking + Special Offers + Your Credits */}
          <div className="min-w-0 space-y-3.5 lg:col-span-5">
            {/* Active Booking Status Card */}
            <div className="rounded-2xl border border-white/10 bg-[#141720] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#0B0D11]">
                    <img
                      src="/images/hero-garage.jpg"
                      alt="Active booking vehicle"
                      className="h-full w-full object-cover opacity-80"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-white">
                        {activeBookingsCount > 1
                          ? `Active Bookings (${activeBookingsCount})`
                          : "Active Booking"}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        {activeBooking ? activeBooking.status.replace("_", " ") : "Live Track"}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono-num text-[11px] text-[#94A3B8]">
                      {activeBooking
                        ? `#${activeBooking.booking_reference} • ${activeBooking.items?.[0]?.service_name_snapshot || "Service"}`
                        : "Track any booking with your reference code"}
                    </p>
                  </div>
                </div>
                <Link
                  to={
                    activeBookingsCount > 1
                      ? "/dashboard"
                      : activeBooking
                      ? `/track?ref=${activeBooking.booking_reference}`
                      : "/track"
                  }
                  className="shrink-0 text-[11px] font-semibold text-[#F8FAFC] hover:underline"
                >
                  {activeBookingsCount > 1 ? `View All (${activeBookingsCount}) →` : "View Details →"}
                </Link>
              </div>
            </div>

            {/* Special Offers Header + Owner-Customizable Studio Promo Banner */}
            {settings?.flagship_offer?.is_active !== false && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-white">Special Offers</h2>
                  <Link to="/offers" className="text-xs font-semibold text-[#F8FAFC] hover:underline">
                    View All &rarr;
                  </Link>
                </div>
                <Link
                  to={settings?.flagship_offer?.cta_to || "/offers"}
                  className="axion-dark-surface block overflow-hidden rounded-2xl border border-[#EF233C]/45 bg-gradient-to-r from-[#2D0D14] via-[#1C1219] to-[#131620] p-4 shadow-[0_14px_34px_-18px_rgba(239,35,60,0.65)] transition hover:border-slate-400"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded bg-[#EF233C] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white">
                        <Sparkles className="h-2.5 w-2.5" />{" "}
                        {settings?.flagship_offer?.badge || "Studio Promo"}
                      </span>
                      <p className="mt-1.5 font-display text-base font-extrabold leading-snug text-white sm:text-lg">
                        {settings?.flagship_offer?.line1 || "BUY 1 SERVICE"}
                        <br />
                        {settings?.flagship_offer?.line2 || "GET 2ND SERVICE"}{" "}
                        <span className="text-[#FACC15]">
                          {settings?.flagship_offer?.highlight || "50% OFF"}
                        </span>
                      </p>
                      {featuredOffer && (
                        <p className="mt-1 text-[11px] text-[#CBD5E1]">
                          Plus: {featuredOffer.title}
                        </p>
                      )}
                    </div>
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/35 text-[#EF233C]">
                      <ArrowRight className="h-5 w-5" />
                    </div>
                  </div>
                </Link>
              </div>
            )}

            {/* Your Credits Wallet Strip */}
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#141720] px-4 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-gradient-to-br from-amber-300 to-amber-500 font-display text-sm font-black text-[#1A1204] shadow-[0_0_16px_-4px_rgba(251,191,36,0.7)]">
                  A
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#94A3B8]">Your Credits</p>
                  <p className="font-mono-num text-sm font-bold text-white">
                    {isAuthenticated ? `${creditsBalance} Credits` : "Sign in to view credits"}
                  </p>
                </div>
              </div>
              <Link
                to={isAuthenticated ? "/credits" : "/login"}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                {isAuthenticated ? "Redeem →" : "Sign In →"}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
