const BRAND_CACHE_KEY = "axion_brand_cache";

export function getBrandInitials(garageName?: string | null): string {
  const initials = (garageName || "AA")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
  return initials || "AA";
}

export function buildSvgFaviconDataUrl(garageName?: string | null, brandColor?: string | null): string {
  const initials = getBrandInitials(garageName).replace(/[^A-Z0-9]/g, "") || "AA";
  const accent = /^#[0-9A-Fa-f]{3,8}$/.test(String(brandColor || "")) ? String(brandColor) : "#EF233C";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111318"/><rect x="2.5" y="2.5" width="59" height="59" rx="12" fill="none" stroke="${accent}" stroke-width="4"/><text x="32" y="40" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="26" font-weight="800" fill="#FFFFFF">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function applyBrandToDocument(s: {
  garage_name?: string | null;
  tagline?: string | null;
  logo_url?: string | null;
  brand_color?: string | null;
}): void {
  if (typeof document === "undefined") return;
  if (s.garage_name) {
    document.title = `${s.garage_name}${s.tagline ? ` — ${s.tagline}` : ""}`;
  }
  const cleanLogo = String(s.logo_url || "").trim();
  const targetIcon = cleanLogo || buildSvgFaviconDataUrl(s.garage_name, s.brand_color);

  const iconEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (iconEl) {
    if (targetIcon.startsWith("data:image/svg+xml")) {
      iconEl.type = "image/svg+xml";
    } else {
      iconEl.removeAttribute("type");
    }
    iconEl.href = targetIcon;
  }

  const touchEl = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (touchEl) {
    touchEl.href = targetIcon;
  }

  document.documentElement.style.setProperty("--axion-accent", s.brand_color || "#EF233C");

  try {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        garage_name: s.garage_name || "",
        tagline: s.tagline || "",
        logo_url: cleanLogo,
        brand_color: s.brand_color || "#EF233C",
      })
    );
  } catch {
    // ignore storage quota errors
  }
}
