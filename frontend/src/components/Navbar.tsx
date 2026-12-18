import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  Clock,
  LogOut,
  Moon,
  Phone,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { useTheme } from "../context/ThemeContext";
import type { Service, ServiceCategory } from "../types";
import { AxionLogo } from "./AxionLogo";
import { PREMIUM_EASE } from "./MotionPrimitives";

export const Navbar: React.FC = () => {
  const { user, isAuthenticated, isGarageStaff, logout } = useAuth();
  const { settings } = useSettings();
  const { isLight, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [featuredServices, setFeaturedServices] = useState<Service[]>([]);
  const [totalPackagesCount, setTotalPackagesCount] = useState(0);

  const closeTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const garageName = settings?.garage_name || "Axion Autoworks";

  const navLinks = [
    { to: "/services", label: "Services", num: "01", hasMegaMenu: true },
    { to: "/offers", label: "Offers", num: "02", hasMegaMenu: false },
    { to: "/credits", label: "Credits", num: "03", hasMegaMenu: false },
    { to: "/advisor", label: "Advisor", num: "04", hasMegaMenu: false },
    { to: "/track", label: "Track", num: "05", hasMegaMenu: false },
  ];

  // Smooth two-state header on scroll with hysteresis (constant height prevents layout feedback vibration)
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled((prev) => (prev ? y > 10 : y > 36));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Load live catalog data for the editorial Services mega-menu (with 60s cache to cut repeat traffic)
  useEffect(() => {
    let active = true;
    const cacheKey = "axion_nav_catalog_v1";
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - Number(parsed.at || 0) < 60000 && Array.isArray(parsed.cats) && Array.isArray(parsed.svcs)) {
          setCategories(parsed.cats);
          setTotalPackagesCount(parsed.svcs.length);
          const popular = parsed.svcs.filter((s: Service) => s.is_popular);
          setFeaturedServices((popular.length > 0 ? popular : parsed.svcs).slice(0, 3));
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    Promise.all([
      apiRequest<ServiceCategory[]>("/catalog/categories/", { skipAuth: true }).catch(() => []),
      apiRequest<Service[]>("/catalog/services/", { skipAuth: true }).catch(() => []),
    ]).then(([cats, svcs]) => {
      if (!active) return;
      setCategories(cats);
      setTotalPackagesCount(svcs.length);
      const popular = svcs.filter((s) => s.is_popular);
      setFeaturedServices((popular.length > 0 ? popular : svcs).slice(0, 3));
      try {
        if (cats.length > 0 || svcs.length > 0) {
          sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), cats, svcs }));
        }
      } catch {
        // ignore quota errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Close menus on route change
  useEffect(() => {
    setServicesOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  // Escape key & scroll lock handling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setServicesOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const openServicesMenu = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setServicesOpen(true);
  };

  const scheduleCloseServicesMenu = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setServicesOpen(false);
    }, 140);
  };

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate("/");
  };

  const currency = settings?.currency_symbol || "₹";

  return (
    <>
      <header
        onMouseLeave={scheduleCloseServicesMenu}
        className={`sticky top-0 z-40 w-full text-[#F8FAFC] transition-[background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          scrolled
            ? "border-b border-[#25282D] bg-[#090A0D] shadow-[0_12px_32px_-20px_rgba(0,0,0,0.85)]"
            : "border-b border-white/[0.08] bg-[#090A0D]/88 backdrop-blur-md"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          {/* Zone 1: Custom Signature Brand Lockup + Architectural Separator */}
          <div className="flex shrink-0 items-center gap-5">
            <Link
              to="/"
              className="group inline-flex items-center py-1"
              aria-label={`${garageName} Home`}
            >
              {settings?.logo_url ? (
                <img
                  src={settings.logo_url}
                  alt={garageName}
                  className="h-9 w-9 rounded border border-[#2C3035] object-cover"
                />
              ) : (
                <AxionLogo
                  variant="dark"
                  size="sm"
                  interactive
                  brandName={garageName}
                />
              )}
            </Link>
            <span
              aria-hidden="true"
              className="hidden h-5 w-[1px] bg-[#262A30] xl:block"
            />
          </div>

          {/* Zone 2: Editorial Navigation Links (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 lg:flex xl:gap-8"
          >
            {navLinks.map((item) => {
              const isCurrent = location.pathname.startsWith(item.to);
              if (item.hasMegaMenu) {
                return (
                  <div
                    key={item.to}
                    className="relative flex items-center"
                    onMouseEnter={openServicesMenu}
                  >
                    <NavLink
                      to={item.to}
                      onFocus={openServicesMenu}
                      className={`group relative inline-flex items-center gap-1.5 py-2 text-[13px] font-medium tracking-[0.04em] transition-colors ${
                        isCurrent || servicesOpen
                          ? "text-[#F8FAFC]"
                          : "text-[#9DA2A7] hover:text-[#F8FAFC]"
                      }`}
                    >
                      <span className="font-mono-num text-[10px] text-[#EF233C]/85">
                        {item.num}
                      </span>
                      <span>{item.label}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-[#85898D] transition-transform duration-200 ${
                          servicesOpen ? "rotate-180 text-[#EF233C]" : ""
                        }`}
                      />
                      {isCurrent ? (
                        <motion.span
                          layoutId="signature-nav-line"
                          transition={{ duration: 0.24, ease: PREMIUM_EASE }}
                          className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-[#0F172A]"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 bottom-0 left-0 h-[1.5px] origin-left scale-x-0 bg-[#F8FAFC]/45 transition-transform duration-200 ease-out group-hover:scale-x-100"
                        />
                      )}
                    </NavLink>
                  </div>
                );
              }

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onMouseEnter={() => setServicesOpen(false)}
                  className={`group relative inline-flex items-center gap-1.5 py-2 text-[13px] font-medium tracking-[0.04em] transition-colors ${
                    isCurrent ? "text-[#F8FAFC]" : "text-[#9DA2A7] hover:text-[#F8FAFC]"
                  }`}
                >
                  <span className="font-mono-num text-[10px] text-[#6E7379] transition-colors group-hover:text-[#0F172A]">
                    {item.num}
                  </span>
                  <span>{item.label}</span>
                  {isCurrent ? (
                    <motion.span
                      layoutId="signature-nav-line"
                      transition={{ duration: 0.24, ease: PREMIUM_EASE }}
                      className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-[#0F172A]"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 bottom-0 left-0 h-[1.5px] origin-left scale-x-0 bg-[#F8FAFC]/45 transition-transform duration-200 ease-out group-hover:scale-x-100"
                    />
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Zone 3: Account Utility + Signature Booking CTA */}
          <div className="hidden shrink-0 items-center gap-3.5 lg:flex">
            {isAuthenticated ? (
              <>
                {isGarageStaff ? (
                  <Link
                    to="/owner"
                    className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2E3238] bg-[#16181B] px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-[#EF233C]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#EF233C]" />
                    <span>Owner Console</span>
                  </Link>
                ) : (
                  <Link
                    to="/dashboard"
                    className="inline-flex items-center gap-2 rounded-[3px] border border-[#2A2E34] bg-[#16181B] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-[#85898D]"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#85898D]" />
                    <span>{user?.first_name ? `${user.first_name}'s Account` : "My Account"}</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] border border-[#2A2E34] text-[#85898D] transition-colors hover:border-rose-500/50 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2A2E34] px-3 py-1.5 text-xs font-medium text-[#D6D3CD] transition-colors hover:border-[#85898D] hover:text-white"
              >
                <UserIcon className="h-3.5 w-3.5 text-[#85898D]" />
                <span>Account</span>
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={isLight ? "Switch to Black (Dark) theme" : "Switch to White (Light) theme"}
              aria-label={isLight ? "Switch to Black theme" : "Switch to White theme"}
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#2A2E34] bg-[#16181B] px-2.5 py-1.5 text-xs font-medium text-[#D6D3CD] transition-colors hover:border-[#EF233C] hover:text-white"
            >
              {isLight ? <Moon className="h-3.5 w-3.5 text-[#EF233C]" /> : <Sun className="h-3.5 w-3.5 text-amber-300" />}
              <span>{isLight ? "Black" : "White"}</span>
            </button>
            <span aria-hidden="true" className="h-5 w-[1px] bg-[#262A30]" />

            {/* Signature Architectural Booking CTA */}
            <Link
              to="/book"
              className="group relative inline-flex items-center gap-2.5 overflow-hidden rounded-[3px] border border-[#0F172A] bg-[#0F172A] px-4 py-2 text-xs font-semibold tracking-[0.04em] text-white transition-all duration-200 hover:bg-[#1E293B] active:scale-[0.985]"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-[1px] bg-[#090A0D]/45 transition-colors group-hover:bg-white"
              />
              <span>Book Appointment</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover:translate-x-1" />
            </Link>
          </div>

          {/* Mobile Theme & Menu Trigger */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to Black theme" : "Switch to White theme"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-[3px] border border-[#2A2E34] bg-[#16181B] text-[#F8FAFC] transition-colors hover:border-[#EF233C]"
            >
              {isLight ? <Moon className="h-4 w-4 text-[#EF233C]" /> : <Sun className="h-4 w-4 text-amber-300" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[3px] border border-[#2A2E34] bg-[#16181B] text-[#F8FAFC] transition-colors hover:border-[#EF233C]"
            >
              <span className="sr-only">Toggle navigation menu</span>
              <span className="flex w-5 flex-col gap-1.5">
                <span
                  className={`h-[1.5px] w-full bg-current transition-transform duration-200 ${
                    mobileOpen ? "translate-y-[4px] rotate-45" : ""
                  }`}
                />
                <span
                  className={`h-[1.5px] w-full bg-current transition-transform duration-200 ${
                    mobileOpen ? "-translate-y-[3.5px] -rotate-45" : "w-3.5 self-end bg-[#EF233C]"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Desktop Editorial Services Mega-Menu */}
        <AnimatePresence>
          {servicesOpen && categories.length > 0 && (
            <motion.div
              onMouseEnter={openServicesMenu}
              onMouseLeave={scheduleCloseServicesMenu}
              initial={{ opacity: 0, clipPath: "inset(0% 0% 100% 0%)" }}
              animate={{ opacity: 1, clipPath: "inset(0% 0% 0% 0%)" }}
              exit={{ opacity: 0, clipPath: "inset(0% 0% 100% 0%)" }}
              transition={{ duration: 0.24, ease: PREMIUM_EASE }}
              className="hidden border-t border-[#22252A] border-b border-b-[#2B2F36] bg-[#121417] text-[#F8FAFC] shadow-2xl lg:block"
            >
              <div className="mx-auto grid max-w-[1440px] grid-cols-12 gap-8 px-10 py-7">
                {/* Categories Column */}
                <div className="col-span-7 border-r border-[#22252A] pr-8">
                  <div className="flex items-center justify-between border-b border-[#22252A] pb-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#EF233C]">
                      Workshop Disciplines
                    </span>
                    <span className="font-mono-num text-[11px] text-[#85898D]">
                      {totalPackagesCount} active packages
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
                    {categories.slice(0, 8).map((cat, idx) => (
                      <Link
                        key={cat.id}
                        to={`/services?category=${cat.slug}`}
                        onClick={() => setServicesOpen(false)}
                        className="group flex items-center justify-between rounded-[3px] px-2.5 py-2 text-xs transition-colors hover:bg-white/[0.04]"
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <span className="font-mono-num text-[10px] text-[#6E7379] group-hover:text-[#EF233C]">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="truncate font-medium text-[#D6D3CD] group-hover:text-white">
                            {cat.name}
                          </span>
                        </span>
                        <span className="font-mono-num ml-2 shrink-0 text-[10px] text-[#6E7379]">
                          {cat.service_count}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Featured Packages Photography Preview */}
                <div className="col-span-5">
                  <div className="flex items-center justify-between border-b border-[#22252A] pb-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#9DA2A7]">
                      Direct Bay Booking
                    </span>
                    <Link
                      to="/services"
                      onClick={() => setServicesOpen(false)}
                      className="text-[11px] font-semibold text-[#EF233C] hover:underline"
                    >
                      All Services &rarr;
                    </Link>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {featuredServices.map((svc) => (
                      <Link
                        key={svc.id}
                        to={`/book?service=${svc.id}`}
                        onClick={() => setServicesOpen(false)}
                        className="group flex items-center gap-3.5 rounded-[4px] border border-[#22252A] bg-[#16191D] p-2 transition-colors hover:border-[#EF233C]/60"
                      >
                        <img
                          src={svc.resolved_image_url || "/images/service-wash.jpg"}
                          alt={svc.name}
                          className="h-12 w-16 shrink-0 rounded-[2px] object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallback) {
                              img.dataset.fallback = "1";
                              img.src = "/images/hero-garage.jpg";
                            }
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-display text-xs font-bold text-[#F8FAFC] group-hover:text-[#EF233C]">
                            {svc.name}
                          </p>
                          <p className="font-mono-num mt-0.5 flex items-center gap-2 text-[11px] text-[#85898D]">
                            <span>
                              {currency}
                              {Number(svc.base_price).toLocaleString()}
                            </span>
                            <span>&middot;</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {svc.estimated_duration_minutes}m
                            </span>
                          </p>
                        </div>
                        <ArrowRight className="mr-1 h-3.5 w-3.5 shrink-0 text-[#6E7379] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[#EF233C]" />
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-[#202328] bg-[#0D0F11]">
                <div className="mx-auto flex max-w-[1440px] items-center justify-between px-10 py-2.5 text-[11px] text-[#85898D]">
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#EF233C]" />
                    <span>Unsure which package fits? Answer 3 questions for a tailored check.</span>
                  </span>
                  <Link
                    to="/advisor"
                    onClick={() => setServicesOpen(false)}
                    className="font-semibold text-[#F8FAFC] hover:text-[#EF233C]"
                  >
                    Open Service Advisor &rarr;
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile Full-Screen Editorial Overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, clipPath: "inset(0% 0% 100% 0%)" }}
            animate={{ opacity: 1, clipPath: "inset(0% 0% 0% 0%)" }}
            exit={{ opacity: 0, clipPath: "inset(0% 0% 100% 0%)" }}
            transition={{ duration: 0.28, ease: PREMIUM_EASE }}
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#090A0D] text-[#F8FAFC] lg:hidden"
          >
            {/* Mobile Overlay Top Bar */}
            <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-[#22252A] px-4 sm:px-6">
              <Link to="/" onClick={() => setMobileOpen(false)}>
                <AxionLogo variant="dark" size="sm" brandName={garageName} />
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[3px] border border-[#2A2E34] bg-[#16181B] text-[#F8FAFC] hover:border-[#EF233C]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Large Editorial Navigation Stack */}
            <nav aria-label="Mobile primary navigation" className="flex-1 px-5 py-6 sm:px-8">
              <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#85898D]">
                Workshop Navigation
              </p>
              <div className="divide-y divide-[#1E2126] border-t border-b border-[#1E2126]">
                {navLinks.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex min-h-[56px] items-center justify-between py-3 transition-colors ${
                        isActive ? "text-[#EF233C]" : "text-[#F8FAFC] hover:text-[#EF233C]"
                      }`
                    }
                  >
                    <span className="flex items-baseline gap-4">
                      <span className="font-mono-num text-xs text-[#6E7379]">{item.num}</span>
                      <span className="font-display text-2xl font-bold tracking-tight">
                        {item.label}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#85898D]" />
                  </NavLink>
                ))}
              </div>

              <div className="mt-6 space-y-3">
                {isAuthenticated ? (
                  <>
                    <Link
                      to={isGarageStaff ? "/owner" : "/dashboard"}
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[48px] items-center justify-between rounded-[3px] border border-[#2B2F36] bg-[#16181B] px-4 text-sm font-semibold text-[#F8FAFC]"
                    >
                      <span>{isGarageStaff ? "Owner Console" : "My Garage Account"}</span>
                      <ArrowRight className="h-4 w-4 text-[#EF233C]" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex min-h-[44px] w-full items-center gap-2 rounded-[3px] px-2 text-left text-xs font-medium text-rose-400"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[48px] items-center justify-between rounded-[3px] border border-[#2B2F36] px-4 text-sm font-medium text-[#F8FAFC]"
                  >
                    <span>Account / Sign In</span>
                    <UserIcon className="h-4 w-4 text-[#85898D]" />
                  </Link>
                )}
              </div>
            </nav>

            {/* Bottom Signature CTA & Studio Details */}
            <div className="border-t border-[#22252A] bg-[#0D0F11] px-5 py-5 sm:px-8">
              <Link
                to="/book"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[50px] w-full items-center justify-between rounded-[3px] bg-[#EF233C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#C8102E]"
              >
                <span>Book Appointment</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#85898D]">
                <span className="truncate">{settings?.address || "Indiranagar, Bengaluru"}</span>
                <span className="font-mono-num inline-flex items-center gap-1.5 text-[#D6D3CD]">
                  <Phone className="h-3 w-3 text-[#EF233C]" />
                  {settings?.phone || "+91 98450 24680"}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
