import { apiRequest } from "../api/client";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function playForegroundAlertChime(): void {
  try {
    if ("vibrate" in navigator) {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // ignore vibrate unsupported
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    playTone(587.33, now, 0.14);
    playTone(880, now + 0.13, 0.22);
  } catch {
    // ignore autoplay restriction
  }
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function isIosBrowserWithoutPush(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  return isIos && !isPushSupported();
}

export async function enableMobilePushAlerts(opts: {
  bookingReference?: string;
  phone?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      message: "Push notifications are not supported in this browser. On iPhone, tap Share → Add to Home Screen first.",
    };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return {
        ok: false,
        message: "Notification permission denied. Please allow notifications in browser settings.",
      };
    }
    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    const { publicKey } = await apiRequest<{ publicKey: string }>("/push/vapid-public-key/", {
      skipAuth: true,
    });
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await apiRequest<{ subscribed: boolean }>("/push/subscribe/", {
      method: "POST",
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        booking_reference: opts.bookingReference || "",
        phone: opts.phone || "",
      }),
    });

    playForegroundAlertChime();
    registration
      .showNotification("Axion Alerts Active ✓", {
        body: "You will receive live service updates with vibrate & tone.",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        vibrate: [250, 100, 250],
        silent: false,
        tag: "axion-test-alert",
        data: { url: opts.bookingReference ? `/track?ref=${encodeURIComponent(opts.bookingReference)}` : "/customer" },
      } as NotificationOptions)
      .catch(() => {});
    return {
      ok: true,
      message: "Mobile alerts enabled! You will get lock-screen notifications with vibrate & tone.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("push service not available")) {
      return {
        ok: false,
        message:
          "Browser push service is unavailable in this environment (e.g. incognito/restricted browser). You will still hear alerts when this page is open.",
      };
    }
    return {
      ok: false,
      message: msg || "Could not enable mobile push alerts.",
    };
  }
}
