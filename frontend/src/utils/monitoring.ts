export function initClientMonitoring() {
  if (typeof window === "undefined" || !import.meta.env.PROD) return;

  let sentCount = 0;
  const seen = new Set<string>();

  const reportError = (message: string) => {
    const trimmed = String(message || "").trim().slice(0, 300);
    if (!trimmed || sentCount >= 5 || seen.has(trimmed)) return;
    seen.add(trimmed);
    sentCount += 1;
    try {
      const payload = JSON.stringify({
        message: trimmed,
        path: window.location.pathname,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/v1/monitoring/client-error/",
          new Blob([payload], { type: "application/json" })
        );
      } else {
        fetch("/api/v1/monitoring/client-error/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // ignore monitoring errors
    }
  };

  window.addEventListener("error", (evt) => {
    if (evt?.message) reportError(evt.message);
  });

  window.addEventListener("unhandledrejection", (evt) => {
    const reason = evt?.reason;
    const msg =
      reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "Unhandled rejection";
    reportError(msg);
  });
}
