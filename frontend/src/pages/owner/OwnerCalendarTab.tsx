import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Ban,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { StatusBadge } from "../../components/StatusBadge";
import { getHolidayForDate, getUpcomingHolidays } from "../../utils/indianHolidays";
import type { BlockedSlot, Booking, BookingStatus, Service, ServiceBay } from "../../types";

interface Props {
  onSelectBooking: (b: Booking) => void;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return toLocalIsoDate(d);
}

export const OwnerCalendarTab: React.FC<Props> = ({ onSelectBooking }) => {
  const [viewMode, setViewMode] = useState<"daily" | "weekly" | "monthly">("daily");
  const [anchorDate, setAnchorDate] = useState(() => toLocalIsoDate(new Date()));
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [serviceFilter, setServiceFilter] = useState<string>("");

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [bays, setBays] = useState<ServiceBay[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [monthBookings, setMonthBookings] = useState<Booking[]>([]);
  const [settingsHolidays, setSettingsHolidays] = useState<Set<string>>(new Set());
  const [closedWeekdays, setClosedWeekdays] = useState<Set<number>>(new Set());

  // Mini & Expanded Calendar state
  const [calMonth, setCalMonth] = useState(() => toLocalIsoDate(new Date()).slice(0, 7)); // YYYY-MM
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [selectedCalDate, setSelectedCalDate] = useState(() => toLocalIsoDate(new Date()));
  const [togglingHoliday, setTogglingHoliday] = useState(false);

  // Block slot form
  const [showBlockForm, setShowBlockForm] = useState(false);
  const [showActiveBlocks, setShowActiveBlocks] = useState(true);
  const [blockDate, setBlockDate] = useState(() => toLocalIsoDate(new Date()));
  const [blockStart, setBlockStart] = useState("13:00");
  const [blockEnd, setBlockEnd] = useState("14:00");
  const [fullDay, setFullDay] = useState(false);
  const [blockBay, setBlockBay] = useState<string>("");
  const [blockReason, setBlockReason] = useState("");
  const [blockMsg, setBlockMsg] = useState("");
  const [blockErr, setBlockErr] = useState("");

  const loadCalendar = useCallback(async () => {
    const params = new URLSearchParams();
    if (viewMode === "daily") {
      params.set("date", anchorDate);
    } else if (viewMode === "weekly") {
      params.set("date_from", anchorDate);
      params.set("date_to", addDays(anchorDate, 6));
    } else {
      const [yStr, mStr] = anchorDate.split("-");
      const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
      const monthPrefix = `${yStr}-${mStr}`;
      params.set("date_from", `${monthPrefix}-01`);
      params.set("date_to", `${monthPrefix}-${String(lastDay).padStart(2, "0")}`);
    }
    if (statusFilter) params.set("status", statusFilter);
    if (serviceFilter) params.set("service_id", serviceFilter);

    const [bks, svcs, bayList, blocks, settingsData] = await Promise.all([
      apiRequest<Booking[]>(`/admin/bookings/?${params.toString()}`),
      apiRequest<Service[]>("/admin/services/"),
      apiRequest<ServiceBay[]>("/admin/bays/"),
      apiRequest<BlockedSlot[]>("/admin/blocked-slots/"),
      apiRequest<{
        holidays?: Array<string | { date?: string }>;
        opening_hours?: Record<string, { is_closed?: boolean }>;
      }>("/admin/settings/").catch(
        () =>
          ({} as {
            holidays?: Array<string | { date?: string }>;
            opening_hours?: Record<string, { is_closed?: boolean }>;
          })
      ),
    ]);
    setBookings(bks);
    setServices(svcs);
    setBays(bayList);
    setBlockedSlots(blocks);
    const holSet = new Set<string>();
    for (const h of settingsData?.holidays || []) {
      const d = typeof h === "string" ? h : h?.date;
      if (d) holSet.add(d);
    }
    setSettingsHolidays(holSet);
    const closedSet = new Set<number>();
    for (const [k, v] of Object.entries(settingsData?.opening_hours || {})) {
      if (v?.is_closed) closedSet.add(Number(k));
    }
    setClosedWeekdays(closedSet);
  }, [viewMode, anchorDate, statusFilter, serviceFilter]);

  useEffect(() => {
    setCalMonth(anchorDate.slice(0, 7));
  }, [anchorDate]);

  useEffect(() => {
    loadCalendar().catch(() => {});
  }, [loadCalendar]);

  const loadMonthBookings = useCallback(async () => {
    const [yStr, mStr] = calMonth.split("-");
    const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
    const params = new URLSearchParams({
      date_from: `${calMonth}-01`,
      date_to: `${calMonth}-${String(lastDay).padStart(2, "0")}`,
    });
    const list = await apiRequest<Booking[]>(`/admin/bookings/?${params.toString()}`);
    setMonthBookings(list);
  }, [calMonth]);

  useEffect(() => {
    loadMonthBookings().catch(() => {});
  }, [loadMonthBookings]);

  const shiftMonth = (delta: number) => {
    const [y, m] = calMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setCalMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const fullDayBlocksByDate = useMemo(() => {
    const map = new Map<string, BlockedSlot>();
    for (const blk of blockedSlots) {
      if (!blk.start_time && !blk.service_bay) {
        map.set(blk.date, blk);
      }
    }
    return map;
  }, [blockedSlots]);

  const bookingCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of monthBookings) {
      if (b.status === "CANCELLED" || b.status === "REJECTED") continue;
      map.set(b.scheduled_date, (map.get(b.scheduled_date) || 0) + 1);
    }
    return map;
  }, [monthBookings]);

  const calGridDays = useMemo(() => {
    const [y, m] = calMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7; // Mon=0..Sun=6
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${calMonth}-${String(d).padStart(2, "0")}`,
        day: d,
      });
    }
    return cells;
  }, [calMonth]);

  const calMonthLabel = useMemo(() => {
    const [y, m] = calMonth.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  }, [calMonth]);

  const upcomingHolidays = useMemo(
    () => getUpcomingHolidays(toLocalIsoDate(new Date()), 3),
    []
  );

  const toggleFullDayHoliday = async (isoDate: string, reasonLabel?: string) => {
    setTogglingHoliday(true);
    setBlockMsg("");
    setBlockErr("");
    try {
      const existing = fullDayBlocksByDate.get(isoDate);
      if (existing) {
        await apiRequest(`/admin/blocked-slots/${existing.id}/`, { method: "DELETE" });
        setBlockMsg(`Reopened garage on ${isoDate}.`);
      } else {
        const hol = getHolidayForDate(isoDate);
        await apiRequest("/admin/blocked-slots/", {
          method: "POST",
          body: JSON.stringify({
            date: isoDate,
            start_time: null,
            end_time: null,
            service_bay: null,
            reason: reasonLabel || hol?.name || "Garage Holiday",
            is_holiday: true,
          }),
        });
        setBlockMsg(`Marked ${isoDate} as Garage Holiday (Closed Full Day).`);
      }
      await Promise.all([loadCalendar(), loadMonthBookings()]);
    } catch (err) {
      setBlockErr(err instanceof Error ? err.message : "Failed to update holiday status.");
    } finally {
      setTogglingHoliday(false);
    }
  };

  const handleBlockSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlockMsg("");
    setBlockErr("");
    try {
      await apiRequest("/admin/blocked-slots/", {
        method: "POST",
        body: JSON.stringify({
          date: blockDate,
          start_time: fullDay ? null : blockStart,
          end_time: fullDay ? null : blockEnd,
          service_bay: blockBay ? Number(blockBay) : null,
          reason: blockReason || "Operational block",
          is_holiday: fullDay && !blockBay,
        }),
      });
      setBlockReason("");
      setBlockMsg("Slot block added.");
      loadCalendar();
    } catch (err) {
      setBlockErr(err instanceof Error ? err.message : "Failed to block slot.");
    }
  };

  const handleDeleteBlock = async (id: number) => {
    setBlockMsg("");
    setBlockErr("");
    try {
      await apiRequest(`/admin/blocked-slots/${id}/`, { method: "DELETE" });
      setBlockMsg("Slot block removed.");
      loadCalendar();
    } catch (err) {
      setBlockErr(err instanceof Error ? err.message : "Failed to remove slot block.");
    }
  };

  const STATUSES: BookingStatus[] = [
    "PENDING",
    "ACCEPTED",
    "RESCHEDULED",
    "ARRIVED",
    "IN_PROGRESS",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        <div className="editorial-card flex flex-wrap items-center gap-2.5 p-3.5">
          <div className="flex shrink-0 rounded-lg border border-white/10 bg-[#090A0D] p-1 text-xs">
            {(["daily", "weekly", "monthly"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`rounded-md px-3 py-1.5 font-semibold capitalize transition-colors ${
                  viewMode === m ? "bg-[#0F172A] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="input-editorial !w-36 shrink-0 py-1.5 font-mono-num text-xs"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-editorial !w-36 shrink-0 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="input-editorial min-w-[150px] flex-1 py-1.5 text-xs"
          >
            <option value="">All Services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`${viewMode}-${anchorDate}-${statusFilter}-${serviceFilter}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            {bookings.length === 0 ? (
              <div className="editorial-card p-8 text-center text-sm text-[#94A3B8]">
                No appointments scheduled for the selected {viewMode} filter.
              </div>
            ) : (
              bookings.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBooking(b)}
                  className="editorial-card flex w-full flex-wrap items-center justify-between gap-4 p-4 text-left transition-colors hover:border-slate-400"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <CalendarIcon className="h-4 w-4 text-[#EF233C]" />
                      <span className="font-mono-num font-bold text-[#F8FAFC]">
                        {b.scheduled_date} &bull; {b.start_time.slice(0, 5)}–{b.end_time.slice(0, 5)}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      <span className="font-mono-num font-semibold text-[#F8FAFC]">{b.booking_reference}</span> &bull; {b.guest_name} ({b.vehicle_snapshot.brand}{" "}
                      {b.vehicle_snapshot.model})
                    </p>
                  </div>
                  <span className="rounded-md border border-white/10 bg-[#090A0D] px-2.5 py-1 text-xs font-semibold text-[#F8FAFC]">
                    {b.assigned_bay_name || "Standard Bay"}
                  </span>
                </button>
              ))
            )}
          </motion.div>
        </AnimatePresence>

        <div className="editorial-card p-5">
          <button
            type="button"
            onClick={() => setShowBlockForm((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F8FAFC]">
              <Ban className="h-4 w-4 text-[#F8FAFC]" /> Block Unavailable Slot / Holiday
            </h3>
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151820] px-2.5 py-1 text-[11px] font-semibold text-[#94A3B8]">
              {showBlockForm ? "Hide" : "Open"}
              {showBlockForm ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </span>
          </button>
          {showBlockForm && (
          <form onSubmit={handleBlockSlot} className="mt-3 space-y-3 border-t border-white/10 pt-3">
          {blockMsg && <p className="text-xs font-medium text-emerald-300">{blockMsg}</p>}
          {blockErr && <p className="text-xs font-medium text-rose-300">{blockErr}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="date"
              required
              value={blockDate}
              onChange={(e) => setBlockDate(e.target.value)}
              className="input-editorial py-2 font-mono-num text-xs"
            />
            <select
              value={blockBay}
              onChange={(e) => setBlockBay(e.target.value)}
              className="input-editorial py-2 text-xs"
            >
              <option value="">All Bays (Garage-wide)</option>
              {bays.map((bay) => (
                <option key={bay.id} value={bay.id}>
                  {bay.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={fullDay}
                onChange={(e) => setFullDay(e.target.checked)}
                className="accent-[#0F172A]"
              />
              Block full day
            </label>
            {!fullDay && (
              <div className="grid flex-1 grid-cols-2 gap-2">
                <input
                  type="time"
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                  className="input-editorial py-2 font-mono-num text-xs"
                />
                <input
                  type="time"
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                  className="input-editorial py-2 font-mono-num text-xs"
                />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              placeholder="Reason (e.g. Equipment Calibration)"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              className="input-editorial flex-1 min-w-[200px] py-2 text-xs"
            />
            <button
              type="submit"
              className="btn-primary px-5 py-2 text-xs"
            >
              Add Block
            </button>
          </div>
          </form>
          )}
        </div>
      </div>

      <div className="space-y-4 lg:col-span-4">
        {/* MINI TAP-TO-EXPAND CALENDAR */}
        <div className="editorial-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="rounded-md border border-white/10 p-1 text-[#94A3B8] hover:border-white/25 hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-display text-xs font-bold text-[#F8FAFC] px-1">
                {calMonthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="rounded-md border border-white/10 p-1 text-[#94A3B8] hover:border-white/25 hover:text-white"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsCalendarExpanded(true)}
              className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-[#F8FAFC] hover:border-slate-300"
            >
              <Maximize2 className="h-3 w-3" /> Expand
            </button>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsCalendarExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsCalendarExpanded(true);
              }
            }}
            title="Tap to expand full calendar with holidays & festivals"
            className="cursor-pointer rounded-xl border border-white/10 bg-[#0B0C10] p-2.5 transition hover:border-slate-400/60"
          >
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#6B7075] mb-1">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {calGridDays.map((cell, idx) => {
                if (!cell) return <span key={`e-${idx}`} className="h-7" />;
                const todayIso = toLocalIsoDate(new Date());
                const isToday = cell.iso === todayIso;
                const holiday = getHolidayForDate(cell.iso);
                const weekdayIdx = (new Date(`${cell.iso}T00:00:00`).getDay() + 6) % 7;
                const isClosed =
                  fullDayBlocksByDate.has(cell.iso) ||
                  settingsHolidays.has(cell.iso) ||
                  closedWeekdays.has(weekdayIdx);
                const bkCount = bookingCountByDate.get(cell.iso) || 0;
                const isSelected = cell.iso === anchorDate;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAnchorDate(cell.iso);
                      setViewMode("daily");
                    }}
                    title={`View schedule for ${cell.iso}`}
                    className={`relative flex h-7 flex-col items-center justify-center rounded-md text-[11px] font-mono-num transition ${
                      isSelected
                        ? "bg-[#0F172A] font-bold text-white ring-1 ring-[#0F172A]"
                        : isClosed
                        ? "bg-rose-950/70 text-rose-200 border border-rose-500/40"
                        : holiday
                        ? "bg-amber-950/60 text-amber-200 border border-amber-500/40"
                        : isToday
                        ? "bg-[#0F172A] font-bold text-white"
                        : "text-[#CBD5E1] hover:bg-white/5"
                    }`}
                  >
                    <span>{cell.day}</span>
                    {(holiday || isClosed || bkCount > 0) && (
                      <span className="flex gap-0.5 leading-none">
                        {isClosed && <span className="h-1 w-1 rounded-full bg-rose-400" />}
                        {holiday && !isClosed && <span className="h-1 w-1 rounded-full bg-amber-400" />}
                        {bkCount > 0 && <span className="h-1 w-1 rounded-full bg-emerald-400" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2 text-[10px] text-[#94A3B8]">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Festival
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Closed
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Jobs
              </span>
              <span className="text-[#F8FAFC] font-semibold">Tap to expand →</span>
            </div>
          </div>

          {/* Upcoming Festivals & Holidays Strip */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3 w-3" /> Upcoming Holidays &amp; Festivals
            </div>
            {upcomingHolidays.map((h) => {
              const isClosed = fullDayBlocksByDate.has(h.date);
              return (
                <div
                  key={h.date}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#12141A] px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#F8FAFC]">{h.name}</p>
                    <p className="font-mono-num text-[10px] text-[#94A3B8]">{h.date}</p>
                  </div>
                  <button
                    type="button"
                    disabled={togglingHoliday}
                    onClick={() => toggleFullDayHoliday(h.date, h.name)}
                    className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                      isClosed
                        ? "bg-rose-600/20 border border-rose-500/40 text-rose-200 hover:bg-rose-600/30"
                        : "bg-amber-500/15 border border-amber-500/40 text-amber-200 hover:bg-amber-500/25"
                    }`}
                  >
                    {isClosed ? "Closed (Reopen)" : "Close Day"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="editorial-card p-5">
          <button
            type="button"
            onClick={() => setShowActiveBlocks((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B7075]">
              Active Slot Blocks ({blockedSlots.length})
            </h4>
            <span className="text-[11px] font-semibold text-[#94A3B8]">
              {showActiveBlocks ? "Hide" : "Show"}
            </span>
          </button>
          {showActiveBlocks && (
          <ul className="mt-3 space-y-2 text-xs">
            {blockedSlots.map((blk) => (
              <li
                key={blk.id}
                className="flex items-center justify-between rounded-lg border border-white/10 bg-[#151820] p-2.5"
              >
                <div>
                  <p className="font-mono-num font-semibold text-[#F8FAFC]">
                    {blk.date}{" "}
                    {blk.start_time ? `${blk.start_time.slice(0, 5)}–${blk.end_time?.slice(0, 5)}` : "(Full Day)"}
                  </p>
                  <p className="text-[#94A3B8]">
                    {blk.reason} {blk.bay_name ? `• ${blk.bay_name}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteBlock(blk.id)}
                  className="text-[#6B7075] hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          )}
        </div>
      </div>

      {/* FULL-SIZE EXPANDED CALENDAR MODAL */}
      <AnimatePresence>
        {isCalendarExpanded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsCalendarExpanded(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl rounded-2xl border border-white/10 bg-[#0D0F14] p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
                    <CalendarIcon className="h-5 w-5 text-[#EF233C]" />
                    Workshop Calendar — Holidays, Festivals &amp; Bookings
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    Tap any date to inspect bookings, view festival details, or mark a full-day garage holiday.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-white/25"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-[130px] text-center font-display text-sm font-bold text-white">
                    {calMonthLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-white/25"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const today = toLocalIsoDate(new Date());
                      setCalMonth(today.slice(0, 7));
                      setSelectedCalDate(today);
                    }}
                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:border-white/25"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCalendarExpanded(false)}
                    aria-label="Close expanded calendar"
                    className="rounded-lg border border-white/10 p-1.5 text-[#94A3B8] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold uppercase tracking-wider text-[#6B7075]">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calGridDays.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`exp-empty-${idx}`} className="min-h-[68px] sm:min-h-[82px] rounded-xl bg-black/20" />;
                  }
                  const todayIso = toLocalIsoDate(new Date());
                  const isToday = cell.iso === todayIso;
                  const isSelected = cell.iso === selectedCalDate;
                  const holiday = getHolidayForDate(cell.iso);
                  const weekdayIdx = (new Date(`${cell.iso}T00:00:00`).getDay() + 6) % 7;
                  const isWeeklyOff = closedWeekdays.has(weekdayIdx);
                  const isClosed =
                    fullDayBlocksByDate.has(cell.iso) ||
                    settingsHolidays.has(cell.iso) ||
                    isWeeklyOff;
                  const bkCount = bookingCountByDate.get(cell.iso) || 0;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedCalDate(cell.iso)}
                      className={`min-h-[68px] sm:min-h-[82px] rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between transition ${
                        isSelected
                          ? "border-[#EF233C] bg-[#EF233C]/15 ring-1 ring-[#EF233C]"
                          : isClosed
                          ? "border-rose-500/40 bg-rose-950/35 hover:border-rose-400"
                          : holiday
                          ? "border-amber-500/40 bg-amber-950/25 hover:border-amber-400"
                          : "border-white/10 bg-[#12141A] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`font-mono-num text-xs font-bold ${
                            isToday
                              ? "rounded-full bg-[#EF233C] px-1.5 py-0.5 text-white"
                              : "text-[#F8FAFC]"
                          }`}
                        >
                          {cell.day}
                        </span>
                        {bkCount > 0 && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            {bkCount} {bkCount === 1 ? "job" : "jobs"}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 mt-1">
                        {holiday && (
                          <div className="truncate rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-semibold text-amber-200">
                            {holiday.name}
                          </div>
                        )}
                        {isClosed && (
                          <div className="truncate rounded bg-rose-500/25 px-1 py-0.5 text-[10px] font-semibold text-rose-200">
                            Garage Closed
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Date Detail & 1-Click Actions */}
              {(() => {
                const selHoliday = getHolidayForDate(selectedCalDate);
                const selClosed = fullDayBlocksByDate.get(selectedCalDate);
                const selCount = bookingCountByDate.get(selectedCalDate) || 0;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#12141A] p-3.5 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-sm font-bold text-white">{selectedCalDate}</span>
                        {selHoliday && (
                          <span className="rounded-md bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                            {selHoliday.category}: {selHoliday.name}
                          </span>
                        )}
                        {selClosed && (
                          <span className="rounded-md bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                            Garage Closed ({selClosed.reason})
                          </span>
                        )}
                      </div>
                      <p className="text-[#94A3B8]">
                        {selCount} active appointment{selCount === 1 ? "" : "s"} scheduled on this date.
                      </p>
                      {selCount > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {monthBookings
                            .filter(
                              (b) =>
                                b.scheduled_date === selectedCalDate &&
                                b.status !== "CANCELLED" &&
                                b.status !== "REJECTED"
                            )
                            .slice(0, 5)
                            .map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => {
                                  setIsCalendarExpanded(false);
                                  onSelectBooking(b);
                                }}
                                className="rounded-md border border-white/10 bg-[#0B0C10] px-2 py-1 text-[11px] font-medium text-[#F8FAFC] hover:border-slate-400"
                              >
                                {b.start_time.slice(0, 5)} • {b.booking_reference} ({b.guest_name})
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={togglingHoliday}
                        onClick={() => toggleFullDayHoliday(selectedCalDate, selHoliday?.name)}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                          selClosed
                            ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                            : "bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200"
                        }`}
                      >
                        {selClosed ? "Reopen Garage" : "Mark Garage Holiday (Close Day)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode("daily");
                          setAnchorDate(selectedCalDate);
                          setIsCalendarExpanded(false);
                        }}
                        className="btn-primary px-3.5 py-2 text-xs"
                      >
                        View Day Schedule →
                      </button>
                    </div>
                  </div>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
