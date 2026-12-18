import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  IndianRupee,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { apiRequest } from "../../api/client";

export interface ExpenseEntry {
  id: number;
  title: string;
  category: string;
  amount: string;
  expense_date: string;
  payment_method?: string;
  vendor?: string;
  reference_no?: string;
  notes?: string;
  recorded_by?: string;
  created_at?: string;
}

const EXPENSE_CATEGORIES = [
  "Local Parts & Consumables",
  "Rent & Utilities",
  "Staff Salary / Advance",
  "Tools & Equipment",
  "Workshop Maintenance",
  "Marketing / Ads",
  "Petty Cash / Misc",
  "Other",
] as const;

const PAYMENT_MODES = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "BANK_TRANSFER", label: "Bank / NEFT" },
  { value: "CARD", label: "Card" },
] as const;

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function OwnerExpensesTab({
  currency = "₹",
  paidRevenue = 0,
}: {
  currency?: string;
  paidRevenue?: number;
}) {
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [serverPaidRevenue, setServerPaidRevenue] = useState<number | null>(null);
  const [paidBillsTotal, setPaidBillsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Add Expense form
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [showExpenseHistory, setShowExpenseHistory] = useState(true);
  const [showAllExpenses, setShowAllExpenses] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(() => toLocalIsoDate(new Date()));
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [vendor, setVendor] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [rangeFilter, setRangeFilter] = useState<"ALL" | "TODAY" | "MONTH">("ALL");

  // Edit modal
  const [editing, setEditing] = useState<ExpenseEntry | null>(null);
  const [showProfitModal, setShowProfitModal] = useState(false);

  const notify = (type: "ok" | "err", msg: string) => {
    setFeedback({ type, msg });
    setTimeout(() => setFeedback(null), 5000);
  };

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const [expList, procData, analyticsData] = await Promise.all([
        apiRequest<ExpenseEntry[]>("/admin/expenses/"),
        apiRequest<{ purchase_bills?: Array<{ payment_status: string; total_amount: string }> }>(
          "/admin/procurement/overview/"
        ).catch(() => ({ purchase_bills: [] })),
        apiRequest<{ total_paid_revenue?: string; paid_stock_bills?: string }>(
          "/admin/overview/"
        ).catch(() => ({} as { total_paid_revenue?: string; paid_stock_bills?: string })),
      ]);
      setExpenses(expList || []);
      if (analyticsData?.total_paid_revenue !== undefined) {
        setServerPaidRevenue(Number(analyticsData.total_paid_revenue || 0));
      }
      const paidStock =
        analyticsData?.paid_stock_bills !== undefined
          ? Number(analyticsData.paid_stock_bills || 0)
          : (procData?.purchase_bills || [])
              .filter((b) => b.payment_status === "PAID")
              .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      setPaidBillsTotal(paidStock);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || Number(amount) <= 0) return;
    setSaving(true);
    try {
      const created = await apiRequest<ExpenseEntry>("/admin/expenses/", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          category,
          amount: Number(amount),
          expense_date: expenseDate,
          payment_method: paymentMethod,
          vendor: vendor.trim(),
          reference_no: referenceNo.trim(),
          notes: notes.trim(),
        }),
      });
      notify("ok", `Recorded expense "${created.title}" (${currency}${created.amount}).`);
      setTitle("");
      setAmount("");
      setVendor("");
      setReferenceNo("");
      setNotes("");
      await fetchExpenses();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not add expense.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim() || Number(editing.amount) <= 0) return;
    setSaving(true);
    try {
      await apiRequest(`/admin/expenses/${editing.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editing.title.trim(),
          category: editing.category,
          amount: Number(editing.amount),
          expense_date: editing.expense_date,
          payment_method: editing.payment_method || "CASH",
          vendor: editing.vendor || "",
          reference_no: editing.reference_no || "",
          notes: editing.notes || "",
        }),
      });
      notify("ok", `Updated "${editing.title}".`);
      setEditing(null);
      await fetchExpenses();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not update expense.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async (exp: ExpenseEntry) => {
    setSaving(true);
    try {
      await apiRequest(`/admin/expenses/${exp.id}/`, { method: "DELETE" });
      notify("ok", `Deleted expense "${exp.title}".`);
      await fetchExpenses();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not delete expense.");
    } finally {
      setSaving(false);
    }
  };

  const todayIso = toLocalIsoDate(new Date());
  const monthPrefix = todayIso.slice(0, 7);

  const todaysTotal = useMemo(
    () =>
      expenses
        .filter((e) => e.expense_date === todayIso)
        .reduce((acc, e) => acc + Number(e.amount || 0), 0),
    [expenses, todayIso]
  );

  const monthTotal = useMemo(
    () =>
      expenses
        .filter((e) => String(e.expense_date || "").startsWith(monthPrefix))
        .reduce((acc, e) => acc + Number(e.amount || 0), 0),
    [expenses, monthPrefix]
  );

  const totalExpenses = useMemo(
    () => expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0),
    [expenses]
  );

  const effectivePaidRevenue = serverPaidRevenue !== null ? serverPaidRevenue : paidRevenue;
  const netProfit = effectivePaidRevenue - totalExpenses - paidBillsTotal;

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== "ALL" && e.category !== catFilter) return false;
      if (modeFilter !== "ALL" && (e.payment_method || "CASH") !== modeFilter) return false;
      if (rangeFilter === "TODAY" && e.expense_date !== todayIso) return false;
      if (rangeFilter === "MONTH" && !String(e.expense_date || "").startsWith(monthPrefix)) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.vendor || "").toLowerCase().includes(q) ||
        (e.notes || "").toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
      );
    });
  }, [expenses, catFilter, modeFilter, rangeFilter, search, todayIso, monthPrefix]);

  const categoryBreakdown = useMemo(() => {
    const sums = new Map<string, number>();
    for (const e of filteredExpenses) {
      sums.set(e.category, (sums.get(e.category) || 0) + Number(e.amount || 0));
    }
    const grand = Array.from(sums.values()).reduce((a, b) => a + b, 0) || 1;
    return Array.from(sums.entries())
      .map(([cat, amt]) => ({ cat, amt, pct: Math.round((amt / grand) * 100) }))
      .sort((a, b) => b.amt - a.amt);
  }, [filteredExpenses]);

  const exportCsv = () => {
    const headers = ["Date", "Title", "Category", "Vendor", "Payment Mode", "Reference #", "Amount", "Notes"];
    const rows = filteredExpenses.map((e) => [
      e.expense_date,
      e.title,
      e.category,
      e.vendor || "",
      e.payment_method || "CASH",
      e.reference_no || "",
      e.amount,
      e.notes || "",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c ?? "").replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `axion-expenses-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#F8FAFC]" />
            Garage Expenses &amp; Cash Outflow
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Log any workshop expense—rent, electricity, tools, local parts, salaries, or petty cash—with category analytics &amp; CSV export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="px-3.5 py-2 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-medium text-neutral-200 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={fetchExpenses}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-medium text-neutral-200"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-200"
              : "bg-red-950/60 border-red-700/60 text-red-200"
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip (Clickable) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setRangeFilter("TODAY")}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            rangeFilter === "TODAY" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Today&apos;s Spend</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">Filter &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1">
            {currency}
            {todaysTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">{todayIso}</div>
        </button>
        <button
          type="button"
          onClick={() => setRangeFilter("MONTH")}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            rangeFilter === "MONTH" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>This Month&apos;s Spend</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">Filter &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-white mt-1">
            {currency}
            {monthTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">{monthPrefix}</div>
        </button>
        <button
          type="button"
          onClick={() => setRangeFilter("ALL")}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            rangeFilter === "ALL" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Total Expenses Logged</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">Show all &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-red-400 mt-1">
            {currency}
            {totalExpenses.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">{expenses.length} entries</div>
        </button>
        <button
          type="button"
          onClick={() => setShowProfitModal(true)}
          className="group cursor-pointer text-left bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99]"
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Est. Net Profit</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">Breakdown &rarr;</span>
          </div>
          <div className={`text-2xl font-bold mt-1 ${netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {currency}
            {netProfit.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            Rev {currency}{effectivePaidRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })} • Stock Bills {currency}{paidBillsTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
        </button>
      </div>

      {/* Category Breakdown */}
      {categoryBreakdown.length > 0 && (
        <div className="bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Category Breakdown (Filtered)
          </div>
          <div className="flex flex-wrap gap-2">
            {categoryBreakdown.map((item) => {
              const active = catFilter === item.cat;
              return (
                <button
                  key={item.cat}
                  type="button"
                  onClick={() => setCatFilter(active ? "ALL" : item.cat)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs flex items-center gap-2 transition ${
                    active
                      ? "border-[#0F172A] bg-[#0F172A] text-white"
                      : "border-neutral-800 bg-black/50 hover:border-slate-400"
                  }`}
                >
                  <span className={`font-semibold ${active ? "text-white" : "text-white"}`}>{item.cat}</span>
                  <span className={`font-mono-num font-bold ${active ? "text-emerald-300" : "text-red-400"}`}>
                    {currency}
                    {item.amt.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </span>
                  <span className={`text-[10px] ${active ? "text-neutral-300" : "text-neutral-400"}`}>({item.pct}%)</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowExpenseForm((v) => !v)}
          className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1.5 transition"
        >
          {showExpenseForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showExpenseForm ? "Close Expense Form" : "Add Garage Expense"}
        </button>
        <button
          type="button"
          onClick={() => setShowExpenseHistory((v) => !v)}
          className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 transition"
        >
          {showExpenseHistory ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {showExpenseHistory ? "Hide Expenses" : `Show Expenses (${filteredExpenses.length})`}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Add Expense Form */}
        {showExpenseForm && (
        <form onSubmit={handleAddExpense} className="lg:col-span-5 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#F8FAFC]" /> Add Garage Expense
            </div>
            <button
              type="button"
              onClick={() => setShowExpenseForm(false)}
              className="p-1 rounded-lg border border-neutral-800 text-neutral-400 hover:text-white"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <label className="text-xs text-neutral-400">Expense Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Hydraulic Lift Oil, Shop Rent, Nuts & Bolts"
              className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-neutral-400">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-neutral-400">Amount ({currency}) *</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-neutral-400">Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-400">Payment Mode</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="Paid To / Vendor (optional)"
              className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Bill / UTR Ref # (optional)"
              className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
            />
          </div>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional)"
            className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white transition disabled:opacity-50"
          >
            {saving ? "Saving..." : "Record Expense"}
          </button>
        </form>
        )}

        {/* Expense History & Filters */}
        {showExpenseHistory && (
        <div className={`${showExpenseForm ? "lg:col-span-7" : "lg:col-span-12"} bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3`}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, vendor, notes..."
                className="w-full bg-black border border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="bg-black border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="bg-black border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
            >
              <option value="ALL">All Modes</option>
              {PAYMENT_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              value={rangeFilter}
              onChange={(e) => setRangeFilter(e.target.value as "ALL" | "TODAY" | "MONTH")}
              className="bg-black border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
            >
              <option value="ALL">All Dates</option>
              <option value="TODAY">Today</option>
              <option value="MONTH">This Month</option>
            </select>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="text-xs text-neutral-500 py-10 text-center">
              No expense entries match your filter. Add any workshop expense on the left.
            </div>
          ) : (
            <div className="space-y-2">
              {(showAllExpenses ? filteredExpenses : filteredExpenses.slice(0, 8)).map((exp) => (
                <div
                  key={exp.id}
                  className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                      <span>{exp.title}</span>
                      <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-normal text-neutral-300">
                        {exp.category}
                      </span>
                      <span className="rounded bg-red-950/60 border border-red-800/40 px-1.5 py-0.5 text-[10px] font-semibold text-red-200">
                        {exp.payment_method || "CASH"}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400 mt-1">
                      {exp.expense_date}
                      {exp.vendor ? ` • To: ${exp.vendor}` : ""}
                      {exp.reference_no ? ` • Ref: ${exp.reference_no}` : ""}
                      {exp.notes ? ` • ${exp.notes}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold text-red-400 font-mono-num flex items-center">
                      <IndianRupee className="w-3.5 h-3.5" />
                      {Number(exp.amount).toLocaleString("en-IN")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditing({ ...exp })}
                      title="Edit Expense"
                      className="p-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp)}
                      disabled={saving}
                      title="Delete Expense"
                      className="p-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {filteredExpenses.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllExpenses((v) => !v)}
                  className="w-full py-2 rounded-lg border border-neutral-800 bg-black/40 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 transition"
                >
                  {showAllExpenses ? "Show Latest 8 Expenses" : `Show All Expenses (${filteredExpenses.length})`}
                </button>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* EDIT EXPENSE MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateExpense}
            className="w-full max-w-md bg-neutral-950 border border-neutral-800 rounded-2xl p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Edit Expense</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Title *"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={editing.amount}
                onChange={(e) => setEditing({ ...editing, amount: e.target.value })}
                className="bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={editing.expense_date}
                onChange={(e) => setEditing({ ...editing, expense_date: e.target.value })}
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <select
                value={editing.payment_method || "CASH"}
                onChange={(e) => setEditing({ ...editing, payment_method: e.target.value })}
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={editing.vendor || ""}
                onChange={(e) => setEditing({ ...editing, vendor: e.target.value })}
                placeholder="Vendor"
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <input
                value={editing.reference_no || ""}
                onChange={(e) => setEditing({ ...editing, reference_no: e.target.value })}
                placeholder="Ref #"
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
            </div>
            <input
              value={editing.notes || ""}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
              placeholder="Notes"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg bg-neutral-900 text-xs text-neutral-300">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Net Profit Breakdown Modal */}
      {showProfitModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowProfitModal(false)}
        >
          <div
            className="editorial-card w-full max-w-md space-y-3 p-5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                Net Profit Breakdown
              </h3>
              <button
                type="button"
                onClick={() => setShowProfitModal(false)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12141A] p-3">
                <span className="text-neutral-400">Collected Paid Revenue</span>
                <span className="font-mono-num font-bold text-emerald-400">
                  +{currency}{effectivePaidRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12141A] p-3">
                <span className="text-neutral-400">Paid Stock Purchase Bills</span>
                <span className="font-mono-num font-bold text-rose-400">
                  -{currency}{paidBillsTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12141A] p-3">
                <span className="text-neutral-400">Garage Expenses ({expenses.length} entries)</span>
                <span className="font-mono-num font-bold text-rose-400">
                  -{currency}{totalExpenses.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2.5 text-sm">
                <span className="font-bold text-[#F8FAFC]">Estimated Net Profit</span>
                <span className={`font-mono-num font-extrabold ${netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {currency}{netProfit.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
