import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  History,
  Package,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Wallet,
  X,
} from "lucide-react";

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.07c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.02.9 2.17.07.15.12.33.02.52-.1.2-.15.33-.29.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.14.27.1 1.7.8 1.99.95.29.15.49.22.56.34.07.12.07.7-.17 1.38z" />
  </svg>
);
import { apiRequest } from "../../api/client";

interface InventoryPart {
  id: number;
  name: string;
  sku: string;
  stock_qty: number;
  min_stock: number;
  unit_price: string;
  last_purchase_cost?: string;
}

interface Supplier {
  id: number;
  name: string;
  phone: string;
  gstin: string;
  address: string;
  balance_due: string;
}

interface LineItem {
  inventory_id: number;
  part_name: string;
  part_sku: string;
  qty: number;
  received_qty?: number;
  unit_cost: string;
  line_total: string;
}

interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number;
  supplier_name: string;
  inventory_id: number;
  part_name: string;
  part_sku: string;
  qty: number;
  unit_cost: string;
  total_amount: string;
  items?: LineItem[];
  expected_date: string;
  status: "ORDERED" | "PARTIAL" | "RECEIVED";
  notes: string;
}

interface PurchaseBill {
  id: number;
  bill_number: string;
  supplier_invoice_no: string;
  po_number: string | null;
  supplier_id: number;
  supplier_name: string;
  inventory_id: number;
  part_name: string;
  part_sku: string;
  qty: number;
  unit_cost: string;
  items?: LineItem[];
  gst_percent: number;
  gst_amount: string;
  total_amount: string;
  bill_date: string;
  payment_status: "PAID" | "UNPAID";
  payment_method: string;
}

interface SupplierReturn {
  id: number;
  debit_note_no: string;
  supplier_id: number;
  supplier_name: string;
  inventory_id: number;
  part_name: string;
  part_sku: string;
  qty: number;
  unit_cost: string;
  items?: LineItem[];
  credit_amount: string;
  reason: string;
  return_date: string;
}

interface SupplierPayment {
  id: number;
  payment_no: string;
  supplier_id: number;
  supplier_name: string;
  amount: string;
  payment_method: string;
  reference_no: string;
  notes: string;
  payment_date: string;
  created_at: string;
}

interface StockMovement {
  id: number;
  inventory_id: number;
  part_name: string;
  part_sku: string;
  delta: number;
  balance_after: number;
  type: string;
  ref_no: string;
  note: string;
  actor: string;
  created_at: string;
}

interface DraftLine {
  inventory_id: string;
  qty: number;
  unit_cost: string;
}

type SubTab = "bills" | "orders" | "returns" | "stock" | "ledger" | "suppliers";

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getLines(doc: {
  items?: LineItem[];
  inventory_id: number;
  part_name: string;
  part_sku: string;
  qty: number;
  unit_cost: string;
  total_amount?: string;
  credit_amount?: string;
}): LineItem[] {
  if (Array.isArray(doc.items) && doc.items.length > 0) return doc.items;
  const lt = (Number(doc.qty || 0) * Number(doc.unit_cost || 0)).toFixed(2);
  return [
    {
      inventory_id: doc.inventory_id,
      part_name: doc.part_name,
      part_sku: doc.part_sku,
      qty: doc.qty,
      unit_cost: doc.unit_cost,
      line_total: lt,
    },
  ];
}

export function OwnerProcurementTab({ currency = "₹" }: { currency?: string }) {
  const [subTab, setSubTab] = useState<SubTab>("bills");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [inventory, setInventory] = useState<InventoryPart[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [bills, setBills] = useState<PurchaseBill[]>([]);
  const [returns, setReturns] = useState<SupplierReturn[]>([]);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [supplierFilter, setSupplierFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [ledgerPartId, setLedgerPartId] = useState<number | null>(null);

  // Add New Part form state (Stock Levels)
  const [showNewPart, setShowNewPart] = useState(false);
  const [newPartName, setNewPartName] = useState("");
  const [newPartSku, setNewPartSku] = useState("");
  const [newPartQty, setNewPartQty] = useState(0);
  const [newPartMin, setNewPartMin] = useState(3);
  const [newPartPrice, setNewPartPrice] = useState("0");

  // Multi-item Bill Form State
  const [showBillForm, setShowBillForm] = useState(false);
  const [showBillHistory, setShowBillHistory] = useState(true);
  const [showAllBills, setShowAllBills] = useState(false);
  const [billSupplierId, setBillSupplierId] = useState<string>("");
  const [billInvNo, setBillInvNo] = useState("");
  const [billGst, setBillGst] = useState(18);
  const [billPayStatus, setBillPayStatus] = useState<"UNPAID" | "PAID">("UNPAID");
  const [billLines, setBillLines] = useState<DraftLine[]>([]);

  // Multi-item PO Form State
  const [showPoForm, setShowPoForm] = useState(false);
  const [showPoHistory, setShowPoHistory] = useState(true);
  const [showAllPos, setShowAllPos] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState<string>("");
  const [poExpectedDate, setPoExpectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [poNotes, setPoNotes] = useState("");
  const [poLines, setPoLines] = useState<DraftLine[]>([]);

  // Partial Receive Modal State
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<number, number>>({});
  const [receiveInvNo, setReceiveInvNo] = useState("");
  const [receiveGst, setReceiveGst] = useState(18);

  // Multi-item Return Form State
  const [showRetForm, setShowRetForm] = useState(false);
  const [showRetHistory, setShowRetHistory] = useState(true);
  const [showAllRets, setShowAllRets] = useState(false);
  const [retSupplierId, setRetSupplierId] = useState<string>("");
  const [retReason, setRetReason] = useState("Damaged / Defective");
  const [retLines, setRetLines] = useState<DraftLine[]>([]);

  // Supplier Form & Ledger Modal State
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supGstin, setSupGstin] = useState("");
  const [supAddress, setSupAddress] = useState("");
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [billPayMethodByBill, setBillPayMethodByBill] = useState<Record<number, string>>({});
  const [ledgerSupplier, setLedgerSupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("UPI");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const makeDefaultLine = useCallback((parts: InventoryPart[]): DraftLine => {
    const p = parts[0];
    return {
      inventory_id: p ? String(p.id) : "",
      qty: 5,
      unit_cost: p ? String(Math.round(Number(p.unit_price || 0) * 0.65)) : "0",
    };
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        inventory: InventoryPart[];
        suppliers: Supplier[];
        purchase_orders: PurchaseOrder[];
        purchase_bills: PurchaseBill[];
        supplier_returns: SupplierReturn[];
        supplier_payments?: SupplierPayment[];
        stock_movements?: StockMovement[];
      }>("/admin/procurement/overview/");
      const inv = data.inventory || [];
      const sups = data.suppliers || [];
      setInventory(inv);
      setSuppliers(sups);
      setOrders(data.purchase_orders || []);
      setBills(data.purchase_bills || []);
      setReturns(data.supplier_returns || []);
      setPayments(data.supplier_payments || []);
      setMovements(data.stock_movements || []);
      if (sups.length > 0) {
        setBillSupplierId((prev) => prev || String(sups[0].id));
        setPoSupplierId((prev) => prev || String(sups[0].id));
        setRetSupplierId((prev) => prev || String(sups[0].id));
      }
      if (inv.length > 0) {
        setBillLines((prev) => (prev.length > 0 ? prev : [makeDefaultLine(inv)]));
        setPoLines((prev) => (prev.length > 0 ? prev : [makeDefaultLine(inv)]));
        setRetLines((prev) =>
          prev.length > 0
            ? prev
            : [{ inventory_id: String(inv[0].id), qty: 1, unit_cost: String(Math.round(Number(inv[0].unit_price || 0) * 0.65)) }]
        );
      }
    } catch (err) {
      setFeedback({ type: "err", msg: err instanceof Error ? err.message : "Failed to load procurement data." });
    } finally {
      setLoading(false);
    }
  }, [makeDefaultLine]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const notify = (type: "ok" | "err", msg: string) => {
    setFeedback({ type, msg });
    setTimeout(() => setFeedback(null), 5000);
  };

  const updateDraftLine = (
    setter: React.Dispatch<React.SetStateAction<DraftLine[]>>,
    idx: number,
    patch: Partial<DraftLine>
  ) => {
    setter((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.inventory_id !== undefined) {
          const p = inventory.find((x) => String(x.id) === String(patch.inventory_id));
          if (p) next.unit_cost = String(Math.round(Number(p.unit_price || 0) * 0.65));
        }
        return next;
      })
    );
  };

  const addDraftLine = (setter: React.Dispatch<React.SetStateAction<DraftLine[]>>, defaultQty = 5) => {
    const p = inventory[0];
    setter((prev) => [
      ...prev,
      {
        inventory_id: p ? String(p.id) : "",
        qty: defaultQty,
        unit_cost: p ? String(Math.round(Number(p.unit_price || 0) * 0.65)) : "0",
      },
    ]);
  };

  const removeDraftLine = (setter: React.Dispatch<React.SetStateAction<DraftLine[]>>, idx: number) => {
    setter((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const calcDraftSubtotal = (lines: DraftLine[]) =>
    lines.reduce((acc, l) => acc + Math.max(1, Number(l.qty || 1)) * Math.max(0, Number(l.unit_cost || 0)), 0);

  const handleQuickReorder = (part: InventoryPart) => {
    const suggestedQty = Math.max(5, Number(part.min_stock || 3) * 2 - Number(part.stock_qty || 0));
    setPoLines([
      {
        inventory_id: String(part.id),
        qty: suggestedQty,
        unit_cost: String(Math.round(Number(part.unit_price || 0) * 0.65)),
      },
    ]);
    setPoNotes(`Low-stock reorder for ${part.sku}`);
    setSubTab("orders");
    notify("ok", `Pre-filled Purchase Order for ${part.name} (${suggestedQty} units).`);
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartName.trim()) return;
    setSaving(true);
    try {
      const created = await apiRequest<InventoryPart>("/admin/inventory/", {
        method: "POST",
        body: JSON.stringify({
          name: newPartName.trim(),
          sku: newPartSku.trim(),
          stock_qty: Number(newPartQty || 0),
          min_stock: Number(newPartMin || 3),
          unit_price: Number(newPartPrice || 0),
        }),
      });
      notify("ok", `Added part ${created.name} (${created.sku}) to stock.`);
      setNewPartName("");
      setNewPartSku("");
      setNewPartQty(0);
      setNewPartMin(3);
      setNewPartPrice("0");
      setShowNewPart(false);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not add part.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billSupplierId || billLines.length === 0) return;
    setSaving(true);
    try {
      const created = await apiRequest<PurchaseBill>("/admin/procurement/purchase-bills/", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: Number(billSupplierId),
          supplier_invoice_no: billInvNo,
          gst_percent: Number(billGst),
          payment_status: billPayStatus,
          items: billLines.map((l) => ({
            inventory_id: Number(l.inventory_id),
            qty: Number(l.qty),
            unit_cost: Number(l.unit_cost),
          })),
        }),
      });
      notify("ok", `Purchase Bill ${created.bill_number} saved — +${created.qty} units added to stock.`);
      setBillInvNo("");
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not create purchase bill.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupplierId || poLines.length === 0) return;
    setSaving(true);
    try {
      const created = await apiRequest<PurchaseOrder>("/admin/procurement/purchase-orders/", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: Number(poSupplierId),
          expected_date: poExpectedDate,
          notes: poNotes,
          items: poLines.map((l) => ({
            inventory_id: Number(l.inventory_id),
            qty: Number(l.qty),
            unit_cost: Number(l.unit_cost),
          })),
        }),
      });
      notify("ok", `Purchase Order ${created.po_number} issued to ${created.supplier_name}.`);
      setPoNotes("");
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not create PO.");
    } finally {
      setSaving(false);
    }
  };

  const openReceiveModal = (po: PurchaseOrder) => {
    const lines = getLines(po);
    const initial: Record<number, number> = {};
    for (const l of lines) {
      initial[l.inventory_id] = Math.max(0, Number(l.qty || 0) - Number(l.received_qty || 0));
    }
    setReceiveQtys(initial);
    setReceiveInvNo(`INV-${po.po_number.slice(-4)}`);
    setReceiveGst(18);
    setReceivingPo(po);
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;
    setSaving(true);
    try {
      const received_items = Object.entries(receiveQtys)
        .map(([invId, q]) => ({ inventory_id: Number(invId), receive_qty: Number(q) }))
        .filter((x) => x.receive_qty > 0);
      const res = await apiRequest<{ po: PurchaseOrder; bill: PurchaseBill }>(
        `/admin/procurement/purchase-orders/${receivingPo.id}/receive/`,
        {
          method: "POST",
          body: JSON.stringify({
            supplier_invoice_no: receiveInvNo,
            gst_percent: Number(receiveGst),
            received_items,
          }),
        }
      );
      notify(
        "ok",
        `${res.po.po_number} (${res.po.status}) → Bill ${res.bill.bill_number} created (+${res.bill.qty} units in stock).`
      );
      setReceivingPo(null);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to receive PO.");
    } finally {
      setSaving(false);
    }
  };

  const handlePayBill = async (billId: number) => {
    setSaving(true);
    const method = billPayMethodByBill[billId] || "UPI";
    try {
      await apiRequest(`/admin/procurement/purchase-bills/${billId}/pay/`, {
        method: "POST",
        body: JSON.stringify({ payment_method: method }),
      });
      notify("ok", `Purchase bill marked PAID (${method}) and supplier balance updated.`);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to mark bill paid.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelPO = async (po: PurchaseOrder) => {
    setSaving(true);
    try {
      await apiRequest(`/admin/procurement/purchase-orders/${po.id}/`, {
        method: "DELETE",
      });
      notify("ok", `Cancelled purchase order ${po.po_number}.`);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not cancel PO.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier || !editingSupplier.name.trim()) return;
    setSaving(true);
    try {
      await apiRequest(`/admin/procurement/suppliers/${editingSupplier.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editingSupplier.name.trim(),
          phone: editingSupplier.phone.trim(),
          gstin: editingSupplier.gstin.trim(),
          address: editingSupplier.address.trim(),
        }),
      });
      notify("ok", `Updated supplier "${editingSupplier.name}".`);
      setEditingSupplier(null);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to update supplier.");
    } finally {
      setSaving(false);
    }
  };

  const downloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c ?? "").replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retSupplierId || retLines.length === 0) return;
    setSaving(true);
    try {
      const ret = await apiRequest<SupplierReturn>("/admin/procurement/returns/", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: Number(retSupplierId),
          reason: retReason,
          items: retLines.map((l) => ({
            inventory_id: Number(l.inventory_id),
            qty: Number(l.qty),
            unit_cost: Number(l.unit_cost),
          })),
        }),
      });
      notify("ok", `Debit Note ${ret.debit_note_no} issued — ${ret.qty} units deducted from stock.`);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not record supplier return.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    setSaving(true);
    try {
      await apiRequest("/admin/procurement/suppliers/", {
        method: "POST",
        body: JSON.stringify({ name: supName, phone: supPhone, gstin: supGstin, address: supAddress }),
      });
      notify("ok", `Supplier "${supName}" added.`);
      setSupName("");
      setSupPhone("");
      setSupGstin("");
      setSupAddress("");
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Could not add supplier.");
    } finally {
      setSaving(false);
    }
  };

  const handleSupplierLumpPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerSupplier || Number(payAmount) <= 0) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ payment: SupplierPayment; supplier: Supplier }>(
        `/admin/procurement/suppliers/${ledgerSupplier.id}/pay/`,
        {
          method: "POST",
          body: JSON.stringify({
            amount: Number(payAmount),
            payment_method: payMethod,
            reference_no: payRef,
            notes: payNotes,
          }),
        }
      );
      notify("ok", `Recorded payment ${res.payment.payment_no} (${currency}${res.payment.amount}) to ${res.supplier.name}.`);
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      setLedgerSupplier(res.supplier);
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to record supplier payment.");
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (partId: number, newQty: number) => {
    try {
      await apiRequest(`/admin/inventory/${partId}/`, {
        method: "PATCH",
        body: JSON.stringify({ stock_qty: Math.max(0, newQty) }),
      });
      await fetchOverview();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to update stock.");
    }
  };

  const openPrintDocument = (
    docType: "PURCHASE ORDER" | "PURCHASE BILL (GRN)" | "DEBIT NOTE (RETURN)",
    docNo: string,
    supplierName: string,
    dateStr: string,
    lines: LineItem[],
    extraRows: { label: string; value: string }[],
    grandTotal: string,
    notes?: string
  ) => {
    const win = window.open("", "_blank", "width=820,height=720");
    if (!win) {
      notify("err", "Please allow popups to print/download PDF.");
      return;
    }
    const sup = suppliers.find((s) => s.name === supplierName);
    const rowsHtml = lines
      .map(
        (l, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(l.part_name)}</strong><br/><span style="color:#666;font-size:11px;">${escapeHtml(l.part_sku)}</span></td>
          <td style="text-align:right">${l.qty}</td>
          <td style="text-align:right">${escapeHtml(currency)}${Number(l.unit_cost).toFixed(2)}</td>
          <td style="text-align:right">${escapeHtml(currency)}${Number(l.line_total).toFixed(2)}</td>
        </tr>`
      )
      .join("");
    const extraHtml = extraRows
      .map(
        (r) => `<tr><td colspan="4" style="text-align:right;color:#555;">${escapeHtml(r.label)}</td><td style="text-align:right">${escapeHtml(r.value)}</td></tr>`
      )
      .join("");
    win.document.write(`<!doctype html><html><head><title>${escapeHtml(docNo)} - Axion Autoworks</title>
      <style>
        body{font-family:Inter,Arial,sans-serif;padding:32px;color:#111;max-width:760px;margin:0 auto;}
        .hdr{display:flex;justify-content:space-between;border-bottom:2px solid #dc2626;padding-bottom:14px;margin-bottom:20px;}
        .brand{font-size:20px;font-weight:800;letter-spacing:1px;}
        .badge{background:#111;color:#fff;padding:4px 10px;border-radius:6px;font-size:12px;font-weight:700;}
        .meta{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;font-size:13px;}
        table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px;}
        th,td{border-bottom:1px solid #e5e7eb;padding:10px 8px;text-align:left;}
        th{background:#f9fafb;font-size:11px;text-transform:uppercase;color:#4b5563;}
        .total-row td{font-weight:800;font-size:15px;border-top:2px solid #111;border-bottom:none;}
        @media print{body{padding:12px;}}
      </style></head><body>
      <div class="hdr">
        <div><div class="brand">AXION AUTOWORKS</div><div style="font-size:12px;color:#555;">Workshop Procurement & Inventory</div></div>
        <div style="text-align:right"><span class="badge">${escapeHtml(docType)}</span><div style="margin-top:6px;font-weight:700;">${escapeHtml(docNo)}</div></div>
      </div>
      <div class="meta">
        <div><strong>Supplier:</strong><br/>${escapeHtml(supplierName)}<br/>${sup?.gstin ? `GSTIN: ${escapeHtml(sup.gstin)}<br/>` : ""}${sup?.phone ? `Phone: ${escapeHtml(sup.phone)}` : ""}</div>
        <div style="text-align:right"><strong>Date:</strong> ${escapeHtml(dateStr)}<br/>${notes ? `<strong>Notes:</strong> ${escapeHtml(notes)}` : ""}</div>
      </div>
      <table>
        <thead><tr><th>#</th><th>Part / SKU</th><th style="text-align:right">Qty</th><th style="text-align:right">Unit Cost</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${rowsHtml}${extraHtml}<tr class="total-row"><td colspan="4" style="text-align:right">Grand Total</td><td style="text-align:right">${escapeHtml(currency)}${escapeHtml(grandTotal)}</td></tr></tbody>
      </table>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    win.document.close();
  };

  const shareOnWhatsApp = (supplierId: number, text: string) => {
    const sup = suppliers.find((s) => Number(s.id) === Number(supplierId));
    const digits = String(sup?.phone || "").replace(/\D/g, "");
    const phoneParam = digits.length === 10 ? `91${digits}` : digits;
    const url = phoneParam
      ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const q = searchQuery.trim().toLowerCase();
  const lowStockParts = inventory.filter((p) => Number(p.stock_qty) <= Number(p.min_stock));
  const totalPayable = suppliers.reduce((acc, s) => acc + Number(s.balance_due || 0), 0);
  const totalPurchased = bills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
  const openPOs = orders.filter((o) => o.status !== "RECEIVED").length;

  const filteredBills = useMemo(
    () =>
      bills.filter((b) => {
        if (supplierFilter !== "ALL" && String(b.supplier_id) !== supplierFilter) return false;
        if (statusFilter !== "ALL" && b.payment_status !== statusFilter) return false;
        if (!q) return true;
        return (
          b.bill_number.toLowerCase().includes(q) ||
          b.supplier_name.toLowerCase().includes(q) ||
          b.part_name.toLowerCase().includes(q) ||
          b.supplier_invoice_no.toLowerCase().includes(q)
        );
      }),
    [bills, supplierFilter, statusFilter, q]
  );

  const filteredOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (supplierFilter !== "ALL" && String(o.supplier_id) !== supplierFilter) return false;
        if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
        if (!q) return true;
        return (
          o.po_number.toLowerCase().includes(q) ||
          o.supplier_name.toLowerCase().includes(q) ||
          o.part_name.toLowerCase().includes(q)
        );
      }),
    [orders, supplierFilter, statusFilter, q]
  );

  const filteredReturns = useMemo(
    () =>
      returns.filter((r) => {
        if (supplierFilter !== "ALL" && String(r.supplier_id) !== supplierFilter) return false;
        if (!q) return true;
        return (
          r.debit_note_no.toLowerCase().includes(q) ||
          r.supplier_name.toLowerCase().includes(q) ||
          r.part_name.toLowerCase().includes(q)
        );
      }),
    [returns, supplierFilter, q]
  );

  const filteredInventory = useMemo(
    () =>
      inventory.filter((p) => {
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      }),
    [inventory, q]
  );

  const filteredMovements = useMemo(
    () =>
      movements.filter((m) => {
        if (ledgerPartId && Number(m.inventory_id) !== Number(ledgerPartId)) return false;
        if (!q) return true;
        return (
          m.part_name.toLowerCase().includes(q) ||
          m.part_sku.toLowerCase().includes(q) ||
          m.ref_no.toLowerCase().includes(q) ||
          m.type.toLowerCase().includes(q)
        );
      }),
    [movements, ledgerPartId, q]
  );

  const renderLineBuilder = (
    lines: DraftLine[],
    setter: React.Dispatch<React.SetStateAction<DraftLine[]>>,
    defaultQty = 5
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-neutral-400">Line Items ({lines.length})</span>
        <button
          type="button"
          onClick={() => addDraftLine(setter, defaultQty)}
          className="text-xs font-semibold text-[#F8FAFC] hover:opacity-80 flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Add Part Line
        </button>
      </div>
      {lines.map((line, idx) => (
        <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-black/40 border border-neutral-800 rounded-lg p-2">
          <select
            value={line.inventory_id}
            onChange={(e) => updateDraftLine(setter, idx, { inventory_id: e.target.value })}
            className="col-span-6 bg-black border border-neutral-800 rounded-md px-2.5 py-1.5 text-xs text-white"
          >
            {inventory.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) • {p.stock_qty} left
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            value={line.qty}
            onChange={(e) => updateDraftLine(setter, idx, { qty: Math.max(1, Number(e.target.value)) })}
            placeholder="Qty"
            className="col-span-2 bg-black border border-neutral-800 rounded-md px-2 py-1.5 text-xs text-white"
          />
          <input
            type="number"
            min={0}
            value={line.unit_cost}
            onChange={(e) => updateDraftLine(setter, idx, { unit_cost: e.target.value })}
            placeholder="Cost"
            className="col-span-3 bg-black border border-neutral-800 rounded-md px-2 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            disabled={lines.length <= 1}
            onClick={() => removeDraftLine(setter, idx)}
            title="Remove line"
            className="col-span-1 flex items-center justify-center text-neutral-500 hover:text-red-400 disabled:opacity-30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  const billSubtotal = calcDraftSubtotal(billLines);
  const billGrandTotal = billSubtotal + (billSubtotal * Number(billGst || 0)) / 100;
  const poSubtotal = calcDraftSubtotal(poLines);
  const retTotal = calcDraftSubtotal(retLines);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Package className="w-5 h-5 text-[#F8FAFC]" />
            Stock &amp; Purchase Management
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Multi-item POs, partial receiving, Purchase Bills (GRN), Debit Notes, Supplier Ledger &amp; Stock Audit Log.
          </p>
        </div>
        <button
          onClick={fetchOverview}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-medium text-neutral-200 transition"
        >
          {loading ? "Refreshing..." : "Refresh Stock"}
        </button>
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
          onClick={() => setSubTab("stock")}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            subTab === "stock" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Low Stock Parts</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">View &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{lowStockParts.length}</div>
          <div className="text-[11px] text-neutral-500 mt-1">{inventory.length} total SKUs tracked</div>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("orders")}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            subTab === "orders" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Open Purchase Orders</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">View &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-white mt-1">{openPOs}</div>
          <div className="text-[11px] text-neutral-500 mt-1">{orders.length} total POs issued</div>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab("bills");
            setStatusFilter("ALL");
          }}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            subTab === "bills" && statusFilter === "ALL" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Total Purchased (Bills)</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">View &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">
            {currency}
            {totalPurchased.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">{bills.length} purchase bills</div>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab("bills");
            setStatusFilter("UNPAID");
          }}
          className={`group cursor-pointer text-left bg-neutral-900/70 border rounded-xl p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-400 active:scale-[0.99] ${
            subTab === "bills" && statusFilter === "UNPAID" ? "border-[#0F172A] ring-[#0F172A] ring-[#0F172A]" : "border-neutral-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-neutral-400">
            <span>Supplier Payable Due</span>
            <span className="text-[10px] font-semibold opacity-70 group-hover:opacity-100">Unpaid &rarr;</span>
          </div>
          <div className="text-2xl font-bold text-red-400 mt-1">
            {currency}
            {totalPayable.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">{returns.length} debit notes issued</div>
        </button>
      </div>

      {/* Low Stock Banner with Quick Reorder */}
      {lowStockParts.length > 0 && (
        <div className="bg-amber-950/30 border border-amber-800/50 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Low Stock Alert:</strong> {lowStockParts.map((p) => `${p.name} (${p.stock_qty})`).join(", ")}
            </span>
          </div>
          <button
            onClick={() => handleQuickReorder(lowStockParts[0])}
            className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold"
          >
            Quick Reorder {lowStockParts[0].sku}
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-neutral-800 pb-3">
        {[
          { id: "bills", label: `Purchase Bills (${bills.length})`, icon: Receipt },
          { id: "orders", label: `Purchase Orders (${orders.length})`, icon: ClipboardList },
          { id: "returns", label: `Return to Supplier (${returns.length})`, icon: RotateCcw },
          { id: "stock", label: `Stock Levels (${inventory.length})`, icon: Package },
          { id: "ledger", label: `Stock Ledger (${movements.length})`, icon: History },
          { id: "suppliers", label: `Suppliers (${suppliers.length})`, icon: Truck },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                setSubTab(t.id as SubTab);
                setStatusFilter("ALL");
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                active
                  ? "bg-[#0F172A] text-white shadow-sm"
                  : "bg-neutral-900 text-neutral-300 border border-neutral-800 hover:border-neutral-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search part, SKU, bill #, PO #, supplier..."
            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500"
          />
        </div>
        {(subTab === "bills" || subTab === "orders" || subTab === "returns") && (
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
          >
            <option value="ALL">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {subTab === "bills" && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
          >
            <option value="ALL">All Payment Status</option>
            <option value="UNPAID">Unpaid Only</option>
            <option value="PAID">Paid Only</option>
          </select>
        )}
        {subTab === "orders" && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
          >
            <option value="ALL">All PO Status</option>
            <option value="ORDERED">Ordered</option>
            <option value="PARTIAL">Partial</option>
            <option value="RECEIVED">Received</option>
          </select>
        )}
        {subTab === "ledger" && ledgerPartId && (
          <button
            onClick={() => setLedgerPartId(null)}
            className="px-2.5 py-1.5 rounded-lg bg-red-950/60 border border-red-800/50 text-xs text-red-200 flex items-center gap-1"
          >
            Filtered by Part #{ledgerPartId} <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* 1. PURCHASE BILLS (GRN) */}
      {subTab === "bills" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBillForm((v) => !v)}
                className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1.5 transition"
              >
                {showBillForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showBillForm ? "Close Bill Form" : "Record Purchase Bill"}
              </button>
              <button
                type="button"
                onClick={() => setShowBillHistory((v) => !v)}
                className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 transition"
              >
                {showBillHistory ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showBillHistory ? "Hide Bills History" : `Show Bills History (${filteredBills.length})`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {showBillForm && (
              <form onSubmit={handleCreateBill} className="lg:col-span-5 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#F8FAFC]" /> Record Purchase Bill (Adds Stock)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBillForm(false)}
                    className="p-1 rounded-lg border border-neutral-800 text-neutral-400 hover:text-white"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-neutral-400">Supplier</label>
                <select
                  value={billSupplierId}
                  onChange={(e) => setBillSupplierId(e.target.value)}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-neutral-400">Supplier Invoice #</label>
                <input
                  value={billInvNo}
                  onChange={(e) => setBillInvNo(e.target.value)}
                  placeholder="e.g. INV-8821"
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            {renderLineBuilder(billLines, setBillLines, 5)}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-neutral-400">GST %</label>
                <input
                  type="number"
                  min={0}
                  value={billGst}
                  onChange={(e) => setBillGst(Math.max(0, Number(e.target.value)))}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-400">Payment Status</label>
                <select
                  value={billPayStatus}
                  onChange={(e) => setBillPayStatus(e.target.value as "UNPAID" | "PAID")}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                >
                  <option value="UNPAID">Credit (Unpaid)</option>
                  <option value="PAID">Paid Now</option>
                </select>
              </div>
            </div>
            <div className="text-xs text-neutral-300 bg-black/60 border border-neutral-800 rounded-lg p-2.5 flex justify-between">
              <span>Est. Total (incl. {billGst}% GST):</span>
              <span className="font-bold text-white">
                {currency}
                {billGrandTotal.toFixed(2)}
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white transition disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Purchase Bill & Add Stock"}
            </button>
          </form>
            )}

          {showBillHistory && (
          <div className={`${showBillForm ? "lg:col-span-7" : "lg:col-span-12"} bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-white">Recent Purchase Bills (GRN)</div>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `axion-purchase-bills-${new Date().toISOString().slice(0, 10)}.csv`,
                    ["Bill #", "Supplier Invoice #", "PO #", "Supplier", "Items", "Qty", "GST %", "GST Amount", "Total", "Date", "Status", "Method"],
                    filteredBills.map((b) => [
                      b.bill_number,
                      b.supplier_invoice_no,
                      b.po_number || "",
                      b.supplier_name,
                      b.part_name,
                      b.qty,
                      b.gst_percent,
                      b.gst_amount,
                      b.total_amount,
                      b.bill_date,
                      b.payment_status,
                      b.payment_method,
                    ])
                  )
                }
                className="px-2.5 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 text-[11px] font-semibold text-neutral-200 flex items-center gap-1"
              >
                <Download className="w-3 h-3" /> Export CSV
              </button>
            </div>
            {filteredBills.length === 0 ? (
              <div className="text-xs text-neutral-500 py-8 text-center">No matching purchase bills.</div>
            ) : (
              <div className="space-y-2.5">
                {(showAllBills ? filteredBills : filteredBills.slice(0, 5)).map((b) => {
                  const lines = getLines(b);
                  return (
                    <div key={b.id} className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
                          {b.bill_number}
                          <span className="text-[11px] font-normal text-neutral-400">Inv: {b.supplier_invoice_no}</span>
                          {b.po_number && <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300">{b.po_number}</span>}
                        </div>
                        <div className="text-xs text-neutral-300 mt-1">
                          {b.part_name} • <span className="text-emerald-400">+{b.qty} units</span> from {b.supplier_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {b.bill_date} • GST {currency}{b.gst_amount} ({b.gst_percent}%)
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="flex items-center gap-2">
                          <div className="text-right mr-1">
                            <div className="text-sm font-bold text-white">
                              {currency}
                              {Number(b.total_amount).toLocaleString("en-IN")}
                            </div>
                            <div className="text-[10px] text-neutral-400">{b.payment_method}</div>
                          </div>
                          <button
                            onClick={() =>
                              openPrintDocument(
                                "PURCHASE BILL (GRN)",
                                b.bill_number,
                                b.supplier_name,
                                b.bill_date,
                                lines,
                                [{ label: `GST (${b.gst_percent}%)`, value: `${currency}${b.gst_amount}` }],
                                b.total_amount,
                                `Inv: ${b.supplier_invoice_no}`
                              )
                            }
                            title="Print / Save PDF"
                            className="p-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              shareOnWhatsApp(
                                b.supplier_id,
                                `Axion Autoworks - Purchase Bill ${b.bill_number} (Inv: ${b.supplier_invoice_no})\nSupplier: ${b.supplier_name}\nItems: ${b.part_name} (${b.qty} units)\nTotal: ${currency}${b.total_amount}\nStatus: ${b.payment_status}`
                              )
                            }
                            title="Share on WhatsApp"
                            className="p-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300"
                          >
                            <WhatsAppIcon className="w-4 h-4" />
                          </button>
                        </div>
                        {b.payment_status === "PAID" ? (
                          <span className="px-2.5 py-1 rounded-md bg-emerald-950/70 border border-emerald-700/60 text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                            <Check className="w-3 h-3" /> PAID
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <select
                              value={billPayMethodByBill[b.id] || "UPI"}
                              onChange={(e) =>
                                setBillPayMethodByBill((prev) => ({ ...prev, [b.id]: e.target.value }))
                              }
                              aria-label="Payment method"
                              className="bg-neutral-900 border border-neutral-700 rounded-md px-1.5 py-1 text-[11px] text-neutral-200"
                            >
                              <option value="UPI">UPI</option>
                              <option value="CASH">Cash</option>
                              <option value="BANK_TRANSFER">Bank</option>
                            </select>
                            <button
                              onClick={() => handlePayBill(b.id)}
                              disabled={saving}
                              className="px-2.5 py-1 rounded-md bg-amber-950/70 hover:bg-amber-900/70 border border-amber-700/60 text-[11px] font-semibold text-amber-200"
                            >
                              Mark Paid
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredBills.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllBills((v) => !v)}
                    className="w-full py-2 rounded-lg border border-neutral-800 bg-black/40 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 transition"
                  >
                    {showAllBills ? "Show Latest 5 Bills" : `Show All Bills (${filteredBills.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
          )}
          </div>
        </div>
      )}

      {/* 2. PURCHASE ORDERS (PO) */}
      {subTab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPoForm((v) => !v)}
              className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              {showPoForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showPoForm ? "Close PO Form" : "Issue Purchase Order"}
            </button>
            <button
              type="button"
              onClick={() => setShowPoHistory((v) => !v)}
              className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 transition"
            >
              {showPoHistory ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPoHistory ? "Hide POs" : `Show POs (${filteredOrders.length})`}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {showPoForm && (
              <form onSubmit={handleCreatePO} className="lg:col-span-5 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-[#F8FAFC]" /> Issue New Purchase Order (PO)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPoForm(false)}
                    className="p-1 rounded-lg border border-neutral-800 text-neutral-400 hover:text-white"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
            <div>
              <label className="text-xs text-neutral-400">Supplier</label>
              <select
                value={poSupplierId}
                onChange={(e) => setPoSupplierId(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {renderLineBuilder(poLines, setPoLines, 5)}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-neutral-400">Expected Delivery Date</label>
                <input
                  type="date"
                  value={poExpectedDate}
                  onChange={(e) => setPoExpectedDate(e.target.value)}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-400">Order Notes</label>
                <input
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Urgent bay restock..."
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div className="text-xs text-neutral-300 bg-black/60 border border-neutral-800 rounded-lg p-2.5 flex justify-between">
              <span>PO Subtotal ({poLines.reduce((a, l) => a + l.qty, 0)} units):</span>
              <span className="font-bold text-white">
                {currency}
                {poSubtotal.toFixed(2)}
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white transition disabled:opacity-50"
            >
              {saving ? "Issuing..." : "Issue Purchase Order"}
            </button>
          </form>
            )}

          {showPoHistory && (
          <div className={`${showPoForm ? "lg:col-span-7" : "lg:col-span-12"} bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3`}>
            <div className="text-sm font-semibold text-white">Purchase Orders</div>
            {filteredOrders.length === 0 ? (
              <div className="text-xs text-neutral-500 py-8 text-center">No matching purchase orders.</div>
            ) : (
              <div className="space-y-2.5">
                {(showAllPos ? filteredOrders : filteredOrders.slice(0, 5)).map((po) => {
                  const lines = getLines(po);
                  return (
                    <div key={po.id} className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">{po.po_number}</div>
                        <div className="text-xs text-neutral-300 mt-0.5">
                          {po.part_name} • {po.qty} units → {po.supplier_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          Expected: {po.expected_date} • Est. {currency}
                          {Number(po.total_amount).toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              openPrintDocument(
                                "PURCHASE ORDER",
                                po.po_number,
                                po.supplier_name,
                                po.expected_date,
                                lines,
                                [],
                                po.total_amount,
                                po.notes
                              )
                            }
                            title="Print / Save PDF"
                            className="p-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              shareOnWhatsApp(
                                po.supplier_id,
                                `Axion Autoworks - Purchase Order ${po.po_number}\nPlease supply:\n${lines.map((l) => `- ${l.part_name} (${l.part_sku}): ${l.qty} units @ ${currency}${l.unit_cost}`).join("\n")}\nTotal Est: ${currency}${po.total_amount}\nExpected By: ${po.expected_date}`
                              )
                            }
                            title="Send PO on WhatsApp"
                            className="p-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300"
                          >
                            <WhatsAppIcon className="w-4 h-4" />
                          </button>
                        </div>
                        {po.status === "RECEIVED" ? (
                          <span className="px-2.5 py-1 rounded-md bg-emerald-950/70 border border-emerald-700/60 text-[11px] font-semibold text-emerald-300">
                            RECEIVED
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => openReceiveModal(po)}
                              disabled={saving}
                              className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white"
                            >
                              {po.status === "PARTIAL" ? "PARTIAL • Receive Rest" : "Receive → Create Bill"}
                            </button>
                            {po.status === "ORDERED" && (
                              <button
                                onClick={() => handleCancelPO(po)}
                                disabled={saving}
                                title="Cancel Open PO"
                                className="p-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/50 text-rose-300"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredOrders.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllPos((v) => !v)}
                    className="w-full py-2 rounded-lg border border-neutral-800 bg-black/40 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 transition"
                  >
                    {showAllPos ? "Show Latest 5 POs" : `Show All POs (${filteredOrders.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
          )}
          </div>
        </div>
      )}

      {/* 3. RETURN TO SUPPLIER */}
      {subTab === "returns" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRetForm((v) => !v)}
              className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              {showRetForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showRetForm ? "Close Return Form" : "Return to Supplier"}
            </button>
            <button
              type="button"
              onClick={() => setShowRetHistory((v) => !v)}
              className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 transition"
            >
              {showRetHistory ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showRetHistory ? "Hide Debit Notes" : `Show Debit Notes (${filteredReturns.length})`}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {showRetForm && (
              <form onSubmit={handleCreateReturn} className="lg:col-span-5 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-[#F8FAFC]" /> Return to Supplier (Deducts Stock)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRetForm(false)}
                    className="p-1 rounded-lg border border-neutral-800 text-neutral-400 hover:text-white"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
            <div>
              <label className="text-xs text-neutral-400">Supplier</label>
              <select
                value={retSupplierId}
                onChange={(e) => setRetSupplierId(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {renderLineBuilder(retLines, setRetLines, 1)}

            <div>
              <label className="text-xs text-neutral-400">Return Reason</label>
              <input
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
            </div>
            <div className="text-xs text-neutral-300 bg-black/60 border border-neutral-800 rounded-lg p-2.5 flex justify-between">
              <span>Debit Note Credit:</span>
              <span className="font-bold text-white">
                {currency}
                {retTotal.toFixed(2)}
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white transition disabled:opacity-50"
            >
              {saving ? "Processing..." : "Issue Debit Note & Deduct Stock"}
            </button>
          </form>
            )}

          {showRetHistory && (
          <div className={`${showRetForm ? "lg:col-span-7" : "lg:col-span-12"} bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3`}>
            <div className="text-sm font-semibold text-white">Debit Notes (Supplier Returns)</div>
            {filteredReturns.length === 0 ? (
              <div className="text-xs text-neutral-500 py-8 text-center">No matching supplier returns.</div>
            ) : (
              <div className="space-y-2.5">
                {(showAllRets ? filteredReturns : filteredReturns.slice(0, 5)).map((r) => {
                  const lines = getLines(r);
                  return (
                    <div key={r.id} className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <ArrowUpRight className="w-3.5 h-3.5 text-red-400" />
                          {r.debit_note_no}
                        </div>
                        <div className="text-xs text-neutral-300 mt-0.5">
                          {r.part_name} • <span className="text-red-400">-{r.qty} units</span> → {r.supplier_name}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {r.return_date} • Reason: {r.reason}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="flex items-center gap-2">
                          <div className="text-right mr-1">
                            <div className="text-sm font-bold text-emerald-400">
                              Credit {currency}
                              {Number(r.credit_amount).toLocaleString("en-IN")}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              openPrintDocument(
                                "DEBIT NOTE (RETURN)",
                                r.debit_note_no,
                                r.supplier_name,
                                r.return_date,
                                lines,
                                [],
                                r.credit_amount,
                                `Reason: ${r.reason}`
                              )
                            }
                            title="Print / Save PDF"
                            className="p-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              shareOnWhatsApp(
                                r.supplier_id,
                                `Axion Autoworks - Debit Note ${r.debit_note_no}\nReturning to ${r.supplier_name}:\n${lines.map((l) => `- ${l.part_name}: ${l.qty} units`).join("\n")}\nCredit Amount: ${currency}${r.credit_amount}\nReason: ${r.reason}`
                              )
                            }
                            title="Send Debit Note on WhatsApp"
                            className="p-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300"
                          >
                            <WhatsAppIcon className="w-4 h-4" />
                          </button>
                        </div>
                        <span className="rounded bg-emerald-950/70 border border-emerald-700/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          DEBIT NOTE ISSUED
                        </span>
                      </div>
                    </div>
                  );
                })}
                {filteredReturns.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRets((v) => !v)}
                    className="w-full py-2 rounded-lg border border-neutral-800 bg-black/40 hover:bg-neutral-800 text-xs font-semibold text-neutral-300 transition"
                  >
                    {showAllRets ? "Show Latest 5 Debit Notes" : `Show All Debit Notes (${filteredReturns.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
          )}
          </div>
        </div>
      )}

      {/* 4. STOCK LEVELS */}
      {subTab === "stock" && (
        <div className="bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-white">Garage Parts Stock Levels</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `axion-stock-levels-${new Date().toISOString().slice(0, 10)}.csv`,
                    ["SKU", "Part Name", "Stock Qty", "Min Stock", "Selling Price", "Last Purchase Cost"],
                    filteredInventory.map((p) => [
                      p.sku,
                      p.name,
                      p.stock_qty,
                      p.min_stock,
                      p.unit_price,
                      p.last_purchase_cost || "",
                    ])
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                onClick={() => setShowNewPart((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> {showNewPart ? "Close Form" : "Add New Part"}
              </button>
            </div>
          </div>

          {showNewPart && (
            <form onSubmit={handleCreatePart} className="grid grid-cols-1 sm:grid-cols-6 gap-2 bg-black/50 border border-neutral-800 rounded-lg p-3">
              <input
                required
                value={newPartName}
                onChange={(e) => setNewPartName(e.target.value)}
                placeholder="Part Name *"
                className="sm:col-span-2 bg-black border border-neutral-800 rounded-md px-2.5 py-2 text-xs text-white"
              />
              <input
                value={newPartSku}
                onChange={(e) => setNewPartSku(e.target.value)}
                placeholder="SKU (e.g. OIL-10W40)"
                className="bg-black border border-neutral-800 rounded-md px-2.5 py-2 text-xs text-white"
              />
              <input
                type="number"
                min={0}
                value={newPartQty}
                onChange={(e) => setNewPartQty(Number(e.target.value))}
                placeholder="Opening Qty"
                className="bg-black border border-neutral-800 rounded-md px-2.5 py-2 text-xs text-white"
              />
              <input
                type="number"
                min={1}
                value={newPartMin}
                onChange={(e) => setNewPartMin(Number(e.target.value))}
                placeholder="Min Alert"
                className="bg-black border border-neutral-800 rounded-md px-2.5 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={newPartPrice}
                  onChange={(e) => setNewPartPrice(e.target.value)}
                  placeholder="Unit ₹"
                  className="w-full bg-black border border-neutral-800 rounded-md px-2.5 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredInventory.map((part) => {
              const isLow = Number(part.stock_qty) <= Number(part.min_stock);
              return (
                <div
                  key={part.id}
                  className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isLow ? "bg-amber-950/20 border-amber-700/50" : "bg-black/50 border-neutral-800"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{part.name}</div>
                    <div className="text-[11px] text-neutral-400">
                      SKU: {part.sku} • Selling: {currency}
                      {part.unit_price}
                      {part.last_purchase_cost ? ` • Last Cost: ${currency}${part.last_purchase_cost}` : ""} • Min: {part.min_stock}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isLow && (
                      <button
                        onClick={() => handleQuickReorder(part)}
                        className="px-2 py-1 rounded bg-amber-600/20 hover:bg-amber-600/30 border border-amber-600/40 text-[11px] font-semibold text-amber-200"
                      >
                        Reorder
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setLedgerPartId(part.id);
                        setSubTab("ledger");
                      }}
                      title="View Stock History"
                      className="p-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleAdjustStock(part.id, Number(part.stock_qty) - 1)}
                      className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold"
                    >
                      -
                    </button>
                    <span className={`px-2 text-xs font-bold ${isLow ? "text-amber-300" : "text-white"}`}>
                      {part.stock_qty} units
                    </span>
                    <button
                      onClick={() => handleAdjustStock(part.id, Number(part.stock_qty) + 1)}
                      className="w-7 h-7 rounded bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. STOCK LEDGER (AUDIT LOG) */}
      {subTab === "ledger" && (
        <div className="bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3">
          <div className="text-sm font-semibold text-white">Stock Movement Audit Log</div>
          {filteredMovements.length === 0 ? (
            <div className="text-xs text-neutral-500 py-8 text-center">
              No stock movements recorded yet. Stock changes from bills, POs, returns, job cards, and adjustments appear here.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredMovements.map((m) => (
                <div key={m.id} className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-white">
                      {m.part_name} <span className="text-neutral-500 font-normal">({m.part_sku})</span>
                    </div>
                    <div className="text-[11px] text-neutral-400 mt-0.5">
                      <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 mr-1.5">{m.type}</span>
                      {m.ref_no} • {m.note} • by {m.actor}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-bold ${m.delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {m.delta >= 0 ? `+${m.delta}` : m.delta} units
                    </div>
                    <div className="text-[11px] text-neutral-500">Bal: {m.balance_after}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. SUPPLIERS & LEDGER */}
      {subTab === "suppliers" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSupplierForm((v) => !v)}
              className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              {showSupplierForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showSupplierForm ? "Close Supplier Form" : "Add Spare Parts Supplier"}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {showSupplierForm && (
            <form onSubmit={handleAddSupplier} className="lg:col-span-5 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3 h-fit">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-white">Add Spare Parts Supplier</div>
                <button
                  type="button"
                  onClick={() => setShowSupplierForm(false)}
                  className="p-1 rounded-lg border border-neutral-800 text-neutral-400 hover:text-white"
                  title="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            <input
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              placeholder="Supplier / Distributor Name *"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              placeholder="Phone Number (for WhatsApp PO)"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={supGstin}
              onChange={(e) => setSupGstin(e.target.value)}
              placeholder="GSTIN (optional)"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={supAddress}
              onChange={(e) => setSupAddress(e.target.value)}
              placeholder="Address / Hub"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white transition"
            >
              Add Supplier
            </button>
          </form>
            )}

          <div className={`${showSupplierForm ? "lg:col-span-7" : "lg:col-span-12"} bg-neutral-900/70 border border-neutral-800 rounded-xl p-4 space-y-3`}>
            <div className="text-sm font-semibold text-white">Registered Suppliers</div>
            <div className="space-y-2.5">
              {suppliers.map((s) => (
                <div key={s.id} className="bg-black/50 border border-neutral-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-white">{s.name}</div>
                    <div className="text-[11px] text-neutral-400">
                      {s.phone || "No phone"} {s.gstin ? `• GSTIN: ${s.gstin}` : ""}
                    </div>
                    <div className="text-[11px] text-neutral-500">{s.address}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right mr-1">
                      <div className="text-[11px] text-neutral-400">Balance Due</div>
                      <div className="text-sm font-bold text-amber-400">
                        {currency}
                        {Number(s.balance_due || 0).toLocaleString("en-IN")}
                      </div>
                    </div>
                    <button
                      onClick={() => setEditingSupplier({ ...s })}
                      title="Edit Supplier"
                      className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setLedgerSupplier(s);
                        setPayAmount(Number(s.balance_due || 0) > 0 ? String(s.balance_due) : "");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-white flex items-center gap-1"
                    >
                      <Wallet className="w-3.5 h-3.5 text-[#CBD5E1]" /> Ledger / Pay
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* EDIT SUPPLIER MODAL */}
      {editingSupplier && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateSupplier}
            className="w-full max-w-md bg-neutral-950 border border-neutral-800 rounded-2xl p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Edit Supplier</h3>
              <button type="button" onClick={() => setEditingSupplier(null)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              value={editingSupplier.name}
              onChange={(e) => setEditingSupplier({ ...editingSupplier, name: e.target.value })}
              placeholder="Supplier Name *"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={editingSupplier.phone}
              onChange={(e) => setEditingSupplier({ ...editingSupplier, phone: e.target.value })}
              placeholder="Phone Number"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={editingSupplier.gstin}
              onChange={(e) => setEditingSupplier({ ...editingSupplier, gstin: e.target.value })}
              placeholder="GSTIN"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              value={editingSupplier.address}
              onChange={(e) => setEditingSupplier({ ...editingSupplier, address: e.target.value })}
              placeholder="Address"
              className="w-full bg-black border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingSupplier(null)} className="px-4 py-2 rounded-lg bg-neutral-900 text-xs text-neutral-300">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-xs font-semibold text-white">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PARTIAL RECEIVE PO MODAL */}
      {receivingPo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReceive}
            className="w-full max-w-lg bg-neutral-950 border border-neutral-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Receive PO: {receivingPo.po_number}</h3>
                <p className="text-xs text-neutral-400">
                  {receivingPo.supplier_name} • Enter received qty per item (supports partial delivery)
                </p>
              </div>
              <button type="button" onClick={() => setReceivingPo(null)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {getLines(receivingPo).map((line) => {
                const remaining = Math.max(0, Number(line.qty || 0) - Number(line.received_qty || 0));
                return (
                  <div key={line.inventory_id} className="bg-neutral-900 border border-neutral-800 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-white">{line.part_name}</div>
                      <div className="text-[11px] text-neutral-400">
                        Ordered: {line.qty} • Already Received: {line.received_qty || 0} • Remaining: {remaining}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={remaining}
                      value={receiveQtys[line.inventory_id] ?? remaining}
                      onChange={(e) =>
                        setReceiveQtys((prev) => ({
                          ...prev,
                          [line.inventory_id]: Math.max(0, Math.min(remaining, Number(e.target.value))),
                        }))
                      }
                      className="w-20 bg-black border border-neutral-700 rounded-md px-2 py-1.5 text-xs text-white text-right"
                    />
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-neutral-400">Supplier Invoice #</label>
                <input
                  value={receiveInvNo}
                  onChange={(e) => setReceiveInvNo(e.target.value)}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-xs text-neutral-400">GST %</label>
                <input
                  type="number"
                  min={0}
                  value={receiveGst}
                  onChange={(e) => setReceiveGst(Math.max(0, Number(e.target.value)))}
                  className="w-full mt-1 bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="px-4 py-2 rounded-lg bg-neutral-900 text-xs text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                {saving ? "Receiving..." : "Confirm Receive & Generate Bill"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUPPLIER LEDGER & LUMP-SUM PAYMENT MODAL */}
      {ledgerSupplier && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-neutral-950 border border-neutral-800 rounded-2xl p-5 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{ledgerSupplier.name} — Ledger</h3>
                <p className="text-xs text-neutral-400">
                  Balance Due:{" "}
                  <span className="text-amber-400 font-bold">
                    {currency}
                    {Number(ledgerSupplier.balance_due || 0).toLocaleString("en-IN")}
                  </span>
                </p>
              </div>
              <button onClick={() => setLedgerSupplier(null)} className="text-neutral-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSupplierLumpPayment} className="grid grid-cols-1 sm:grid-cols-5 gap-2 bg-neutral-900/80 border border-neutral-800 rounded-xl p-3">
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Pay Amount"
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank / NEFT</option>
                <option value="CASH">Cash</option>
              </select>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UTR / Ref #"
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Notes"
                className="bg-black border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Record Payment
              </button>
            </form>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-neutral-300">Statement History</div>
              {bills.filter((b) => Number(b.supplier_id) === Number(ledgerSupplier.id)).map((b) => (
                <div key={`b-${b.id}`} className="bg-black/50 border border-neutral-800 rounded-lg p-2.5 flex justify-between">
                  <span>
                    <strong>BILL</strong> {b.bill_number} ({b.bill_date}) • {b.payment_status}
                  </span>
                  <span className="text-amber-300 font-semibold">+{currency}{b.total_amount}</span>
                </div>
              ))}
              {returns.filter((r) => Number(r.supplier_id) === Number(ledgerSupplier.id)).map((r) => (
                <div key={`r-${r.id}`} className="bg-black/50 border border-neutral-800 rounded-lg p-2.5 flex justify-between">
                  <span>
                    <strong>DEBIT NOTE</strong> {r.debit_note_no} ({r.return_date}) • {r.reason}
                  </span>
                  <span className="text-emerald-400 font-semibold">-{currency}{r.credit_amount}</span>
                </div>
              ))}
              {payments.filter((p) => Number(p.supplier_id) === Number(ledgerSupplier.id)).map((p) => (
                <div key={`p-${p.id}`} className="bg-emerald-950/30 border border-emerald-800/40 rounded-lg p-2.5 flex justify-between">
                  <span>
                    <strong>PAYMENT</strong> {p.payment_no} ({p.payment_date}) • {p.payment_method} {p.reference_no ? `• ${p.reference_no}` : ""}
                  </span>
                  <span className="text-emerald-300 font-semibold">-{currency}{p.amount}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
