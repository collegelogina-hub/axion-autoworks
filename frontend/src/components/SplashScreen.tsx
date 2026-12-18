import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useOptionalSettings } from "../context/SettingsContext";
import { AxionLogo } from "./AxionLogo";
import { PREMIUM_EASE, useLowMotion } from "./MotionPrimitives";

/**
 * Brief automotive splash screen shown once per session on initial entry.
 * Respects reduced-motion and provides an instant Skip control.
 */
export const SplashScreen: React.FC = () => {
  const settingsCtx = useOptionalSettings();
  const lowMotion = useLowMotion();
  const hasCachedBrand = (() => {
    if (typeof window === "undefined") return false;
    try {
      const raw = localStorage.getItem("axion_brand_cache");
      const parsed = raw ? (JSON.parse(raw) as { garage_name?: string }) : null;
      return Boolean(parsed?.garage_name);
    } catch {
      return false;
    }
  })();
  const brandReady = Boolean(settingsCtx?.settings?.garage_name) || hasCachedBrand;
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return false;
    if (/jsdom/i.test(window.navigator.userAgent)) return false;
    try {
      return sessionStorage.getItem("axion_splash_seen") !== "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!visible) return;
    if (!brandReady && settingsCtx?.loading) {
      // Wait briefly for public garage settings on first-ever visit so "Axion" never flashes
      const maxWait = window.setTimeout(() => {
        try {
          sessionStorage.setItem("axion_splash_seen", "1");
        } catch {
          // ignore
        }
        setVisible(false);
      }, 1500);
      return () => window.clearTimeout(maxWait);
    }
    const duration = lowMotion ? 150 : 500;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem("axion_splash_seen", "1");
      } catch {
        // ignore storage errors
      }
      setVisible(false);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [visible, lowMotion, brandReady, settingsCtx?.loading]);

  const dismiss = () => {
    try {
      sessionStorage.setItem("axion_splash_seen", "1");
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.32, ease: PREMIUM_EASE } }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#060709] px-6 text-white"
        >
          {/* Ambient Crimson Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(239,35,60,0.2),transparent_58%)]"
          />

          {/* Red Animated Light Streaks */}
          {!lowMotion && (
            <>
              <div
                aria-hidden="true"
                className="splash-streak pointer-events-none absolute top-[38%] left-0 h-[2px] w-56 bg-gradient-to-r from-transparent via-[#EF233C] to-transparent"
              />
              <div
                aria-hidden="true"
                style={{ animationDelay: "0.18s" }}
                className="splash-streak pointer-events-none absolute top-[62%] left-0 h-[1px] w-72 bg-gradient-to-r from-transparent via-[#EF233C]/70 to-transparent"
              />
            </>
          )}

          {/* Subtle Automotive Silhouette */}
          <motion.svg
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 0.22, scale: 1 }}
            transition={{ duration: 0.7, ease: PREMIUM_EASE }}
            viewBox="0 0 400 90"
            fill="none"
            className="pointer-events-none mb-5 w-64 sm:w-80"
            aria-hidden="true"
          >
            <path
              d="M24 64C48 64 58 46 88 38L142 18C178 12 230 14 266 24L318 39C348 44 370 52 380 64"
              stroke="#EF233C"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="96" cy="64" r="14" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="2" />
            <circle cx="304" cy="64" r="14" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="2" />
          </motion.svg>

          {/* Logo Reveal */}
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, ease: PREMIUM_EASE }}
            className="relative z-10 flex flex-col items-center"
          >
            {brandReady || !settingsCtx?.loading ? (
              <>
                <AxionLogo variant="dark" size="lg" />
                <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.34em] text-[#8E95A5]">
                  {settingsCtx?.settings?.tagline || "Precision Garage & Studio"}
                </p>
              </>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/15 border-t-[#EF233C]" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#8E95A5]">
                  Loading Workshop...
                </p>
              </div>
            )}
          </motion.div>

          <button
            type="button"
            onClick={dismiss}
            className="absolute right-5 bottom-8 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[11px] font-medium text-[#9CA3AF] transition hover:border-[#EF233C]/60 hover:text-white"
          >
            Skip
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
