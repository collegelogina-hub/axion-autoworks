import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Calendar,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Search,
  Settings,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { apiRequest, buildWsUrl, getAccessToken } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { useTheme } from "../../context/ThemeContext";
import { AxionLogo } from "../../components/AxionLogo";
import { LiveRadarDot } from "../../components/FramerUI";
import { PREMIUM_EASE } from "../../components/MotionPrimitives";
import { PaymentBadge, StatusBadge } from "../../components/StatusBadge";
import type { Booking, OwnerOverview } from "../../types";
import { generateQrMatrix } from "../../utils/qr";
import { enableMobilePushAlerts, isPushSupported } from "../../utils/pushNotifications";
const OwnerBookingModal = lazy(() => import("./OwnerBookingModal").then((m) => ({ default: m.OwnerBookingModal })));
const OwnerCalendarTab = lazy(() => import("./OwnerCalendarTab").then((m) => ({ default: m.OwnerCalendarTab })));
const OwnerCatalogTab = lazy(() => import("./OwnerCatalogTab").then((m) => ({ default: m.OwnerCatalogTab })));
const OwnerMarketingTab = lazy(() => import("./OwnerMarketingTab").then((m) => ({ default: m.OwnerMarketingTab })));
const OwnerExpensesTab = lazy(() => import("./OwnerExpensesTab").then((m) => ({ default: m.OwnerExpensesTab })));
const OwnerProcurementTab = lazy(() => import("./OwnerProcurementTab").then((m) => ({ default: m.OwnerProcurementTab })));
const OwnerSettingsTab = lazy(() => import("./OwnerSettingsTab").then((m) => ({ default: m.OwnerSettingsTab })));

let sharedAudioCtx: AudioContext | null = null;

function getOrUnlockAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playAlertChime() {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([180, 80, 180]);
    }
    const ctx = getOrUnlockAudioCtx();
    if (!ctx || ctx.state === "suspended") return;
    const playTone = (startAt: number, f1: number, f2: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f1, startAt);
      osc.frequency.exponentialRampToValueAtTime(f2, startAt + dur * 0.5);
      gain.gain.setValueAtTime(0.12, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.02);
    };
    const now = ctx.currentTime;
    playTone(now, 880, 1174.66, 0.22);
    playTone(now + 0.24, 1174.66, 1318.51, 0.28);
  } catch {
    // Ignore browser audio autoplay restrictions
  }
}

function sendBrowserAlert(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/icon-192.png" });
    }
  } catch {
    // Ignore notification restrictions
  }
}

export const OwnerDashboardPage: React.FC = () => {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const { isLight, toggleTheme } = useTheme();
  const isTechOnly = user?.role === "TECHNICIAN";
  const [tab, setTab] = useState<
    "queue" | "calendar" | "catalog" | "marketing" | "procurement" | "expenses" | "settings"
  >("queue");
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [pickupOnly, setPickupOnly] = useState(false);
  const [showJobSheet, setShowJobSheet] = useState(true);
  const [hideHistory, setHideHistory] = useState(false);
  const [showAllJobs, setShowAllJobs] = useState(false);
  const [search, setSearch] = useState("");
  const toIstDateKey = (offsetDays = 0) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(Date.now() + offsetDays * 86400000)
    );
  const [selectedDate, setSelectedDate] = useState<string>(() => toIstDateKey(0));
  const [filterQueueByDate, setFilterQueueByDate] = useState(false);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const customDateInputRef = useRef<HTMLInputElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveToast, setLiveToast] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenses, setExpenses] = useState<
    Array<{ id: number; title: string; category: string; amount: string; expense_date: string }>
  >([]);
  const [expTitle, setExpTitle] = useState("");
  const [expCategory, setExpCategory] = useState("Parts & Consumables");
  const [expAmount, setExpAmount] = useState("");
  const [showCallbacksModal, setShowCallbacksModal] = useState(false);
  const [supportRequests, setSupportRequests] = useState<
    Array<{ id: number; name: string; phone: string; booking_reference?: string; message: string; status: string; created_at: string }>
  >([]);
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [showQrStandeeModal, setShowQrStandeeModal] = useState(false);
  const [showAmcModal, setShowAmcModal] = useState(false);
  const [memberships, setMemberships] = useState<
    Array<{
      id: number;
      customer_name: string;
      customer_phone?: string;
      plan_name: string;
      price: string;
      status: string;
      expires_at: string;
    }>
  >([]);
  const [inventory, setInventory] = useState<
    Array<{ id: number; name: string; sku: string; stock_qty: number; min_stock: number; unit_price: string; used_count?: number }>
  >([]);
  const [invName, setInvName] = useState("");
  const [invSku, setInvSku] = useState("");
  const [invQty, setInvQty] = useState("10");
  const [invMin, setInvMin] = useState("4");
  const [invPrice, setInvPrice] = useState("500");
  const [invSearch, setInvSearch] = useState("");
  const [invLowOnly, setInvLowOnly] = useState(false);
  const [logRestockExpense, setLogRestockExpense] = useState(false);
  const [invMsg, setInvMsg] = useState("");
  const [editingInvId, setEditingInvId] = useState<number | null>(null);
  const [editInvMin, setEditInvMin] = useState("");
  const [editInvPrice, setEditInvPrice] = useState("");
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const lastOvJsonRef = useRef("");
  const isFetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const localMutationsRef = useRef<Map<string, { booking: Booking; at: number }>>(new Map());
  const isMountedRef = useRef(true);
  const seenPendingIdsRef = useRef<Set<string> | null>(null);
  const [modalErr, setModalErr] = useState("");
  const [queueActionKey, setQueueActionKey] = useState<string | null>(null);
  const [kpiDetailModal, setKpiDetailModal] = useState<"floor" | "billing" | "bays" | null>(null);
  const [billingModalFilter, setBillingModalFilter] = useState<"ALL" | "PAID" | "PENDING">("ALL");
  const [showToolsMenu, setShowToolsMenu] = useState(false);

  const reconcileBookings = useCallback((prev: Booking[], incoming: Booking[]): Booking[] => {
    if (!Array.isArray(incoming)) return prev;
    // Never replace valid existing booking data with an unexpected empty response
    if (prev.length > 0 && incoming.length === 0) return prev;

    const now = Date.now();
    const prevById = new Map<string, Booking>(prev.map((b) => [String(b.id), b]));
    const seenIds = new Set<string>();
    let changed = prev.length !== incoming.length;

    const nextList: Booking[] = incoming.map((inc) => {
      const incId = String(inc.id);
      seenIds.add(incId);
      const localMut = localMutationsRef.current.get(incId);
      if (localMut) {
        const incVer = Number((inc as Booking & { version?: number }).version || 0);
        const mutVer = Number((localMut.booking as Booking & { version?: number }).version || 0);
        // Protect recent owner mutations from being overwritten by stale poll data
        if (now - localMut.at < 15000 && incVer < mutVer) {
          return localMut.booking;
        }
        if (incVer >= mutVer) {
          localMutationsRef.current.delete(incId);
        }
      }

      const existing = prevById.get(incId);
      if (existing && JSON.stringify(existing) === JSON.stringify(inc)) {
        return existing;
      }
      changed = true;
      return inc;
    });

    // Preserve any recently mutated booking if temporarily absent from response
    for (const [id, mut] of localMutationsRef.current.entries()) {
      if (!seenIds.has(id) && now - mut.at < 15000) {
        nextList.unshift(mut.booking);
        changed = true;
      }
    }

    if (!changed) {
      // Also check order stability
      const sameOrder = prev.every((b, idx) => nextList[idx] === b);
      if (sameOrder) return prev;
    }
    return nextList;
  }, []);

  const loadDashboard = useCallback(async (isBackground = false) => {
    if (isBackground && isFetchingRef.current) return;
    isFetchingRef.current = true;
    const seq = ++requestSeqRef.current;

    try {
      const dateParam = selectedDateRef.current ? `?date=${encodeURIComponent(selectedDateRef.current)}` : "";
      const [ov, bks] = await Promise.all([
        apiRequest<OwnerOverview>(`/admin/overview/${dateParam}`),
        apiRequest<Booking[]>("/admin/bookings/"),
      ]);
      if (!isMountedRef.current || seq !== requestSeqRef.current) return;

      if (ov && typeof ov === "object") {
        const ovJson = JSON.stringify(ov);
        if (ovJson !== lastOvJsonRef.current) {
          lastOvJsonRef.current = ovJson;
          setOverview(ov);
        }
      }

      if (Array.isArray(bks)) {
        const currentPending = bks.filter((b) => b.status === "PENDING");
        if (seenPendingIdsRef.current === null) {
          seenPendingIdsRef.current = new Set(currentPending.map((b) => String(b.id)));
        } else if (isBackground) {
          const newlyArrived = currentPending.filter((b) => !seenPendingIdsRef.current!.has(String(b.id)));
          if (newlyArrived.length > 0) {
            for (const nb of newlyArrived) seenPendingIdsRef.current.add(String(nb.id));
            if (soundRef.current) playAlertChime();
            const alertMsg = `New booking received: ${newlyArrived[0].booking_reference} (${newlyArrived[0].guest_name})`;
            setLiveToast(alertMsg);
            sendBrowserAlert("Axion Autoworks — New Booking", alertMsg);
          }
        }
        setBookings((prev) => reconcileBookings(prev, bks));
      }
    } catch {
      // Silently ignore background polling errors and preserve last valid state
    } finally {
      if (seq === requestSeqRef.current) {
        isFetchingRef.current = false;
      }
    }
  }, [reconcileBookings]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (filterQueueByDate && selectedDate && b.scheduled_date !== selectedDate) return false;
      if (statusFilter && b.status !== statusFilter) return false;
      if (q) {
        const hay = `${b.booking_reference} ${b.guest_name} ${b.guest_phone} ${b.vehicle_snapshot?.brand || ""} ${b.vehicle_snapshot?.model || ""} ${b.vehicle_snapshot?.registration_number || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, statusFilter, search, filterQueueByDate, selectedDate]);

  const loadExpenses = useCallback(async () => {
    try {
      const list = await apiRequest<
        Array<{ id: number; title: string; category: string; amount: string; expense_date: string }>
      >("/admin/expenses/");
      if (Array.isArray(list)) setExpenses(list);
    } catch {
      // ignore if backend mode doesn't expose expenses
    }
  }, []);

  const loadSupportRequests = useCallback(async () => {
    try {
      const list = await apiRequest<
        Array<{ id: number; name: string; phone: string; booking_reference?: string; message: string; status: string; created_at: string }>
      >("/admin/support-requests/");
      if (Array.isArray(list)) setSupportRequests(list);
    } catch {
      // ignore if backend mode doesn't expose support-requests
    }
  }, []);

  const loadInventory = useCallback(async () => {
    try {
      const list = await apiRequest<
        Array<{ id: number; name: string; sku: string; stock_qty: number; min_stock: number; unit_price: string }>
      >("/admin/inventory/");
      if (Array.isArray(list)) setInventory(list);
    } catch {
      // ignore if unavailable
    }
  }, []);

  const loadMemberships = useCallback(async () => {
    try {
      const list = await apiRequest<
        Array<{
          id: number;
          customer_name: string;
          customer_phone?: string;
          plan_name: string;
          price: string;
          status: string;
          expires_at: string;
        }>
      >("/admin/memberships/");
      if (Array.isArray(list)) setMemberships(list);
    } catch {
      // ignore if unavailable
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    loadDashboard(false);
    loadExpenses();
    loadSupportRequests();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadDashboard, loadExpenses, loadSupportRequests]);

  useEffect(() => {
    const unlock = () => {
      getOrUnlockAudioCtx();
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Real-time WebSocket (when supported) + silent 10s background polling
  useEffect(() => {
    let ws: WebSocket | null = null;
    const token = getAccessToken();
    const isLocalWs =
      typeof window !== "undefined" &&
      (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");
    const canUseWs = Boolean(import.meta.env.VITE_WS_BASE) || isLocalWs;

    if (token && canUseWs) {
      try {
        ws = new WebSocket(buildWsUrl(`/ws/owner/bookings/?token=${encodeURIComponent(token)}`));
        ws.onopen = () => setWsConnected(true);
        ws.onclose = () => setWsConnected(false);
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload.event === "booking.created") {
              if (soundRef.current) playAlertChime();
              setLiveToast(`New booking received: ${payload.booking?.booking_reference}`);
              loadDashboard(true);
            } else if (payload.event === "booking.updated") {
              loadDashboard(true);
            }
          } catch {
            // ignore non-json frames
          }
        };
      } catch {
        setWsConnected(false);
      }
    }

    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadDashboard(true);
      }
    }, 10000);

    return () => {
      if (ws) ws.close();
      window.clearInterval(poll);
    };
  }, [loadDashboard]);

  const currency = overview?.currency_symbol || "₹";
  const pendingQueue = useMemo(
    () => bookings.filter((b) => b.status === "PENDING"),
    [bookings]
  );

  // Repeat alert chime every 30s while unacknowledged PENDING bookings remain
  useEffect(() => {
    if (pendingQueue.length === 0 || !soundEnabled) return;
    const reminder = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        playAlertChime();
      }
    }, 30000);
    return () => window.clearInterval(reminder);
  }, [pendingQueue.length, soundEnabled]);

  const allNavItems: {
    id: typeof tab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "queue", label: "Live Queue & Bookings", shortLabel: "Live Queue", icon: LayoutDashboard },
    { id: "calendar", label: "Calendar & Slots", shortLabel: "Calendar", icon: Calendar },
    { id: "catalog", label: "Services Catalogue", shortLabel: "Services", icon: Wrench },
    { id: "marketing", label: "Marketing: Offers & Rewards", shortLabel: "Offers & Credits", icon: Gift },
    { id: "procurement", label: "Stock, PO & Supplier Bills", shortLabel: "Stock & Purchase", icon: Package },
    { id: "expenses", label: "Garage Expenses & Profit", shortLabel: "Expenses", icon: Wallet },
    { id: "settings", label: "Settings, Bays & Staff", shortLabel: "Settings & Bays", icon: Settings },
  ];
  const navItems = isTechOnly
    ? allNavItems.filter((n) => n.id === "queue" || n.id === "calendar")
    : allNavItems;
  const currentNav = navItems.find((n) => n.id === tab) || navItems[0];

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F8FAFC] lg:flex">
      {/* Desktop Dedicated Left Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-[rgba(255,255,255,0.09)] lg:bg-[#090A0D] lg:text-[#F4F1EA]">
        <div className="border-b border-[rgba(255,255,255,0.09)] px-5 py-5">
          <Link to="/" className="block">
            <AxionLogo variant="dark" size="sm" />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Owner workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? "border-l-2 border-[#0F172A] bg-[#151820]/10 text-white"
                    : "text-[#9A9FA6] hover:bg-[#151820]/5 hover:text-white"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#F8FAFC]" : "text-[#85898D]"}`} />
                <span className="truncate">{item.shortLabel}</span>
                {item.id === "queue" && pendingQueue.length > 0 && (
                  <span className="ml-auto rounded-full bg-[#EF233C] px-2 py-0.5 font-mono-num text-[10px] font-bold text-white">
                    {pendingQueue.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-[rgba(255,255,255,0.09)] p-4 text-xs">
          <div className="flex items-center gap-2 rounded-lg border border-[rgba(255,255,255,0.09)] bg-[#17191B] px-3 py-2">
            <LiveRadarDot active={wsConnected} />
            <span className="text-[#D4D7DC]">
              {wsConnected ? "Floor Desk Live" : "Syncing Every 10s"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              window.location.assign("/login");
            }}
            className="flex w-full items-center justify-between rounded-lg border border-[rgba(255,255,255,0.09)] px-3 py-2 text-left text-[#D4D7DC] transition-colors hover:border-rose-500/60 hover:text-rose-300"
          >
            <span>Sign Out</span>
            <LogOut className="h-3.5 w-3.5 text-[#9A9FA6]" />
          </button>
        </div>
      </aside>

      {/* Main Operational Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.09)] bg-[#090A0D] px-4 py-3 text-white lg:hidden">
          <div className="flex flex-col">
            <AxionLogo variant="dark" size="sm" showSubtext={false} />
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(255,255,255,0.09)] bg-[#17191B] px-2.5 py-1.5 text-[11px]">
              <LiveRadarDot active={wsConnected} />
              <span>{wsConnected ? "Live" : "Sync"}</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle workshop navigation"
              className="rounded-lg border border-[rgba(255,255,255,0.09)] bg-[#17191B] p-2 text-white"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Nav */}
        {mobileNavOpen && (
          <div className="border-b border-[rgba(255,255,255,0.09)] bg-[#17191B] p-3 text-white lg:hidden">
            <div className="grid gap-1 sm:grid-cols-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                      active ? "bg-[#0F172A] text-white" : "text-[#D4D7DC] hover:bg-[#151820]/5"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.id === "queue" && pendingQueue.length > 0 && (
                      <span
                        className={`ml-auto rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                          active ? "bg-white text-[#0F172A]" : "bg-[#EF233C] text-white"
                        }`}
                      >
                        {pendingQueue.length}
                      </span>
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  logout();
                  window.location.assign("/login");
                }}
                className="flex items-center justify-between rounded-lg border border-[rgba(255,255,255,0.09)] px-3 py-2 text-left text-xs font-medium text-[#D4D7DC] hover:border-rose-500/60 hover:text-rose-300"
              >
                <span>Sign Out</span>
                <LogOut className="h-3.5 w-3.5 text-[#9A9FA6]" />
              </button>
            </div>
          </div>
        )}

        {/* Top Operational Header */}
        <header className="border-b border-white/10 bg-[#12141A] px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#F8FAFC] sm:text-3xl">
                {tab === "queue"
                  ? isTechOnly
                    ? "Technician Job Floor"
                    : "Owner Dashboard"
                  : currentNav.label}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isTechOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      loadInventory();
                      setShowInventoryModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-slate-300"
                  >
                    Stock
                    {Number(overview?.low_stock_count || 0) > 0 && (
                      <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-black">
                        {overview?.low_stock_count}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCallbacksModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-slate-300"
                  >
                    Callbacks
                    {supportRequests.filter((r) => r.status === "OPEN").length > 0 && (
                      <span className="rounded-full bg-[#EF233C] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-white">
                        {supportRequests.filter((r) => r.status === "OPEN").length}
                      </span>
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  getOrUnlockAudioCtx();
                  if (!soundEnabled) {
                    setSoundEnabled(true);
                    window.setTimeout(() => playAlertChime(), 50);
                    if (typeof Notification !== "undefined" && Notification.permission === "default") {
                      Notification.requestPermission().catch(() => {});
                    }
                  } else {
                    setSoundEnabled(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-slate-300"
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#F8FAFC]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-[#6B7075]" />
                )}
                Sound {soundEnabled ? "On" : "Muted"}
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowToolsMenu((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-slate-300"
                >
                  Tools &#9662;
                </button>
                {showToolsMenu && (
                  <div className="editorial-card absolute right-0 z-40 mt-2 w-48 space-y-1 p-1.5 shadow-xl">
                    {isPushSupported() && (
                      <button
                        type="button"
                        onClick={async () => {
                          setShowToolsMenu(false);
                          const res = await enableMobilePushAlerts({});
                          alert(res.message);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#F8FAFC] hover:bg-white/10"
                      >
                        <Bell className="h-3.5 w-3.5" />
                        Mobile Alerts
                      </button>
                    )}
                    {!isTechOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            loadMemberships();
                            setShowAmcModal(true);
                          }}
                          className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#F8FAFC] hover:bg-white/10"
                        >
                          AMC Memberships
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            setShowQrStandeeModal(true);
                          }}
                          className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#F8FAFC] hover:bg-white/10"
                        >
                          QR Poster
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        getOrUnlockAudioCtx();
                        playAlertChime();
                        setLiveToast("Test alert chime & notification triggered.");
                        if (typeof Notification !== "undefined" && Notification.permission === "default") {
                          Notification.requestPermission().catch(() => {});
                        }
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-[#F8FAFC] hover:bg-white/10"
                    >
                      Test Alert
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                title={isLight ? "Switch to Black (Dark) theme" : "Switch to White (Light) theme"}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-3 py-2 text-xs font-semibold text-[#F8FAFC] hover:border-slate-300"
              >
                {isLight ? <Moon className="h-3.5 w-3.5 text-[#0F172A]" /> : <Sun className="h-3.5 w-3.5 text-amber-300" />}
                <span>{isLight ? "Black" : "White"}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <AnimatePresence>
            {liveToast && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: PREMIUM_EASE }}
                className="mb-5 flex items-center justify-between rounded-xl border border-[#EF233C]/40 bg-[#EF233C]/15 px-4 py-3 text-sm font-medium text-[#F8FAFC]"
              >
                <span>{liveToast}</span>
                <button type="button" onClick={() => setLiveToast("")} className="text-xs font-semibold text-[#FF4D63] underline">
                  Dismiss
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Date Filter Bar (Today / Yesterday / Custom Date) */}
          {(() => {
            const todayKey = toIstDateKey(0);
            const yestKey = toIstDateKey(-1);
            const isCustomActive = selectedDate !== todayKey && selectedDate !== yestKey;
            const shiftDate = (delta: number) => {
              const dt = new Date(`${selectedDate}T00:00:00+05:30`);
              dt.setDate(dt.getDate() + delta);
              const nextKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(dt);
              setSelectedDate(nextKey);
              selectedDateRef.current = nextKey;
              setFilterQueueByDate(true);
              void loadDashboard(false);
            };
            const openNativePicker = () => {
              const el = customDateInputRef.current;
              if (!el) return;
              try {
                if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === "function") {
                  (el as HTMLInputElement & { showPicker: () => void }).showPicker();
                  return;
                }
              } catch {
                // fallback to focus/click
              }
              el.focus();
              el.click();
            };
            return (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#12141A] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Date View:
                  </span>
                  {[
                    { label: "Today", key: todayKey },
                    { label: "Yesterday", key: yestKey },
                  ].map((preset) => {
                    const active = selectedDate === preset.key;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setSelectedDate(preset.key);
                          selectedDateRef.current = preset.key;
                          setFilterQueueByDate(true);
                          void loadDashboard(false);
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "bg-[#0F172A] text-white"
                            : "border border-white/10 bg-[#151820] text-[#CBD5E1] hover:border-slate-300"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftDate(-1)}
                      title="Previous day"
                      className="rounded-lg border border-white/10 bg-[#151820] px-2 py-1 text-[11px] font-bold text-[#CBD5E1] hover:border-slate-400/50 hover:text-white"
                    >
                      &lsaquo;
                    </button>
                    <button
                      type="button"
                      onClick={openNativePicker}
                      className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        isCustomActive
                          ? "bg-[#0F172A] text-white"
                          : "border border-white/10 bg-[#151820] text-[#CBD5E1] hover:border-slate-300"
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>
                        {isCustomActive
                          ? new Date(`${selectedDate}T00:00:00+05:30`).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                          : "Custom Date"}
                      </span>
                      <input
                        ref={customDateInputRef}
                        type="date"
                        aria-label="Custom Date"
                        value={selectedDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          setSelectedDate(val);
                          selectedDateRef.current = val;
                          setFilterQueueByDate(true);
                          void loadDashboard(false);
                        }}
                        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                        tabIndex={-1}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDate(1)}
                      title="Next day"
                      className="rounded-lg border border-white/10 bg-[#151820] px-2 py-1 text-[11px] font-bold text-[#CBD5E1] hover:border-slate-400/50 hover:text-white"
                    >
                      &rsaquo;
                    </button>
                  </div>
                </div>
                {overview && (
                  <button
                    type="button"
                    onClick={() => {
                      const paidVal = Number(overview.selected_revenue ?? overview.todays_revenue ?? 0);
                      const pendVal = Number(overview.selected_pending_revenue ?? 0);
                      const expVal = Number(overview.selected_expenses ?? 0);
                      const summaryText = [
                        `${settings?.garage_name || "Axion Autoworks"} — Daily Closing (${selectedDate})`,
                        `Jobs: ${overview.selected_bookings_total ?? overview.todays_bookings} total | ${overview.selected_completed ?? 0} completed | ${overview.selected_cancelled ?? 0} cancelled`,
                        `Billing: ${currency}${paidVal.toLocaleString()} paid | ${currency}${pendVal.toLocaleString()} pending`,
                        `Expenses: ${currency}${expVal.toLocaleString()} | Net: ${currency}${(paidVal - expVal).toLocaleString()}`,
                      ].join("\n");
                      navigator.clipboard?.writeText(summaryText).catch(() => {});
                      setLiveToast(`Daily summary copied for ${selectedDate}.`);
                    }}
                    className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    Daily Summary
                  </button>
                )}
              </div>
            );
          })()}

          {/* Workshop Floor Summary Strip */}
          {overview && (
            <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => {
                  setTab("queue");
                  setStatusFilter(statusFilter === "PENDING" ? "" : "PENDING");
                }}
                className={`group cursor-pointer editorial-card border-[#EF233C]/40 p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
                  statusFilter === "PENDING" ? "ring-[#0F172A] ring-[#EF233C]" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    Needs Your Approval
                  </p>
                  <span className="rounded bg-[#EF233C]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FF4D63] transition group-hover:bg-[#EF233C]/25">
                    Click to filter &rarr;
                  </span>
                </div>
                <p className="mt-1.5 font-mono-num text-2xl font-bold text-[#EF233C]">
                  {overview.pending_requests}
                </p>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  {overview.todays_bookings} total scheduled today
                </p>
              </button>

              <button
                type="button"
                onClick={() => setKpiDetailModal("floor")}
                className="group cursor-pointer editorial-card p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    On the Workshop Floor
                  </p>
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#94A3B8] transition group-hover:text-[#F8FAFC]">
                    View floor &rarr;
                  </span>
                </div>
                <p className="mt-1.5 font-mono-num text-2xl font-bold text-[#F8FAFC]">
                  {overview.accepted_bookings + overview.vehicles_in_service}
                </p>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  {overview.accepted_bookings} confirmed &bull; {overview.vehicles_in_service} in service bay
                </p>
              </button>

              {!isTechOnly && (() => {
                const selRev = Number(overview.selected_revenue ?? overview.todays_revenue ?? 0);
                const prevRev = Number(overview.prev_day_revenue ?? 0);
                const deltaPct = prevRev > 0 ? Math.round(((selRev - prevRev) / prevRev) * 100) : null;
                return (
                <button
                  type="button"
                  onClick={() => {
                    setBillingModalFilter("ALL");
                    setKpiDetailModal("billing");
                  }}
                  className="group cursor-pointer editorial-card p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
                      {selectedDate === toIstDateKey(0)
                        ? "Today's Billing"
                        : selectedDate === toIstDateKey(-1)
                          ? "Yesterday's Billing"
                          : `${selectedDate} Billing`}
                    </p>
                    {deltaPct !== null ? (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                          deltaPct >= 0
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {deltaPct >= 0 ? `↑ +${deltaPct}%` : `↓ ${deltaPct}%`}
                      </span>
                    ) : (
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#94A3B8] transition group-hover:text-[#F8FAFC]">
                        Details &rarr;
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-mono-num text-2xl font-bold text-emerald-300">
                    {currency}
                    {selRev.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">
                    {overview.selected_bookings_total ?? overview.todays_bookings} total &bull;{" "}
                    {overview.selected_completed ?? 0} completed &bull;{" "}
                    {overview.selected_cancelled ?? 0} cancelled
                  </p>
                  <p className="mt-0.5 font-mono-num text-[11px] text-[#CBD5E1]">
                    Paid: <strong className="text-emerald-300">{currency}{selRev.toLocaleString()}</strong> &bull;{" "}
                    Pending: <strong className="text-amber-300">{currency}{Number(overview.selected_pending_revenue ?? 0).toLocaleString()}</strong>
                  </p>
                </button>
                );
              })()}

              <button
                type="button"
                onClick={() => setKpiDetailModal("bays")}
                className="group cursor-pointer editorial-card p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    Bay Availability Now
                  </p>
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#94A3B8] transition group-hover:text-[#F8FAFC]">
                    View bays &rarr;
                  </span>
                </div>
                <p className="mt-1.5 font-mono-num text-2xl font-bold text-[#F8FAFC]">
                  {overview.available_capacity_now}{" "}
                  <span className="text-sm font-normal text-[#94A3B8]">
                    / {overview.total_bays_capacity} bays
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-[#94A3B8]">Live bay capacity across floor</p>
              </button>
            </div>
          )}

          {!isTechOnly && tab === "queue" && overview && (
            <div className="editorial-card mb-6 flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    7-Day Revenue
                  </p>
                  <p className="mt-0.5 font-mono-num text-lg font-bold text-emerald-300">
                    {currency}
                    {Number(overview.revenue_last_7_days || 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    30-Day Revenue
                  </p>
                  <p className="mt-0.5 font-mono-num text-lg font-bold text-[#F8FAFC]">
                    {currency}
                    {Number(overview.revenue_last_30_days || 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7075]">
                    30-Day Net Profit
                  </p>
                  <p className="mt-0.5 font-mono-num text-lg font-bold text-[#F8FAFC]">
                    {currency}
                    {Number(overview.net_profit_30_days || 0).toLocaleString()}
                    {typeof overview.profit_margin_30_days === "number" && (
                      <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#CBD5E1]">
                        {overview.profit_margin_30_days}% margin
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab("expenses")}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#F8FAFC] hover:border-slate-300"
                >
                  + Expense
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await apiRequest<{ sent_count: number }>("/admin/bookings/send-reminders/", {
                        method: "POST",
                      });
                      setLiveToast(
                        r.sent_count > 0
                          ? `Sent ${r.sent_count} upcoming slot reminder(s).`
                          : "All upcoming slots for today/tomorrow are already reminded."
                      );
                    } catch (e) {
                      setLiveToast(e instanceof Error ? e.message : "Failed to send reminders.");
                    }
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#F8FAFC] hover:border-slate-300"
                >
                  Remind Today&apos;s Slots
                </button>
              </div>
            </div>
          )}

          {tab === "queue" && (
            <div className="space-y-6">

              {/* Pending Queue Highlight */}
              <div className="editorial-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                    Pending Approval Queue ({pendingQueue.length})
                  </h2>
                  {pendingQueue.length > 0 && (
                    <span className="text-[11px] font-medium text-[#94A3B8]">
                      Quick Accept / Reject or Review full details
                    </span>
                  )}
                </div>
                {pendingQueue.length === 0 ? (
                  <p className="mt-2 text-xs text-[#94A3B8]">
                    No pending requests waiting for review.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {pendingQueue.map((b) => {
                      const isToday = b.scheduled_date === new Date().toLocaleDateString("en-CA");
                      const busyAccept = queueActionKey === `${b.id}-accept`;
                      const busyReject = queueActionKey === `${b.id}-reject`;
                      const isBusy = busyAccept || busyReject;
                      const shownItems = b.items.slice(0, 2).map((i) => i.service_name_snapshot);
                      const extraCount = Math.max(0, b.items.length - 2);
                      return (
                        <div
                          key={b.booking_reference}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#151820] p-4 transition-colors hover:border-amber-400/60"
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                                <p className="font-mono-num text-sm font-bold text-[#F8FAFC]">
                                  {b.booking_reference} &bull; <span className="font-display">{b.guest_name}</span>
                                </p>
                              </div>
                              <span className="font-mono-num text-xs font-extrabold text-[#F8FAFC]">
                                {currency}{Number(b.total_amount || 0).toLocaleString("en-IN")}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {isToday && (
                                <span className="rounded bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  TODAY
                                </span>
                              )}
                              {b.pickup_drop_preference === "PICKUP_AND_DROP" && (
                                <span className="rounded bg-sky-500/20 border border-sky-500/40 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                  PICKUP
                                </span>
                              )}
                              {b.payment_reference && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-500/20 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                                  UTR: {b.payment_reference}
                                </span>
                              )}
                              <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#CBD5E1]">
                                Pay: {b.payment_status}
                              </span>
                            </div>

                            <p className="mt-2 text-xs text-[#CBD5E1]">
                              {b.vehicle_snapshot.brand} {b.vehicle_snapshot.model} &bull;{" "}
                              <span className="font-mono-num">
                                {b.scheduled_date} at {b.start_time.slice(0, 5)}
                              </span>
                              {b.guest_phone && (
                                <>
                                  {" "}&bull;{" "}
                                  <a href={`tel:${b.guest_phone}`} className="font-mono-num hover:underline">
                                    {b.guest_phone}
                                  </a>
                                </>
                              )}
                            </p>

                            <p className="mt-1 text-xs font-medium text-[#CBD5E1]">
                              {shownItems.join(", ")}
                              {extraCount > 0 && (
                                <span className="ml-1.5 inline-block rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-[#CBD5E1]">
                                  +{extraCount} more
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-2.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setQueueActionKey(`${b.id}-accept`);
                                try {
                                  const updated = await apiRequest<Booking>(`/admin/bookings/${b.id}/transition/`, {
                                    method: "POST",
                                    body: JSON.stringify({ action: "accept" }),
                                  });
                                  localMutationsRef.current.set(String(updated.id), {
                                    booking: updated,
                                    at: Date.now(),
                                  });
                                  setBookings((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                                  loadDashboard(true);
                                } catch (e) {
                                  setModalErr(e instanceof Error ? e.message : "Failed to accept booking.");
                                } finally {
                                  setQueueActionKey(null);
                                }
                              }}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              {busyAccept ? "Accepting..." : "Accept"}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setQueueActionKey(`${b.id}-reject`);
                                try {
                                  const updated = await apiRequest<Booking>(`/admin/bookings/${b.id}/transition/`, {
                                    method: "POST",
                                    body: JSON.stringify({ action: "reject", reason: "Declined by workshop desk" }),
                                  });
                                  localMutationsRef.current.set(String(updated.id), {
                                    booking: updated,
                                    at: Date.now(),
                                  });
                                  setBookings((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                                  loadDashboard(true);
                                } catch (e) {
                                  setModalErr(e instanceof Error ? e.message : "Failed to reject booking.");
                                } finally {
                                  setQueueActionKey(null);
                                }
                              }}
                              className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/60 disabled:opacity-50"
                            >
                              {busyReject ? "Rejecting..." : "Reject"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedBooking(b)}
                              className="btn-primary px-3 py-1.5 text-xs"
                            >
                              Review
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* All Bookings Table */}
              {(() => {
                const jobSheetRows = filteredBookings.filter((b) => {
                  if (pickupOnly && b.pickup_drop_preference !== "PICKUP_AND_DROP") return false;
                  if (hideHistory && ["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)) return false;
                  return true;
                });
                const visibleJobSheetRows = showAllJobs ? jobSheetRows : jobSheetRows.slice(0, 10);
                return (
              <div className="editorial-card p-5">
                <div className={`flex flex-wrap items-center justify-between gap-3 ${showJobSheet ? "mb-4" : ""}`}>
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-display text-lg font-bold text-[#F8FAFC]">Workshop Job Sheet</h2>
                      <button
                        type="button"
                        onClick={() => setShowJobSheet((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] transition-colors hover:border-slate-400"
                      >
                        {showJobSheet ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {showJobSheet ? "Hide History" : `Show Job Sheet (${jobSheetRows.length})`}
                      </button>
                    </div>
                    {showJobSheet && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { id: "", label: "All" },
                        { id: "PENDING", label: "Pending" },
                        { id: "ACCEPTED", label: "Confirmed" },
                        { id: "ARRIVED", label: "Arrived" },
                        { id: "IN_PROGRESS", label: "In Bay" },
                        { id: "COMPLETED", label: "Completed" },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setStatusFilter(chip.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            statusFilter === chip.id
                              ? "bg-[#0F172A] text-white"
                              : "border border-white/10 bg-[#151820] text-[#94A3B8] hover:border-slate-300 hover:text-[#F8FAFC]"
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPickupOnly((v) => !v)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          pickupOnly
                            ? "bg-sky-600 text-white"
                            : "border border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
                        }`}
                      >
                        Pickup Only
                      </button>
                      <button
                        type="button"
                        onClick={() => setHideHistory((v) => !v)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          hideHistory
                            ? "bg-[#0F172A] text-white"
                            : "border border-white/10 bg-[#151820] text-[#94A3B8] hover:border-slate-300 hover:text-[#F8FAFC]"
                        }`}
                      >
                        {hideHistory ? "Showing Active Only" : "Active Only"}
                      </button>
                      {filterQueueByDate && (
                        <button
                          type="button"
                          onClick={() => setFilterQueueByDate(false)}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-mono-num text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                          title="Show bookings from all dates"
                        >
                          Date: {selectedDate} &times; (Show All)
                        </button>
                      )}
                    </div>
                    )}
                  </div>
                  {showJobSheet && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      placeholder="Search ref, customer, phone..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="input-editorial w-auto py-1.5 text-xs"
                    />
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      aria-label="Filter bookings by status"
                      className="input-editorial w-auto py-1.5 text-xs"
                    >
                      <option value="">All Statuses</option>
                      <option value="PENDING">Waiting Approval</option>
                      <option value="ACCEPTED">Confirmed</option>
                      <option value="ARRIVED">Vehicle Arrived</option>
                      <option value="IN_PROGRESS">In Service Bay</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="CANCELLED">Cancelled</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const escCsv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
                        const headers = [
                          "Reference", "Date", "Time", "Customer", "Phone", "Vehicle", "Registration",
                          "Status", "Payment Status", "Payment Method", "Subtotal", "Tax", "Total",
                        ];
                        const rows = filteredBookings.map((b) => [
                          b.booking_reference,
                          b.scheduled_date,
                          b.start_time.slice(0, 5),
                          b.guest_name,
                          b.guest_phone,
                          `${b.vehicle_snapshot?.brand || ""} ${b.vehicle_snapshot?.model || ""}`.trim(),
                          b.vehicle_snapshot?.registration_number || "",
                          b.status,
                          b.payment_status,
                          b.payment_method,
                          b.subtotal_amount || b.subtotal || "0.00",
                          b.tax_amount,
                          b.total_amount,
                        ]);
                        const csv = [headers, ...rows].map((r) => r.map(escCsv).join(",")).join("\n");
                        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `Axion-Bookings-${new Date().toISOString().slice(0, 10)}.csv`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                      }}
                      className="rounded-lg border border-white/15 bg-[#090A0D] px-3 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                    >
                      Export CSV
                    </button>
                  </div>
                  )}
                </div>

                {showJobSheet && (
                <>
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#151820]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-[#12141A] text-[#94A3B8]">
                      <tr>
                        <th className="py-3 pl-4 pr-4 font-semibold uppercase tracking-wider">Ref</th>
                        <th className="py-3 pr-4 font-semibold uppercase tracking-wider">Customer &amp; Vehicle</th>
                        <th className="py-3 pr-4 font-semibold uppercase tracking-wider">Slot</th>
                        <th className="py-3 pr-4 font-semibold uppercase tracking-wider">Status</th>
                        <th className="py-3 pr-4 font-semibold uppercase tracking-wider">Total</th>
                        <th className="py-3 pr-4 font-semibold uppercase tracking-wider">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE0]">
                      {visibleJobSheetRows.map((b) => (
                        <tr key={b.id} className="align-top hover:bg-[#12141A]">
                          <td className="py-3 pl-4 pr-4 font-mono-num font-bold text-[#F8FAFC]">
                            <div>{b.booking_reference}</div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {b.pickup_drop_preference === "PICKUP_AND_DROP" && (
                                <span className="inline-block rounded bg-sky-500/20 border border-sky-500/40 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                                  PICKUP{b.has_pickup_pin || b.pickup_pin ? " • PIN" : ""}
                                </span>
                              )}
                              {b.payment_status !== "PAID" && b.payment_reference && (
                                <span className="inline-block rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300">
                                  UTR: {b.payment_reference}
                                </span>
                              )}
                              {b.google_review_claim?.status === "PENDING" && (
                                <span className="inline-block rounded bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200">
                                  Review Claim
                                </span>
                              )}
                              {b.google_review_claim?.status === "APPROVED" && (
                                <span className="inline-block rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300">
                                  Review: +{b.google_review_claim.reward_credits} Coins
                                </span>
                              )}
                              {b.google_review_claim?.status === "REVOKED" && (
                                <span className="inline-block rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-300">
                                  Review Revoked
                                </span>
                              )}
                              {(b.extra_item_requests || []).some((r) => r.status === "PENDING") && (
                                <span className="inline-block rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-300">
                                  Extra Work Pending
                                </span>
                              )}
                              {b.status === "COMPLETED" && b.payment_status !== "PAID" && (
                                <span className="inline-block rounded bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                  Unpaid
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-[#F8FAFC]">{b.guest_name}</p>
                            <p className="text-[#94A3B8]">
                              {b.vehicle_snapshot.brand} {b.vehicle_snapshot.model}
                              {b.vehicle_snapshot.registration_number
                                ? ` (${b.vehicle_snapshot.registration_number})`
                                : ""}
                              {" • "}
                              <a
                                href={`tel:${b.guest_phone}`}
                                className="font-mono-num text-[#F8FAFC] hover:underline"
                              >
                                {b.guest_phone}
                              </a>
                            </p>
                          </td>
                          <td className="py-3 pr-4 font-mono-num text-[#F8FAFC]">
                            {b.scheduled_date}
                            <br />
                            <span className="text-[#94A3B8]">
                              {b.start_time.slice(0, 5)} ({b.assigned_bay_name || "Standard"})
                            </span>
                          </td>
                          <td className="py-3 pr-4 space-y-1">
                            <div>
                              <StatusBadge status={b.status} />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <PaymentBadge status={b.payment_status} />
                              {b.payment_status === "PAID" && b.payment_method && (
                                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                                  {b.payment_method}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-4 font-mono-num font-bold text-[#F8FAFC]">
                            {currency}
                            {Number(b.total_amount).toLocaleString()}
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={() => setSelectedBooking(b)}
                              className="rounded-lg border border-white/10 bg-[#151820] px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] hover:border-slate-400 hover:text-white"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {jobSheetRows.length > 10 && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllJobs((v) => !v)}
                      className="rounded-lg border border-white/10 bg-[#151820] px-4 py-2 text-xs font-semibold text-[#CBD5E1] transition-colors hover:border-slate-400"
                    >
                      {showAllJobs
                        ? "Show Latest 10 Jobs"
                        : `Show Full History (${jobSheetRows.length} total)`}
                    </button>
                  </div>
                )}
                </>
                )}
              </div>
                );
              })()}
            </div>
          )}

          <Suspense fallback={<div className="editorial-card p-6 text-xs text-[#94A3B8]">Loading section...</div>}>
            {tab === "calendar" && <OwnerCalendarTab onSelectBooking={setSelectedBooking} />}
            {tab === "catalog" && <OwnerCatalogTab currency={currency} />}
            {tab === "marketing" && <OwnerMarketingTab currency={currency} />}
            {tab === "procurement" && <OwnerProcurementTab currency={currency} />}
            {tab === "expenses" && (
              <OwnerExpensesTab
                currency={currency}
                paidRevenue={bookings
                  .filter((b) => b.payment_status === "PAID")
                  .reduce((acc, b) => acc + Number(b.total_amount || 0), 0)}
              />
            )}
            {tab === "settings" && <OwnerSettingsTab />}
          </Suspense>
        </main>
      </div>

      <AnimatePresence>
        {selectedBooking && (
          <Suspense fallback={null}>
            <OwnerBookingModal
              booking={selectedBooking}
              currency={currency}
              onClose={() => setSelectedBooking(null)}
              onUpdated={(updated) => {
                localMutationsRef.current.set(String(updated.id), {
                  booking: updated,
                  at: Date.now(),
                });
                setSelectedBooking(updated);
                setBookings((prev) => {
                  const exists = prev.some((b) => b.id === updated.id);
                  if (!exists) return [updated, ...prev];
                  return prev.map((b) => (b.id === updated.id ? updated : b));
                });
                loadDashboard(true);
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {showCallbacksModal && (
        <div
          onClick={() => setShowCallbacksModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="editorial-card w-full max-w-lg space-y-4 p-6 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Customer Callback Requests
              </h3>
              <button
                type="button"
                onClick={() => setShowCallbacksModal(false)}
                className="text-[#94A3B8] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-2.5 overflow-y-auto">
              {modalErr && <p className="text-xs font-medium text-rose-300">{modalErr}</p>}
              {supportRequests.length === 0 ? (
                <p className="text-[#94A3B8]">No customer callback requests yet.</p>
              ) : (
                supportRequests.map((reqItem) => (
                  <div
                    key={reqItem.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#F8FAFC]">
                        {reqItem.name} &bull;{" "}
                        <a href={`tel:${reqItem.phone}`} className="font-mono-num text-[#F8FAFC] hover:underline">
                          {reqItem.phone}
                        </a>
                        {reqItem.booking_reference ? ` • ${reqItem.booking_reference}` : ""}
                      </p>
                      <p className="mt-1 text-[#CBD5E1]">{reqItem.message}</p>
                      <p className="mt-1 font-mono-num text-[10px] text-[#6B7075]">
                        {reqItem.status} &bull; {new Date(reqItem.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                      <a
                        href={`tel:${reqItem.phone}`}
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
                      >
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${(reqItem.phone || "").replace(/\D/g, "").slice(-10).replace(/^(\d{10})$/, "91$1")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-emerald-700/50 bg-emerald-950/60 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/60"
                      >
                        WhatsApp
                      </a>
                      {reqItem.status === "OPEN" ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setModalErr("");
                            try {
                              await apiRequest(`/admin/support-requests/${reqItem.id}/`, {
                                method: "PATCH",
                                body: JSON.stringify({ status: "RESOLVED" }),
                              });
                              loadSupportRequests();
                            } catch (err) {
                              setModalErr(err instanceof Error ? err.message : "Could not resolve request.");
                            }
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Mark Resolved
                        </button>
                      ) : (
                        <>
                          <span className="rounded-lg border border-emerald-700/60 bg-emerald-950/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300">
                            ✓ Resolved
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              setModalErr("");
                              try {
                                await apiRequest(`/admin/support-requests/${reqItem.id}/`, {
                                  method: "PATCH",
                                  body: JSON.stringify({ status: "OPEN" }),
                                });
                                loadSupportRequests();
                              } catch (err) {
                                setModalErr(err instanceof Error ? err.message : "Could not reopen request.");
                              }
                            }}
                            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400"
                          >
                            Reopen
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPI Detail Modal (Floor / Billing / Bays) */}
      {kpiDetailModal && overview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setKpiDetailModal(null)}
        >
          <div
            className="editorial-card w-full max-w-2xl p-6 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                  {kpiDetailModal === "floor"
                    ? "On the Workshop Floor — Active Vehicles"
                    : kpiDetailModal === "billing"
                      ? `Billing Breakdown (${selectedDate})`
                      : "Live Bay Availability & Occupancy"}
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  {kpiDetailModal === "floor"
                    ? `${overview.accepted_bookings} confirmed • ${overview.vehicles_in_service} currently in service bay`
                    : kpiDetailModal === "billing"
                      ? `Paid: ${currency}${Number(overview.selected_revenue ?? overview.todays_revenue ?? 0).toLocaleString()} • Pending: ${currency}${Number(overview.selected_pending_revenue ?? 0).toLocaleString()}`
                      : `${overview.available_capacity_now} / ${overview.total_bays_capacity} bays free right now`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKpiDetailModal(null)}
                className="text-[#94A3B8] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 space-y-2 overflow-y-auto">
              {kpiDetailModal === "floor" && (() => {
                const floorJobs = bookings.filter((b) => ["ACCEPTED", "IN_PROGRESS"].includes(b.status));
                return floorJobs.length === 0 ? (
                  <p className="text-[#94A3B8]">No vehicles currently confirmed or in service bay.</p>
                ) : (
                  floorJobs.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F8FAFC]">
                          <span className="font-mono-num">{b.booking_reference}</span> &bull; {b.guest_name}
                        </p>
                        <p className="text-[11px] text-[#94A3B8]">
                          {b.vehicle_snapshot.brand} {b.vehicle_snapshot.model} &bull; {b.assigned_bay_name || "Unassigned Bay"} &bull; {b.scheduled_date} {b.start_time.slice(0, 5)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-[#CBD5E1]">
                          {b.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setKpiDetailModal(null);
                            setSelectedBooking(b);
                          }}
                          className="btn-primary px-2.5 py-1 text-[11px]"
                        >
                          Manage
                        </button>
                      </div>
                    </div>
                  ))
                );
              })()}

              {kpiDetailModal === "billing" && (() => {
                const dayJobs = bookings.filter((b) => b.scheduled_date === selectedDate && !["CANCELLED", "REJECTED"].includes(b.status));
                const filteredJobs = dayJobs.filter((b) => {
                  if (billingModalFilter === "PAID") return b.payment_status === "PAID";
                  if (billingModalFilter === "PENDING") return b.payment_status !== "PAID";
                  return true;
                });
                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["ALL", "PAID", "PENDING"] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setBillingModalFilter(f)}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                              billingModalFilter === f
                                ? "border-[#EF233C] bg-[#EF233C] text-white"
                                : "border-white/15 bg-white/5 text-[#CBD5E1] hover:border-slate-400/50"
                            }`}
                          >
                            {f === "ALL" ? `All (${dayJobs.length})` : f === "PAID" ? `Paid (${dayJobs.filter((x) => x.payment_status === "PAID").length})` : `Pending (${dayJobs.filter((x) => x.payment_status !== "PAID").length})`}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const paidVal = Number(overview.selected_revenue ?? overview.todays_revenue ?? 0);
                          const pendVal = Number(overview.selected_pending_revenue ?? 0);
                          const expVal = Number(overview.selected_expenses ?? 0);
                          const summaryText = [
                            `${settings?.garage_name || "Axion Autoworks"} — Daily Closing (${selectedDate})`,
                            `Jobs: ${overview.selected_bookings_total ?? overview.todays_bookings} total | ${overview.selected_completed ?? 0} completed | ${overview.selected_cancelled ?? 0} cancelled`,
                            `Billing: ${currency}${paidVal.toLocaleString()} paid | ${currency}${pendVal.toLocaleString()} pending`,
                            `Expenses: ${currency}${expVal.toLocaleString()} | Net: ${currency}${(paidVal - expVal).toLocaleString()}`,
                          ].join("\n");
                          navigator.clipboard?.writeText(summaryText).catch(() => {});
                          setLiveToast(`Daily summary copied for ${selectedDate}.`);
                        }}
                        className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        Copy Daily Summary
                      </button>
                    </div>
                    {filteredJobs.length === 0 ? (
                      <p className="text-[#94A3B8]">
                        No {billingModalFilter === "ALL" ? "" : `${billingModalFilter.toLowerCase()} `}bookings scheduled for {selectedDate}.
                      </p>
                    ) : (
                      filteredJobs.map((b) => (
                        <div
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] p-3"
                        >
                          <div>
                            <p className="font-semibold text-[#F8FAFC]">
                              <span className="font-mono-num">{b.booking_reference}</span> &bull; {b.guest_name}
                            </p>
                            <p className="text-[11px] text-[#94A3B8]">
                              {b.status} &bull; Pay: {b.payment_status} {b.payment_reference ? `• UTR: ${b.payment_reference}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-xs font-bold text-emerald-300">
                              {currency}{Number(b.total_amount || 0).toLocaleString("en-IN")}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setKpiDetailModal(null);
                                setSelectedBooking(b);
                              }}
                              className="btn-primary px-2.5 py-1 text-[11px]"
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })()}

              {kpiDetailModal === "bays" && (() => {
                const activeInBay = bookings.filter((b) => ["ACCEPTED", "IN_PROGRESS"].includes(b.status));
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] p-3">
                      <div>
                        <p className="font-semibold text-[#F8FAFC]">Total Floor Capacity</p>
                        <p className="text-[11px] text-[#94A3B8]">
                          {overview.available_capacity_now} free out of {overview.total_bays_capacity} bays ({overview.vehicles_in_service} in service bay, {overview.accepted_bookings} confirmed)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setKpiDetailModal(null);
                          setTab("calendar");
                        }}
                        className="btn-primary px-3 py-1.5 text-[11px]"
                      >
                        Open Bay Calendar &rarr;
                      </button>
                    </div>
                    {activeInBay.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] p-3"
                      >
                        <div>
                          <p className="font-semibold text-[#F8FAFC]">{b.assigned_bay_name || "Assigned Bay"}</p>
                          <p className="text-[11px] text-[#94A3B8]">
                            {b.booking_reference} &bull; {b.guest_name} ({b.vehicle_snapshot.brand} {b.vehicle_snapshot.model})
                          </p>
                        </div>
                        <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-[#CBD5E1]">
                          {b.status}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {showExpenseModal && (
        <div
          onClick={() => setShowExpenseModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="editorial-card w-full max-w-lg space-y-4 p-6 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-lg font-bold text-[#F8FAFC]">
                Workshop Expenses &amp; Net Profit
              </h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="text-[#94A3B8] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!expTitle.trim() || !expAmount) return;
                setModalErr("");
                try {
                  await apiRequest("/admin/expenses/", {
                    method: "POST",
                    body: JSON.stringify({
                      title: expTitle.trim(),
                      category: expCategory,
                      amount: Number(expAmount),
                    }),
                  });
                  setExpTitle("");
                  setExpAmount("");
                  loadExpenses();
                  loadDashboard(true);
                } catch (err) {
                  setModalErr(err instanceof Error ? err.message : "Failed to log expense.");
                }
              }}
              className="grid gap-2.5 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Expense title..."
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="input-editorial sm:col-span-3"
              />
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="input-editorial"
              >
                <option value="Parts & Consumables">Parts &amp; Consumables</option>
                <option value="Detailing Chemicals">Detailing Chemicals</option>
                <option value="Staff & Utilities">Staff &amp; Utilities</option>
              </select>
              <input
                type="number"
                required
                min="1"
                placeholder="Amount"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="input-editorial font-mono-num"
              />
              <button type="submit" className="btn-primary py-2 text-xs">
                Log Expense
              </button>
            </form>
            <div className="max-h-52 space-y-2 overflow-y-auto pt-2">
              {expenses.length === 0 ? (
                <p className="text-[#94A3B8]">No expenses logged yet.</p>
              ) : (
                expenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12141A] px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-[#F8FAFC]">{ex.title}</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {ex.category} &bull; {ex.expense_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-rose-300">
                        -{currency}
                        {Number(ex.amount).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Remove expense "${ex.title}"?`)) return;
                          setModalErr("");
                          try {
                            await apiRequest(`/admin/expenses/${ex.id}/`, { method: "DELETE" });
                            loadExpenses();
                            loadDashboard(true);
                          } catch (err) {
                            setModalErr(err instanceof Error ? err.message : "Failed to remove expense.");
                          }
                        }}
                        className="text-[11px] text-[#94A3B8] hover:text-rose-400"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {showInventoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl space-y-4 rounded-2xl border border-white/15 bg-[#151820] p-6 text-xs text-[#F8FAFC]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold">Spare Parts &amp; Consumables Stock</h3>
                <p className="mt-0.5 font-mono-num text-[11px] text-[#94A3B8]">
                  Total Parts: <strong className="text-white">{inventory.length}</strong> &bull; Low Stock:{" "}
                  <strong className="text-amber-300">
                    {inventory.filter((i) => i.stock_qty <= i.min_stock).length}
                  </strong>{" "}
                  &bull; Stock Value:{" "}
                  <strong className="text-emerald-300">
                    {currency}
                    {inventory
                      .reduce((sum, i) => sum + Number(i.stock_qty || 0) * Number(i.unit_price || 0), 0)
                      .toLocaleString()}
                  </strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rows = (invLowOnly ? inventory.filter((i) => i.stock_qty <= i.min_stock) : inventory).map((i) => [
                      i.sku,
                      `"${i.name.replace(/"/g, '""')}"`,
                      i.stock_qty,
                      i.min_stock,
                      i.unit_price,
                      i.stock_qty <= i.min_stock ? "LOW_STOCK" : "OK",
                      Math.max(0, i.min_stock * 2 - i.stock_qty),
                    ]);
                    const csv = ["SKU,Part Name,Stock Qty,Min Alert,Unit Price,Status,Suggested Reorder", ...rows.map((r) => r.join(","))].join("\n");
                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "inventory-reorder.csv";
                    a.click();
                    URL.revokeObjectURL(url);
                    setInvMsg("Inventory CSV exported.");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0D0F14] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400/60 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5 text-[#EF233C]" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInventoryModal(false);
                    setModalErr("");
                    setInvMsg("");
                    setEditingInvId(null);
                  }}
                  className="text-[#94A3B8] hover:text-white"
                >
                  Close
                </button>
              </div>
            </div>
            {modalErr && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-300">
                {modalErr}
              </div>
            )}
            {invMsg && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-medium text-emerald-300">
                {invMsg}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setModalErr("");
                setInvMsg("");
                try {
                  await apiRequest("/admin/inventory/", {
                    method: "POST",
                    body: JSON.stringify({
                      name: invName.trim(),
                      sku: invSku.trim(),
                      stock_qty: Number(invQty),
                      min_stock: Number(invMin),
                      unit_price: Number(invPrice),
                    }),
                  });
                  setInvMsg(`Added "${invName.trim()}" to inventory.`);
                  setInvName("");
                  setInvSku("");
                  loadInventory();
                  loadDashboard(true);
                } catch (err) {
                  setModalErr(err instanceof Error ? err.message : "Failed to add part.");
                }
              }}
              className="grid gap-2 sm:grid-cols-6"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Part / Fluid Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 5W-30 Engine Oil"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className="input-editorial w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  SKU Code
                </label>
                <input
                  type="text"
                  placeholder="OIL-5W30"
                  value={invSku}
                  onChange={(e) => setInvSku(e.target.value)}
                  className="input-editorial w-full uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Stock Qty
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  placeholder="10"
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                  className="input-editorial w-full font-mono-num"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Min Alert
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="4"
                  value={invMin}
                  onChange={(e) => setInvMin(e.target.value)}
                  className="input-editorial w-full font-mono-num"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Price ({currency})
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  placeholder="500"
                  value={invPrice}
                  onChange={(e) => setInvPrice(e.target.value)}
                  className="input-editorial w-full font-mono-num"
                />
              </div>
              <button type="submit" className="btn-primary py-2 text-xs sm:col-span-6">
                Add Part to Inventory
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7075]" />
                <input
                  type="text"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Search part name or SKU..."
                  className="input-editorial w-full py-1.5 pl-8 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setInvLowOnly((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition ${
                  invLowOnly
                    ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-[#0D0F14] text-[#94A3B8] hover:text-white"
                }`}
              >
                Low Stock Only
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 text-[11px] text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={logRestockExpense}
                  onChange={(e) => setLogRestockExpense(e.target.checked)}
                  className="accent-[#0F172A]"
                />
                Log Restock to Expenses
              </label>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto pt-1">
              {inventory
                .filter((item) => {
                  if (invLowOnly && item.stock_qty > item.min_stock) return false;
                  const q = invSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    item.name.toLowerCase().includes(q) ||
                    String(item.sku || "").toLowerCase().includes(q)
                  );
                })
                .map((item) => {
                  const isLow = item.stock_qty <= item.min_stock;
                  const isEditing = editingInvId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                        isLow ? "border-amber-500/45 bg-amber-500/10" : "border-white/10 bg-[#12141A]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#F8FAFC]">
                          {item.name}{" "}
                          <span className="font-mono-num text-[10px] text-[#94A3B8]">({item.sku})</span>
                        </p>
                        {isEditing ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <label className="text-[10px] text-[#94A3B8]">
                              Min:
                              <input
                                type="number"
                                min="1"
                                value={editInvMin}
                                onChange={(e) => setEditInvMin(e.target.value)}
                                className="input-editorial ml-1 w-16 py-0.5 font-mono-num text-[11px]"
                              />
                            </label>
                            <label className="text-[10px] text-[#94A3B8]">
                              Price ({currency}):
                              <input
                                type="number"
                                min="0"
                                value={editInvPrice}
                                onChange={(e) => setEditInvPrice(e.target.value)}
                                className="input-editorial ml-1 w-20 py-0.5 font-mono-num text-[11px]"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={async () => {
                                setModalErr("");
                                try {
                                  await apiRequest(`/admin/inventory/${item.id}/`, {
                                    method: "PATCH",
                                    body: JSON.stringify({
                                      min_stock: Math.max(1, Number(editInvMin || item.min_stock)),
                                      unit_price: Math.max(0, Number(editInvPrice || item.unit_price)),
                                    }),
                                  });
                                  setEditingInvId(null);
                                  setInvMsg(`Updated "${item.name}".`);
                                  loadInventory();
                                  loadDashboard(true);
                                } catch (err) {
                                  setModalErr(err instanceof Error ? err.message : "Failed to update part.");
                                }
                              }}
                              className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingInvId(null)}
                              className="text-[10px] text-[#94A3B8] hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#94A3B8]">
                            Min Alert: {item.min_stock} &bull; {currency}
                            {Number(item.unit_price).toLocaleString()}
                            {Number(item.used_count || 0) > 0 && (
                              <span className="ml-2 text-sky-300">&bull; Used: {item.used_count}x</span>
                            )}
                            {isLow && <span className="ml-2 font-bold text-amber-300">LOW STOCK</span>}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/admin/inventory/${item.id}/`, {
                              method: "PATCH",
                              body: JSON.stringify({ stock_qty: Math.max(0, item.stock_qty - 1) }),
                            });
                            loadInventory();
                            loadDashboard(true);
                          }}
                          className="rounded border border-white/15 bg-[#090A0D] px-2.5 py-1 font-bold hover:border-slate-400"
                        >
                          -
                        </button>
                        <span className="min-w-[2rem] text-center font-mono-num font-bold text-white">
                          {item.stock_qty}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/admin/inventory/${item.id}/`, {
                              method: "PATCH",
                              body: JSON.stringify({ stock_qty: item.stock_qty + 1 }),
                            });
                            loadInventory();
                            loadDashboard(true);
                          }}
                          className="rounded border border-white/15 bg-[#090A0D] px-2.5 py-1 font-bold hover:border-slate-400"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          title="Quick restock +10 units"
                          onClick={async () => {
                            setModalErr("");
                            await apiRequest(`/admin/inventory/${item.id}/`, {
                              method: "PATCH",
                              body: JSON.stringify({ restock_qty: 10, log_expense: logRestockExpense }),
                            });
                            setInvMsg(
                              logRestockExpense
                                ? `Restocked +10 "${item.name}" and logged expense.`
                                : `Restocked +10 "${item.name}".`
                            );
                            loadInventory();
                            loadDashboard(true);
                          }}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          +10
                        </button>
                        <button
                          type="button"
                          title="Edit min alert & price"
                          onClick={() => {
                            setEditingInvId(item.id);
                            setEditInvMin(String(item.min_stock));
                            setEditInvPrice(String(item.unit_price));
                          }}
                          className="rounded border border-white/10 bg-[#090A0D] p-1.5 text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete part"
                          onClick={async () => {
                            if (!window.confirm(`Delete "${item.name}" from inventory?`)) return;
                            setModalErr("");
                            try {
                              await apiRequest(`/admin/inventory/${item.id}/`, { method: "DELETE" });
                              setInvMsg(`Removed "${item.name}".`);
                              loadInventory();
                              loadDashboard(true);
                            } catch (err) {
                              setModalErr(err instanceof Error ? err.message : "Failed to delete part.");
                            }
                          }}
                          className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {showAmcModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl space-y-4 rounded-2xl border border-white/15 bg-[#151820] p-6 text-xs text-[#F8FAFC]">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Annual Care Pass (AMC) Members</h3>
              <button type="button" onClick={() => setShowAmcModal(false)} className="text-[#94A3B8] hover:text-white">
                Close
              </button>
            </div>
            {memberships.length === 0 ? (
              <p className="text-[#94A3B8]">No Care Pass requests or active members yet.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {memberships.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] px-3 py-2.5">
                    <div>
                      <p className="font-semibold text-white">
                        {m.customer_name} {m.customer_phone ? `(${m.customer_phone})` : ""}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {m.plan_name} &bull; {currency}{Number(m.price).toLocaleString()} &bull;{" "}
                        {m.status === "ACTIVE" ? `Active until ${m.expires_at}` : "Pending Studio Payment"}
                      </p>
                    </div>
                    {m.status !== "ACTIVE" ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/admin/memberships/${m.id}/activate/`, { method: "POST" });
                          loadMemberships();
                        }}
                        className="btn-primary px-3 py-1.5 text-[11px]"
                      >
                        Mark Paid &amp; Activate
                      </button>
                    ) : (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        ACTIVE
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showQrStandeeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm print:static print:bg-white print:p-0">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white p-8 text-center text-[#090A0D] shadow-2xl print:border-0 print:shadow-none">
            <div className="mb-3 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Workshop Reception Poster</span>
              <button type="button" onClick={() => setShowQrStandeeModal(false)} className="text-xs font-semibold text-slate-500 hover:text-black">
                Close
              </button>
            </div>
            <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-[#EF233C]">
              {settings?.garage_name || "Axion Autoworks"}
            </p>
            <h3 className="mt-1 font-display text-2xl font-black text-[#090A0D]">
              Scan to Book &amp; Track Live
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Reserve your service bay, view digital job cards &amp; earn loyalty credits.
            </p>
            <div className="mx-auto my-5 inline-block rounded-xl border-4 border-[#090A0D] bg-white p-3">
              {(() => {
                const bookUrl = typeof window !== "undefined" ? `${window.location.origin}/book` : "https://axion-autoworks.vercel.app/book";
                const matrix = generateQrMatrix(bookUrl);
                const n = matrix.length;
                return (
                  <svg viewBox={`0 0 ${n} ${n}`} className="h-48 w-48" shapeRendering="crispEdges">
                    <rect width={n} height={n} fill="#FFFFFF" />
                    {matrix.map((row, r) =>
                      row.map((on, c) =>
                        on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#090A0D" /> : null
                      )
                    )}
                  </svg>
                );
              })()}
            </div>
            <p className="font-mono-num text-xs font-bold text-[#090A0D]">
              {settings?.phone || "+91 98450 24680"}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {settings?.address || "Plot 42, Motorcraft Tech Park"}
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-5 w-full rounded-lg bg-[#EF233C] py-2.5 text-xs font-bold text-white hover:bg-[#D91E36] print:hidden"
            >
              Print A4 Reception Standee
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
