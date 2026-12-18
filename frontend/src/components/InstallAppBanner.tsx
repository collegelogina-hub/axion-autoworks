import React, { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "axion_install_dismissed";

export const InstallAppButton: React.FC<{ variant?: "dark" | "light"; className?: string }> = ({
  variant = "dark",
  className = "",
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent || "";
    const ios = /iPhone|iPad|iPod/i.test(ua);
    const safari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    setIsIosSafari(ios && safari);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isStandalone || dismissed || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
    } else if (isIosSafari) {
      setShowIosTip((prev) => !prev);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage failure
    }
  };

  return (
    <div className={`inline-flex flex-col gap-2 ${className}`}>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleInstall}
          className={`inline-flex items-center gap-2 rounded-[3px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
            variant === "dark"
              ? "border-[#2E3238] bg-[#16181B] text-[#F4F1EA] hover:border-[#EF233C]"
              : "border-white/10 bg-[#151820] text-[#F8FAFC] hover:border-[#EF233C]"
          }`}
        >
          {deferredPrompt ? (
            <Download className="h-3.5 w-3.5 text-[#EF233C]" />
          ) : (
            <Smartphone className="h-3.5 w-3.5 text-[#EF233C]" />
          )}
          <span>Install Axion App</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="rounded p-1 text-[#85898D] hover:text-[#F4F1EA]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {showIosTip && (
        <p className="max-w-xs text-[11px] leading-relaxed text-[#9DA2A7]">
          Tap Safari&apos;s Share button and choose &ldquo;Add to Home Screen&rdquo; to launch Axion
          like a native app.
        </p>
      )}
    </div>
  );
};
