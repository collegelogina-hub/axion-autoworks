import React from "react";
import { useOptionalSettings } from "../context/SettingsContext";

export interface AxionLogoProps {
  variant?: "dark" | "light";
  size?: "sm" | "md" | "lg";
  className?: string;
  showSubtext?: boolean;
  brandName?: string;
  logoUrl?: string;
  interactive?: boolean;
}

/**
 * Custom geometric AX automotive monogram.
 * Fastback-raked A chassis paired with a machined burnt-orange aero bridge
 * and interlocking X blades with 2px architectural negative-space channels.
 */
export const AxionMark: React.FC<{
  variant?: "dark" | "light";
  className?: string;
  framed?: boolean;
  interactive?: boolean;
}> = ({ variant = "dark", className = "h-6 w-auto", framed = false, interactive = false }) => {
  const primaryFill = variant === "dark" ? "#F8FAFC" : "#090A0D";
  const accentFill = "#EF233C";

  const markGeometry = (ink: string) => (
    <>
      {/* Forward-swept fastback A chassis */}
      <path d="M3 38L17 6H23L32 38H26L19.5 13.5L9 38H3Z" fill={ink} />
      {/* Restrained burnt-orange machined aero crossbar — shifts subtly on signature hover */}
      <path
        d="M12 25.5H24.5L25.5 29.5H10.5L12 25.5Z"
        fill={accentFill}
        className={
          interactive
            ? "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[2px]"
            : undefined
        }
      />
      {/* Primary motorsport X diagonal */}
      <path d="M38 6H44.5L64 38H57.5L38 6Z" fill={ink} />
      {/* Counter-slash blades with parallel 2px machined clearance */}
      <path d="M34.5 38L45.4 23.76L48.28 28.5L41 38H34.5Z" fill={ink} />
      <path
        d="M51.72 15.5L59 6H65.5L54.6 20.24L51.72 15.5Z"
        fill={ink}
        className={
          interactive
            ? "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[1px] group-hover:-translate-y-[1px]"
            : undefined
        }
      />
    </>
  );

  if (framed) {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect
          width="64"
          height="64"
          rx="12"
          fill={variant === "dark" ? "#17191B" : "#101214"}
          stroke="#2A2D32"
          strokeWidth="1.5"
        />
        <g transform="translate(5 15.5) scale(0.794)">{markGeometry("#F4F1EA")}</g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 68 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {markGeometry(primaryFill)}
    </svg>
  );
};

/**
 * Horizontal Axion Autoworks editorial lockup: custom AX monogram + tracked wordmarks.
 */
function readCachedBrand(): { garage_name?: string; logo_url?: string; brand_color?: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("axion_brand_cache");
    return raw ? (JSON.parse(raw) as { garage_name?: string; logo_url?: string; brand_color?: string }) : null;
  } catch {
    return null;
  }
}

export const AxionLogo: React.FC<AxionLogoProps> = ({
  variant = "dark",
  size = "md",
  className = "",
  showSubtext = true,
  brandName,
  logoUrl,
  interactive = false,
}) => {
  const settingsCtx = useOptionalSettings();
  const cachedBrand = !settingsCtx?.settings ? readCachedBrand() : null;
  const effectiveBrand = (
    brandName ||
    settingsCtx?.settings?.garage_name ||
    cachedBrand?.garage_name ||
    "Axion Autoworks"
  ).trim();
  const effectiveLogoUrl =
    logoUrl !== undefined
      ? logoUrl
      : settingsCtx?.settings?.logo_url || cachedBrand?.logo_url || "";
  const accentColor =
    settingsCtx?.settings?.brand_color || cachedBrand?.brand_color || "#EF233C";
  const words = effectiveBrand.split(/\s+/).filter(Boolean);
  const firstWord = words[0] || "Axion";
  const restWords = words.slice(1).join(" ");
  const initials =
    words.length >= 2
      ? `${words[0][0] || ""}${words[1][0] || ""}`.toUpperCase()
      : effectiveBrand.slice(0, 2).toUpperCase();
  const isDefaultAxion = effectiveBrand.toLowerCase() === "axion autoworks";

  const titleColor = variant === "dark" ? "text-[#F4F1EA]" : "text-[#101214]";
  const subColor = variant === "dark" ? "text-[#85898D]" : "text-[#5F6368]";
  const dividerColor = variant === "dark" ? "bg-[#2C3035]" : "bg-[#DDD8CE]";

  const markSizing =
    size === "sm" ? "h-5 w-auto" : size === "lg" ? "h-8 w-auto" : "h-6 w-auto";
  const imgSizing =
    size === "sm" ? "h-7 w-7" : size === "lg" ? "h-10 w-10" : "h-8 w-8";
  const titleSizing =
    size === "sm"
      ? "text-[14px] tracking-[0.18em]"
      : size === "lg"
      ? "text-[20px] tracking-[0.16em]"
      : "text-[16px] tracking-[0.18em]";
  const subSizing =
    size === "sm"
      ? "text-[7.5px] tracking-[0.34em]"
      : size === "lg"
      ? "text-[9.5px] tracking-[0.38em]"
      : "text-[8.5px] tracking-[0.36em]";

  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      {effectiveLogoUrl ? (
        <img
          src={effectiveLogoUrl}
          alt={effectiveBrand}
          className={`${imgSizing} rounded-lg border border-white/15 bg-[#12141A] object-contain p-0.5`}
        />
      ) : isDefaultAxion ? (
        <AxionMark variant={variant} className={markSizing} interactive={interactive} />
      ) : (
        <span
          className={`inline-flex ${imgSizing} items-center justify-center rounded-lg border bg-[#17191B] font-display text-xs font-extrabold tracking-wider text-white`}
          style={{ borderColor: accentColor }}
          aria-hidden="true"
        >
          {initials}
        </span>
      )}
      <span
        className={`h-6 w-[1px] shrink-0 transition-colors duration-300 ${dividerColor} ${
          interactive ? "group-hover:bg-[#E8752A]/60" : ""
        }`}
        aria-hidden="true"
      />
      <span className="flex flex-col leading-none">
        <span className="sr-only">{effectiveBrand}</span>
        <span
          aria-hidden="true"
          className={`font-display font-bold uppercase transition-all duration-300 ${titleSizing} ${titleColor} ${
            interactive ? "group-hover:tracking-[0.2em]" : ""
          }`}
        >
          {firstWord}
        </span>
        {showSubtext && restWords && (
          <span
            aria-hidden="true"
            className={`mt-1 font-display font-semibold uppercase ${subSizing} ${subColor}`}
          >
            {restWords}
          </span>
        )}
        {interactive && (
          <span
            aria-hidden="true"
            className="mt-1 h-[1px] w-full origin-left scale-x-0 bg-[#E8752A] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100"
          />
        )}
      </span>
    </span>
  );
};
