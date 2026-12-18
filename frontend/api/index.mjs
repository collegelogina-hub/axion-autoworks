import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCorporateInvoicePdf } from "./invoice_pdf.mjs";
import { generateQrMatrix } from "./qr.mjs";

const require = createRequire(import.meta.url);
const { setVapidDetails: setWebPushVapid, sendNotification: sendWebPush } = require("web-push");

function qrMatrixToSvgDataUrl(text) {
  const grid = generateQrMatrix(text);
  const size = grid.length;
  const pad = 2;
  const total = size + pad * 2;
  let paths = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c]) {
        paths += `<rect x="${c + pad}" y="${r + pad}" width="1" height="1"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#111318">${paths}</g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = path.join(__dirname, "seed_data.json");
const STATE_PATH = path.join(os.tmpdir(), "axion_autoworks_state_v3.json");
const SECRET = process.env.JWT_SECRET || "axion-autoworks-vercel-runtime-2026";
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const REDIS_KEY = "axion_autoworks_state_v3";
const OWNER_PASS = String(process.env.OWNER_PASSWORD || "").trim().replace(/^["']|["']$/g, "") || "AxionOwner2026!";
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "";
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
const WHATSAPP_CLOUD_TOKEN = process.env.WHATSAPP_CLOUD_TOKEN || "";
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY ||
  "BKrsZmmIxEpKOtwXyP0dSE0TrRIZVAb4BLeeJQ1EbEbpeecehuDMxXAowyGE9UFE1J6rnQjJmxrGkQUHMMc2MqI";
const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY || "R8R14SLuO4cJL1n5fxUek4lTEZaEV9Ayp8neD_py0O0";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:owner@axionautoworks.local";
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    setWebPushVapid(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch {}
}

async function dispatchPushList(state, matched, { title, body, url, tag }) {
  if (!Array.isArray(matched) || matched.length === 0) return { sent: 0 };
  const payload = JSON.stringify({
    title: title || "Axion Autoworks Update",
    body: body || "You have a new update.",
    url: url || "/track",
    tag: tag || "axion-update",
  });
  let sent = 0;
  const expiredEndpoints = new Set();
  await Promise.all(
    matched.map(async (s) => {
      try {
        await sendWebPush(s.subscription, payload);
        sent += 1;
      } catch (err) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          expiredEndpoints.add(s.subscription.endpoint);
        }
      }
    })
  );
  if (expiredEndpoints.size > 0 && Array.isArray(state.push_subscriptions)) {
    state.push_subscriptions = state.push_subscriptions.filter(
      (s) => !expiredEndpoints.has(s?.subscription?.endpoint)
    );
  }
  return { sent };
}

function getCustomerPushSubscriptions(state, booking) {
  const subs = Array.isArray(state.push_subscriptions) ? state.push_subscriptions : [];
  if (subs.length === 0 || !booking) return [];
  const ref = String(booking.booking_reference || "").toUpperCase();
  const phoneDigits = String(booking.guest_phone || "").replace(/\D/g, "").slice(-10);
  const custId = booking.customer ? String(booking.customer) : "";
  return subs.filter((s) => {
    if (!s?.subscription?.endpoint) return false;
    if (["OWNER", "MANAGER", "TECHNICIAN"].includes(s.role)) return false;
    if (s.booking_reference && String(s.booking_reference).toUpperCase() === ref) return true;
    if (custId && s.customer_id && String(s.customer_id) === custId) return true;
    if (phoneDigits.length === 10 && s.phone_last10 && s.phone_last10 === phoneDigits) return true;
    return false;
  });
}

async function sendBookingPushNotification(state, booking, { title, body, url, tag }) {
  const matched = getCustomerPushSubscriptions(state, booking);
  const ref = String(booking?.booking_reference || "").toUpperCase();
  return dispatchPushList(state, matched, {
    title,
    body,
    url: url || `/track?ref=${encodeURIComponent(ref)}`,
    tag: tag || `axion-${ref}`,
  });
}

async function sendStaffPushNotification(state, { title, body, url, tag }) {
  const subs = Array.isArray(state.push_subscriptions) ? state.push_subscriptions : [];
  const matched = subs.filter(
    (s) => s?.subscription?.endpoint && ["OWNER", "MANAGER", "TECHNICIAN"].includes(s.role)
  );
  return dispatchPushList(state, matched, {
    title,
    body,
    url: url || "/owner",
    tag: tag || "axion-staff",
  });
}

async function dispatchWhatsAppCloud(toPhone, text) {
  if (!WHATSAPP_CLOUD_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !toPhone) return { sent: false, reason: "not_configured" };
  try {
    const digits = String(toPhone).replace(/\D/g, "");
    const e164 = digits.length === 10 ? `91${digits}` : digits;
    const resp = await fetch(`https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WHATSAPP_CLOUD_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: e164,
        type: "text",
        text: { body: String(text || "").slice(0, 1024) },
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { sent: resp.ok, id: data?.messages?.[0]?.id || null };
  } catch {
    return { sent: false, reason: "network_error" };
  }
}

function loadSeed() {
  return JSON.parse(fs.readFileSync(SEED_PATH, "utf-8"));
}

function getInitialState() {
  const seed = loadSeed();
  const today = new Date().toISOString().slice(0, 10);
  return {
    settings: seed.settings,
    vehicle_types: seed.vehicle_types,
    categories: seed.categories,
    services: seed.services,
    available_offers: seed.offers?.available_offers || [],
    reviews: seed.reviews || [],
    bays: [
      { id: 1, name: "Express Wash Bay", code: "BAY-01", is_active: true },
      { id: 2, name: "Detailing Studio Bay", code: "BAY-02", is_active: true },
      { id: 3, name: "Mechanical Lift Bay", code: "BAY-03", is_active: true },
    ],
    slot_blocks: [],
    expenses: [],
    support_requests: [],
    users: [
      {
        id: 1,
        username: "vikram.rao",
        email: "owner@axionautoworks.local",
        password: OWNER_PASS,
        first_name: "Vikram",
        last_name: "Rao",
        phone: "+91 80 4123 9900",
        role: "OWNER",
        customer_profile: null,
        staff_profile: {
          id: 1,
          display_name: "Vikram Rao",
          specialty: "Studio Director",
          assigned_bay: null,
          assigned_bay_name: null,
          working_days: [0, 1, 2, 3, 4, 5, 6],
          shift_start: "09:00",
          shift_end: "20:00",
          is_available: true,
          can_manage_bookings: true,
          can_manage_catalog: true,
          can_manage_settings: true,
          email: "owner@axionautoworks.local",
          role: "OWNER",
          is_active: true,
        },
      },
    ],
    vehicles: [
      {
        id: 1,
        customer: 1,
        vehicle_type: 1,
        vehicle_type_name: "Car",
        vehicle_type_slug: "car",
        brand: "Porsche",
        model: "911 Carrera",
        registration_number: "KA01AX9110",
        fuel_type: "Petrol",
        size_category: "Coupe",
        notes: "",
        created_at: new Date().toISOString(),
      },
    ],
    bookings: [
      {
        id: 1,
        booking_reference: "AXN-20261208-1001",
        customer: 1,
        vehicle: 1,
        vehicle_snapshot: {
          brand: "Porsche",
          model: "911 Carrera",
          registration_number: "KA01AX9110",
          vehicle_type: "car",
          vehicle_type_name: "Car",
        },
        guest_name: "Vikram Rao",
        guest_phone: "9876543210",
        guest_email: "owner@axionautoworks.local",
        scheduled_date: today,
        start_time: "10:00:00",
        end_time: "10:45:00",
        total_duration_minutes: 45,
        assigned_bay: 2,
        assigned_bay_name: "Detailing Studio Bay",
        status: "ACCEPTED",
        payment_status: "PAID",
        payment_method: "PAY_AT_GARAGE",
        pickup_drop_preference: "DROP_OFF",
        problem_description: "",
        customer_notes: "",
        internal_notes: "",
        rejection_reason: "",
        subtotal_amount: "799.00",
        discount_amount: "0.00",
        credits_redeemed: "0.00",
        credits_discount_amount: "0.00",
        tax_amount: "143.82",
        total_amount: "942.82",
        items: [
          {
            id: 1,
            service: seed.services?.[1]?.id || 2,
            service_name_snapshot: seed.services?.[1]?.name || "Precision Snow Foam Car Wash",
            pricing_type_snapshot: "FIXED",
            base_price_snapshot: "799.00",
            duration_snapshot: 45,
            addons_snapshot: [],
            line_total: "799.00",
          },
        ],
        activities: [
          {
            id: 1,
            action: "BOOKING_CREATED",
            note: "Booking created.",
            actor_name: "Vikram Rao",
            created_at: new Date().toISOString(),
          },
        ],
        notifications: [],
        created_at: new Date().toISOString(),
      },
    ],
    credits_wallets: {
      "1": {
        available_balance: "250.00",
        reserved_balance: "0.00",
        lifetime_earned: "500.00",
        lifetime_redeemed: "250.00",
        updated_at: new Date().toISOString(),
        transactions: [
          {
            id: 1,
            transaction_type: "EARNED",
            amount: "250.00",
            balance_after: "250.00",
            description: "Welcome Studio Credits Bonus",
            booking_reference: "AXN-20261208-1001",
            invoice_number: null,
            expires_at: null,
            created_at: new Date().toISOString(),
          },
        ],
      },
    },
    loyalty_config: {
      id: 1,
      is_enabled: true,
      credits_per_unit: "10.00",
      spend_unit_amount: "100.00",
      credit_monetary_value: "1.00",
      max_redemption_percent: "30.00",
      credit_expiry_days: 180,
    },
  };
}

function ensureStateCollections(st) {
  if (!Array.isArray(st.expenses)) st.expenses = [];
  if (!Array.isArray(st.support_requests)) st.support_requests = [];
  if (!Array.isArray(st.reviews)) st.reviews = [];
  if (!Array.isArray(st.amc_plans) || st.amc_plans.length === 0) {
    st.amc_plans = [
      {
        id: 1,
        name: "Silver Care Pass",
        price: "2499.00",
        duration_months: 12,
        perks: [
          "4 Foam & Interior Express Washes",
          "2x 40-Point Seasonal Inspections",
          "10% Off Mechanical Labour",
        ],
        badge: "Most Popular",
        is_active: true,
      },
      {
        id: 2,
        name: "Gold Studio Pass",
        price: "4999.00",
        duration_months: 12,
        perks: [
          "8 Studio Foam & Wax Washes",
          "4x Full Diagnostics & Fluid Top-ups",
          "Priority Bay Booking & Free Pickup/Drop",
          "15% Off Detailing & Parts",
        ],
        badge: "VIP Care",
        is_active: true,
      },
    ];
  } else {
    st.amc_plans = st.amc_plans.map((p) => ({
      ...p,
      is_active: p.is_active !== false,
    }));
  }
  st.settings = st.settings || {};
  if (!st.settings.flagship_offer) {
    st.settings.flagship_offer = {
      is_active: true,
      badge: "Flagship Studio Offer",
      line1: "BUY 1 SERVICE",
      line2: "GET 2ND SERVICE",
      highlight: "50% OFF",
      subtitle: "Valid on Car & Bike Washing, Detailing, and Periodic Services.",
      cta_label: "Apply & Book Now",
      cta_to: "/book",
    };
  }
  if (st.settings.pickup_drop_fee === undefined) {
    st.settings.pickup_drop_fee = "99.00";
  }
  if (st.settings.free_pickup_min_bill === undefined) {
    st.settings.free_pickup_min_bill = "1999.00";
  }
  if (!Array.isArray(st.memberships)) st.memberships = [];
  if (!Array.isArray(st.inventory)) {
    st.inventory = [
      { id: 1, name: "5W-30 Synthetic Engine Oil (1L)", sku: "OIL-5W30", stock_qty: 18, min_stock: 6, unit_price: "750.00" },
      { id: 2, name: "OEM Oil Filter", sku: "FLT-OIL-01", stock_qty: 12, min_stock: 5, unit_price: "380.00" },
      { id: 3, name: "Front Ceramic Brake Pads", sku: "BRK-PAD-FR", stock_qty: 4, min_stock: 4, unit_price: "2150.00" },
      { id: 4, name: "Coolant Concentrate (1L)", sku: "CLN-1L", stock_qty: 9, min_stock: 4, unit_price: "420.00" },
      { id: 5, name: "Frameless Wiper Blade Pair", sku: "WPR-PAIR", stock_qty: 3, min_stock: 4, unit_price: "890.00" },
    ];
  }
  if (!Array.isArray(st.suppliers)) {
    st.suppliers = [
      {
        id: 1,
        name: "Apex Auto Spares Pvt Ltd",
        phone: "+91 80 4411 2200",
        gstin: "29AABCA1234F1Z5",
        address: "Peenya Industrial Area, Bengaluru",
        balance_due: "0.00",
      },
      {
        id: 2,
        name: "MotoCare Lubricants & Detailing",
        phone: "+91 80 4422 8899",
        gstin: "29AABCM5678G1Z2",
        address: "JC Road Auto Hub, Bengaluru",
        balance_due: "0.00",
      },
    ];
  }
  if (!Array.isArray(st.purchase_orders)) st.purchase_orders = [];
  if (!Array.isArray(st.purchase_bills)) st.purchase_bills = [];
  if (!Array.isArray(st.supplier_returns)) st.supplier_returns = [];
  if (!Array.isArray(st.supplier_payments)) st.supplier_payments = [];
  if (!Array.isArray(st.stock_movements)) st.stock_movements = [];
  if (Array.isArray(st.inventory) && Array.isArray(st.purchase_bills)) {
    for (const part of st.inventory) {
      if (part.last_purchase_cost !== undefined) continue;
      for (const bill of st.purchase_bills) {
        const matchLine = Array.isArray(bill.items)
          ? bill.items.find((l) => Number(l.inventory_id) === Number(part.id))
          : Number(bill.inventory_id) === Number(part.id)
          ? bill
          : null;
        if (matchLine && matchLine.unit_cost !== undefined) {
          part.last_purchase_cost = Number(matchLine.unit_cost).toFixed(2);
          break;
        }
      }
    }
  }
  if (!Array.isArray(st.users)) st.users = [];
  let hasOwner = false;
  for (const u of st.users) {
    if (!u.referral_code) {
      u.referral_code = `AXN${String(u.id).slice(-4).padStart(4, "0")}`;
    }
    if (String(u.email || "").trim().toLowerCase() === "owner@axionautoworks.local") {
      u.email = "owner@axionautoworks.local";
      u.username = u.username || "owner";
      u.password = OWNER_PASS;
      u.role = "OWNER";
      hasOwner = true;
    }
  }
  if (!hasOwner) {
    st.users.unshift({
      id: 1,
      username: "owner",
      email: "owner@axionautoworks.local",
      password: OWNER_PASS,
      first_name: "Vikram",
      last_name: "Rao",
      phone: "+91 98765 00001",
      role: "OWNER",
      referral_code: "AXN0001",
      customer_profile: null,
      staff_profile: { role_title: "Garage Owner", is_active_staff: true },
    });
  }
  if (!st._service_images_migrated_v1 && Array.isArray(st.services)) {
    const seedById = new Map((getInitialState().services || []).map((s) => [Number(s.id), s]));
    for (const svc of st.services) {
      const seedSvc = seedById.get(Number(svc.id));
      if (seedSvc && seedSvc.image_url) {
        const curImg = String(svc.image_url || "");
        if (!curImg || curImg.startsWith("/images/")) {
          svc.image_url = seedSvc.image_url;
          svc.resolved_image_url = seedSvc.resolved_image_url || seedSvc.image_url;
        }
      }
    }
    st._service_images_migrated_v1 = true;
  }
  return st;
}

function loadState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      return ensureStateCollections(JSON.parse(fs.readFileSync(STATE_PATH, "utf-8")));
    }
  } catch {
    // ignore corrupt tmp state
  }
  const init = ensureStateCollections(getInitialState());
  saveState(init);
  return init;
}

function saveState(state) {
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state), "utf-8");
  } catch {
    // ignore write failures
  }
}

async function loadStateAsync() {
  if (REDIS_URL && REDIS_TOKEN) {
    try {
      const r = await fetch(`${REDIS_URL.replace(/\/$/, "")}/get/${REDIS_KEY}`, {
        headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
      });
      if (r.ok) {
        const json = await r.json();
        if (json?.result) {
          let parsed = typeof json.result === "string" ? JSON.parse(json.result) : json.result;
          if (typeof parsed === "string") parsed = JSON.parse(parsed);
          if (parsed && Array.isArray(parsed.bookings)) {
            ensureStateCollections(parsed);
            saveState(parsed);
            return parsed;
          }
        }
      }
    } catch {
      // fallback to /tmp
    }
  }
  return loadState();
}

async function saveStateAsync(state) {
  saveState(state);
  if (REDIS_URL && REDIS_TOKEN) {
    try {
      const r = await fetch(`${REDIS_URL.replace(/\/$/, "")}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${REDIS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["SET", REDIS_KEY, JSON.stringify(state)]),
      });
      if (!r.ok) {
        console.error("Redis save failed:", r.status, await r.text().catch(() => ""));
      }
    } catch (err) {
      console.error("Redis save error:", err?.message || err);
    }
  }
}

function bookingBelongsToUser(booking, user) {
  if (!user) return false;
  const email = String(user.email || "").trim().toLowerCase();
  const bCustEmail = String(booking.customer_email || "").trim().toLowerCase();
  const bGuestEmail = String(booking.guest_email || "").trim().toLowerCase();
  if (bCustEmail && email && bCustEmail === email) return true;
  if (bGuestEmail && email && bGuestEmail === email) return true;
  if (booking.customer && user.id && booking.customer === user.id) return true;
  const userPhoneDigits = String(user.phone || "").replace(/\D/g, "");
  const guestPhoneDigits = String(booking.guest_phone || "").replace(/\D/g, "");
  if (
    !bCustEmail &&
    !bGuestEmail &&
    !booking.customer &&
    userPhoneDigits.length >= 10 &&
    guestPhoneDigits.length >= 10 &&
    userPhoneDigits.slice(-10) === guestPhoneDigits.slice(-10)
  ) {
    return true;
  }
  return false;
}

function nextActivityId(booking) {
  const maxId = (booking.activities || []).reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
  return Math.max(maxId + 1, Date.now());
}

function bumpBookingVersion(booking) {
  booking.version = (Number(booking.version) || 1) + 1;
  booking.updated_at = new Date().toISOString();
}

function readClientUsers(req) {
  const results = [];
  const hdr = req.headers?.["x-axion-users"];
  if (hdr && typeof hdr === "string") {
    try {
      const parsed = JSON.parse(Buffer.from(hdr, "base64url").toString("utf-8"));
      if (Array.isArray(parsed)) results.push(...parsed);
    } catch {
      // ignore invalid header
    }
  }
  const rawCookie = req.headers?.cookie || "";
  const match = rawCookie.match(/(?:^|;\s*)axion_users=([^;]+)/);
  if (match) {
    try {
      const parsed = JSON.parse(Buffer.from(decodeURIComponent(match[1]), "base64url").toString("utf-8"));
      if (Array.isArray(parsed)) results.push(...parsed);
    } catch {
      // ignore invalid cookie
    }
  }
  return results;
}

function mergeClientUsers(req, state) {
  if (REDIS_URL && REDIS_TOKEN) return;
  const clientUsers = readClientUsers(req);
  for (const cu of clientUsers) {
    if (!cu?.email) continue;
    const idx = state.users.findIndex((u) => u.email.toLowerCase() === cu.email.toLowerCase());
    if (idx === -1) {
      state.users.push({
        ...cu,
        role: "CUSTOMER",
        staff_profile: null,
      });
    }
  }
}

function setUsersHeader(res, state) {
  try {
    const customUsers = state.users
      .filter((u) => u.email !== "owner@axionautoworks.local")
      .slice(-20);
    const encoded = Buffer.from(JSON.stringify(customUsers), "utf-8").toString("base64url");
    res.setHeader("X-Axion-Users", encoded);
  } catch {
    // ignore serialization error
  }
}

function readClientBookings(req) {
  const results = [];
  const hdr = req.headers?.["x-axion-bks"];
  if (hdr && typeof hdr === "string") {
    try {
      const parsed = JSON.parse(Buffer.from(hdr, "base64url").toString("utf-8"));
      if (Array.isArray(parsed)) results.push(...parsed);
    } catch {
      // ignore invalid header
    }
  }
  const rawCookie = req.headers?.cookie || "";
  const match = rawCookie.match(/(?:^|;\s*)axion_bks=([^;]+)/);
  if (match) {
    try {
      const parsed = JSON.parse(Buffer.from(decodeURIComponent(match[1]), "base64url").toString("utf-8"));
      if (Array.isArray(parsed)) results.push(...parsed);
    } catch {
      // ignore invalid cookie
    }
  }
  return results;
}

function mergeCookieBookings(req, state) {
  const clientList = readClientBookings(req);
  if (clientList.length === 0) return;
  for (const cb of clientList) {
    if (!cb?.booking_reference) continue;
    const idx = state.bookings.findIndex((b) => b.booking_reference === cb.booking_reference);
    if (idx === -1) {
      state.bookings.unshift(cb);
    } else {
      const existing = state.bookings[idx];
      const cbVer = Number(cb.version) || 0;
      const exVer = Number(existing.version) || 0;
      const cbUpd = String(cb.updated_at || cb.created_at || "");
      const exUpd = String(existing.updated_at || existing.created_at || "");
      const isNewer =
        cbVer > exVer ||
        (cbVer === exVer && cbUpd > exUpd) ||
        (cbVer === 0 && exVer === 0 && (cb.activities?.length || 0) > (existing.activities?.length || 0));
      if (isNewer) {
        state.bookings[idx] = {
          ...existing,
          ...cb,
          before_photo: cb.before_photo || existing.before_photo,
          after_photo: cb.after_photo || existing.after_photo,
        };
      }
    }
  }
  state.bookings.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

function setBookingsCookie(res, state, authUser = null, onlyBookingRef = null) {
  try {
    const isStaff = authUser && ["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role);
    let scoped = [];
    if (onlyBookingRef) {
      scoped = state.bookings.filter((b) => b.booking_reference === onlyBookingRef);
    } else if (isStaff) {
      scoped = state.bookings.filter((b) => b.booking_reference !== "AXN-20261208-1001").slice(0, 25);
    } else if (authUser) {
      scoped = state.bookings.filter((b) => bookingBelongsToUser(b, authUser)).slice(0, 20);
    } else {
      return;
    }
    const compact = (list, actLimit = 4) =>
      list.map((b) => ({
        ...b,
        before_photo: String(b.before_photo || "").startsWith("data:") ? "" : b.before_photo,
        after_photo: String(b.after_photo || "").startsWith("data:") ? "" : b.after_photo,
        whatsapp_logs: (b.whatsapp_logs || []).slice(0, 2),
        activities: (b.activities || []).slice(0, actLimit),
      }));
    let userBookings = compact(scoped, 4);
    let encoded = Buffer.from(JSON.stringify(userBookings), "utf-8").toString("base64url");
    if (encoded.length > 5200) {
      userBookings = compact(scoped, 1);
      encoded = Buffer.from(JSON.stringify(userBookings), "utf-8").toString("base64url");
    }
    while (encoded.length > 5200 && userBookings.length > 1) {
      userBookings = userBookings.slice(0, Math.max(1, Math.floor(userBookings.length * 0.7)));
      encoded = Buffer.from(JSON.stringify(userBookings), "utf-8").toString("base64url");
    }
    if (REDIS_URL && REDIS_TOKEN) {
      res.setHeader("Set-Cookie", [
        "axion_bks=; Path=/; Max-Age=0; SameSite=Lax",
        "axion_users=; Path=/; Max-Age=0; SameSite=Lax",
      ]);
      res.setHeader("X-Axion-Bks", "");
      return;
    }
    res.setHeader("X-Axion-Bks", encoded);
    if (encoded.length < 2400) {
      res.setHeader(
        "Set-Cookie",
        `axion_bks=${encoded}; Path=/; Max-Age=604800; SameSite=Lax`
      );
    }
  } catch {
    // ignore serialization overflow
  }
}

function matchesBookingContact(booking, contact, state) {
  const clean = String(contact || "").trim();
  if (!clean) return false;
  const contactDigits = clean.replace(/\D/g, "");
  const ownerUser = booking.customer
    ? state.users.find((u) => u.id === booking.customer)
    : null;
  const phones = [booking.guest_phone || "", ownerUser?.phone || ""];
  for (const p of phones) {
    const pd = String(p).replace(/\D/g, "");
    if (contactDigits && pd) {
      if (
        contactDigits === pd ||
        (contactDigits.length >= 10 && pd.length >= 10 && contactDigits.slice(-10) === pd.slice(-10))
      ) {
        return true;
      }
    }
  }
  const emails = [booking.guest_email || "", ownerUser?.email || ""];
  return emails.some((em) => em && clean.toLowerCase() === String(em).trim().toLowerCase());
}

function signToken(payload, expiresInSec = 86400 * 7) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + expiresInSec })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf-8"));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getAuthUser(req, state) {
  const auth = req.headers?.authorization || "";
  if (!auth.startsWith("Bearer ")) return null;
  const payload = verifyToken(auth.slice(7).trim());
  if (!payload) return null;
  let user = payload.email
    ? state.users.find((u) => u.email.toLowerCase() === String(payload.email).toLowerCase())
    : null;
  if (!user && payload.user_id) {
    user = state.users.find((u) => u.id === payload.user_id);
  }
  if (!user && payload.email) {
    // Reconstruct user seamlessly after serverless cold start
    user = {
      id: payload.user_id || Date.now(),
      username: payload.username || payload.email.split("@")[0],
      email: payload.email,
      password: "",
      first_name: payload.first_name || "Driver",
      last_name: payload.last_name || "",
      phone: payload.phone || "",
      role: payload.role || "CUSTOMER",
      customer_profile: {
        address: "",
        pickup_notes: "",
        preferred_contact: "PHONE",
        whatsapp_phone: payload.phone || "",
        whatsapp_opt_in: true,
        maintenance_reminders_enabled: true,
        updated_at: new Date().toISOString(),
      },
      staff_profile: null,
    };
    state.users.push(user);
    saveState(state);
  }
  return user;
}

function sanitizeUser(u) {
  const { password: _p, ...rest } = u;
  return rest;
}

function parseBody(req) {
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString("utf-8"));
    } catch {
      return {};
    }
  }
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(plain), salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(plain, stored) {
  const s = String(stored || "");
  if (!s) return false;
  if (s.startsWith("scrypt$")) {
    const [, salt, hex] = s.split("$");
    if (!salt || !hex) return false;
    const derived = crypto.scryptSync(String(plain), salt, 32);
    const expected = Buffer.from(hex, "hex");
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  const a = Buffer.from(String(plain), "utf8");
  const b = Buffer.from(s, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const ALLOWED_TRANSITIONS = {
  PENDING: new Set(["ACCEPTED", "REJECTED", "RESCHEDULED", "CANCELLED"]),
  ACCEPTED: new Set(["ARRIVED", "RESCHEDULED", "CANCELLED"]),
  RESCHEDULED: new Set(["ACCEPTED", "ARRIVED", "IN_PROGRESS", "REJECTED", "CANCELLED"]),
  ARRIVED: new Set(["IN_PROGRESS", "CANCELLED"]),
  IN_PROGRESS: new Set(["COMPLETED", "CANCELLED"]),
  COMPLETED: new Set(),
  REJECTED: new Set(),
  CANCELLED: new Set(),
};

function nextUniqueId() {
  return Date.now() * 1000 + Math.floor(Math.random() * 1000);
}

function logStockMovement(state, { part, delta, type, refNo = "", note = "", actor = "Owner" }) {
  if (!part || !delta) return;
  state.stock_movements = state.stock_movements || [];
  state.stock_movements.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    inventory_id: part.id,
    part_name: part.name,
    part_sku: part.sku,
    delta: Number(delta),
    balance_after: Number(part.stock_qty || 0),
    type,
    ref_no: refNo,
    note,
    actor,
    created_at: new Date().toISOString(),
  });
  if (state.stock_movements.length > 500) {
    state.stock_movements = state.stock_movements.slice(0, 500);
  }
}

function normalizeProcurementLines(rawBody, inventoryList) {
  const rawLines =
    Array.isArray(rawBody?.items) && rawBody.items.length > 0
      ? rawBody.items
      : [
          {
            inventory_id: rawBody?.inventory_id,
            qty: rawBody?.qty,
            unit_cost: rawBody?.unit_cost,
          },
        ];
  const lines = [];
  for (const l of rawLines) {
    const part = (inventoryList || []).find((i) => Number(i.id) === Number(l.inventory_id));
    if (!part) continue;
    const qty = Math.max(1, Number(l.qty || 1));
    const unitCost = Math.max(0, Number(l.unit_cost ?? part.unit_price ?? 0));
    lines.push({
      part,
      inventory_id: part.id,
      part_name: part.name,
      part_sku: part.sku,
      qty,
      received_qty: 0,
      unit_cost: unitCost.toFixed(2),
      line_total: (qty * unitCost).toFixed(2),
    });
  }
  return lines;
}

function parseHhmmToMinutes(hhmm) {
  const [h = 9, m = 0] = String(hhmm || "09:00").split(":").map(Number);
  return h * 60 + m;
}

function getIstNowParts() {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return {
    todayStr: ist.toISOString().slice(0, 10),
    nowMin: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

function isTwoWheelerSlug(slug) {
  const s = String(slug || "").toLowerCase();
  return s === "bike" || s === "scooter" || s.includes("two");
}

function getCompatibleBaysForVehicle(state, vehicleTypeSlug) {
  const activeBays = (state.bays || []).filter((b) => b.is_active !== false);
  if (!vehicleTypeSlug || activeBays.length === 0) return activeBays;
  const vtObj = (state.vehicle_types || []).find((v) => v.slug === vehicleTypeSlug);
  const matched = activeBays.filter((bay) => {
    const sup = bay.supported_vehicle_types;
    if (!Array.isArray(sup) || sup.length === 0) return true;
    return sup.some(
      (item) =>
        String(item).toLowerCase() === String(vehicleTypeSlug).toLowerCase() ||
        (vtObj && Number(item) === Number(vtObj.id))
    );
  });
  return matched;
}

function computeSlots(dateStr, durationMin, state, vehicleTypeSlug = "", excludeBookingId = null) {
  const slots = [];
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return slots;

  const { todayStr: istTodayStr, nowMin: istNowMin } = getIstNowParts();
  if (dateStr < istTodayStr) return slots;
  const leadMin = Math.max(0, Number(state.settings?.booking_lead_time_minutes ?? 15));

  const holidays = state.settings?.holidays || [];
  const isHoliday = holidays.some((h) => (typeof h === "string" ? h === dateStr : h?.date === dateStr));
  const fullDayBlock = (state.slot_blocks || []).some(
    (b) => b.date === dateStr && !b.start_time && !b.service_bay
  );
  if (isHoliday || fullDayBlock) return slots;

  // Python weekday(): Monday=0 .. Sunday=6
  const weekdayKey = String((d.getDay() + 6) % 7);
  const dayCfg = state.settings?.opening_hours?.[weekdayKey];
  if (dayCfg?.is_closed) return slots;

  const openMin = dayCfg?.open ? parseHhmmToMinutes(dayCfg.open) : 9 * 60;
  const closeMin = dayCfg?.close ? parseHhmmToMinutes(dayCfg.close) : 19 * 60;
  const stepMin = Math.max(15, Number(state.settings?.slot_interval_minutes || 60));
  const dur = Math.max(15, Number(durationMin || 45));
  const allActiveBays = (state.bays || []).filter((b) => b.is_active !== false);
  const compatibleBays = getCompatibleBaysForVehicle(state, vehicleTypeSlug);
  const hasDedicatedBays = compatibleBays.length < allActiveBays.length;
  const compatibleBayIds = new Set(compatibleBays.map((b) => Number(b.id)));
  const totalBays = compatibleBays.length;
  const reqTwoWheeler = isTwoWheelerSlug(vehicleTypeSlug);

  for (let startTotal = openMin; startTotal + dur <= closeMin; startTotal += stepMin) {
    if (dateStr === istTodayStr && startTotal < istNowMin + leadMin) {
      continue;
    }
    const endTotal = startTotal + dur;
    const startH = Math.floor(startTotal / 60);
    const startM = startTotal % 60;
    const endH = Math.floor(endTotal / 60);
    const endM = endTotal % 60;
    const startTime = `${String(startH).padStart(2, "0")}:${String(startM).padStart(2, "0")}:00`;
    const endTime = `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}:00`;
    const globalBlocked = (state.slot_blocks || []).some((b) => {
      if (b.date !== dateStr || b.service_bay) return false;
      if (!b.start_time) return true;
      const bs = b.start_time.length === 5 ? `${b.start_time}:00` : b.start_time;
      const be = b.end_time ? (b.end_time.length === 5 ? `${b.end_time}:00` : b.end_time) : `${String(Math.floor(closeMin / 60)).padStart(2, "0")}:${String(closeMin % 60).padStart(2, "0")}:00`;
      return !(endTime <= bs || startTime >= be);
    });
    const blockedBayCount = compatibleBays.filter((bay) =>
      (state.slot_blocks || []).some((b) => {
        if (b.date !== dateStr || Number(b.service_bay) !== Number(bay.id)) return false;
        if (!b.start_time) return true;
        const bs = b.start_time.length === 5 ? `${b.start_time}:00` : b.start_time;
        const be = b.end_time ? (b.end_time.length === 5 ? `${b.end_time}:00` : b.end_time) : `${String(Math.floor(closeMin / 60)).padStart(2, "0")}:${String(closeMin % 60).padStart(2, "0")}:00`;
        return !(endTime <= bs || startTime >= be);
      })
    ).length;
    const overlappingBookings = (state.bookings || []).filter((b) => {
      if (excludeBookingId && String(b.id) === String(excludeBookingId)) return false;
      if (b.scheduled_date !== dateStr || ["CANCELLED", "REJECTED"].includes(b.status)) return false;
      if (endTime <= b.start_time || startTime >= b.end_time) return false;
      if (!hasDedicatedBays) return true;
      if (b.assigned_bay && compatibleBayIds.has(Number(b.assigned_bay))) return true;
      const bSlug = b.vehicle_snapshot?.vehicle_type_slug || b.vehicle_snapshot?.vehicle_type || "";
      return Boolean(vehicleTypeSlug) && isTwoWheelerSlug(bSlug) === reqTwoWheeler;
    }).length;
    const effectiveBays = Math.max(0, totalBays - blockedBayCount);
    const remainingBays = globalBlocked ? 0 : Math.max(0, effectiveBays - overlappingBookings);
    const isAvailable = !globalBlocked && remainingBays > 0;
    const pickedBay = compatibleBays[overlappingBookings % Math.max(1, compatibleBays.length)];
    slots.push({
      start_time: startTime,
      end_time: endTime,
      bay_id: pickedBay?.id || null,
      bay_name: isAvailable ? (pickedBay?.name || "Studio Bay") : "Booked",
      status: isAvailable ? "available" : "booked",
      is_available: isAvailable,
      remaining_bays: remainingBays,
    });
  }
  return slots;
}

const RATE_BUCKETS = new Map();
function checkRateLimit(req, bucket, maxHits = 15, windowMs = 60000) {
  const ip =
    String(req.headers?.["x-forwarded-for"] || req.headers?.["x-real-ip"] || "local")
      .split(",")[0]
      .trim() || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const hits = (RATE_BUCKETS.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= maxHits) return false;
  hits.push(now);
  RATE_BUCKETS.set(key, hits);
  return true;
}

export default async function handler(req, res) {
  const origin = req.headers?.origin || "";
  const isAllowedOrigin =
    !origin ||
    origin === "https://axion-autoworks.vercel.app" ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (isAllowedOrigin && origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "https://axion-autoworks.vercel.app");
  }
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Axion-Bks, X-Axion-Users");
  res.setHeader("Access-Control-Expose-Headers", "X-Axion-Bks, X-Axion-Users");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  if (req.method === "OPTIONS") return res.status(204).end();

  const state = await loadStateAsync();
  if (!(REDIS_URL && REDIS_TOKEN)) {
    mergeClientUsers(req, state);
    mergeCookieBookings(req, state);
  }
  const url = new URL(req.url, "https://axion-autoworks.vercel.app");
  let route = url.pathname.replace(/^\/api\/v1/, "");
  if (!route.startsWith("/")) route = `/${route}`;
  if (!route.endsWith("/")) route = `${route}/`;
  const method = req.method.toUpperCase();
  const body = parseBody(req);
  const authUser = getAuthUser(req, state);

  const isProductionRuntime = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const createInitialWallet = () => ({
    available_balance: "0.00",
    reserved_balance: "100.00",
    lifetime_earned: "0.00",
    lifetime_redeemed: "0.00",
    welcome_bonus_unlocked: false,
    updated_at: new Date().toISOString(),
    transactions: [],
  });

  // ---- AUTH ----
  if (route === "/auth/login/" && method === "POST") {
    if (!checkRateLimit(req, "login", 20, 60000)) {
      return res.status(429).json({ detail: "Too many login attempts. Please wait a minute and try again." });
    }
    const rawId = String(body.identifier || body.username_or_email || body.email || body.username || "").trim();
    const id = rawId.toLowerCase();
    const idDigits = rawId.replace(/\D/g, "");
    const pw = String(body.password || "");
    const found = state.users.find((u) => {
      const uDigits = String(u.phone || "").replace(/\D/g, "");
      const phoneMatch =
        idDigits.length >= 10 && uDigits.length >= 10 && idDigits.slice(-10) === uDigits.slice(-10);
      const idMatch =
        u.email.toLowerCase() === id || u.username.toLowerCase() === id || phoneMatch;
      return idMatch && verifyPassword(pw, u.password);
    });
    if (!found) {
      return res.status(401).json({ detail: "Invalid email/phone/username or password." });
    }
    const tokenPayload = {
      user_id: found.id,
      email: found.email,
      username: found.username,
      first_name: found.first_name,
      last_name: found.last_name,
      phone: found.phone,
      role: found.role,
    };
    return res.status(200).json({
      access: signToken(tokenPayload, 86400 * 7),
      refresh: signToken(tokenPayload, 86400 * 30),
      user: sanitizeUser(found),
    });
  }

  if (route === "/auth/register/" && method === "POST") {
    if (!checkRateLimit(req, "register", 12, 60000)) {
      return res.status(429).json({ detail: "Too many registration attempts. Please try again shortly." });
    }
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const phone = String(body.phone || "").trim();
    const phoneDigits = phone.replace(/\D/g, "");
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!emailOk || password.length < 8) {
      return res.status(400).json({ detail: "Valid email and password (min 8 chars) are required." });
    }
    if (phone && phoneDigits.length < 10) {
      return res.status(400).json({ detail: "Please provide a valid 10-digit mobile number." });
    }
    if (state.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(400).json({ detail: "An account with this email already exists." });
    }
    if (phoneDigits.length >= 10) {
      const last10 = phoneDigits.slice(-10);
      if (state.users.some((u) => String(u.phone || "").replace(/\D/g, "").slice(-10) === last10)) {
        return res.status(400).json({ detail: "An account with this mobile number already exists." });
      }
    }
    const newUserId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const refInput = String(body.referral_code || "").trim().toUpperCase();
    const rawReferrer = refInput
      ? state.users.find((u) => String(u.referral_code || "").toUpperCase() === refInput)
      : null;
    const referrer =
      rawReferrer &&
      rawReferrer.email.toLowerCase() !== email &&
      (!phoneDigits || String(rawReferrer.phone || "").replace(/\D/g, "").slice(-10) !== phoneDigits.slice(-10))
        ? rawReferrer
        : null;
    const newUser = {
      id: newUserId,
      username: email.split("@")[0],
      email,
      password: hashPassword(password),
      first_name: String(body.first_name || "").trim() || "Driver",
      last_name: String(body.last_name || "").trim(),
      phone: String(body.phone || "").trim(),
      role: "CUSTOMER",
      referral_code: `AXN${String(newUserId).slice(-4).padStart(4, "0")}`,
      ...(referrer ? { referred_by_user_id: referrer.id } : {}),
      customer_profile: {
        address: "",
        pickup_notes: "",
        preferred_contact: "PHONE",
        whatsapp_phone: String(body.phone || "").trim(),
        whatsapp_opt_in: true,
        maintenance_reminders_enabled: true,
        updated_at: new Date().toISOString(),
      },
      staff_profile: null,
    };
    state.users.push(newUser);
    state.credits_wallets[String(newUser.id)] = createInitialWallet();
    await saveStateAsync(state);
    setUsersHeader(res, state);
    const tokenPayload = {
      user_id: newUser.id,
      email: newUser.email,
      username: newUser.username,
      first_name: newUser.first_name,
      last_name: newUser.last_name,
      phone: newUser.phone,
      role: newUser.role,
    };
    return res.status(201).json({
      access: signToken(tokenPayload, 86400 * 7),
      refresh: signToken(tokenPayload, 86400 * 30),
      user: sanitizeUser(newUser),
    });
  }

  if (route === "/auth/logout/" && method === "POST") {
    return res.status(200).json({ detail: "Signed out." });
  }

  if (route === "/auth/refresh/" && method === "POST") {
    const payload = verifyToken(body.refresh);
    if (!payload) return res.status(401).json({ detail: "Invalid refresh token." });
    return res.status(200).json({ access: signToken(payload, 86400 * 7), refresh: body.refresh });
  }

  if (route === "/auth/otp/request/" && method === "POST") {
    if (!checkRateLimit(req, "otp_req", 10, 60000)) {
      return res.status(429).json({ detail: "Too many OTP requests. Please wait a minute." });
    }
    const digits = String(body.phone || "").replace(/\D/g, "");
    if (digits.length < 10) {
      return res.status(400).json({ detail: "Please enter a valid 10-digit mobile number." });
    }
    const normPhone = digits.slice(-10);
    const otp = String(crypto.randomInt(100000, 999999));
    const otpToken = signToken({ kind: "otp", phone: normPhone, otp }, 300);
    const waRes = await dispatchWhatsAppCloud(
      normPhone,
      `Your ${state.settings?.garage_name || "Axion Autoworks"} login OTP is ${otp}. Valid for 5 minutes.`
    );
    if (isProductionRuntime && !waRes.sent) {
      return res.status(503).json({
        detail: "WhatsApp OTP delivery is temporarily unavailable. Please sign in with your password or contact the garage.",
      });
    }
    return res.status(200).json({
      detail: waRes.sent ? "Verification OTP sent to your WhatsApp." : "Verification OTP sent.",
      phone: normPhone,
      otp_token: otpToken,
      ...(!isProductionRuntime && !waRes.sent ? { dev_otp: otp } : {}),
    });
  }

  if (route === "/auth/otp/verify/" && method === "POST") {
    if (!checkRateLimit(req, "otp_verify", 15, 60000)) {
      return res.status(429).json({ detail: "Too many verification attempts." });
    }
    const digits = String(body.phone || "").replace(/\D/g, "");
    const otp = String(body.code || body.otp || "").trim();
    const otpToken = String(body.otp_token || "").trim();
    if (digits.length < 10 || otp.length !== 6) {
      return res.status(400).json({ detail: "Valid 10-digit mobile number and 6-digit OTP are required." });
    }
    const normPhone = digits.slice(-10);
    const decoded = verifyToken(otpToken);
    if (!decoded || decoded.kind !== "otp" || decoded.phone !== normPhone || decoded.otp !== otp) {
      return res.status(400).json({ detail: "Invalid or expired OTP code." });
    }
    let user = state.users.find(
      (u) => String(u.phone || "").replace(/\D/g, "").slice(-10) === normPhone
    );
    if (!user) {
      const newUserId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
      user = {
        id: newUserId,
        username: `driver_${normPhone}`,
        email: `${normPhone}@phone.axion.local`,
        password: hashPassword(crypto.randomBytes(12).toString("hex")),
        first_name: String(body.name || body.first_name || "").trim() || "Driver",
        last_name: "",
        phone: normPhone,
        role: "CUSTOMER",
        referral_code: `AXN${String(newUserId).slice(-4).padStart(4, "0")}`,
        customer_profile: {
          address: "",
          pickup_notes: "",
          preferred_contact: "PHONE",
          whatsapp_phone: normPhone,
          whatsapp_opt_in: true,
          maintenance_reminders_enabled: true,
          updated_at: new Date().toISOString(),
        },
        staff_profile: null,
      };
      state.users.push(user);
      state.credits_wallets[String(user.id)] = createInitialWallet();
      await saveStateAsync(state);
      setUsersHeader(res, state);
    }
    const tokenPayload = {
      user_id: user.id,
      email: user.email,
      username: user.username,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone,
      role: user.role,
    };
    return res.status(200).json({
      access: signToken(tokenPayload, 86400 * 7),
      refresh: signToken(tokenPayload, 86400 * 30),
      user: sanitizeUser(user),
    });
  }

  if (route === "/auth/password-reset/request/" && method === "POST") {
    if (!checkRateLimit(req, "pwd_reset_req", 10, 60000)) {
      return res.status(429).json({ detail: "Too many reset requests. Please wait a minute." });
    }
    const identifier = String(body.identifier || "").trim().toLowerCase();
    const digits = identifier.replace(/\D/g, "");
    const user = state.users.find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        u.username.toLowerCase() === identifier ||
        (digits.length >= 10 && String(u.phone || "").replace(/\D/g, "").slice(-10) === digits.slice(-10))
    );
    if (!user) {
      return res.status(404).json({ detail: "No active account found for that email or mobile number." });
    }
    const otp = String(crypto.randomInt(100000, 999999));
    const resetToken = signToken({ kind: "pwd_reset", user_id: user.id, email: user.email, otp }, 600);
    const waRes = user.phone
      ? await dispatchWhatsAppCloud(
          user.phone,
          `Your ${state.settings?.garage_name || "Axion Autoworks"} password reset code is ${otp}. Valid for 10 minutes.`
        )
      : { sent: false };
    if (isProductionRuntime && !waRes.sent) {
      return res.status(503).json({
        detail: "WhatsApp reset delivery is temporarily unavailable. Please contact the garage to reset your password.",
      });
    }
    return res.status(200).json({
      detail: waRes.sent
        ? "Password reset code sent to your registered WhatsApp."
        : "Password reset code generated.",
      reset_token: resetToken,
      ...(!isProductionRuntime && !waRes.sent ? { dev_otp: otp } : {}),
    });
  }

  if (route === "/auth/password-reset/confirm/" && method === "POST") {
    if (!checkRateLimit(req, "pwd_reset_confirm", 10, 60000)) {
      return res.status(429).json({ detail: "Too many reset attempts. Please wait a minute." });
    }
    const otp = String(body.otp || "").trim();
    const resetToken = String(body.reset_token || "").trim();
    const newPassword = String(body.new_password || "");
    if (otp.length !== 6 || newPassword.length < 8) {
      return res.status(400).json({ detail: "6-digit reset code and password (min 8 chars) are required." });
    }
    const decoded = verifyToken(resetToken);
    if (!decoded || decoded.kind !== "pwd_reset" || decoded.otp !== otp) {
      return res.status(400).json({ detail: "Invalid or expired reset code." });
    }
    const user = state.users.find(
      (u) => u.id === decoded.user_id || u.email.toLowerCase() === String(decoded.email || "").toLowerCase()
    );
    if (!user) {
      return res.status(404).json({ detail: "Account not found." });
    }
    user.password = hashPassword(newPassword);
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(200).json({ detail: "Password updated successfully. You can now sign in." });
  }

  if (route === "/auth/forgot-password/" && method === "POST") {
    const identifier = String(body.identifier || "").trim().toLowerCase();
    const verifyContact = String(body.verify_contact || "").trim();
    if (!identifier || !verifyContact) {
      return res.status(400).json({ detail: "Account email/phone and verification contact are required." });
    }
    const normDigits = (v) => String(v || "").replace(/\D/g, "").slice(-10);
    const user = state.users.find(
      (u) =>
        u.role === "CUSTOMER" &&
        (u.email.toLowerCase() === identifier ||
          u.username.toLowerCase() === identifier ||
          (normDigits(identifier).length >= 10 && normDigits(u.phone) === normDigits(identifier)))
    );
    if (!user) {
      return res.status(404).json({ detail: "No customer account found matching that email or phone." });
    }
    const emailMatches = verifyContact.toLowerCase() === String(user.email || "").toLowerCase();
    const phoneMatches =
      normDigits(verifyContact).length >= 10 &&
      normDigits(verifyContact) === normDigits(user.phone);
    const usedEmailAsIdentifier = identifier.includes("@");
    const verified = usedEmailAsIdentifier ? phoneMatches : emailMatches || phoneMatches;
    if (!verified) {
      return res.status(400).json({
        detail: usedEmailAsIdentifier
          ? "Registered 10-digit mobile number did not match our records."
          : "Registered email address did not match our records.",
      });
    }
    const resetCode = String(crypto.randomInt(100000, 999999));
    user.password_reset = {
      code: resetCode,
      expires_at: Date.now() + 15 * 60 * 1000,
    };
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(200).json({
      detail: "Account verified. Use the 6-digit reset code below within 15 minutes.",
      reset_code: resetCode,
    });
  }

  if (route === "/auth/reset-password/" && method === "POST") {
    const identifier = String(body.identifier || "").trim().toLowerCase();
    const code = String(body.code || "").trim();
    const newPassword = String(body.new_password || "");
    if (!identifier || !code || newPassword.length < 8) {
      return res.status(400).json({ detail: "Valid account identifier, 6-digit code, and new password (min 8 chars) are required." });
    }
    const normDigits = (v) => String(v || "").replace(/\D/g, "").slice(-10);
    const user = state.users.find(
      (u) =>
        u.role === "CUSTOMER" &&
        (u.email.toLowerCase() === identifier ||
          u.username.toLowerCase() === identifier ||
          (normDigits(identifier).length >= 10 && normDigits(u.phone) === normDigits(identifier)))
    );
    if (!user || !user.password_reset || user.password_reset.code !== code) {
      return res.status(400).json({ detail: "Invalid reset code." });
    }
    if (Date.now() > Number(user.password_reset.expires_at || 0)) {
      return res.status(400).json({ detail: "Reset code has expired. Please request a new one." });
    }
    user.password = hashPassword(newPassword);
    delete user.password_reset;
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(200).json({ detail: "Password updated successfully. Please sign in with your new password." });
  }

  if (route === "/auth/me/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    return res.status(200).json(sanitizeUser(authUser));
  }

  if ((route === "/auth/profile/" || route === "/auth/me/") && (method === "PATCH" || method === "PUT")) {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    authUser.first_name = body.first_name ?? authUser.first_name;
    authUser.last_name = body.last_name ?? authUser.last_name;
    authUser.phone = body.phone ?? authUser.phone;
    authUser.customer_profile = {
      ...(authUser.customer_profile || {}),
      address: body.address ?? authUser.customer_profile?.address ?? "",
      whatsapp_phone: body.whatsapp_phone ?? authUser.customer_profile?.whatsapp_phone ?? "",
      whatsapp_opt_in: body.whatsapp_opt_in ?? true,
      maintenance_reminders_enabled: body.maintenance_reminders_enabled ?? true,
      updated_at: new Date().toISOString(),
    };
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(200).json(sanitizeUser(authUser));
  }

  if (route === "/auth/staff/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    return res.status(200).json(state.users.filter((u) => u.staff_profile).map((u) => u.staff_profile));
  }

  if (route === "/auth/staff/" && method === "POST") {
    if (!authUser || (authUser.role !== "OWNER" && !authUser.staff_profile?.can_manage_settings)) {
      return res.status(403).json({ detail: "Owner or Settings permission required to add staff." });
    }
    const email = String(body.email || "").trim().toLowerCase();
    const displayName = String(body.display_name || body.first_name || "").trim();
    const role = ["MANAGER", "TECHNICIAN"].includes(body.role) ? body.role : "TECHNICIAN";
    const password = String(body.password || "AxionStaff2026!");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName || password.length < 8) {
      return res.status(400).json({ detail: "Valid email, display name, and password (min 8 chars) are required." });
    }
    if (state.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(400).json({ detail: "A staff or customer account with this email already exists." });
    }
    const parts = displayName.split(/\s+/);
    const staffId = Math.max(0, ...state.users.filter((u) => u.staff_profile).map((u) => Number(u.staff_profile.id) || 0)) + 1;
    const staffProfile = {
      id: staffId,
      display_name: displayName,
      specialty: String(body.specialty || (role === "MANAGER" ? "Floor Manager" : "Detailing & Service Technician")),
      assigned_bay: body.assigned_bay ? Number(body.assigned_bay) : null,
      assigned_bay_name: null,
      working_days: [0, 1, 2, 3, 4, 5, 6],
      shift_start: "09:00",
      shift_end: "20:00",
      is_available: true,
      can_manage_bookings: role === "MANAGER" || Boolean(body.can_manage_bookings ?? true),
      can_manage_catalog: role === "MANAGER" || Boolean(body.can_manage_catalog),
      can_manage_settings: Boolean(body.can_manage_settings),
      email,
      role,
      is_active: true,
    };
    const newStaffUser = {
      id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
      username: email.split("@")[0],
      email,
      password: hashPassword(password),
      first_name: parts[0] || displayName,
      last_name: parts.slice(1).join(" "),
      phone: String(body.phone || "").trim(),
      role,
      customer_profile: null,
      staff_profile: staffProfile,
    };
    state.users.push(newStaffUser);
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(201).json(staffProfile);
  }

  if (route.match(/^\/auth\/staff\/\d+\/$/) && method === "PATCH") {
    if (!authUser || (authUser.role !== "OWNER" && !authUser.staff_profile?.can_manage_settings)) {
      return res.status(403).json({ detail: "Owner or Settings permission required." });
    }
    const sid = Number(route.split("/").filter(Boolean).pop());
    const target = state.users.find((u) => u.staff_profile && u.staff_profile.id === sid);
    if (!target) return res.status(404).json({ detail: "Staff profile not found." });
    Object.assign(target.staff_profile, body);
    await saveStateAsync(state);
    setUsersHeader(res, state);
    return res.status(200).json(target.staff_profile);
  }

  // ---- PUBLIC SETTINGS & CATALOG ----
  if (route === "/settings/public/" && method === "GET") {
    return res.status(200).json({
      ...state.settings,
      logo_url: state.settings?.logo_url || "",
      brand_color: state.settings?.brand_color || "#EF233C",
      upi_id: state.settings?.upi_id || "axionautoworks@okaxis",
      upi_payee_name: state.settings?.upi_payee_name || state.settings?.garage_name || "Axion Autoworks",
      garage_lat: state.settings?.garage_lat ?? "12.9784",
      garage_lng: state.settings?.garage_lng ?? "77.6408",
      garage_pincode: state.settings?.garage_pincode ?? "390007",
      pickup_base_fee: String(state.settings?.pickup_base_fee ?? state.settings?.pickup_drop_fee ?? "49"),
      pickup_base_km: String(state.settings?.pickup_base_km ?? "2"),
      pickup_per_km_rate: String(state.settings?.pickup_per_km_rate ?? "15"),
      pickup_max_radius_km: String(state.settings?.pickup_max_radius_km ?? "25"),
      pickup_road_factor: String(state.settings?.pickup_road_factor ?? "1.25"),
      pickup_allowed_pincodes: String(state.settings?.pickup_allowed_pincodes ?? ""),
      free_pickup_for_pass_holders: state.settings?.free_pickup_for_pass_holders !== false,
      require_pickup_pin_for_arrived: state.settings?.require_pickup_pin_for_arrived !== false,
      google_review_bonus_credits: Math.max(
        10,
        Number(
          state.settings?.google_review_bonus_credits ||
            state.loyalty_config?.google_review_bonus_credits ||
            50
        )
      ),
      online_gateway_configured: Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET),
      whatsapp_configured: Boolean(WHATSAPP_CLOUD_TOKEN && WHATSAPP_PHONE_NUMBER_ID),
    });
  }
  if (route === "/geo/reverse/" && method === "GET") {
    const lat = Number(url.searchParams.get("lat"));
    const lng = Number(url.searchParams.get("lng"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ detail: "Valid lat and lng are required." });
    }
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4500);
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`,
        {
          headers: { "User-Agent": "AxionAutoworks/1.0 (https://axion-autoworks.vercel.app)" },
          signal: controller.signal,
        }
      );
      clearTimeout(t);
      if (r.ok) {
        const geo = await r.json();
        const addr = geo.address || {};
        const pc = String(addr.postcode || "").replace(/\D/g, "").slice(0, 6);
        const parts = [
          addr.road || addr.neighbourhood || addr.suburb || "",
          addr.city || addr.town || addr.village || addr.state_district || "",
          addr.state || "",
        ].filter(Boolean);
        return res.status(200).json({
          address: parts.join(", ") || geo.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          pincode: pc,
          lat: lat.toFixed(6),
          lng: lng.toFixed(6),
        });
      }
    } catch {}
    return res.status(200).json({
      address: `GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      pincode: "",
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
    });
  }
  const PINCODE_GEO_CACHE = globalThis.__axionPincodeCache || (globalThis.__axionPincodeCache = new Map());
  const lookupPincodeCoords = async (pc) => {
    const clean = String(pc || "").replace(/\D/g, "").slice(0, 6);
    if (clean.length !== 6) return { pincode: clean, lat: null, lng: null, label: clean };
    if (PINCODE_GEO_CACHE.has(clean)) return PINCODE_GEO_CACHE.get(clean);
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4500);
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&postalcode=${clean}&countrycodes=in&limit=1`,
        {
          headers: { "User-Agent": "AxionAutoworks/1.0 (https://axion-autoworks.vercel.app)" },
          signal: controller.signal,
        }
      );
      clearTimeout(t);
      if (r.ok) {
        const arr = await r.json();
        if (Array.isArray(arr) && arr[0]) {
          const hit = {
            pincode: clean,
            lat: Number(arr[0].lat).toFixed(6),
            lng: Number(arr[0].lon).toFixed(6),
            label: arr[0].display_name || clean,
          };
          PINCODE_GEO_CACHE.set(clean, hit);
          return hit;
        }
      }
    } catch {}
    return { pincode: clean, lat: null, lng: null, label: clean };
  };

  if (route === "/geo/lookup-pincode/" && method === "GET") {
    const pc = String(url.searchParams.get("pincode") || "").replace(/\D/g, "").slice(0, 6);
    if (pc.length !== 6) {
      return res.status(400).json({ detail: "Valid 6-digit pincode is required." });
    }
    const geo = await lookupPincodeCoords(pc);
    return res.status(200).json(geo);
  }
  if (route === "/payments/upi-qr/" && method === "GET") {
    const upiId = state.settings?.upi_id || "axionautoworks@okaxis";
    const payeeName = state.settings?.upi_payee_name || state.settings?.garage_name || "Axion Autoworks";
    const amt = Math.max(1, Number(url.searchParams.get("amount") || 0));
    const note = String(url.searchParams.get("note") || "Axion Autoworks Service").slice(0, 50);
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      payeeName
    )}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
    return res.status(200).json({
      upi_id: upiId,
      payee_name: payeeName,
      amount: amt.toFixed(2),
      upi_uri: upiUri,
      qr_svg_data_url: qrMatrixToSvgDataUrl(upiUri),
    });
  }
  if (route === "/catalog/vehicle-types/" && method === "GET") {
    return res.status(200).json(state.vehicle_types);
  }
  if (route === "/catalog/categories/" && method === "GET") {
    return res.status(200).json(state.categories);
  }
  if (route === "/catalog/services/" && method === "GET") {
    let list = state.services.filter((s) => s.is_active !== false);
    const vt = url.searchParams.get("vehicle_type");
    const cat = url.searchParams.get("category");
    const popular = url.searchParams.get("popular");
    const q = (url.searchParams.get("search") || "").trim().toLowerCase();
    if (vt) {
      list = list.filter((s) =>
        (s.compatible_vehicle_type_details || []).some((d) => d.slug === vt)
      );
    }
    if (cat) {
      list = list.filter((s) => s.category_slug === cat);
    }
    if (popular === "true") {
      list = list.filter((s) => s.is_popular);
    }
    if (q) {
      list = list.filter((s) =>
        `${s.name} ${s.description} ${s.category_name}`.toLowerCase().includes(q)
      );
    }
    return res.status(200).json(list);
  }
  if (route === "/reviews/" && method === "GET") {
    return res.status(200).json(state.reviews);
  }
  if (route === "/offers/" && method === "GET") {
    const now = Date.now();
    const all = state.available_offers || [];
    const expired_offers = all.filter(
      (o) => o.is_active === false || (o.end_at && now > new Date(o.end_at).getTime())
    );
    const active = all.filter(
      (o) => o.is_active !== false && (!o.end_at || now <= new Date(o.end_at).getTime())
    );
    const qualified_offers = [];
    const redeemed_offers = [];
    const available_offers = active.map((o) => {
      if (!authUser) return o;
      const usedBookings = (state.bookings || []).filter(
        (b) =>
          bookingBelongsToUser(b, authUser) &&
          b.offer_snapshot?.id === o.id &&
          !["CANCELLED", "REJECTED"].includes(b.status)
      );
      if (o.per_customer_limit && usedBookings.length >= Number(o.per_customer_limit)) {
        const redeemed = {
          ...o,
          is_eligible_for_me: false,
          eligibility_reason: "Already redeemed",
        };
        redeemed_offers.push({
          id: o.id,
          offer: redeemed,
          source_booking_reference: usedBookings[0]?.booking_reference || "",
          times_used: usedBookings.length,
          redeemed_at: usedBookings[0]?.created_at || null,
        });
        return redeemed;
      }
      const elig = evaluateOfferEligibility(o, authUser, Math.max(10000, Number(o.min_bill_amount || 0)), state);
      const annotated = {
        ...o,
        is_eligible_for_me: elig.eligible,
        eligibility_reason: elig.eligible ? "Unlocked & ready for checkout" : elig.reason,
      };
      if (o.customer_eligibility_rule === "QUALIFIED_ONLY" && elig.eligible) {
        qualified_offers.push({
          id: o.id,
          offer: annotated,
          message: annotated.description,
          source_booking_reference: "Completed qualifying service",
          expires_at: o.end_at || null,
        });
      }
      return annotated;
    });
    return res.status(200).json({
      available_offers,
      qualified_offers,
      redeemed_offers,
      expired_offers,
    });
  }

  // ---- AI ADVISOR ----
  if ((route === "/advisor/recommend/" || route === "/catalog/recommendations/") && method === "POST") {
    const text = `${body.desired_service || ""} ${body.problem_description || ""}`.toLowerCase();
    const vt = body.vehicle_type_slug || body.vehicle_type || "";
    let pool = state.services.filter((s) => s.is_active !== false);
    if (vt) {
      pool = pool.filter((s) => (s.compatible_vehicle_type_details || []).some((d) => d.slug === vt));
    }
    const scored = pool.map((svc) => {
      let score = svc.is_popular ? 10 : 5;
      const hay = `${svc.name} ${svc.category_name} ${svc.description}`.toLowerCase();
      if (/\b(swirl|scratch|paint|ceramic|polish|gloss)\b/.test(text) && /paint|ceramic|detail/.test(hay)) score += 40;
      if (/\b(ac|cooling|vent|odor)\b/.test(text) && /\bac\b|cooling|cabin/.test(hay)) score += 40;
      if (/\b(brake|squeak|pad|rotor)\b/.test(text) && /brake/.test(hay)) score += 40;
      if (/\b(wash|foam|dirty)\b/.test(text) && /wash|foam/.test(hay)) score += 35;
      return {
        service: svc,
        score,
        reasons: [
          score >= 35
            ? "Matches your reported vehicle care goals."
            : "Popular maintenance package compatible with your vehicle.",
        ],
      };
    });
    scored.sort((a, b) => b.score - a.score);
    return res.status(200).json({
      disclaimer:
        "These recommendations are informational suggestions matched against our service catalogue.",
      engine: "rule_based_v1",
      recommendations: scored.slice(0, 5),
    });
  }

  // ---- AVAILABILITY, PREVIEW & BOOKING ----
  if (route === "/bookings/availability/" && method === "GET") {
    const dateStr = url.searchParams.get("date") || getIstNowParts().todayStr;
    const dur = Number(url.searchParams.get("duration") || 45);
    const vtSlug = url.searchParams.get("vehicle_type") || "";
    const excludeId = url.searchParams.get("exclude_booking_id") || null;
    return res.status(200).json({
      date: dateStr,
      is_closed: false,
      duration_minutes: dur,
      slots: computeSlots(dateStr, dur, state, vtSlug, excludeId),
    });
  }

  if (route === "/bookings/calendar-summary/" && method === "GET") {
    const { todayStr: istTodayStr } = getIstNowParts();
    const monthParam = url.searchParams.get("month") || istTodayStr.slice(0, 7);
    const dur = Number(url.searchParams.get("duration") || 45);
    const vtSlug = url.searchParams.get("vehicle_type") || "";
    const [yStr, mStr] = monthParam.split("-");
    const yNum = Number(yStr);
    const mNum = Number(mStr);
    const days = {};
    if (yNum > 2000 && mNum >= 1 && mNum <= 12) {
      const daysInMon = new Date(yNum, mNum, 0).getDate();
      const holidays = state.settings?.holidays || [];
      for (let day = 1; day <= daysInMon; day += 1) {
        const dStr = `${yNum}-${String(mNum).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (dStr < istTodayStr) {
          days[dStr] = "past";
          continue;
        }
        const isHol = holidays.some((h) => (typeof h === "string" ? h === dStr : h?.date === dStr));
        const fullBlock = (state.slot_blocks || []).some(
          (b) => b.date === dStr && !b.start_time && !b.service_bay
        );
        if (isHol || fullBlock) {
          days[dStr] = "holiday";
          continue;
        }
        const dObj = new Date(`${dStr}T00:00:00`);
        const weekdayKey = String((dObj.getDay() + 6) % 7);
        if (state.settings?.opening_hours?.[weekdayKey]?.is_closed) {
          days[dStr] = "closed";
          continue;
        }
        const daySlots = computeSlots(dStr, dur, state, vtSlug);
        days[dStr] = daySlots.some((s) => s.is_available) ? "open" : "full";
      }
    }
    return res.status(200).json({ month: monthParam, days });
  }

function bookingMatchesIdentity(b, authUser, guestPhone = "", guestEmail = "") {
  if (authUser && bookingBelongsToUser(b, authUser)) return true;
  const gDigits = String(guestPhone || "").replace(/\D/g, "");
  const bDigits = String(b.guest_phone || "").replace(/\D/g, "");
  if (gDigits.length >= 10 && bDigits.length >= 10 && gDigits.slice(-10) === bDigits.slice(-10)) {
    return true;
  }
  const gEm = String(guestEmail || "").trim().toLowerCase();
  const bEm = String(b.guest_email || "").trim().toLowerCase();
  return Boolean(gEm && bEm && gEm === bEm);
}

function evaluateOfferEligibility(
  offer,
  authUser,
  subtotal,
  state,
  { serviceIds = [], vehicleTypeId = null, guestPhone = "", guestEmail = "" } = {}
) {
  if (!offer || offer.is_active === false) return { eligible: false, reason: "Offer is inactive." };
  const now = Date.now();
  if (offer.start_at && now < new Date(offer.start_at).getTime()) {
    return { eligible: false, reason: "Offer has not started yet." };
  }
  if (offer.end_at && now > new Date(offer.end_at).getTime()) {
    return { eligible: false, reason: "Offer has expired." };
  }
  if (subtotal < Number(offer.min_bill_amount || 0)) {
    const shortfall = Math.max(1, Math.ceil(Number(offer.min_bill_amount) - subtotal));
    return {
      eligible: false,
      reason: `Minimum bill of ₹${offer.min_bill_amount} required. Add ₹${shortfall} more (or an Add-on in Step 2) to unlock this discount!`,
    };
  }
  if (
    Array.isArray(offer.eligible_services) &&
    offer.eligible_services.length > 0 &&
    serviceIds.length > 0 &&
    !serviceIds.some((sid) => offer.eligible_services.map(Number).includes(Number(sid)))
  ) {
    return { eligible: false, reason: "Offer is not valid for the selected service(s)." };
  }
  if (
    Array.isArray(offer.eligible_vehicle_types) &&
    offer.eligible_vehicle_types.length > 0 &&
    vehicleTypeId &&
    !offer.eligible_vehicle_types.map(Number).includes(Number(vehicleTypeId))
  ) {
    return { eligible: false, reason: "Offer is not valid for the selected vehicle type." };
  }
  if (offer.total_usage_limit && Number(offer.times_used || 0) >= Number(offer.total_usage_limit)) {
    return { eligible: false, reason: "Offer usage limit reached." };
  }

  const priorValidBookings = (state.bookings || []).filter(
    (b) =>
      bookingMatchesIdentity(b, authUser, guestPhone, guestEmail) &&
      !["CANCELLED", "REJECTED"].includes(b.status)
  );
  const rule = offer.customer_eligibility_rule || "ALL";
  if (rule === "NEW_CUSTOMERS" && priorValidBookings.length > 0) {
    return { eligible: false, reason: "Offer is valid for first-time customers only." };
  }
  if (
    rule === "RETURNING_CUSTOMERS" &&
    !priorValidBookings.some((b) => b.status === "COMPLETED" && b.payment_status === "PAID")
  ) {
    return { eligible: false, reason: "Offer is valid for returning customers only." };
  }
  if (rule === "QUALIFIED_ONLY") {
    const trigCats = Array.isArray(offer.trigger_service_categories)
      ? offer.trigger_service_categories.map(Number)
      : [];
    const trigSvcs = Array.isArray(offer.trigger_services) ? offer.trigger_services.map(Number) : [];
    const qualified = priorValidBookings.some((b) => {
      if (b.status !== "COMPLETED" || (offer.require_paid_for_trigger !== false && b.payment_status !== "PAID")) {
        return false;
      }
      if (trigCats.length === 0 && trigSvcs.length === 0) return true;
      return (b.items || []).some((it) => {
        if (trigSvcs.includes(Number(it.service))) return true;
        const svcObj = (state.services || []).find((s) => Number(s.id) === Number(it.service));
        return svcObj && trigCats.includes(Number(svcObj.category));
      });
    });
    if (!qualified) {
      return { eligible: false, reason: "Complete an eligible service first to unlock this offer." };
    }
  }

  if (offer.per_customer_limit && (authUser || guestPhone || guestEmail)) {
    const usedByMe = priorValidBookings.filter((b) => b.offer_snapshot?.id === offer.id).length;
    if (usedByMe >= Number(offer.per_customer_limit)) {
      return { eligible: false, reason: "Per-customer offer limit reached." };
    }
  }
  return { eligible: true, reason: "" };
}

function computeCheckoutPricing(
  state,
  authUser,
  subtotal,
  offerId,
  creditsToRedeem,
  ctx = {}
) {
  const candidate = offerId
    ? state.available_offers.find((o) => o.id === Number(offerId))
    : null;
  const elig = candidate
    ? evaluateOfferEligibility(candidate, authUser, subtotal, state, ctx)
    : { eligible: false, reason: "" };
  const offer = elig.eligible ? candidate : null;
  let offerDiscount = 0;
  if (offer) {
    const mode = offer.discount_type || offer.discount_mode || "PERCENTAGE";
    if (mode === "PERCENTAGE") {
      offerDiscount = (subtotal * Number(offer.discount_value || 0)) / 100;
      if (offer.max_discount_amount) {
        offerDiscount = Math.min(offerDiscount, Number(offer.max_discount_amount));
      }
    } else {
      offerDiscount = Number(offer.discount_value || 0);
    }
    offerDiscount = Math.min(subtotal, Math.max(0, offerDiscount));
  }
  const wallet = authUser ? state.credits_wallets[String(authUser.id)] : null;
  const availCredits = Number(wallet?.available_balance || 0);
  const creditValue = Math.max(0.01, Number(state.loyalty_config?.credit_monetary_value || 1));
  const maxPct = Number(state.loyalty_config?.max_redemption_percent || 30);
  const maxByBillRupees = Math.max(0, ((subtotal - offerDiscount) * maxPct) / 100);
  const maxRedeemable = Math.min(availCredits, maxByBillRupees / creditValue);
  const reqCredits = Math.min(maxRedeemable, Math.max(0, Number(creditsToRedeem || 0)));
  const creditsDiscount = Number((reqCredits * creditValue).toFixed(2));
  const afterDiscount = Math.max(0, subtotal - offerDiscount - creditsDiscount);
  let pickupFee = 0;
  let pickupDistanceKm = null;
  let pickupFreeReason = "";
  let pickupBlockedReason = "";
  if (ctx.pickupDropPreference === "PICKUP_AND_DROP") {
    const activePass = authUser
      ? (state.memberships || []).find(
          (m) => Number(m.customer_id) === Number(authUser.id) && m.status === "ACTIVE"
        )
      : null;
    const gLat = Number(state.settings?.garage_lat ?? 12.9784);
    const gLng = Number(state.settings?.garage_lng ?? 77.6408);
    const cLat = ctx.pickupLat !== undefined && ctx.pickupLat !== null && ctx.pickupLat !== "" ? Number(ctx.pickupLat) : NaN;
    const cLng = ctx.pickupLng !== undefined && ctx.pickupLng !== null && ctx.pickupLng !== "" ? Number(ctx.pickupLng) : NaN;
    if (Number.isFinite(gLat) && Number.isFinite(gLng) && Number.isFinite(cLat) && Number.isFinite(cLng)) {
      const toRad = (deg) => (deg * Math.PI) / 180;
      const R = 6371;
      const dLat = toRad(cLat - gLat);
      const dLon = toRad(cLng - gLng);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(gLat)) * Math.cos(toRad(cLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const roadFactor = Math.max(1, Number(state.settings?.pickup_road_factor ?? 1.25));
      pickupDistanceKm = Number((R * c * roadFactor).toFixed(1));
    }

    const allowedRaw = String(state.settings?.pickup_allowed_pincodes || "").trim();
    const cleanPincode = String(ctx.pickupPincode || "").replace(/\D/g, "").slice(0, 6);
    if (allowedRaw && cleanPincode) {
      const allowedList = allowedRaw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (allowedList.length > 0 && !allowedList.includes(cleanPincode)) {
        pickupBlockedReason = `Pincode ${cleanPincode} is outside our pickup service zone. Please choose Studio Drop-Off.`;
      }
    }

    const maxRadius = Math.max(1, Number(state.settings?.pickup_max_radius_km ?? 25));
    if (!pickupBlockedReason && pickupDistanceKm !== null && pickupDistanceKm > maxRadius) {
      pickupBlockedReason = `Your location is ${pickupDistanceKm} km away (max pickup radius: ${maxRadius} km). Please choose Studio Drop-Off.`;
    }

    const freeForPass = state.settings?.free_pickup_for_pass_holders !== false;
    const freeMin = Math.max(0, Number(state.settings?.free_pickup_min_bill ?? 1999));
    const baseFee = Math.max(0, Number(state.settings?.pickup_base_fee ?? state.settings?.pickup_drop_fee ?? 49));
    const baseKm = Math.max(0, Number(state.settings?.pickup_base_km ?? 2));
    const perKmRate = Math.max(0, Number(state.settings?.pickup_per_km_rate ?? 15));

    if (freeForPass && activePass) {
      pickupFee = 0;
      pickupFreeReason = "Free with Active Care Pass";
    } else if (freeMin > 0 && subtotal >= freeMin) {
      pickupFee = 0;
      pickupFreeReason = `Free on bills ₹${freeMin}+`;
    } else if (pickupDistanceKm !== null) {
      const extraKm = Math.max(0, pickupDistanceKm - baseKm);
      pickupFee = Math.round(baseFee + extraKm * perKmRate);
    } else {
      pickupFee = Math.max(0, Number(state.settings?.pickup_drop_fee ?? baseFee));
    }
  }
  const taxable = afterDiscount + pickupFee;
  const taxRate = Number(state.settings?.tax_percentage || 18);
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));
  const freePickupMinBill = Math.max(0, Number(state.settings?.free_pickup_min_bill ?? 1999));
  const amountForFreePickup =
    ctx.pickupDropPreference === "PICKUP_AND_DROP" &&
    !pickupBlockedReason &&
    pickupFee > 0 &&
    freePickupMinBill > subtotal
      ? Number((freePickupMinBill - subtotal).toFixed(2))
      : 0;

  return {
    offer,
    offerIneligibleReason: candidate && !elig.eligible ? elig.reason : "",
    rejectedOfferTitle: candidate && !elig.eligible ? candidate.title : "",
    offerDiscount,
    availCredits,
    maxRedeemable,
    reqCredits,
    creditsDiscount,
    pickupFee,
    pickupDistanceKm,
    pickupFreeReason,
    pickupBlockedReason,
    amountForFreePickup,
    taxRate,
    taxAmount,
    totalAmount,
  };
}

function refundBookingCredits(state, booking, reasonNote = "Booking cancelled") {
  const redeemed = Number(booking.credits_redeemed || 0);
  if (redeemed <= 0 || booking.credits_refunded || !booking.customer) return;
  const key = String(booking.customer);
  const w = state.credits_wallets[key];
  if (!w) return;
  const nextBal = Number(w.available_balance || 0) + redeemed;
  w.available_balance = nextBal.toFixed(2);
  w.lifetime_redeemed = Math.max(0, Number(w.lifetime_redeemed || 0) - redeemed).toFixed(2);
  w.updated_at = new Date().toISOString();
  w.transactions.unshift({
    id: Date.now(),
    transaction_type: "REFUNDED",
    amount: redeemed.toFixed(2),
    balance_after: w.available_balance,
    description: `Credits refunded for ${booking.booking_reference} (${reasonNote})`,
    booking_reference: booking.booking_reference,
    invoice_number: `INV-${booking.booking_reference}`,
    expires_at: null,
    created_at: new Date().toISOString(),
  });
  booking.credits_refunded = true;
}

function awardCompletionCredits(state, booking) {
  if (
    booking.status !== "COMPLETED" ||
    booking.payment_status !== "PAID" ||
    booking.credits_awarded ||
    !booking.customer ||
    state.loyalty_config?.is_enabled === false
  ) {
    return;
  }
  const unitAmt = Math.max(1, Number(state.loyalty_config?.spend_unit_amount || 100));
  const perUnit = Number(state.loyalty_config?.credits_per_unit || 10);
  const earned = Math.floor((Number(booking.total_amount || 0) / unitAmt) * perUnit);
  if (earned <= 0) return;

  const key = String(booking.customer);
  const w = state.credits_wallets[key] || {
    available_balance: "0.00",
    reserved_balance: "0.00",
    lifetime_earned: "0.00",
    lifetime_redeemed: "0.00",
    updated_at: new Date().toISOString(),
    transactions: [],
  };
  const nextBal = Number(w.available_balance || 0) + earned;
  w.available_balance = nextBal.toFixed(2);
  w.lifetime_earned = (Number(w.lifetime_earned || 0) + earned).toFixed(2);
  w.updated_at = new Date().toISOString();
  w.transactions.unshift({
    id: Date.now(),
    transaction_type: "EARNED",
    amount: earned.toFixed(2),
    balance_after: w.available_balance,
    description: `Earned from completed service ${booking.booking_reference}`,
    booking_reference: booking.booking_reference,
    invoice_number: `INV-${booking.booking_reference}`,
    expires_at: null,
    created_at: new Date().toISOString(),
  });
  state.credits_wallets[key] = w;
  booking.credits_earned = String(earned);
  booking.credits_awarded = true;

  // Unlock pending welcome bonus on first paid completion
  if (w.welcome_bonus_unlocked === false && Number(w.reserved_balance || 0) > 0) {
    const welcomeBonus = Number(w.reserved_balance || 0);
    w.available_balance = (Number(w.available_balance || 0) + welcomeBonus).toFixed(2);
    w.reserved_balance = "0.00";
    w.lifetime_earned = (Number(w.lifetime_earned || 0) + welcomeBonus).toFixed(2);
    w.welcome_bonus_unlocked = true;
    w.updated_at = new Date().toISOString();
    w.transactions.unshift({
      id: Date.now() + Math.floor(Math.random() * 1000),
      transaction_type: "EARNED",
      amount: welcomeBonus.toFixed(2),
      balance_after: w.available_balance,
      description: `Welcome Bonus Unlocked (${booking.booking_reference})`,
      booking_reference: booking.booking_reference,
      invoice_number: null,
      expires_at: null,
      created_at: new Date().toISOString(),
    });
  }

  // Award ₹200 referral bonus to both referred customer and referrer on first paid completion
  const custUser = state.users?.find((u) => Number(u.id) === Number(booking.customer));
  if (custUser?.referred_by_user_id && !custUser.referral_rewarded) {
    const bonus = 200;
    const creditWalletBonus = (targetId, desc) => {
      const tKey = String(targetId);
      const tw = state.credits_wallets[tKey] || {
        available_balance: "0.00",
        reserved_balance: "0.00",
        lifetime_earned: "0.00",
        lifetime_redeemed: "0.00",
        updated_at: new Date().toISOString(),
        transactions: [],
      };
      tw.available_balance = (Number(tw.available_balance || 0) + bonus).toFixed(2);
      tw.lifetime_earned = (Number(tw.lifetime_earned || 0) + bonus).toFixed(2);
      tw.updated_at = new Date().toISOString();
      tw.transactions.unshift({
        id: Date.now() + Math.floor(Math.random() * 1000),
        transaction_type: "EARNED",
        amount: bonus.toFixed(2),
        balance_after: tw.available_balance,
        description: desc,
        booking_reference: booking.booking_reference,
        invoice_number: null,
        expires_at: null,
        created_at: new Date().toISOString(),
      });
      state.credits_wallets[tKey] = tw;
    };
    creditWalletBonus(custUser.id, `Referral Welcome Bonus (${booking.booking_reference})`);
    creditWalletBonus(custUser.referred_by_user_id, `Friend Referral Bonus (${custUser.first_name || "Driver"})`);
    custUser.referral_rewarded = true;
  }
}

  if (route === "/bookings/checkout-preview/" && method === "POST") {
    const reqSvcs = body.services || [];
    let subtotal = 0;
    for (const item of reqSvcs) {
      const svc = state.services.find((s) => s.id === item.service_id);
      if (svc) {
        subtotal += Number(svc.base_price || 0);
        for (const aid of item.addon_ids || []) {
          const addon = (svc.addons || []).find((a) => a.id === aid);
          if (addon) subtotal += Number(addon.price || 0);
        }
      }
    }
    const serviceIds = reqSvcs.map((i) => Number(i.service_id)).filter(Boolean);
    const resolvedVtObj = (state.vehicle_types || []).find(
      (v) => v.slug === body.vehicle_type_slug
    );
    const resolvedVtId = body.vehicle_type_id
      ? Number(body.vehicle_type_id)
      : resolvedVtObj
      ? Number(resolvedVtObj.id)
      : null;
    let previewLat = body.pickup_lat ?? null;
    let previewLng = body.pickup_lng ?? null;
    const previewPincode = String(body.pickup_pincode || "").replace(/\D/g, "").slice(0, 6);
    if (
      body.pickup_drop_preference === "PICKUP_AND_DROP" &&
      previewPincode.length === 6 &&
      (previewLat === null || previewLat === "" || previewLng === null || previewLng === "")
    ) {
      const geo = await lookupPincodeCoords(previewPincode);
      if (geo.lat && geo.lng) {
        previewLat = geo.lat;
        previewLng = geo.lng;
      }
    }
    const offerCtx = {
      serviceIds,
      vehicleTypeId: resolvedVtId,
      guestPhone: body.guest_phone || "",
      guestEmail: body.guest_email || "",
      pickupDropPreference: body.pickup_drop_preference || "DROP_OFF",
      pickupPincode: previewPincode,
      pickupLat: previewLat,
      pickupLng: previewLng,
    };
    const couponCodeRaw = String(body.coupon_code || "").trim().toUpperCase();
    let effectiveOfferId = body.offer_id || null;
    let couponNotFound = false;
    if (couponCodeRaw) {
      const matchedCoupon = (state.available_offers || []).find((o) => {
        const c1 = String(o.coupon_code || o.code || "").trim().toUpperCase();
        const c2 = String(o.title || "").trim().toUpperCase();
        return (c1 && c1 === couponCodeRaw) || c2 === couponCodeRaw;
      });
      if (matchedCoupon) {
        effectiveOfferId = matchedCoupon.id;
      } else {
        couponNotFound = true;
        effectiveOfferId = null;
      }
    }
    const p = computeCheckoutPricing(state, authUser, subtotal, effectiveOfferId, body.credits_to_redeem, offerCtx);
    const nowMs = Date.now();
    const eligibleOffers = [];
    const ineligibleOffers = [];
    for (const off of state.available_offers || []) {
      const isLiveOffer =
        off.is_active !== false &&
        (!off.start_at || nowMs >= new Date(off.start_at).getTime()) &&
        (!off.end_at || nowMs <= new Date(off.end_at).getTime());
      if (!isLiveOffer) continue;
      const ev = evaluateOfferEligibility(off, authUser, subtotal, state, offerCtx);
      if (ev.eligible) {
        eligibleOffers.push(off);
      } else {
        ineligibleOffers.push({
          ...off,
          ineligible_reason: ev.reason || "Not applicable on selected service.",
        });
      }
    }
    const activePass = authUser
      ? (state.memberships || []).find(
          (m) => Number(m.customer_id) === Number(authUser.id) && m.status === "ACTIVE"
        )
      : null;
    return res.status(200).json({
      subtotal: subtotal.toFixed(2),
      applied_offer_id: p.offer ? p.offer.id : null,
      applied_offer_title: p.offer ? p.offer.title : null,
      offer_ineligible_reason: couponNotFound
        ? "Invalid coupon code. Please check and try again."
        : p.offerIneligibleReason || "",
      rejected_offer_title: couponNotFound ? couponCodeRaw : p.rejectedOfferTitle || "",
      offer_discount_amount: p.offerDiscount.toFixed(2),
      available_credits: p.availCredits.toFixed(2),
      max_redeemable_credits: p.maxRedeemable.toFixed(2),
      credit_monetary_value: String(state.loyalty_config?.credit_monetary_value || "1.00"),
      max_redemption_percent: String(state.loyalty_config?.max_redemption_percent || "30.00"),
      redemption_blocked_reason: "",
      credits_redeemed: p.reqCredits.toFixed(2),
      credits_discount_amount: p.creditsDiscount.toFixed(2),
      pickup_fee: p.pickupFee.toFixed(2),
      pickup_distance_km: p.pickupDistanceKm,
      pickup_free_reason: p.pickupFreeReason || "",
      pickup_blocked_reason: p.pickupBlockedReason || "",
      amount_for_free_pickup: p.amountForFreePickup || 0,
      active_care_pass: activePass
        ? { plan_name: activePass.plan_name, expires_at: activePass.expires_at }
        : null,
      tax_rate: String(p.taxRate),
      tax_amount: p.taxAmount.toFixed(2),
      total_amount: p.totalAmount.toFixed(2),
      eligible_offers: eligibleOffers,
      ineligible_offers: ineligibleOffers,
    });
  }

  if (route === "/bookings/" && method === "POST") {
    if (!checkRateLimit(req, "booking", 6, 60000)) {
      return res.status(429).json({ detail: "Too many booking requests. Please wait a minute and try again." });
    }
    const rawUtrCheck = String(body.payment_reference || "").trim().toUpperCase();
    if (rawUtrCheck) {
      if (!/^[A-Z0-9]{8,24}$/.test(rawUtrCheck)) {
        return res.status(400).json({ detail: "Please enter a valid 8–24 character alphanumeric UPI / UTR reference number." });
      }
      const dupUtr = (state.bookings || []).some(
        (b) => !["CANCELLED", "REJECTED"].includes(b.status) && String(b.payment_reference || "").toUpperCase() === rawUtrCheck
      );
      if (dupUtr) {
        return res.status(400).json({ detail: "This UPI / UTR reference has already been used for another booking." });
      }
    }
    if (
      state.settings?.require_payment_before_booking &&
      (body.payment_method === "ONLINE" || body.payment_method === "DEPOSIT") &&
      !rawUtrCheck
    ) {
      return res.status(400).json({ detail: "Please enter your UPI / UTR reference number after completing payment." });
    }
    const reqSvcs = body.services || [];
    if (reqSvcs.length === 0) {
      return res.status(400).json({ detail: "Please select at least one service." });
    }
    if (!body.scheduled_date || !body.start_time) {
      return res.status(400).json({ detail: "Scheduled date and start time are required." });
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    if (String(body.scheduled_date) < todayStr) {
      return res.status(400).json({ detail: "Cannot book a past date." });
    }
    const rawGuestName = String(body.guest_name || authUser?.first_name || "").trim();
    const rawGuestPhone = String(body.guest_phone || authUser?.phone || "").trim();
    const rawGuestEmail = String(body.guest_email || authUser?.email || "").trim();
    if (!rawGuestName) {
      return res.status(400).json({ detail: "Customer name is required." });
    }
    if (rawGuestPhone.replace(/\D/g, "").length < 10) {
      return res.status(400).json({ detail: "A valid 10-digit mobile number is required." });
    }
    if (rawGuestEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawGuestEmail)) {
      return res.status(400).json({ detail: "Please provide a valid email address." });
    }
    const reqVt = state.vehicle_types.find((t) => t.slug === body.vehicle_type_slug);
    let subtotal = 0;
    let totalDur = 0;
    const items = [];
    for (const item of reqSvcs) {
      const svc = state.services.find((s) => s.id === item.service_id);
      if (!svc) continue;
      if (
        reqVt &&
        Array.isArray(svc.compatible_vehicle_types) &&
        svc.compatible_vehicle_types.length > 0 &&
        !svc.compatible_vehicle_types.map(Number).includes(Number(reqVt.id))
      ) {
        return res.status(400).json({
          detail: `"${svc.name}" is not compatible with ${reqVt.name}.`,
        });
      }
      let lineTotal = Number(svc.base_price || 0);
      let lineDur = Number(svc.estimated_duration_minutes || 30);
      const chosenAddons = [];
      for (const aid of item.addon_ids || []) {
        const addon = (svc.addons || []).find((a) => a.id === aid);
        if (addon) {
          lineTotal += Number(addon.price || 0);
          lineDur += Number(addon.duration_minutes || 0);
          chosenAddons.push({ id: addon.id, name: addon.name, price: addon.price });
        }
      }
      subtotal += lineTotal;
      totalDur += lineDur;
      items.push({
        id: items.length + 1,
        service: svc.id,
        service_name_snapshot: svc.name,
        pricing_type_snapshot: svc.pricing_type || "FIXED",
        base_price_snapshot: String(svc.base_price),
        duration_snapshot: lineDur,
        addons_snapshot: chosenAddons,
        line_total: lineTotal.toFixed(2),
      });
    }
    if (items.length === 0) {
      return res.status(400).json({ detail: "No valid services selected." });
    }
    const pendingForCaller = (state.bookings || []).filter(
      (b) =>
        b.status === "PENDING" &&
        bookingMatchesIdentity(b, authUser, rawGuestPhone, rawGuestEmail)
    ).length;
    if (pendingForCaller >= 3) {
      return res.status(429).json({
        detail: "You already have 3 pending booking requests awaiting confirmation.",
      });
    }
    const reqVtSlug = body.vehicle_type_slug || "";
    const availSlots = computeSlots(body.scheduled_date, totalDur, state, reqVtSlug);
    const reqStart = String(body.start_time).length === 5 ? `${body.start_time}:00` : String(body.start_time);
    const slotMatch = availSlots.find((s) => s.start_time === reqStart && s.is_available !== false);
    if (!slotMatch) {
      return res.status(409).json({ detail: "Selected slot is no longer available or is blocked." });
    }
    const pickupPref = body.pickup_drop_preference === "PICKUP_AND_DROP" ? "PICKUP_AND_DROP" : "DROP_OFF";
    const pickupAddress = String(body.pickup_address || authUser?.customer_profile?.address || "").trim().slice(0, 240);
    const pickupPincode = String(body.pickup_pincode || "").replace(/\D/g, "").slice(0, 6);
    if (pickupPref === "PICKUP_AND_DROP" && !pickupAddress) {
      return res.status(400).json({ detail: "Pickup address and landmark are required for Pickup & Drop." });
    }
    let resolvedPickupLat = body.pickup_lat ?? null;
    let resolvedPickupLng = body.pickup_lng ?? null;
    if (pickupPref === "PICKUP_AND_DROP") {
      if (pickupPincode.length === 6 && (resolvedPickupLat === null || resolvedPickupLat === "" || resolvedPickupLng === null || resolvedPickupLng === "")) {
        const geo = await lookupPincodeCoords(pickupPincode);
        if (geo.lat && geo.lng) {
          resolvedPickupLat = geo.lat;
          resolvedPickupLng = geo.lng;
        }
      }
      if (resolvedPickupLat === null || resolvedPickupLat === "" || resolvedPickupLng === null || resolvedPickupLng === "") {
        return res.status(400).json({
          detail:
            pickupPincode.length === 6
              ? "Unable to verify pickup pincode distance. Please check the pincode or use Detect GPS Location."
              : "Please enter a valid 6-digit pickup pincode or use Detect GPS Location to verify pickup distance.",
        });
      }
    }
    const pickupPin = pickupPref === "PICKUP_AND_DROP" ? String(crypto.randomInt(100000, 1000000)) : "";
    const dropPin = pickupPref === "PICKUP_AND_DROP" ? String(crypto.randomInt(100000, 1000000)) : "";
    const pricing = computeCheckoutPricing(state, authUser, subtotal, body.offer_id, body.credits_to_redeem, {
      serviceIds: items.map((i) => Number(i.service)),
      vehicleTypeId: body.vehicle_type_id ? Number(body.vehicle_type_id) : null,
      guestPhone: rawGuestPhone,
      guestEmail: rawGuestEmail,
      pickupDropPreference: pickupPref,
      pickupPincode,
      pickupLat: resolvedPickupLat,
      pickupLng: resolvedPickupLng,
    });
    if (pickupPref === "PICKUP_AND_DROP" && pricing.pickupBlockedReason) {
      return res.status(400).json({ detail: pricing.pickupBlockedReason });
    }
    const ref = `AXN-${(body.scheduled_date || new Date().toISOString().slice(0, 10)).replaceAll("-", "")}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const nowIso = new Date().toISOString();
    let linkedVehicleId = body.vehicle_id || null;
    const cleanReg = String(body.registration_number || "").trim().toUpperCase();
    if (authUser && body.save_vehicle && !linkedVehicleId && (body.brand || body.model || cleanReg)) {
      const authEmail = authUser.email.toLowerCase();
      const dupVeh = state.vehicles.find(
        (v) =>
          (v.customer === authUser.id || String(v.customer_email || "").toLowerCase() === authEmail) &&
          cleanReg &&
          String(v.registration_number || "").trim().toUpperCase() === cleanReg
      );
      if (dupVeh) {
        linkedVehicleId = dupVeh.id;
      } else {
        const vtObj = state.vehicle_types.find((t) => t.slug === body.vehicle_type_slug) || state.vehicle_types[0];
        const savedVeh = {
          id: Date.now() + 1,
          customer: authUser.id,
          customer_email: authUser.email,
          vehicle_type: vtObj.id,
          vehicle_type_name: vtObj.name,
          vehicle_type_slug: vtObj.slug,
          brand: String(body.brand || "Vehicle").trim(),
          model: String(body.model || "").trim(),
          registration_number: cleanReg,
          fuel_type: String(body.fuel_type || "").trim(),
          size_category: String(body.size_category || "").trim(),
          notes: "",
          created_at: nowIso,
        };
        state.vehicles.push(savedVeh);
        linkedVehicleId = savedVeh.id;
      }
    }

    const newBooking = {
      id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
      version: 1,
      updated_at: nowIso,
      booking_reference: ref,
      customer: authUser?.id || null,
      customer_email: authUser?.email || rawGuestEmail || "",
      vehicle: linkedVehicleId,
      vehicle_snapshot: {
        brand: String(body.brand || "Vehicle").trim(),
        model: String(body.model || "").trim(),
        registration_number: cleanReg,
        vehicle_type: body.vehicle_type_slug || "car",
        vehicle_type_name: body.vehicle_type_slug || "Car",
      },
      guest_name: rawGuestName,
      guest_phone: rawGuestPhone,
      guest_email: rawGuestEmail,
      scheduled_date: body.scheduled_date,
      start_time: slotMatch.start_time,
      end_time: slotMatch.end_time,
      total_duration_minutes: totalDur,
      assigned_bay: 1,
      assigned_bay_name: slotMatch.bay_name || "Express Wash Bay",
      status: "PENDING",
      payment_status: "PENDING",
      payment_method: body.payment_method || "PAY_AT_GARAGE",
      payment_reference: String(body.payment_reference || "").trim().toUpperCase().slice(0, 24),
      pickup_drop_preference: pickupPref,
      pickup_address: pickupAddress,
      pickup_pincode: pickupPincode,
      pickup_lat: body.pickup_lat ?? null,
      pickup_lng: body.pickup_lng ?? null,
      pickup_distance_km: pricing.pickupDistanceKm,
      pickup_fee: pricing.pickupFee.toFixed(2),
      pickup_pin: pickupPin,
      drop_pin: dropPin,
      pickup_pin_verified: false,
      drop_pin_verified: false,
      pickup_pin_attempts: 0,
      drop_pin_attempts: 0,
      pickup_pin_locked_until: null,
      drop_pin_locked_until: null,
      pickup_dispatch:
        pickupPref === "PICKUP_AND_DROP"
          ? {
              driver_name: "",
              driver_phone: "",
              stage: "SCHEDULED",
              odometer_km: "",
              fuel_level: "",
              delivered_at: null,
              updated_at: nowIso,
            }
          : undefined,
      problem_description: body.problem_description || "",
      customer_notes: body.customer_notes || "",
      internal_notes: "",
      rejection_reason: "",
      offer_snapshot: pricing.offer ? { id: pricing.offer.id, title: pricing.offer.title } : null,
      subtotal_amount: subtotal.toFixed(2),
      offer_discount_amount: pricing.offerDiscount.toFixed(2),
      discount_amount: pricing.offerDiscount.toFixed(2),
      credits_redeemed: pricing.reqCredits.toFixed(2),
      credits_discount_amount: pricing.reqCredits.toFixed(2),
      tax_amount: pricing.taxAmount.toFixed(2),
      total_amount: pricing.totalAmount.toFixed(2),
      credits_earned: "0",
      credits_awarded: false,
      items,
      activities: [
        {
          id: 1,
          action: "BOOKING_CREATED",
          note: body.payment_reference
            ? `Booking created. Customer submitted UPI/UTR Ref: ${String(body.payment_reference).trim().slice(0, 64)}`
            : "Booking created.",
          actor_name: body.guest_name || authUser?.first_name || "Guest",
          created_at: nowIso,
        },
      ],
      whatsapp_logs: [],
      notifications: [],
      created_at: nowIso,
    };
    if (pricing.reqCredits > 0 && authUser) {
      const wKey = String(authUser.id);
      const w = state.credits_wallets[wKey];
      if (w) {
        const nextBal = Math.max(0, Number(w.available_balance || 0) - pricing.reqCredits);
        w.available_balance = nextBal.toFixed(2);
        w.lifetime_redeemed = (Number(w.lifetime_redeemed || 0) + pricing.reqCredits).toFixed(2);
        w.updated_at = nowIso;
        w.transactions.unshift({
          id: Date.now(),
          transaction_type: "REDEEMED",
          amount: (-pricing.reqCredits).toFixed(2),
          balance_after: w.available_balance,
          description: `Redeemed on booking ${ref}`,
          booking_reference: ref,
          invoice_number: `INV-${ref}`,
          expires_at: null,
          created_at: nowIso,
        });
      }
    }
    state.bookings.unshift(newBooking);
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `New Booking (${newBooking.booking_reference})`,
      body: `${newBooking.guest_name} booked ${newBooking.vehicle_snapshot?.brand || "vehicle"} for ${newBooking.scheduled_date} ${newBooking.start_time?.slice(0, 5) || ""}`,
      url: "/owner",
      tag: `axion-new-${newBooking.booking_reference}`,
    });
    setBookingsCookie(res, state, authUser, authUser ? null : newBooking.booking_reference);
    return res.status(201).json(newBooking);
  }

  const sanitizeBookingForStaff = (booking) => {
    if (!booking || typeof booking !== "object") return booking;
    const { pickup_pin, drop_pin, ...safe } = booking;
    return {
      ...safe,
      has_pickup_pin: Boolean(pickup_pin),
      has_drop_pin: Boolean(drop_pin),
      pickup_pin_verified: Boolean(booking.pickup_pin_verified),
      drop_pin_verified: Boolean(booking.drop_pin_verified),
      pickup_pin_attempts: Number(booking.pickup_pin_attempts || 0),
      drop_pin_attempts: Number(booking.drop_pin_attempts || 0),
      pickup_pin_locked_until: booking.pickup_pin_locked_until || null,
      drop_pin_locked_until: booking.drop_pin_locked_until || null,
      customer_push_enabled: getCustomerPushSubscriptions(state, booking).length > 0,
    };
  };
  const isValidImagePayload = (v) =>
    !v ||
    (typeof v === "string" &&
      v.length < 480000 &&
      (v.startsWith("data:image/") || v.startsWith("/images/") || v.startsWith("https://")));

  if (route === "/bookings/track/" && method === "POST") {
    const ref = String(body.booking_reference || "").trim().replace(/^#/, "").toUpperCase();
    const contact = String(body.verification_contact || "").trim();
    const match = state.bookings.find((b) => {
      if (b.booking_reference.toUpperCase() !== ref) return false;
      const isStaffOrOwner =
        authUser &&
        (["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role) || bookingBelongsToUser(b, authUser));
      if (isStaffOrOwner) return true;
      return Boolean(contact && matchesBookingContact(b, contact, state));
    });
    if (!match) {
      return res.status(404).json({ detail: "Booking reference or contact did not match." });
    }
    setBookingsCookie(res, state, authUser, match.booking_reference);
    const isStaffViewer =
      authUser &&
      ["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role) &&
      !bookingBelongsToUser(match, authUser);
    return res.status(200).json(isStaffViewer ? sanitizeBookingForStaff(match) : match);
  }

  if (route === "/bookings/track/submit-utr/" && method === "POST") {
    const ref = String(body.booking_reference || "").trim().replace(/^#/, "").toUpperCase();
    const contact = String(body.verification_contact || "").trim();
    const rawUtr = String(body.payment_reference || "").trim().toUpperCase();
    const match = state.bookings.find((b) => {
      if (b.booking_reference.toUpperCase() !== ref) return false;
      const isStaffOrOwner =
        authUser &&
        (["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role) || bookingBelongsToUser(b, authUser));
      if (isStaffOrOwner) return true;
      return Boolean(contact && matchesBookingContact(b, contact, state));
    });
    if (!match) {
      return res.status(404).json({ detail: "Booking reference or contact did not match." });
    }
    if (!/^[A-Z0-9]{8,24}$/.test(rawUtr)) {
      return res.status(400).json({ detail: "Please enter a valid 8–24 character alphanumeric UPI / UTR reference number." });
    }
    const dupUtr = (state.bookings || []).some(
      (b) =>
        String(b.id) !== String(match.id) &&
        !["CANCELLED", "REJECTED"].includes(b.status) &&
        String(b.payment_reference || "").toUpperCase() === rawUtr
    );
    if (dupUtr) {
      return res.status(400).json({ detail: "This UPI / UTR reference has already been used for another booking." });
    }
    match.payment_reference = rawUtr;
    match.updated_at = new Date().toISOString();
    match.activities = Array.isArray(match.activities) ? match.activities : [];
    match.activities.unshift({
      id: Date.now(),
      action: "UTR_SUBMITTED",
      note: `Customer submitted UPI/UTR Ref: ${rawUtr}`,
      actor_name: match.guest_name || "Customer",
      created_at: match.updated_at,
    });
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `UTR Submitted (${match.booking_reference})`,
      body: `${match.guest_name || "Customer"} submitted UPI UTR ${rawUtr} (${
        state.settings?.currency_symbol || "₹"
      }${Number(match.total_amount || 0).toLocaleString()}). Tap to verify & mark Paid.`,
      url: "/owner",
      tag: `axion-utr-${match.booking_reference}`,
    });
    return res.status(200).json(match);
  }

  if (route.match(/^\/customer\/invoices\/[^/]+\/pdf\/$/) && method === "GET") {
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const contact = url.searchParams.get("contact") || "";
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking) return res.status(404).json({ detail: "Booking not found." });
    const authorized =
      (authUser && (["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role) || bookingBelongsToUser(booking, authUser))) ||
      (contact && matchesBookingContact(booking, contact, state));
    if (!authorized) {
      return res.status(401).json({ detail: "Authentication or verification contact required." });
    }
    const pdfBuffer = buildCorporateInvoicePdf(booking, state.settings || {});
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="Axion-Invoice-${ref}.pdf"`);
    return res.status(200).send(pdfBuffer);
  }

  if (route.match(/^\/customer\/invoices\/[^/]+\/$/) && method === "GET") {
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking) return res.status(404).json({ detail: "Invoice not found." });
    const isStaff = authUser && ["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role);
    if (!authUser || (!isStaff && !bookingBelongsToUser(booking, authUser))) {
      return res.status(403).json({ detail: "Not authorized to view this invoice." });
    }
    const totalAmt = Number(booking.total_amount || 0);
    const paidAmt = booking.payment_status === "PAID" ? totalAmt : Number(booking.amount_paid || 0);
    const balanceDue = Math.max(0, totalAmt - paidAmt);
    const taxRate = String(state.settings?.tax_percentage || booking.tax_rate || "18");
    return res.status(200).json({
      id: String(booking.id),
      invoice_number: `INV-${booking.booking_reference}`,
      booking_reference: booking.booking_reference,
      customer_name: booking.guest_name || "Valued Customer",
      customer_phone: booking.guest_phone || "",
      customer_snapshot: {
        name: booking.guest_name || "Valued Customer",
        phone: booking.guest_phone || "",
        email: booking.guest_email || booking.customer_email || "",
      },
      vehicle_snapshot: booking.vehicle_snapshot || {},
      scheduled_date: booking.scheduled_date,
      start_time: booking.start_time,
      assigned_bay_name: booking.assigned_bay_name || "Standard Bay",
      booking_status: booking.status,
      subtotal: booking.subtotal_amount || "0.00",
      offer_discount: booking.offer_discount_amount || booking.discount_amount || "0.00",
      credits_redeemed: booking.credits_redeemed || "0.00",
      credits_discount_amount: booking.credits_discount_amount || "0.00",
      tax_rate: taxRate,
      tax_amount: booking.tax_amount || "0.00",
      total_amount: booking.total_amount || "0.00",
      amount_paid: paidAmt.toFixed(2),
      balance_due: balanceDue.toFixed(2),
      credits_earned: String(booking.credits_earned || "0"),
      payment_status: booking.payment_status || "PENDING",
      payment_method: booking.payment_method || "PAY_AT_GARAGE",
      issued_at: booking.created_at || new Date().toISOString(),
      line_items_snapshot: (booking.items || []).map((it) => ({
        service_name: it.service_name_snapshot || "Service",
        unit_price: it.base_price_snapshot || it.line_total || "0.00",
        duration_minutes: it.duration_snapshot || 30,
        addons: it.addons_snapshot || [],
        line_total: it.line_total || "0.00",
      })),
    });
  }

  if (route.match(/^\/invoices\/verify\/[^/]+\/$/) && method === "GET") {
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking) return res.status(404).json({ detail: "Invoice record not found." });
    return res.status(200).json({
      verified: true,
      invoice_number: `INV-${booking.booking_reference}`,
      booking_reference: booking.booking_reference,
      status: booking.status,
      payment_status: booking.payment_status,
      total_amount: booking.total_amount,
      issued_at: booking.created_at,
      garage_name: state.settings?.garage_name || "Axion Autoworks",
    });
  }
  if (route === "/support/callback/" && method === "POST") {
    if (!checkRateLimit(req, "callback", 10, 60000)) {
      return res.status(429).json({ detail: "Too many support requests. Please wait a minute." });
    }
    const name = String(body.name || authUser?.first_name || "").trim();
    const phone = String(body.phone || authUser?.phone || "").trim();
    const message = String(body.message || "").trim();
    if (!phone || !message) {
      return res.status(400).json({ detail: "Phone number and message are required." });
    }
    const ticket = {
      id: Date.now(),
      name: name || "Customer",
      phone,
      email: String(body.email || authUser?.email || "").trim(),
      booking_reference: String(body.booking_reference || "").trim().toUpperCase(),
      message: message.slice(0, 600),
      status: "OPEN",
      created_at: new Date().toISOString(),
    };
    state.support_requests.unshift(ticket);
    await saveStateAsync(state);
    return res.status(201).json(ticket);
  }
  // ---- CUSTOMER ROUTES ----
  if (route.startsWith("/customer/")) {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    if (authUser.role !== "CUSTOMER") {
      return res.status(403).json({
        detail: "Customer account required. Staff accounts cannot access customer portal.",
      });
    }
  }

  if (route === "/customer/vehicles/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const authEmail = authUser.email.toLowerCase();
    return res.status(200).json(
      state.vehicles.filter((v) =>
        v.customer_email
          ? v.customer_email.toLowerCase() === authEmail
          : v.customer === authUser.id
      )
    );
  }
  if (route === "/customer/vehicles/" && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const vt = state.vehicle_types.find((t) => t.id === Number(body.vehicle_type)) || state.vehicle_types[0];
    const v = {
      id: Date.now(),
      customer: authUser.id,
      customer_email: authUser.email,
      vehicle_type: vt.id,
      vehicle_type_name: vt.name,
      vehicle_type_slug: vt.slug,
      brand: body.brand || "",
      model: body.model || "",
      registration_number: body.registration_number || "",
      fuel_type: body.fuel_type || "",
      size_category: body.size_category || "",
      notes: body.notes || "",
      created_at: new Date().toISOString(),
    };
    state.vehicles.push(v);
    await saveStateAsync(state);
    return res.status(201).json(v);
  }
  if (route.startsWith("/customer/vehicles/") && method === "DELETE") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const vid = Number(route.split("/").filter(Boolean).pop());
    const authEmail = authUser.email.toLowerCase();
    state.vehicles = state.vehicles.filter(
      (v) => !(v.id === vid && (v.customer === authUser.id || String(v.customer_email || "").toLowerCase() === authEmail))
    );
    await saveStateAsync(state);
    return res.status(204).end();
  }
  if (route === "/customer/bookings/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(state.bookings.filter((b) => bookingBelongsToUser(b, authUser)));
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/cancel\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    if (["COMPLETED", "CANCELLED", "REJECTED"].includes(booking.status)) {
      return res.status(400).json({ detail: `Cannot cancel a ${booking.status} booking.` });
    }
    booking.status = "CANCELLED";
    refundBookingCredits(state, booking, body.reason || "Cancelled by customer");
    bumpBookingVersion(booking);
    booking.activities = booking.activities || [];
    booking.activities.unshift({
      id: nextActivityId(booking),
      action: "STATUS_CANCELLED",
      note: body.reason || "Cancelled by customer",
      actor_name: `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.email,
      created_at: new Date().toISOString(),
    });
    await saveStateAsync(state);
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(booking);
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/request-reschedule\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    bumpBookingVersion(booking);
    booking.activities = booking.activities || [];
    booking.activities.unshift({
      id: nextActivityId(booking),
      action: "RESCHEDULE_REQUESTED",
      note: `Requested ${body.requested_date || ""} ${body.requested_time || ""}${body.note ? ` — ${body.note}` : ""}`.trim(),
      actor_name: `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.email,
      created_at: new Date().toISOString(),
    });
    await saveStateAsync(state);
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(booking);
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/regenerate-pin\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    if (booking.pickup_drop_preference !== "PICKUP_AND_DROP") {
      return res.status(400).json({ detail: "Handover PIN is only applicable for Pickup & Drop bookings." });
    }
    const pinType = body.pin_type === "drop" ? "drop" : "pickup";
    const nowIso = new Date().toISOString();
    const actorName = `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.email;
    if (pinType === "pickup") {
      if (booking.pickup_pin_verified || !["PENDING", "ACCEPTED", "RESCHEDULED"].includes(booking.status)) {
        return res.status(400).json({ detail: "Pickup PIN can no longer be regenerated." });
      }
      booking.pickup_pin = String(crypto.randomInt(100000, 1000000));
      booking.pickup_pin_attempts = 0;
      booking.pickup_pin_locked_until = null;
    } else {
      if (booking.drop_pin_verified || booking.pickup_dispatch?.stage === "DELIVERED") {
        return res.status(400).json({ detail: "Drop-Off PIN can no longer be regenerated." });
      }
      booking.drop_pin = String(crypto.randomInt(100000, 1000000));
      booking.drop_pin_attempts = 0;
      booking.drop_pin_locked_until = null;
    }
    bumpBookingVersion(booking);
    booking.activities = booking.activities || [];
    booking.activities.unshift({
      id: nextActivityId(booking),
      action: pinType === "drop" ? "DROP_PIN_REGENERATED" : "PICKUP_PIN_REGENERATED",
      note: `Customer regenerated ${pinType === "drop" ? "Drop-Off Delivery" : "Pickup Handover"} PIN.`,
      actor_name: actorName,
      created_at: nowIso,
    });
    await saveStateAsync(state);
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(booking);
  }
  const respondToExtraItemRequest = (booking, reqId, decision, actorName, note = "") => {
    const reqList = Array.isArray(booking.extra_item_requests) ? booking.extra_item_requests : [];
    const reqItem = reqList.find((r) => String(r.id) === String(reqId));
    if (!reqItem) {
      return { ok: false, status: 404, detail: "Extra work request not found." };
    }
    if (reqItem.status !== "PENDING") {
      return { ok: false, status: 400, detail: `This request is already ${reqItem.status}.` };
    }
    const cleanDecision = String(decision || "").toUpperCase();
    if (!["APPROVE", "REJECT"].includes(cleanDecision)) {
      return { ok: false, status: 400, detail: "Decision must be APPROVE or REJECT." };
    }
    const nowIso = new Date().toISOString();
    const cleanNote = String(note || "").trim().slice(0, 200);
    if (cleanDecision === "APPROVE") {
      const itemQty = Math.max(1, Number(reqItem.qty || 1));
      if (reqItem.inventory_item_id) {
        const inv = (state.inventory || []).find(
          (x) => String(x.id) === String(reqItem.inventory_item_id)
        );
        if (inv) {
          if (Number(inv.stock_qty || 0) < itemQty) {
            return {
              ok: false,
              status: 400,
              detail: `Only ${inv.stock_qty} units of ${inv.name} in stock.`,
            };
          }
          inv.stock_qty = Number(inv.stock_qty) - itemQty;
          inv.used_count = Number(inv.used_count || 0) + itemQty;
          logStockMovement(state, {
            part: inv,
            delta: -itemQty,
            type: "JOB_CARD_CONSUME",
            refNo: booking.booking_reference,
            note: `Customer approved ${itemQty} unit(s) on booking ${booking.booking_reference}`,
            actor: actorName,
          });
          if (inv.stock_qty <= Number(inv.min_stock || 0)) {
            sendStaffPushNotification(state, {
              title: `Low Stock: ${inv.name}`,
              body: `${inv.name} (${inv.sku}) is down to ${inv.stock_qty} unit(s). Reorder recommended.`,
              url: "/owner",
              tag: `axion-low-stock-${inv.id}`,
            }).catch(() => {});
          }
        }
      }
      const price = Number(reqItem.price || 0);
      const durationMins = Math.max(5, Math.min(480, Number(reqItem.duration_minutes || 20)));
      booking.items = booking.items || [];
      booking.items.push({
        id: Date.now(),
        service: null,
        service_name_snapshot: reqItem.name,
        base_price_snapshot: price.toFixed(2),
        duration_snapshot: durationMins,
        addons_snapshot: [],
        ...(reqItem.warranty_label ? { warranty_label: reqItem.warranty_label } : {}),
        line_total: price.toFixed(2),
      });
      if (reqItem.warranty_label) booking.warranty_label = reqItem.warranty_label;
      const newSubtotal = booking.items.reduce((acc, it) => acc + Number(it.line_total || 0), 0);
      const offerDisc = Number(booking.offer_discount_amount || 0);
      const creditDisc = Number(booking.credits_discount_amount || 0);
      const taxable = Math.max(0, newSubtotal - offerDisc - creditDisc);
      const taxRate = Number(state.settings?.tax_percentage || 18);
      const taxAmt = (taxable * taxRate) / 100;
      booking.subtotal_amount = newSubtotal.toFixed(2);
      booking.tax_amount = taxAmt.toFixed(2);
      booking.total_amount = (taxable + taxAmt).toFixed(2);
      booking.total_duration_minutes = Number(booking.total_duration_minutes || 0) + durationMins;
      reqItem.status = "APPROVED";
      reqItem.responded_at = nowIso;
      reqItem.responded_by = actorName;
      reqItem.customer_note = cleanNote;
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "EXTRA_WORK_APPROVED",
        note: `Customer approved extra work/part: ${reqItem.name} (${state.settings?.currency_symbol || "₹"}${price.toFixed(2)})${cleanNote ? ` — "${cleanNote}"` : ""}`,
        actor_name: actorName,
        created_at: nowIso,
      });
    } else {
      reqItem.status = "REJECTED";
      reqItem.responded_at = nowIso;
      reqItem.responded_by = actorName;
      reqItem.customer_note = cleanNote;
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "EXTRA_WORK_REJECTED",
        note: `Customer rejected extra work/part: ${reqItem.name}${cleanNote ? ` — "${cleanNote}"` : ""}`,
        actor_name: actorName,
        created_at: nowIso,
      });
    }
    bumpBookingVersion(booking);
    return { ok: true };
  };
  if (route === "/bookings/track/respond-extra-item/" && method === "POST") {
    const ref = String(body.booking_reference || "").trim().replace(/^#/, "").toUpperCase();
    const contact = String(body.verification_contact || "").trim();
    const match = state.bookings.find((b) => {
      if (b.booking_reference.toUpperCase() !== ref) return false;
      if (authUser && bookingBelongsToUser(b, authUser)) return true;
      return Boolean(contact && matchesBookingContact(b, contact, state));
    });
    if (!match) {
      return res.status(404).json({ detail: "Booking reference or contact did not match." });
    }
    const actorName = match.guest_name || "Customer";
    const result = respondToExtraItemRequest(match, body.request_id, body.decision, actorName, body.note);
    if (!result.ok) {
      return res.status(result.status).json({ detail: result.detail });
    }
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `Extra Work ${String(body.decision || "").toUpperCase() === "APPROVE" ? "Approved" : "Rejected"} (${match.booking_reference})`,
      body: `${actorName} responded to extra work request on ${match.booking_reference}.`,
      url: "/owner",
      tag: `axion-extra-resp-${match.booking_reference}`,
    });
    setBookingsCookie(res, state, authUser, match.booking_reference);
    return res.status(200).json(match);
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/extra-items\/[^/]+\/respond\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const parts = route.split("/");
    const ref = decodeURIComponent(parts[3]).replace(/^#/, "").toUpperCase();
    const reqId = parts[5];
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    const actorName = `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.email;
    const result = respondToExtraItemRequest(booking, reqId, body.decision, actorName, body.note);
    if (!result.ok) {
      return res.status(result.status).json({ detail: result.detail });
    }
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `Extra Work ${String(body.decision || "").toUpperCase() === "APPROVE" ? "Approved" : "Rejected"} (${booking.booking_reference})`,
      body: `${actorName} responded to extra work request on ${booking.booking_reference}.`,
      url: "/owner",
      tag: `axion-extra-resp-${booking.booking_reference}`,
    });
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(booking);
  }
  const submitGoogleReviewClaim = (booking, reviewerName, screenshot, actorName) => {
    if (booking.status !== "COMPLETED" || booking.payment_status !== "PAID") {
      return {
        ok: false,
        status: 400,
        detail: "Google Review Coins can be claimed after service is Completed and Paid.",
      };
    }
    if (booking.google_review_claim?.status === "APPROVED") {
      return { ok: false, status: 400, detail: "Google Review Coins already credited for this booking." };
    }
    if (booking.google_review_claim?.status === "REVOKED") {
      return { ok: false, status: 400, detail: "Google Review claim for this booking was revoked by the garage." };
    }
    const thirtyDaysMs = 30 * 86400000;
    const targetEmail = String(booking.guest_email || "").trim().toLowerCase();
    const targetPhone10 = String(booking.guest_phone || "").replace(/\D/g, "").slice(-10);
    const recentReward = (state.bookings || []).some((b) => {
      if (String(b.id) === String(booking.id)) return false;
      if (b.google_review_claim?.status !== "APPROVED") return false;
      const claimedMs = Date.parse(b.google_review_claim.claimed_at || "");
      if (!Number.isFinite(claimedMs) || Date.now() - claimedMs > thirtyDaysMs) return false;
      if (booking.customer && b.customer && String(booking.customer) === String(b.customer)) return true;
      if (targetEmail && String(b.guest_email || "").trim().toLowerCase() === targetEmail) return true;
      if (targetPhone10.length === 10 && String(b.guest_phone || "").replace(/\D/g, "").slice(-10) === targetPhone10) return true;
      return false;
    });
    if (recentReward) {
      return {
        ok: false,
        status: 400,
        detail: "You already received a Google Review reward within the last 30 days.",
      };
    }
    const cleanReviewer = String(reviewerName || "").trim().slice(0, 80);
    if (!cleanReviewer) {
      return { ok: false, status: 400, detail: "Please enter the Google Reviewer name you posted with." };
    }
    const cleanShot = screenshot ? String(screenshot) : "";
    if (cleanShot && !isValidImagePayload(cleanShot)) {
      return { ok: false, status: 400, detail: "Invalid or oversized review screenshot payload." };
    }
    const rewardCredits = Math.max(
      10,
      Number(
        state.settings?.google_review_bonus_credits ||
          state.loyalty_config?.google_review_bonus_credits ||
          50
      )
    );
    const nowIso = new Date().toISOString();
    let walletOwnerId = booking.customer ? String(booking.customer) : "";
    if (!walletOwnerId) {
      const email = String(booking.guest_email || "").trim().toLowerCase();
      const phone10 = String(booking.guest_phone || "").replace(/\D/g, "").slice(-10);
      const matchedUser = (state.users || []).find(
        (u) =>
          (email && String(u.email || "").toLowerCase() === email) ||
          (phone10.length === 10 && String(u.phone || "").replace(/\D/g, "").slice(-10) === phone10)
      );
      if (matchedUser) walletOwnerId = String(matchedUser.id);
    }
    if (walletOwnerId) {
      const w = state.credits_wallets[walletOwnerId] || {
        available_balance: "0.00",
        reserved_balance: "0.00",
        lifetime_earned: "0.00",
        lifetime_redeemed: "0.00",
        updated_at: nowIso,
        transactions: [],
      };
      const nextBal = Number(w.available_balance || 0) + rewardCredits;
      w.available_balance = nextBal.toFixed(2);
      w.lifetime_earned = (Number(w.lifetime_earned || 0) + rewardCredits).toFixed(2);
      w.updated_at = nowIso;
      w.transactions.unshift({
        id: Date.now(),
        transaction_type: "EARNED",
        amount: rewardCredits.toFixed(2),
        balance_after: w.available_balance,
        description: `Google Review Reward (${booking.booking_reference})`,
        booking_reference: booking.booking_reference,
        invoice_number: `INV-${booking.booking_reference}`,
        expires_at: null,
        created_at: nowIso,
      });
      state.credits_wallets[walletOwnerId] = w;
    }
    booking.credits_earned = String(Number(booking.credits_earned || 0) + rewardCredits);
    booking.google_review_claim = {
      status: "APPROVED",
      reviewer_name: cleanReviewer,
      ...(cleanShot ? { screenshot: cleanShot } : {}),
      reward_credits: rewardCredits,
      claimed_at: nowIso,
      verified_at: nowIso,
      verified_by: "Instant Reward",
    };
    bumpBookingVersion(booking);
    booking.activities = booking.activities || [];
    booking.activities.unshift({
      id: nextActivityId(booking),
      action: "GOOGLE_REVIEW_REWARDED",
      note: `Credited +${rewardCredits} Google Review Coins (Reviewer: ${cleanReviewer})`,
      actor_name: actorName,
      created_at: nowIso,
    });
    return { ok: true, rewardCredits };
  };
  if (route === "/bookings/track/claim-google-review/" && method === "POST") {
    const ref = String(body.booking_reference || "").trim().replace(/^#/, "").toUpperCase();
    const contact = String(body.verification_contact || "").trim();
    const match = state.bookings.find((b) => {
      if (b.booking_reference.toUpperCase() !== ref) return false;
      if (authUser && bookingBelongsToUser(b, authUser)) return true;
      return Boolean(contact && matchesBookingContact(b, contact, state));
    });
    if (!match) {
      return res.status(404).json({ detail: "Booking reference or contact did not match." });
    }
    const actorName = match.guest_name || "Customer";
    const result = submitGoogleReviewClaim(match, body.reviewer_name, body.screenshot, actorName);
    if (!result.ok) {
      return res.status(result.status).json({ detail: result.detail });
    }
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `Google Review Claim (${match.booking_reference})`,
      body: `${actorName} claimed +${result.rewardCredits} Coins for a Google Review. Tap to verify.`,
      url: "/owner",
      tag: `axion-greview-${match.booking_reference}`,
    });
    setBookingsCookie(res, state, authUser, match.booking_reference);
    return res.status(200).json(match);
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/claim-google-review\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    const actorName = `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.email;
    const result = submitGoogleReviewClaim(booking, body.reviewer_name, body.screenshot, actorName);
    if (!result.ok) {
      return res.status(result.status).json({ detail: result.detail });
    }
    await saveStateAsync(state);
    await sendStaffPushNotification(state, {
      title: `Google Review Claim (${booking.booking_reference})`,
      body: `${actorName} claimed +${result.rewardCredits} Coins for a Google Review. Tap to verify.`,
      url: "/owner",
      tag: `axion-greview-${booking.booking_reference}`,
    });
    setBookingsCookie(res, state, authUser);
    return res.status(200).json(booking);
  }
  if (route === "/customer/reminders/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const authEmail = authUser.email.toLowerCase();
    const myVehicles = state.vehicles.filter((v) =>
      v.customer_email ? v.customer_email.toLowerCase() === authEmail : v.customer === authUser.id
    );
    const myCompleted = state.bookings.filter(
      (b) => bookingBelongsToUser(b, authUser) && b.status === "COMPLETED"
    );
    const nowMs = Date.now();
    const remindersList = myVehicles.map((v) => {
      const vReg = String(v.registration_number || "").trim().toLowerCase();
      const vModel = `${v.brand || ""} ${v.model || ""}`.trim().toLowerCase();
      const matched = myCompleted.find((b) => {
        const bReg = String(b.vehicle_snapshot?.registration_number || "").trim().toLowerCase();
        const bModel = `${b.vehicle_snapshot?.brand || ""} ${b.vehicle_snapshot?.model || ""}`.trim().toLowerCase();
        return (vReg && bReg && vReg === bReg) || (vModel && bModel && vModel === bModel);
      });
      const lastDate = matched?.scheduled_date || null;
      const daysSince = lastDate
        ? Math.max(0, Math.floor((nowMs - new Date(lastDate).getTime()) / 86400000))
        : null;
      const dueSoon = daysSince === null || daysSince >= 60;
      return {
        vehicle_id: v.id,
        vehicle_label: `${v.brand} ${v.model}`.trim() || v.registration_number || "Saved Vehicle",
        due_status: dueSoon ? "DUE_SOON" : "UP_TO_DATE",
        last_service_date: lastDate,
        days_since_service: daysSince,
        message:
          daysSince === null
            ? "No completed workshop visit recorded yet. Schedule an inspection or maintenance wash."
            : dueSoon
            ? `It has been ${daysSince} days since your last service. Recommended to book a maintenance refresh.`
            : `Serviced ${daysSince} days ago — your vehicle is on schedule.`,
      };
    });
    return res.status(200).json(remindersList);
  }
  if (route === "/customer/notifications/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const myBks = state.bookings.filter((b) => bookingBelongsToUser(b, authUser));
    const notifs = [];
    for (const b of myBks) {
      for (const act of b.activities || []) {
        notifs.push({
          id: `${b.booking_reference}-${act.id}`,
          booking_reference: b.booking_reference,
          action: act.action,
          message: act.note,
          created_at: act.created_at,
        });
      }
    }
    notifs.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    return res.status(200).json(notifs.slice(0, 30));
  }
  if (route.match(/^\/customer\/bookings\/[^/]+\/review\/$/) && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const ref = decodeURIComponent(route.split("/")[3]).replace(/^#/, "").toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference.toUpperCase() === ref);
    if (!booking || !bookingBelongsToUser(booking, authUser)) {
      return res.status(404).json({ detail: "Booking not found." });
    }
    if (booking.status !== "COMPLETED") {
      return res.status(400).json({ detail: "Only completed services can be reviewed." });
    }
    const rating = Math.min(5, Math.max(1, Number(body.rating || 5)));
    const review = {
      id: Date.now(),
      customer_name: `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || booking.guest_name,
      vehicle_label: `${booking.vehicle_snapshot?.brand || ""} ${booking.vehicle_snapshot?.model || ""}`.trim(),
      rating,
      comment: String(body.comment || "").trim(),
      booking_reference: booking.booking_reference,
      created_at: new Date().toISOString(),
    };
    state.reviews.unshift(review);
    booking.has_review = true;
    booking.customer_rating = rating;
    bumpBookingVersion(booking);
    await saveStateAsync(state);
    setBookingsCookie(res, state, authUser);
    return res.status(201).json({ review, booking });
  }
  if (route === "/customer/credits/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const w = state.credits_wallets[String(authUser.id)] || createInitialWallet();
    return res.status(200).json({
      wallet: {
        available_balance: w.available_balance,
        reserved_balance: w.reserved_balance,
        lifetime_earned: w.lifetime_earned,
        lifetime_redeemed: w.lifetime_redeemed,
        updated_at: w.updated_at,
      },
      expiring_within_30_days: "0.00",
      referral_code: authUser.referral_code || `AXN${String(authUser.id).slice(-4).padStart(4, "0")}`,
      config: state.loyalty_config,
      transactions: w.transactions || [],
    });
  }

  if (route === "/amc-plans/" && method === "GET") {
    return res.status(200).json((state.amc_plans || []).filter((p) => p.is_active !== false));
  }
  if (route === "/admin/amc-plans/" && method === "GET") {
    if (!authUser || !["OWNER", "MANAGER"].includes(authUser.role)) {
      return res.status(403).json({ detail: "Owner or Manager permission required." });
    }
    return res.status(200).json(state.amc_plans || []);
  }
  if (route === "/admin/amc-plans/" && method === "POST") {
    if (!authUser || !["OWNER", "MANAGER"].includes(authUser.role)) {
      return res.status(403).json({ detail: "Owner or Manager permission required." });
    }
    const name = String(body.name || "").trim().slice(0, 80);
    const price = Number(body.price || 0);
    const duration = Math.max(1, Number(body.duration_months || 12));
    if (!name || !Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ detail: "Pass name and positive price are required." });
    }
    const perks = Array.isArray(body.perks)
      ? body.perks.map((x) => String(x).trim()).filter(Boolean)
      : String(body.perks || "")
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean);
    const plan = {
      id: nextUniqueId(),
      name,
      badge: String(body.badge || "").trim().slice(0, 30),
      price: price.toFixed(2),
      duration_months: duration,
      perks,
      is_active: body.is_active !== false,
    };
    state.amc_plans = state.amc_plans || [];
    state.amc_plans.push(plan);
    await saveStateAsync(state);
    return res.status(201).json(plan);
  }
  if (route.match(/^\/admin\/amc-plans\/[^/]+\/$/) && method === "PATCH") {
    if (!authUser || !["OWNER", "MANAGER"].includes(authUser.role)) {
      return res.status(403).json({ detail: "Owner or Manager permission required." });
    }
    const pid = Number(route.split("/").filter(Boolean).pop());
    const plan = (state.amc_plans || []).find((p) => Number(p.id) === pid);
    if (!plan) return res.status(404).json({ detail: "Care Pass plan not found." });
    if (body.name !== undefined) {
      const n = String(body.name).trim().slice(0, 80);
      if (!n) return res.status(400).json({ detail: "Pass name cannot be empty." });
      plan.name = n;
    }
    if (body.badge !== undefined) plan.badge = String(body.badge).trim().slice(0, 30);
    if (body.price !== undefined) {
      const pr = Number(body.price);
      if (!Number.isFinite(pr) || pr <= 0) {
        return res.status(400).json({ detail: "Positive price is required." });
      }
      plan.price = pr.toFixed(2);
    }
    if (body.duration_months !== undefined) {
      plan.duration_months = Math.max(1, Number(body.duration_months || 12));
    }
    if (body.perks !== undefined) {
      plan.perks = Array.isArray(body.perks)
        ? body.perks.map((x) => String(x).trim()).filter(Boolean)
        : String(body.perks || "")
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
    }
    if (body.is_active !== undefined) plan.is_active = Boolean(body.is_active);
    await saveStateAsync(state);
    return res.status(200).json(plan);
  }
  if (route.match(/^\/admin\/amc-plans\/[^/]+\/$/) && method === "DELETE") {
    if (!authUser || !["OWNER", "MANAGER"].includes(authUser.role)) {
      return res.status(403).json({ detail: "Owner or Manager permission required." });
    }
    const pid = Number(route.split("/").filter(Boolean).pop());
    state.amc_plans = (state.amc_plans || []).filter((p) => Number(p.id) !== pid);
    await saveStateAsync(state);
    return res.status(204).end();
  }

  if (route === "/customer/memberships/" && method === "GET") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    return res.status(200).json((state.memberships || []).filter((m) => Number(m.customer_id) === Number(authUser.id)));
  }

  if (route === "/customer/memberships/subscribe/" && method === "POST") {
    if (!authUser) return res.status(401).json({ detail: "Authentication required." });
    const plan = (state.amc_plans || []).find((p) => Number(p.id) === Number(body.plan_id));
    if (!plan) return res.status(404).json({ detail: "Care Pass plan not found." });
    state.memberships = state.memberships || [];
    const existingSub = state.memberships.find(
      (m) =>
        Number(m.customer_id) === Number(authUser.id) &&
        Number(m.plan_id) === Number(plan.id) &&
        (m.status === "ACTIVE" || m.status === "PENDING_PAYMENT")
    );
    if (existingSub) {
      return res.status(400).json({
        detail:
          existingSub.status === "ACTIVE"
            ? "You already have an active Care Pass for this plan."
            : "You already have a pending Care Pass request for this plan. Please pay at the studio desk to activate.",
      });
    }
    const now = new Date();
    const exp = new Date(now);
    exp.setMonth(exp.getMonth() + Number(plan.duration_months || 12));
    const membership = {
      id: Date.now(),
      customer_id: authUser.id,
      customer_name: `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || authUser.username,
      customer_phone: authUser.phone || "",
      plan_id: plan.id,
      plan_name: plan.name,
      price: plan.price,
      vehicle_label: String(body.vehicle_label || "Primary Vehicle").trim().slice(0, 80),
      status: "PENDING_PAYMENT",
      started_at: now.toISOString().slice(0, 10),
      expires_at: exp.toISOString().slice(0, 10),
    };
    state.memberships.unshift(membership);
    await saveStateAsync(state);
    return res.status(201).json(membership);
  }

  // ---- RAZORPAY CHECKOUT, CRON & CLIENT MONITORING ----
  if (route === "/payments/razorpay/create-order/" && method === "POST") {
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return res.status(503).json({
        detail: "Online payment gateway keys are not configured yet. Please select Pay at Garage.",
      });
    }
    const bookingRef = String(body.booking_reference || "").trim().toUpperCase();
    const booking = state.bookings.find((b) => b.booking_reference === bookingRef);
    if (!booking) return res.status(404).json({ detail: "Booking not found." });
    const totalAmt = Number(booking.total_amount || 0);
    const pct = booking.payment_method === "DEPOSIT" ? Number(state.settings?.deposit_percentage || 25) / 100 : 1;
    const amountPaise = Math.max(100, Math.round(totalAmt * pct * 100));
    const authHdr = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: `Basic ${authHdr}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amountPaise,
        currency: state.settings?.currency_code || "INR",
        receipt: booking.booking_reference,
      }),
    });
    const order = await rzpRes.json().catch(() => ({}));
    if (!rzpRes.ok || !order.id) {
      return res.status(502).json({ detail: order?.error?.description || "Unable to create Razorpay order." });
    }
    booking.razorpay_order_id = order.id;
    await saveStateAsync(state);
    return res.status(200).json({
      order_id: order.id,
      amount_paise: amountPaise,
      currency: order.currency || "INR",
      key_id: RAZORPAY_KEY_ID,
      booking_reference: booking.booking_reference,
    });
  }

  if (route === "/payments/razorpay/verify/" && method === "POST") {
    if (!RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ detail: "Razorpay secret not configured." });
    }
    const { booking_reference, razorpay_order_id, razorpay_payment_id, razorpay_signature } = body || {};
    const expectedSig = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    if (!razorpay_signature || expectedSig !== razorpay_signature) {
      return res.status(400).json({ detail: "Payment signature verification failed." });
    }
    const booking = state.bookings.find((b) => b.booking_reference === String(booking_reference || "").toUpperCase());
    if (!booking) return res.status(404).json({ detail: "Booking not found." });
    booking.payment_status = booking.payment_method === "DEPOSIT" ? "PARTIAL" : "PAID";
    booking.paid_date = new Date().toISOString().slice(0, 10);
    booking.razorpay_payment_id = razorpay_payment_id;
    awardCompletionCredits(state, booking);
    bumpBookingVersion(booking);
    booking.activities = booking.activities || [];
    booking.activities.unshift({
      id: nextActivityId(booking),
      action: "PAYMENT_ONLINE_VERIFIED",
      note: `Online payment verified via Razorpay (${razorpay_payment_id})`,
      actor_name: booking.guest_name || "Customer",
      created_at: new Date().toISOString(),
    });
    await saveStateAsync(state);
    return res.status(200).json({ verified: true, booking });
  }

  if (route === "/cron/maintenance-reminders/" && method === "GET") {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}` && !req.headers["x-vercel-cron"]) {
      return res.status(401).json({ detail: "Unauthorized cron trigger." });
    }
    const nowMs = Date.now();
    const ninetyDaysMs = 90 * 86400000;
    let queued = 0;
    for (const b of state.bookings) {
      if (b.status !== "COMPLETED" || !b.scheduled_date) continue;
      const lastRem = b.last_maintenance_reminded_at ? new Date(b.last_maintenance_reminded_at).getTime() : 0;
      const svcTime = new Date(b.scheduled_date).getTime();
      if (nowMs - svcTime >= ninetyDaysMs && nowMs - lastRem >= 30 * 86400000) {
        b.last_maintenance_reminded_at = new Date().toISOString();
        queued += 1;
        await dispatchWhatsAppCloud(
          b.guest_phone,
          `Hi ${b.guest_name || "Driver"}, it has been 90+ days since your ${b.vehicle_snapshot?.brand || "vehicle"} service at ${state.settings?.garage_name || "Axion Autoworks"}. Book your periodic checkup today!`
        );
      }
    }
    await saveStateAsync(state);
    return res.status(200).json({ ok: true, reminders_processed: queued });
  }

  if (route === "/push/vapid-public-key/" && method === "GET") {
    return res.status(200).json({ publicKey: VAPID_PUBLIC_KEY });
  }

  if (route === "/push/subscribe/" && method === "POST") {
    const sub = body?.subscription;
    if (!sub || !sub.endpoint) {
      return res.status(400).json({ detail: "Valid push subscription object is required." });
    }
    state.push_subscriptions = Array.isArray(state.push_subscriptions) ? state.push_subscriptions : [];
    const ref = String(body.booking_reference || "").trim().replace(/^#/, "").toUpperCase();
    const phoneLast10 = String(body.phone || authUser?.phone || "").replace(/\D/g, "").slice(-10);
    const custId = authUser?.id ? String(authUser.id) : "";
    const existingIdx = state.push_subscriptions.findIndex(
      (s) => s?.subscription?.endpoint === sub.endpoint
    );
    const entry = {
      subscription: sub,
      role: authUser?.role || "CUSTOMER",
      booking_reference: ref || (existingIdx >= 0 ? state.push_subscriptions[existingIdx].booking_reference : ""),
      customer_id: custId || (existingIdx >= 0 ? state.push_subscriptions[existingIdx].customer_id : ""),
      phone_last10: phoneLast10 || (existingIdx >= 0 ? state.push_subscriptions[existingIdx].phone_last10 : ""),
      updated_at: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      state.push_subscriptions[existingIdx] = entry;
    } else {
      state.push_subscriptions.unshift(entry);
      state.push_subscriptions = state.push_subscriptions.slice(0, 300);
    }
    await saveStateAsync(state);
    return res.status(200).json({ subscribed: true });
  }

  if (route === "/monitoring/client-error/" && method === "POST") {
    state.client_errors = state.client_errors || [];
    state.client_errors.unshift({
      message: String(body?.message || "Unknown client error").slice(0, 300),
      path: String(body?.path || "/").slice(0, 120),
      at: new Date().toISOString(),
    });
    state.client_errors = state.client_errors.slice(0, 30);
    await saveStateAsync(state);
    return res.status(202).json({ logged: true });
  }

  // ---- OWNER ADMIN ROUTES ----
  if (route.startsWith("/admin/")) {
    if (!authUser || !["OWNER", "MANAGER", "TECHNICIAN"].includes(authUser.role)) {
      return res.status(403).json({ detail: "Staff credentials required." });
    }
    if (route === "/admin/overview/" && method === "GET") {
      setBookingsCookie(res, state, authUser);
      const toIstDateKey = (d = new Date()) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
      const today = toIstDateKey();
      const reqDateRaw = String(url.searchParams.get("date") || "").trim();
      const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(reqDateRaw) ? reqDateRaw : today;
      const nowMs = Date.now();
      const d7 = nowMs - 7 * 86400000;
      const d30 = nowMs - 30 * 86400000;
      const todays = state.bookings.filter((b) => b.scheduled_date === today);
      const selectedBookings = state.bookings.filter((b) => b.scheduled_date === selectedDate);
      const prevDateObj = new Date(`${selectedDate}T00:00:00+05:30`);
      prevDateObj.setDate(prevDateObj.getDate() - 1);
      const prevDateKey = toIstDateKey(prevDateObj);
      const isPaidOnDate = (b, dateKey) =>
        b.payment_status === "PAID" &&
        (b.paid_date ? b.paid_date === dateKey : b.scheduled_date === dateKey);
      const todaysRev = state.bookings
        .filter((b) => isPaidOnDate(b, today))
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const selectedRev = state.bookings
        .filter((b) => isPaidOnDate(b, selectedDate))
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const prevDayRev = state.bookings
        .filter((b) => isPaidOnDate(b, prevDateKey))
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const selectedPendingRev = selectedBookings
        .filter((b) => !["CANCELLED", "REJECTED"].includes(b.status) && b.payment_status !== "PAID")
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const paidBookings = state.bookings.filter((b) => b.payment_status === "PAID");
      const totalPaidRev = paidBookings.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const rev7 = paidBookings
        .filter((b) => new Date(b.paid_date || b.scheduled_date || b.created_at).getTime() >= d7)
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const rev30 = paidBookings
        .filter((b) => new Date(b.paid_date || b.scheduled_date || b.created_at).getTime() >= d30)
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const todaysExp = (state.expenses || [])
        .filter((e) => e.expense_date === today)
        .reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const selectedExp = (state.expenses || [])
        .filter((e) => e.expense_date === selectedDate)
        .reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const exp30 = (state.expenses || [])
        .filter((e) => new Date(e.expense_date || e.created_at || today).getTime() >= d30)
        .reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const totalExp = (state.expenses || []).reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const paidStockBills = (state.purchase_bills || [])
        .filter((b) => b.payment_status === "PAID")
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const paidStockBills30 = (state.purchase_bills || [])
        .filter(
          (b) =>
            b.payment_status === "PAID" &&
            new Date(b.paid_date || b.bill_date || b.created_at || today).getTime() >= d30
        )
        .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
      const svcMap = new Map();
      for (const b of state.bookings) {
        if (["CANCELLED", "REJECTED"].includes(b.status)) continue;
        for (const it of b.items || []) {
          const name = it.service_name_snapshot || "Service";
          const cur = svcMap.get(name) || { name, count: 0, revenue: 0 };
          cur.count += 1;
          cur.revenue += Number(it.line_total || 0);
          svcMap.set(name, cur);
        }
      }
      const topServices = Array.from(svcMap.values())
        .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
        .slice(0, 4)
        .map((s) => ({ name: s.name, count: s.count, revenue: s.revenue.toFixed(2) }));
      const selSvcMap = new Map();
      for (const b of selectedBookings) {
        if (["CANCELLED", "REJECTED"].includes(b.status)) continue;
        for (const it of b.items || []) {
          const name = it.service_name_snapshot || "Service";
          const cur = selSvcMap.get(name) || { name, count: 0, revenue: 0 };
          cur.count += 1;
          cur.revenue += Number(it.line_total || 0);
          selSvcMap.set(name, cur);
        }
      }
      const selectedTopServices = Array.from(selSvcMap.values())
        .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
        .slice(0, 4)
        .map((s) => ({ name: s.name, count: s.count, revenue: s.revenue.toFixed(2) }));
      const techMap = new Map();
      for (const b of state.bookings) {
        const tName = String(b.assigned_staff_name || b.assigned_technician_name || "").trim();
        if (!tName) continue;
        const cur = techMap.get(tName) || { name: tName, completed_jobs: 0, active_jobs: 0, revenue: 0 };
        if (b.status === "COMPLETED") {
          cur.completed_jobs += 1;
          cur.revenue += Number(b.total_amount || 0);
        } else if (["ACCEPTED", "IN_PROGRESS", "READY_FOR_PICKUP"].includes(b.status)) {
          cur.active_jobs += 1;
        }
        techMap.set(tName, cur);
      }
      const technicianLeaderboard = Array.from(techMap.values())
        .sort((a, b) => b.completed_jobs - a.completed_jobs || b.revenue - a.revenue)
        .slice(0, 5)
        .map((t) => ({ ...t, revenue: t.revenue.toFixed(2) }));
      const profit30 = rev30 - exp30 - paidStockBills30;
      const profitMargin30 = rev30 > 0 ? Math.round((profit30 / rev30) * 100) : 0;
      const totalBaysCount = state.bays.filter((b) => b.is_active).length;
      const inServiceNow = state.bookings.filter((b) => b.status === "IN_PROGRESS").length;
      return res.status(200).json({
        todays_bookings: todays.length,
        pending_requests: state.bookings.filter((b) => b.status === "PENDING").length,
        accepted_bookings: state.bookings.filter((b) => b.status === "ACCEPTED").length,
        vehicles_in_service: inServiceNow,
        completed_jobs: state.bookings.filter((b) => b.status === "COMPLETED").length,
        cancelled_bookings: state.bookings.filter((b) => b.status === "CANCELLED").length,
        todays_revenue: todaysRev.toFixed(2),
        total_paid_revenue: totalPaidRev.toFixed(2),
        todays_expenses: todaysExp.toFixed(2),
        total_expenses: totalExp.toFixed(2),
        paid_stock_bills: paidStockBills.toFixed(2),
        net_profit: (totalPaidRev - totalExp - paidStockBills).toFixed(2),
        revenue_last_7_days: rev7.toFixed(2),
        revenue_last_30_days: rev30.toFixed(2),
        expenses_last_30_days: exp30.toFixed(2),
        net_profit_30_days: profit30.toFixed(2),
        profit_margin_30_days: profitMargin30,
        top_services: topServices,
        technician_leaderboard: technicianLeaderboard,
        low_stock_count: (state.inventory || []).filter((i) => Number(i.stock_qty) <= Number(i.min_stock)).length,
        total_bays_capacity: totalBaysCount,
        available_capacity_now: Math.max(0, totalBaysCount - inServiceNow),
        selected_date: selectedDate,
        selected_bookings_total: selectedBookings.length,
        selected_completed: selectedBookings.filter((b) => b.status === "COMPLETED").length,
        selected_cancelled: selectedBookings.filter((b) => ["CANCELLED", "REJECTED"].includes(b.status)).length,
        selected_in_progress: selectedBookings.filter((b) => b.status === "IN_PROGRESS").length,
        selected_pending: selectedBookings.filter((b) => b.status === "PENDING").length,
        selected_revenue: selectedRev.toFixed(2),
        selected_pending_revenue: selectedPendingRev.toFixed(2),
        prev_day_revenue: prevDayRev.toFixed(2),
        selected_expenses: selectedExp.toFixed(2),
        selected_top_services: selectedTopServices,
        currency_symbol: state.settings?.currency_symbol || "₹",
      });
    }
    if (route === "/admin/bookings/send-reminders/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const todayKey = new Date().toISOString().slice(0, 10);
      const tmrwKey = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      let sentCount = 0;
      const nowIso = new Date().toISOString();
      for (const b of state.bookings || []) {
        if (b.status !== "ACCEPTED") continue;
        const bDate = b.scheduled_date || b.booking_date;
        if (bDate !== todayKey && bDate !== tmrwKey) continue;
        if (b.last_reminder_date === todayKey) continue;
        b.last_reminder_date = todayKey;
        b.activities = b.activities || [];
        b.activities.unshift({
          id: nextActivityId(b),
          action: "SLOT_REMINDER_SENT",
          note: `Automated slot reminder sent for ${bDate} (${(b.start_time || b.slot_start_time || "Scheduled").slice(0, 5)}).`,
          actor_name: authUser.first_name || "Owner",
          created_at: nowIso,
        });
        bumpBookingVersion(b);
        sentCount += 1;
      }
      if (sentCount > 0) await saveStateAsync(state);
      return res.status(200).json({ sent_count: sentCount });
    }
    const verifyHandoverPin = (booking, kind, rawPin, actorName, nowIso) => {
      const MAX_PIN_ATTEMPTS = 5;
      const PIN_LOCK_MINUTES = 15;
      const cfg =
        kind === "drop"
          ? {
              pinKey: "drop_pin",
              verifiedKey: "drop_pin_verified",
              verifiedAtKey: "drop_pin_verified_at",
              verifiedByKey: "drop_pin_verified_by",
              attemptsKey: "drop_pin_attempts",
              lockedKey: "drop_pin_locked_until",
              label: "Drop-Off Delivery PIN",
              actionPrefix: "DROP_PIN",
            }
          : {
              pinKey: "pickup_pin",
              verifiedKey: "pickup_pin_verified",
              verifiedAtKey: "pickup_pin_verified_at",
              verifiedByKey: "pickup_pin_verified_by",
              attemptsKey: "pickup_pin_attempts",
              lockedKey: "pickup_pin_locked_until",
              label: "Pickup Handover PIN",
              actionPrefix: "PICKUP_PIN",
            };
      const lockedUntil = booking[cfg.lockedKey];
      if (lockedUntil && Date.parse(lockedUntil) > Date.now()) {
        return {
          ok: false,
          status: 429,
          dirty: false,
          detail: `${cfg.label} verification is locked after too many wrong attempts. Try again in 15 minutes or ask the customer to regenerate their PIN.`,
        };
      }
      const provided = String(rawPin || "").trim();
      if (!provided) {
        return {
          ok: false,
          status: 400,
          dirty: false,
          detail: `Customer ${cfg.label} is required.`,
        };
      }
      const expected = String(booking[cfg.pinKey] || "").trim();
      const a = Buffer.from(provided);
      const b = Buffer.from(expected);
      const matched = expected.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!matched) {
        const attempts = Number(booking[cfg.attemptsKey] || 0) + 1;
        booking[cfg.attemptsKey] = attempts;
        booking.activities = Array.isArray(booking.activities) ? booking.activities : [];
        if (attempts >= MAX_PIN_ATTEMPTS) {
          booking[cfg.lockedKey] = new Date(Date.now() + PIN_LOCK_MINUTES * 60 * 1000).toISOString();
          booking[cfg.attemptsKey] = 0;
          booking.activities.unshift({
            id: nextActivityId(booking),
            action: `${cfg.actionPrefix}_LOCKED`,
            note: `${cfg.label} locked for ${PIN_LOCK_MINUTES}m after ${MAX_PIN_ATTEMPTS} failed attempts by ${actorName}.`,
            actor_name: actorName,
            created_at: nowIso,
          });
          return {
            ok: false,
            status: 429,
            dirty: true,
            detail: `Too many wrong ${cfg.label} attempts. Locked for ${PIN_LOCK_MINUTES} minutes.`,
          };
        }
        const remaining = MAX_PIN_ATTEMPTS - attempts;
        booking.activities.unshift({
          id: nextActivityId(booking),
          action: `${cfg.actionPrefix}_FAILED`,
          note: `Invalid ${cfg.label} entered by ${actorName} (${remaining} attempt${remaining === 1 ? "" : "s"} left).`,
          actor_name: actorName,
          created_at: nowIso,
        });
        return {
          ok: false,
          status: 400,
          dirty: true,
          detail: `Invalid customer ${cfg.label}. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining before lock.`,
        };
      }
      booking[cfg.verifiedKey] = true;
      booking[cfg.verifiedAtKey] = nowIso;
      booking[cfg.verifiedByKey] = actorName;
      booking[cfg.attemptsKey] = 0;
      booking[cfg.lockedKey] = null;
      booking[cfg.pinKey] = "";
      return { ok: true, dirty: true };
    };
    if (route === "/admin/bookings/" && method === "GET") {
      setBookingsCookie(res, state, authUser);
      let list = state.bookings;
      const st = url.searchParams.get("status");
      const dateParam = url.searchParams.get("date");
      const dateFrom = url.searchParams.get("date_from");
      const dateTo = url.searchParams.get("date_to");
      const svcId = url.searchParams.get("service_id");
      const q = (url.searchParams.get("search") || "").trim().toLowerCase();
      if (st) list = list.filter((b) => b.status === st);
      if (dateParam) list = list.filter((b) => b.scheduled_date === dateParam);
      if (dateFrom) list = list.filter((b) => b.scheduled_date >= dateFrom);
      if (dateTo) list = list.filter((b) => b.scheduled_date <= dateTo);
      if (svcId) {
        list = list.filter((b) => (b.items || []).some((it) => String(it.service) === String(svcId)));
      }
      if (q) {
        list = list.filter((b) =>
          `${b.booking_reference} ${b.guest_name} ${b.vehicle_snapshot?.brand} ${b.vehicle_snapshot?.model}`
            .toLowerCase()
            .includes(q)
        );
      }
      return res.status(200).json(list.map(sanitizeBookingForStaff));
    }
    if (route.match(/^\/admin\/bookings\/\d+\/$/) && method === "GET") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/\d+\/pickup-dispatch\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const nowIso = new Date().toISOString();
      const action = String(body.action || "");
      if (action === "out_for_pickup") {
        const dName = String(body.driver_name || "Garage Driver").trim();
        const dPhone = String(body.driver_phone || state.settings?.phone || "").trim();
        booking.pickup_dispatch = {
          ...(booking.pickup_dispatch || {}),
          driver_name: dName,
          driver_phone: dPhone,
          stage: "OUT_FOR_PICKUP",
          updated_at: nowIso,
        };
        booking.activities = Array.isArray(booking.activities) ? booking.activities : [];
        booking.activities.unshift({
          id: Date.now(),
          action: "OUT_FOR_PICKUP",
          note: `Driver ${dName}${dPhone ? ` (${dPhone})` : ""} dispatched for vehicle pickup.`,
          actor_name: authUser.first_name || "Owner",
          created_at: nowIso,
        });
        bumpBookingVersion(booking);
        await saveStateAsync(state);
        await sendBookingPushNotification(state, booking, {
          title: `Driver On The Way (${booking.booking_reference})`,
          body: `${dName} is out for vehicle pickup. Keep your 6-digit Pickup PIN ready (tap to view).`,
          tag: `axion-pickup-${booking.booking_reference}`,
        });
        return res.status(200).json(sanitizeBookingForStaff(booking));
      }
      if (action === "mark_delivered") {
        if (booking.payment_status !== "PAID") {
          return res.status(400).json({
            detail: "Payment must be marked PAID before verifying Drop PIN and delivering the vehicle.",
          });
        }
        const actorName = `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || "Owner";
        if (booking.drop_pin) {
          const pinResult = verifyHandoverPin(booking, "drop", body.drop_pin, actorName, nowIso);
          if (!pinResult.ok) {
            if (pinResult.dirty) {
              bumpBookingVersion(booking);
              await saveStateAsync(state);
            }
            return res.status(pinResult.status).json({ detail: pinResult.detail });
          }
        }
        booking.pickup_dispatch = {
          ...(booking.pickup_dispatch || {}),
          stage: "DELIVERED",
          delivered_at: nowIso,
          delivered_by: actorName,
          updated_at: nowIso,
        };
        booking.activities = Array.isArray(booking.activities) ? booking.activities : [];
        booking.activities.unshift({
          id: Date.now(),
          action: "VEHICLE_DELIVERED",
          note: `Vehicle safely delivered back to customer (Drop PIN verified by ${actorName}).`,
          actor_name: actorName,
          created_at: nowIso,
        });
        bumpBookingVersion(booking);
        await saveStateAsync(state);
        await sendBookingPushNotification(state, booking, {
          title: `Vehicle Delivered (${booking.booking_reference})`,
          body: `Your vehicle has been safely delivered back. Thank you for choosing ${
            state.settings?.garage_name || "Axion Autoworks"
          }!`,
          tag: `axion-delivered-${booking.booking_reference}`,
        });
        return res.status(200).json(sanitizeBookingForStaff(booking));
      }
      return res.status(400).json({ detail: "Unsupported pickup dispatch action." });
    }
    if (route.match(/^\/admin\/bookings\/\d+\/transition\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const map = {
        accept: "ACCEPTED",
        reject: "REJECTED",
        arrive: "ARRIVED",
        start: "IN_PROGRESS",
        complete: "COMPLETED",
        cancel: "CANCELLED",
        reschedule: "RESCHEDULED",
      };
      const targetStatus = map[body.action];
      if (!targetStatus) {
        return res.status(400).json({ detail: `Unsupported transition action: ${body.action}` });
      }
      const allowed = ALLOWED_TRANSITIONS[booking.status] || new Set();
      if (!allowed.has(targetStatus)) {
        return res.status(400).json({
          detail: `Invalid booking status transition from '${booking.status}' to '${targetStatus}'.`,
        });
      }
      if (targetStatus === "REJECTED" && !String(body.reason || "").trim()) {
        return res.status(400).json({ detail: "Rejection reason is required." });
      }
      if (
        targetStatus === "ARRIVED" &&
        booking.pickup_drop_preference === "PICKUP_AND_DROP" &&
        booking.pickup_pin
      ) {
        const odoVal = String(body.odometer_km || booking.pickup_dispatch?.odometer_km || "").trim();
        const fuelVal = String(body.fuel_level || booking.pickup_dispatch?.fuel_level || "").trim();
        if (!odoVal || !fuelVal) {
          return res.status(400).json({
            detail: "Pickup Odometer (km) and Fuel Level are required before marking vehicle Arrived.",
          });
        }
        const actorName = `${authUser.first_name || ""} ${authUser.last_name || ""}`.trim() || "Owner";
        const nowIso = new Date().toISOString();
        const strictPin = state.settings?.require_pickup_pin_for_arrived !== false;
        const providedPin = String(body.pickup_pin || "").trim();
        if (strictPin || providedPin) {
          const pinResult = verifyHandoverPin(booking, "pickup", providedPin, actorName, nowIso);
          if (!pinResult.ok) {
            if (pinResult.dirty) {
              bumpBookingVersion(booking);
              await saveStateAsync(state);
            }
            return res.status(pinResult.status).json({ detail: pinResult.detail });
          }
        }
        booking.pickup_dispatch = {
          ...(booking.pickup_dispatch || { driver_name: "", driver_phone: "" }),
          stage: "ARRIVED_AT_GARAGE",
          verified_by: actorName,
          verified_at: nowIso,
          odometer_km: String(body.odometer_km || booking.pickup_dispatch?.odometer_km || "").trim(),
          fuel_level: String(body.fuel_level || booking.pickup_dispatch?.fuel_level || "").trim(),
          updated_at: nowIso,
        };
      }
      if (targetStatus === "COMPLETED") {
        const hasPendingExtra = (booking.extra_item_requests || []).some((r) => r.status === "PENDING");
        if (hasPendingExtra) {
          return res.status(400).json({
            detail: "Customer approval is still pending for requested extra work/parts. Wait for customer response or withdraw the pending request first.",
          });
        }
      }
      booking.status = targetStatus;
      if (body.reason) booking.rejection_reason = body.reason;
      if (body.scheduled_date) booking.scheduled_date = body.scheduled_date;
      if (body.start_time) booking.start_time = body.start_time.length === 5 ? `${body.start_time}:00` : body.start_time;
      if (targetStatus === "CANCELLED" || targetStatus === "REJECTED") {
        refundBookingCredits(state, booking, body.reason || `${targetStatus} by ${authUser.first_name}`);
      }
      awardCompletionCredits(state, booking);
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: `STATUS_${booking.status}`,
        note: `Updated to ${booking.status} by ${authUser.first_name}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      const pushCopyMap = {
        ACCEPTED: {
          title: `Booking Accepted (${booking.booking_reference})`,
          body: `Your ${booking.vehicle_snapshot?.brand || "vehicle"} slot (${booking.scheduled_date} ${booking.start_time?.slice(0, 5) || ""}) is confirmed!`,
        },
        ARRIVED: {
          title: `Vehicle Arrived (${booking.booking_reference})`,
          body: `Your ${booking.vehicle_snapshot?.brand || "vehicle"} has arrived safely at ${
            state.settings?.garage_name || "Axion Autoworks"
          }.`,
        },
        IN_PROGRESS: {
          title: `Service Started (${booking.booking_reference})`,
          body: "Our technicians have started working on your vehicle.",
        },
        COMPLETED:
          booking.payment_status !== "PAID"
            ? {
                title: `Payment Due (${booking.booking_reference})`,
                body: `Service complete! Bill ${state.settings?.currency_symbol || "₹"}${Number(
                  booking.total_amount
                ).toLocaleString()} is ready — tap to pay via UPI.`,
                url: `/track?ref=${encodeURIComponent(booking.booking_reference)}&pay=1`,
              }
            : {
                title: `Service Completed (${booking.booking_reference})`,
                body:
                  booking.pickup_drop_preference === "PICKUP_AND_DROP"
                    ? "Your vehicle service is complete! Tap to view bill & Drop-Off PIN."
                    : `Your vehicle is ready for pickup at ${
                        state.settings?.garage_name || "Axion Autoworks"
                      }!`,
              },
      };
      if (pushCopyMap[booking.status]) {
        await sendBookingPushNotification(state, booking, {
          ...pushCopyMap[booking.status],
          tag: `axion-status-${booking.booking_reference}`,
        });
      }
      if (booking.status === "COMPLETED" && booking.payment_status !== "PAID" && booking.guest_phone) {
        await dispatchWhatsAppCloud(
          booking.guest_phone,
          `Hi ${booking.guest_name || "Customer"}, your vehicle service (${booking.booking_reference}) is complete! Total Bill: ${state.settings?.currency_symbol || "₹"}${Number(
            booking.total_amount
          ).toLocaleString()}. Pay easily via UPI here: https://axion-autoworks.vercel.app/track?ref=${encodeURIComponent(
            booking.booking_reference
          )}&pay=1`
        );
      }
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/\d+\/notes\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      booking.internal_notes = body.internal_notes || "";
      bumpBookingVersion(booking);
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/\d+\/payment\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const targetStatus = body.payment_status || "PAID";
      if (targetStatus === "PAID" && booking.payment_status === "PAID") {
        return res.status(400).json({ detail: "Payment is already recorded as PAID." });
      }
      booking.payment_status = targetStatus;
      if (body.payment_method) booking.payment_method = body.payment_method;
      if (booking.payment_status === "PAID") {
        booking.paid_date = new Date().toISOString().slice(0, 10);
      } else {
        delete booking.paid_date;
      }
      awardCompletionCredits(state, booking);
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: `PAYMENT_${booking.payment_status}`,
        note: `Payment ${booking.payment_status} (${booking.payment_method || "CASH"}) recorded by ${authUser.first_name}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/photos\/$/) && method === "POST") {
      const bid = route.split("/")[3];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const validImg = (v) =>
        !v ||
        (typeof v === "string" &&
          v.length < 480000 &&
          (v.startsWith("data:image/") || v.startsWith("/images/") || v.startsWith("https://")));
      if (!validImg(body.before_photo) || !validImg(body.after_photo)) {
        return res.status(400).json({ detail: "Invalid or oversized photo payload." });
      }
      if (body.before_photo !== undefined) booking.before_photo = body.before_photo;
      if (body.after_photo !== undefined) booking.after_photo = body.after_photo;
      if (body.photo_note !== undefined) booking.photo_note = String(body.photo_note || "").slice(0, 300);
      const nowIso = new Date().toISOString();
      booking.photos_updated_at = nowIso;
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "INSPECTION_PHOTOS_UPDATED",
        note: `Technician uploaded inspection photos${booking.photo_note ? `: ${booking.photo_note}` : ""}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: nowIso,
      });
      await saveStateAsync(state);
      await sendBookingPushNotification(state, booking, {
        title: `Workshop Photos Ready (${booking.booking_reference})`,
        body: "Technician uploaded Before/After inspection photos. Tap to inspect!",
        tag: `axion-photos-${booking.booking_reference}`,
      });
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/inspection\/$/) && method === "POST") {
      const bid = route.split("/")[3];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const rawList = Array.isArray(body.inspection_checklist) ? body.inspection_checklist : [];
      const allowedStatus = new Set(["PENDING", "OK", "ATTENTION", "REPLACED"]);
      booking.inspection_checklist = rawList.slice(0, 20).map((row) => ({
        item: String(row?.item || "").trim().slice(0, 80) || "Check Point",
        status: allowedStatus.has(String(row?.status || "").toUpperCase())
          ? String(row.status).toUpperCase()
          : "PENDING",
        note: String(row?.note || "").trim().slice(0, 160),
      }));
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "INSPECTION_CHECKLIST_UPDATED",
        note: `Digital job card updated (${booking.inspection_checklist.length} points checked)`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/add-item\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required to modify billing." });
      }
      const bid = route.split("/")[3];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      if (["COMPLETED", "CANCELLED", "REJECTED"].includes(booking.status) || booking.payment_status === "PAID") {
        return res.status(400).json({
          detail: "Extra work/parts can only be requested before service completion and payment.",
        });
      }
      const itemName = String(body.name || "").trim().slice(0, 100);
      const price = Number(body.price || 0);
      const durationMins = Math.max(5, Math.min(480, Number(body.duration_minutes || 20)));
      const warrantyLabel = String(body.warranty_label || "").trim().slice(0, 80);
      const reason = String(body.reason || body.note || "").trim().slice(0, 200);
      const photo = body.photo ? String(body.photo) : "";
      if (!itemName || !Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ detail: "Valid item/part name and positive price are required." });
      }
      if (!reason) {
        return res.status(400).json({ detail: "A brief reason/inspection note is required for customer approval." });
      }
      if (photo && !isValidImagePayload(photo)) {
        return res.status(400).json({ detail: "Invalid or oversized damage photo payload." });
      }
      const itemQty = Math.max(1, Number(body.qty || 1));
      if (body.inventory_item_id) {
        const inv = (state.inventory || []).find(
          (x) => String(x.id) === String(body.inventory_item_id)
        );
        if (inv && Number(inv.stock_qty || 0) < itemQty) {
          return res.status(400).json({
            detail: `Only ${inv.stock_qty} units of ${inv.name} in stock.`,
          });
        }
      }
      const nowIso = new Date().toISOString();
      const actorName = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      booking.extra_item_requests = Array.isArray(booking.extra_item_requests)
        ? booking.extra_item_requests
        : [];
      booking.extra_item_requests.push({
        id: Date.now(),
        name: itemName,
        price: Number(price.toFixed(2)),
        qty: itemQty,
        duration_minutes: durationMins,
        warranty_label: warrantyLabel,
        reason,
        ...(photo ? { photo } : {}),
        inventory_item_id: body.inventory_item_id || null,
        status: "PENDING",
        requested_by: actorName,
        requested_at: nowIso,
        responded_at: null,
        responded_by: null,
        customer_note: "",
      });
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "EXTRA_WORK_REQUESTED",
        note: `Requested customer approval for: ${itemName} (${state.settings?.currency_symbol || "₹"}${price.toFixed(2)}) — "${reason}"`,
        actor_name: actorName,
        created_at: nowIso,
      });
      await saveStateAsync(state);
      await sendBookingPushNotification(state, booking, {
        title: `Approval Needed (${booking.booking_reference})`,
        body: `Extra work requested: ${itemName} (${state.settings?.currency_symbol || "₹"}${price.toFixed(0)}). Tap to Approve or Reject.`,
        tag: `axion-extra-${booking.booking_reference}`,
      });
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/verify-google-review\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const bid = route.split("/")[3];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const claim = booking.google_review_claim;
      const decision = String(body.decision || "").toUpperCase();
      if (!["APPROVE", "REJECT", "REVOKE"].includes(decision)) {
        return res.status(400).json({ detail: "Decision must be APPROVE, REJECT, or REVOKE." });
      }
      if (decision === "REVOKE") {
        if (!claim || claim.status !== "APPROVED") {
          return res.status(400).json({ detail: "Only an approved Google Review reward can be revoked." });
        }
      } else if (!claim || claim.status !== "PENDING") {
        return res.status(400).json({ detail: "No pending Google Review claim found for this booking." });
      }
      const nowIso = new Date().toISOString();
      const actorName = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      claim.verified_at = nowIso;
      claim.verified_by = actorName;
      if (decision === "REVOKE") {
        const bonus = Math.max(10, Number(claim.reward_credits || 50));
        let walletOwnerId = booking.customer ? String(booking.customer) : "";
        if (!walletOwnerId) {
          const email = String(booking.guest_email || "").trim().toLowerCase();
          const phone10 = String(booking.guest_phone || "").replace(/\D/g, "").slice(-10);
          const matchedUser = (state.users || []).find(
            (u) =>
              (email && String(u.email || "").toLowerCase() === email) ||
              (phone10.length === 10 && String(u.phone || "").replace(/\D/g, "").slice(-10) === phone10)
          );
          if (matchedUser) walletOwnerId = String(matchedUser.id);
        }
        if (walletOwnerId && state.credits_wallets[walletOwnerId]) {
          const w = state.credits_wallets[walletOwnerId];
          const nextBal = Math.max(0, Number(w.available_balance || 0) - bonus);
          w.available_balance = nextBal.toFixed(2);
          w.updated_at = nowIso;
          w.transactions.unshift({
            id: Date.now(),
            transaction_type: "DEDUCTED",
            amount: (-bonus).toFixed(2),
            balance_after: w.available_balance,
            description: `Google Review Reward Revoked (${booking.booking_reference})`,
            booking_reference: booking.booking_reference,
            invoice_number: `INV-${booking.booking_reference}`,
            expires_at: null,
            created_at: nowIso,
          });
        }
        booking.credits_earned = String(Math.max(0, Number(booking.credits_earned || 0) - bonus));
        claim.status = "REVOKED";
        booking.activities = booking.activities || [];
        booking.activities.unshift({
          id: nextActivityId(booking),
          action: "GOOGLE_REVIEW_REVOKED",
          note: `Revoked +${bonus} Google Review Coins (Reviewer: ${claim.reviewer_name})`,
          actor_name: actorName,
          created_at: nowIso,
        });
        bumpBookingVersion(booking);
        await saveStateAsync(state);
        await sendBookingPushNotification(state, booking, {
          title: `Review Reward Revoked (${booking.booking_reference})`,
          body: `The +${bonus} Google Review Coins for ${booking.booking_reference} could not be verified and were revoked.`,
          tag: `axion-grevoke-${booking.booking_reference}`,
        });
      } else if (decision === "APPROVE") {
        claim.status = "APPROVED";
        const bonus = Math.max(10, Number(claim.reward_credits || 50));
        let walletOwnerId = booking.customer ? String(booking.customer) : "";
        if (!walletOwnerId) {
          const email = String(booking.guest_email || "").trim().toLowerCase();
          const phone10 = String(booking.guest_phone || "").replace(/\D/g, "").slice(-10);
          const matchedUser = (state.users || []).find(
            (u) =>
              (email && String(u.email || "").toLowerCase() === email) ||
              (phone10.length === 10 && String(u.phone || "").replace(/\D/g, "").slice(-10) === phone10)
          );
          if (matchedUser) walletOwnerId = String(matchedUser.id);
        }
        if (walletOwnerId) {
          const w = state.credits_wallets[walletOwnerId] || {
            available_balance: "0.00",
            reserved_balance: "0.00",
            lifetime_earned: "0.00",
            lifetime_redeemed: "0.00",
            updated_at: nowIso,
            transactions: [],
          };
          const nextBal = Number(w.available_balance || 0) + bonus;
          w.available_balance = nextBal.toFixed(2);
          w.lifetime_earned = (Number(w.lifetime_earned || 0) + bonus).toFixed(2);
          w.updated_at = nowIso;
          w.transactions.unshift({
            id: Date.now(),
            transaction_type: "EARNED",
            amount: bonus.toFixed(2),
            balance_after: w.available_balance,
            description: `Google Review Bonus (${booking.booking_reference})`,
            booking_reference: booking.booking_reference,
            invoice_number: `INV-${booking.booking_reference}`,
            expires_at: null,
            created_at: nowIso,
          });
          state.credits_wallets[walletOwnerId] = w;
        }
        booking.credits_earned = String(Number(booking.credits_earned || 0) + bonus);
        booking.activities = booking.activities || [];
        booking.activities.unshift({
          id: nextActivityId(booking),
          action: "GOOGLE_REVIEW_APPROVED",
          note: `Approved Google Review & credited +${bonus} Coins (Reviewer: ${claim.reviewer_name})`,
          actor_name: actorName,
          created_at: nowIso,
        });
        bumpBookingVersion(booking);
        await saveStateAsync(state);
        await sendBookingPushNotification(state, booking, {
          title: `+${bonus} Coins Credited!`,
          body: `Thank you for your Google Review on ${booking.booking_reference}! +${bonus} loyalty coins added.`,
          tag: `axion-greward-${booking.booking_reference}`,
        });
      } else {
        claim.status = "REJECTED";
        booking.activities = booking.activities || [];
        booking.activities.unshift({
          id: nextActivityId(booking),
          action: "GOOGLE_REVIEW_REJECTED",
          note: `Rejected Google Review claim (Reviewer: ${claim.reviewer_name})`,
          actor_name: actorName,
          created_at: nowIso,
        });
        bumpBookingVersion(booking);
        await saveStateAsync(state);
      }
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/extra-items\/[^/]+\/withdraw\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const parts = route.split("/");
      const bid = parts[3];
      const reqId = parts[5];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const reqItem = (booking.extra_item_requests || []).find((r) => String(r.id) === String(reqId));
      if (!reqItem) return res.status(404).json({ detail: "Request not found." });
      if (reqItem.status !== "PENDING") {
        return res.status(400).json({ detail: `Cannot withdraw a ${reqItem.status} request.` });
      }
      reqItem.status = "WITHDRAWN";
      reqItem.responded_at = new Date().toISOString();
      reqItem.responded_by = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "EXTRA_WORK_WITHDRAWN",
        note: `Withdrew pending extra work request: ${reqItem.name}`,
        actor_name: reqItem.responded_by,
        created_at: reqItem.responded_at,
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/[^/]+\/pickup-dispatch\/$/) && method === "POST") {
      const bid = route.split("/")[3];
      const booking = state.bookings.find((b) => String(b.id) === String(bid));
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const driverName = String(body.driver_name || "").trim().slice(0, 80);
      const driverPhone = String(body.driver_phone || "").trim().slice(0, 20);
      const stage = String(body.stage || "ASSIGNED").toUpperCase();
      if (!driverName) return res.status(400).json({ detail: "Driver name is required." });
      booking.pickup_dispatch = {
        driver_name: driverName,
        driver_phone: driverPhone,
        stage,
        updated_at: new Date().toISOString(),
      };
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "PICKUP_DISPATCH_UPDATED",
        note: `Pickup/Drop ${stage.replaceAll("_", " ")} — Driver: ${driverName}${driverPhone ? ` (${driverPhone})` : ""}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route === "/admin/memberships/" && method === "GET") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      return res.status(200).json(state.memberships || []);
    }
    if (route.match(/^\/admin\/memberships\/[^/]+\/activate\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const mid = route.split("/")[3];
      const m = (state.memberships || []).find((x) => String(x.id) === String(mid));
      if (!m) return res.status(404).json({ detail: "Membership not found." });
      const plan = (state.amc_plans || []).find((p) => Number(p.id) === Number(m.plan_id));
      const now = new Date();
      const exp = new Date(now);
      exp.setMonth(exp.getMonth() + Number(plan?.duration_months || 12));
      m.status = "ACTIVE";
      m.started_at = now.toISOString().slice(0, 10);
      m.expires_at = exp.toISOString().slice(0, 10);
      m.activated_by = `${authUser.first_name} ${authUser.last_name}`.trim();
      await saveStateAsync(state);
      return res.status(200).json(m);
    }
    if (route === "/admin/inventory/" && method === "GET") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      return res.status(200).json(state.inventory || []);
    }
    if (route === "/admin/inventory/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const name = String(body.name || "").trim().slice(0, 80);
      if (!name) return res.status(400).json({ detail: "Part name is required." });
      const sku = String(body.sku || `SKU-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
      if ((state.inventory || []).some((x) => String(x.sku || "").trim().toUpperCase() === sku)) {
        return res.status(400).json({ detail: `A part with SKU "${sku}" already exists.` });
      }
      const item = {
        id: nextUniqueId(),
        name,
        sku,
        stock_qty: Math.max(0, Number(body.stock_qty || 0)),
        min_stock: Math.max(1, Number(body.min_stock || 3)),
        unit_price: Number(body.unit_price || 0).toFixed(2),
      };
      state.inventory = state.inventory || [];
      state.inventory.unshift(item);
      if (item.stock_qty > 0) {
        logStockMovement(state, {
          part: item,
          delta: item.stock_qty,
          type: "OPENING_STOCK",
          refNo: item.sku,
          note: "Initial stock added",
          actor: `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner",
        });
      }
      await saveStateAsync(state);
      return res.status(201).json(item);
    }
    if (route === "/admin/procurement/overview/" && method === "GET") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      return res.status(200).json({
        inventory: state.inventory || [],
        suppliers: state.suppliers || [],
        purchase_orders: state.purchase_orders || [],
        purchase_bills: state.purchase_bills || [],
        supplier_returns: state.supplier_returns || [],
        supplier_payments: state.supplier_payments || [],
        stock_movements: state.stock_movements || [],
      });
    }
    if (route.match(/^\/admin\/procurement\/suppliers\/[^/]+\/pay\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const supId = Number(route.split("/")[4]);
      const sup = (state.suppliers || []).find((s) => Number(s.id) === supId);
      if (!sup) return res.status(404).json({ detail: "Supplier not found." });
      const amount = Math.max(0.01, Number(body.amount || 0));
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ detail: "Valid payment amount is required." });
      }
      sup.balance_due = Math.max(0, Number(sup.balance_due || 0) - amount).toFixed(2);
      const payment = {
        id: nextUniqueId(),
        payment_no: `PAY-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-4)}`,
        supplier_id: sup.id,
        supplier_name: sup.name,
        amount: amount.toFixed(2),
        payment_method: String(body.payment_method || "UPI"),
        reference_no: String(body.reference_no || "").trim(),
        notes: String(body.notes || "").trim(),
        payment_date: String(body.payment_date || new Date().toISOString().slice(0, 10)),
        created_at: new Date().toISOString(),
      };
      state.supplier_payments = state.supplier_payments || [];
      state.supplier_payments.unshift(payment);
      await saveStateAsync(state);
      return res.status(201).json({ payment, supplier: sup });
    }
    if (route.match(/^\/admin\/procurement\/suppliers\/[^/]+\/$/) && method === "PATCH") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const supId = Number(route.split("/")[4]);
      const sup = (state.suppliers || []).find((s) => Number(s.id) === supId);
      if (!sup) return res.status(404).json({ detail: "Supplier not found." });
      if (body.name !== undefined) {
        const n = String(body.name).trim();
        if (!n) return res.status(400).json({ detail: "Supplier name cannot be empty." });
        sup.name = n;
      }
      if (body.phone !== undefined) sup.phone = String(body.phone).trim();
      if (body.gstin !== undefined) sup.gstin = String(body.gstin).trim().toUpperCase();
      if (body.address !== undefined) sup.address = String(body.address).trim();
      await saveStateAsync(state);
      return res.status(200).json(sup);
    }
    if (route === "/admin/procurement/suppliers/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const name = String(body.name || "").trim();
      if (!name) return res.status(400).json({ detail: "Supplier name is required." });
      const sup = {
        id: nextUniqueId(),
        name,
        phone: String(body.phone || "").trim(),
        gstin: String(body.gstin || "").trim().toUpperCase(),
        address: String(body.address || "").trim(),
        balance_due: "0.00",
      };
      state.suppliers = state.suppliers || [];
      state.suppliers.unshift(sup);
      await saveStateAsync(state);
      return res.status(201).json(sup);
    }
    if (route.match(/^\/admin\/procurement\/purchase-orders\/[^/]+\/$/) && method === "DELETE") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const poId = Number(route.split("/")[4]);
      const po = (state.purchase_orders || []).find((p) => Number(p.id) === poId);
      if (!po) return res.status(404).json({ detail: "Purchase order not found." });
      if (po.status !== "ORDERED") {
        return res.status(400).json({ detail: "Only unreceived ORDERED purchase orders can be cancelled." });
      }
      state.purchase_orders = (state.purchase_orders || []).filter((p) => Number(p.id) !== poId);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route === "/admin/procurement/purchase-orders/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const sup = (state.suppliers || []).find((s) => Number(s.id) === Number(body.supplier_id));
      const lines = normalizeProcurementLines(body, state.inventory);
      if (!sup || lines.length === 0) {
        return res.status(400).json({ detail: "Valid supplier and at least one garage part are required." });
      }
      const totalQty = lines.reduce((acc, l) => acc + l.qty, 0);
      const totalAmt = lines.reduce((acc, l) => acc + Number(l.line_total), 0);
      const first = lines[0];
      const po = {
        id: nextUniqueId(),
        po_number: `PO-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-4)}`,
        supplier_id: sup.id,
        supplier_name: sup.name,
        inventory_id: first.inventory_id,
        part_name: lines.length > 1 ? `${first.part_name} + ${lines.length - 1} more` : first.part_name,
        part_sku: lines.length > 1 ? `${lines.length} SKUs` : first.part_sku,
        qty: totalQty,
        unit_cost: first.unit_cost,
        total_amount: totalAmt.toFixed(2),
        items: lines.map(({ part: _p, ...rest }) => rest),
        expected_date: String(body.expected_date || new Date().toISOString().slice(0, 10)),
        status: "ORDERED",
        notes: String(body.notes || "").trim(),
        created_at: new Date().toISOString(),
      };
      state.purchase_orders = state.purchase_orders || [];
      state.purchase_orders.unshift(po);
      await saveStateAsync(state);
      return res.status(201).json(po);
    }
    if (route.match(/^\/admin\/procurement\/purchase-orders\/[^/]+\/receive\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const poId = Number(route.split("/")[4]);
      const po = (state.purchase_orders || []).find((p) => Number(p.id) === poId);
      if (!po) return res.status(404).json({ detail: "Purchase order not found." });
      if (po.status === "RECEIVED") {
        return res.status(400).json({ detail: "Purchase order already fully received." });
      }
      const poItems =
        Array.isArray(po.items) && po.items.length > 0
          ? po.items
          : [
              {
                inventory_id: po.inventory_id,
                part_name: po.part_name,
                part_sku: po.part_sku,
                qty: po.qty,
                received_qty: 0,
                unit_cost: po.unit_cost,
                line_total: po.total_amount,
              },
            ];
      const reqMap = new Map(
        (Array.isArray(body.received_items) ? body.received_items : []).map((ri) => [
          Number(ri.inventory_id),
          Math.max(0, Number(ri.receive_qty || 0)),
        ])
      );
      const hasCustomQtys = reqMap.size > 0;
      const actor = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      const sup = (state.suppliers || []).find((s) => Number(s.id) === Number(po.supplier_id));
      const billLines = [];
      let subtotal = 0;
      let totalReceivedNow = 0;
      const billNumber = `BILL-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-4)}`;

      for (const line of poItems) {
        const remaining = Math.max(0, Number(line.qty || 0) - Number(line.received_qty || 0));
        if (remaining <= 0) continue;
        const rcvQty = hasCustomQtys
          ? Math.min(remaining, reqMap.get(Number(line.inventory_id)) || 0)
          : remaining;
        if (rcvQty <= 0) continue;

        line.received_qty = Number(line.received_qty || 0) + rcvQty;
        const part = (state.inventory || []).find((i) => Number(i.id) === Number(line.inventory_id));
        if (part) {
          part.stock_qty = Number(part.stock_qty || 0) + rcvQty;
          part.last_purchase_cost = Number(line.unit_cost || 0).toFixed(2);
          logStockMovement(state, {
            part,
            delta: rcvQty,
            type: "PO_RECEIVE",
            refNo: `${po.po_number} / ${billNumber}`,
            note: `Received from ${po.supplier_name}`,
            actor,
          });
        }
        const uc = Number(line.unit_cost || 0);
        const lt = rcvQty * uc;
        subtotal += lt;
        totalReceivedNow += rcvQty;
        billLines.push({
          inventory_id: line.inventory_id,
          part_name: line.part_name,
          part_sku: line.part_sku,
          qty: rcvQty,
          unit_cost: uc.toFixed(2),
          line_total: lt.toFixed(2),
        });
      }

      if (billLines.length === 0) {
        return res.status(400).json({ detail: "Specify at least 1 unit to receive." });
      }
      po.items = poItems;
      const allDone = poItems.every((l) => Number(l.received_qty || 0) >= Number(l.qty || 0));
      po.status = allDone ? "RECEIVED" : "PARTIAL";

      const gstPercent = Number(body.gst_percent ?? 18);
      const gstAmount = (subtotal * gstPercent) / 100;
      const grandTotal = subtotal + gstAmount;
      const payStatus = body.payment_status === "PAID" ? "PAID" : "UNPAID";
      if (sup && payStatus === "UNPAID") {
        sup.balance_due = (Number(sup.balance_due || 0) + grandTotal).toFixed(2);
      }
      const firstBillLine = billLines[0];
      const bill = {
        id: nextUniqueId(),
        bill_number: billNumber,
        supplier_invoice_no: String(body.supplier_invoice_no || `INV-${po.po_number.slice(-4)}`),
        po_number: po.po_number,
        supplier_id: po.supplier_id,
        supplier_name: po.supplier_name,
        inventory_id: firstBillLine.inventory_id,
        part_name: billLines.length > 1 ? `${firstBillLine.part_name} + ${billLines.length - 1} more` : firstBillLine.part_name,
        part_sku: billLines.length > 1 ? `${billLines.length} SKUs` : firstBillLine.part_sku,
        qty: totalReceivedNow,
        unit_cost: firstBillLine.unit_cost,
        items: billLines,
        gst_percent: gstPercent,
        gst_amount: gstAmount.toFixed(2),
        total_amount: grandTotal.toFixed(2),
        bill_date: new Date().toISOString().slice(0, 10),
        payment_status: payStatus,
        payment_method: String(body.payment_method || (payStatus === "PAID" ? "UPI" : "CREDIT")),
        created_at: new Date().toISOString(),
      };
      state.purchase_bills = state.purchase_bills || [];
      state.purchase_bills.unshift(bill);
      await saveStateAsync(state);
      return res.status(201).json({ po, bill, inventory: state.inventory });
    }
    if (route === "/admin/procurement/purchase-bills/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const sup = (state.suppliers || []).find((s) => Number(s.id) === Number(body.supplier_id));
      const lines = normalizeProcurementLines(body, state.inventory);
      const gstPercent = Math.max(0, Number(body.gst_percent ?? 18));
      if (!sup || lines.length === 0) {
        return res.status(400).json({ detail: "Valid supplier and at least one garage part are required." });
      }
      const subtotal = lines.reduce((acc, l) => acc + Number(l.line_total), 0);
      const totalQty = lines.reduce((acc, l) => acc + l.qty, 0);
      const gstAmount = (subtotal * gstPercent) / 100;
      const grandTotal = subtotal + gstAmount;
      const payStatus = body.payment_status === "PAID" ? "PAID" : "UNPAID";
      const billNumber = `BILL-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-4)}`;
      const actor = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";

      for (const l of lines) {
        l.part.stock_qty = Number(l.part.stock_qty || 0) + l.qty;
        l.part.last_purchase_cost = Number(l.unit_cost || 0).toFixed(2);
        logStockMovement(state, {
          part: l.part,
          delta: l.qty,
          type: "PURCHASE_BILL",
          refNo: billNumber,
          note: `Purchased from ${sup.name}`,
          actor,
        });
      }
      if (payStatus === "UNPAID") {
        sup.balance_due = (Number(sup.balance_due || 0) + grandTotal).toFixed(2);
      }
      const first = lines[0];
      const bill = {
        id: nextUniqueId(),
        bill_number: billNumber,
        supplier_invoice_no: String(body.supplier_invoice_no || "").trim() || `SUP-${String(Date.now()).slice(-4)}`,
        po_number: String(body.po_number || "").trim() || null,
        supplier_id: sup.id,
        supplier_name: sup.name,
        inventory_id: first.inventory_id,
        part_name: lines.length > 1 ? `${first.part_name} + ${lines.length - 1} more` : first.part_name,
        part_sku: lines.length > 1 ? `${lines.length} SKUs` : first.part_sku,
        qty: totalQty,
        unit_cost: first.unit_cost,
        items: lines.map(({ part: _p, received_qty: _r, ...rest }) => rest),
        gst_percent: gstPercent,
        gst_amount: gstAmount.toFixed(2),
        total_amount: grandTotal.toFixed(2),
        bill_date: String(body.bill_date || new Date().toISOString().slice(0, 10)),
        payment_status: payStatus,
        payment_method: String(body.payment_method || (payStatus === "PAID" ? "CASH" : "CREDIT")),
        created_at: new Date().toISOString(),
      };
      state.purchase_bills = state.purchase_bills || [];
      state.purchase_bills.unshift(bill);
      await saveStateAsync(state);
      return res.status(201).json(bill);
    }
    if (route.match(/^\/admin\/procurement\/purchase-bills\/[^/]+\/pay\/$/) && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const billId = Number(route.split("/")[4]);
      const bill = (state.purchase_bills || []).find((b) => Number(b.id) === billId);
      if (!bill) return res.status(404).json({ detail: "Purchase bill not found." });
      if (bill.payment_status === "PAID") return res.status(200).json(bill);
      bill.payment_status = "PAID";
      bill.payment_method = String(body.payment_method || "UPI");
      const sup = (state.suppliers || []).find((s) => Number(s.id) === Number(bill.supplier_id));
      if (sup) {
        sup.balance_due = Math.max(0, Number(sup.balance_due || 0) - Number(bill.total_amount || 0)).toFixed(2);
      }
      await saveStateAsync(state);
      return res.status(200).json(bill);
    }
    if (route === "/admin/procurement/returns/" && method === "POST") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const sup = (state.suppliers || []).find((s) => Number(s.id) === Number(body.supplier_id));
      const lines = normalizeProcurementLines(body, state.inventory);
      if (!sup || lines.length === 0) {
        return res.status(400).json({ detail: "Valid supplier and at least one garage part are required." });
      }
      for (const l of lines) {
        if (Number(l.part.stock_qty || 0) < l.qty) {
          return res.status(400).json({
            detail: `Cannot return ${l.qty} units — only ${l.part.stock_qty} units of ${l.part.name} in stock.`,
          });
        }
      }
      const debitNo = `DN-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(Date.now()).slice(-4)}`;
      const actor = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      const totalQty = lines.reduce((acc, l) => acc + l.qty, 0);
      const creditAmount = lines.reduce((acc, l) => acc + Number(l.line_total), 0);
      for (const l of lines) {
        l.part.stock_qty = Number(l.part.stock_qty || 0) - l.qty;
        logStockMovement(state, {
          part: l.part,
          delta: -l.qty,
          type: "SUPPLIER_RETURN",
          refNo: debitNo,
          note: String(body.reason || "Damaged / Defective"),
          actor,
        });
      }
      sup.balance_due = Math.max(0, Number(sup.balance_due || 0) - creditAmount).toFixed(2);
      const first = lines[0];
      const ret = {
        id: nextUniqueId(),
        debit_note_no: debitNo,
        supplier_id: sup.id,
        supplier_name: sup.name,
        inventory_id: first.inventory_id,
        part_name: lines.length > 1 ? `${first.part_name} + ${lines.length - 1} more` : first.part_name,
        part_sku: lines.length > 1 ? `${lines.length} SKUs` : first.part_sku,
        qty: totalQty,
        unit_cost: first.unit_cost,
        items: lines.map(({ part: _p, received_qty: _r, ...rest }) => rest),
        credit_amount: creditAmount.toFixed(2),
        reason: String(body.reason || "Damaged / Defective"),
        return_date: String(body.return_date || new Date().toISOString().slice(0, 10)),
        created_at: new Date().toISOString(),
      };
      state.supplier_returns = state.supplier_returns || [];
      state.supplier_returns.unshift(ret);
      await saveStateAsync(state);
      return res.status(201).json(ret);
    }
    if (route.match(/^\/admin\/inventory\/[^/]+\/$/) && method === "PATCH") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const iid = route.split("/")[3];
      const item = (state.inventory || []).find((x) => String(x.id) === String(iid));
      if (!item) return res.status(404).json({ detail: "Inventory item not found." });
      const prevQty = Number(item.stock_qty || 0);
      const actorName = `${authUser.first_name} ${authUser.last_name}`.trim() || "Owner";
      if (body.restock_qty !== undefined && Number(body.restock_qty) > 0) {
        const addQty = Math.round(Number(body.restock_qty));
        item.stock_qty = prevQty + addQty;
        logStockMovement(state, {
          part: item,
          delta: addQty,
          type: "RESTOCK",
          refNo: item.sku,
          note: `Quick restock +${addQty} unit(s)`,
          actor: actorName,
        });
        if (body.log_expense) {
          const expAmt = Math.max(0, addQty * Number(item.unit_price || 0));
          if (expAmt > 0) {
            state.expenses = state.expenses || [];
            state.expenses.unshift({
              id: nextUniqueId(),
              title: `Restock ${item.name} (+${addQty})`,
              category: "Parts & Consumables",
              amount: expAmt.toFixed(2),
              expense_date: new Date().toISOString().slice(0, 10),
              created_at: new Date().toISOString(),
            });
          }
        }
      } else if (body.stock_qty !== undefined) {
        item.stock_qty = Math.max(0, Number(body.stock_qty));
        const delta = item.stock_qty - prevQty;
        if (delta !== 0) {
          logStockMovement(state, {
            part: item,
            delta,
            type: "MANUAL_ADJUSTMENT",
            refNo: item.sku,
            note: "Manual stock adjustment",
            actor: actorName,
          });
        }
      }
      if (body.min_stock !== undefined) item.min_stock = Math.max(0, Number(body.min_stock));
      if (body.unit_price !== undefined) item.unit_price = Number(body.unit_price).toFixed(2);
      await saveStateAsync(state);
      return res.status(200).json(item);
    }
    if (route.match(/^\/admin\/inventory\/[^/]+\/$/) && method === "DELETE") {
      if (authUser.role === "TECHNICIAN") {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const iid = route.split("/")[3];
      state.inventory = (state.inventory || []).filter((x) => String(x.id) !== String(iid));
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route.match(/^\/admin\/bookings\/\d+\/assign-staff\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const staffUser = state.users.find((u) => u.staff_profile && (u.staff_profile.id === Number(body.staff_id) || u.id === Number(body.staff_id)));
      const staffName = staffUser?.staff_profile?.display_name || body.staff_name || "Assigned Technician";
      booking.assigned_staff = staffUser?.staff_profile?.id || body.staff_id || null;
      booking.assigned_staff_name = staffName;
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "STAFF_ASSIGNED",
        note: `Assigned to ${staffName} by ${authUser.first_name}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json(sanitizeBookingForStaff(booking));
    }
    if (route.match(/^\/admin\/bookings\/\d+\/send-whatsapp-invoice\/$/) && method === "POST") {
      const bid = Number(route.split("/")[3]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      const nowIso = new Date().toISOString();
      const logEntry = {
        id: String(Date.now()),
        status: "SENT",
        recipient_phone: booking.guest_phone || "",
        provider_message_id: `wa_${crypto.randomBytes(4).toString("hex")}`,
        error_message: "",
        created_at: nowIso,
      };
      booking.whatsapp_logs = booking.whatsapp_logs || [];
      booking.whatsapp_logs.unshift(logEntry);
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "WHATSAPP_INVOICE_DISPATCHED",
        note: `Invoice summary sent via WhatsApp to ${booking.guest_phone || booking.guest_email || "customer"}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: nowIso,
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json({ ...logEntry, detail: "WhatsApp invoice notification logged.", booking });
    }
    if (route.match(/^\/admin\/notifications\/remind\/\d+\/$/) && method === "POST") {
      const bid = Number(route.split("/")[4]);
      const booking = state.bookings.find((b) => b.id === bid);
      if (!booking) return res.status(404).json({ detail: "Booking not found." });
      bumpBookingVersion(booking);
      booking.activities = booking.activities || [];
      booking.activities.unshift({
        id: nextActivityId(booking),
        action: "REMINDER_SENT",
        note: `Appointment reminder sent to ${booking.guest_phone || booking.guest_email || "customer"}`,
        actor_name: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      });
      await saveStateAsync(state);
      setBookingsCookie(res, state, authUser);
      return res.status(200).json({ detail: "Reminder notification sent.", booking });
    }
    if (
      (route.match(/^\/admin\/notifications\/whatsapp\/\d+\/retry\/$/) ||
        route.match(/^\/admin\/whatsapp-logs\/[^/]+\/retry\/$/)) &&
      method === "POST"
    ) {
      return res.status(200).json({ detail: "WhatsApp notification retried.", status: "SENT" });
    }
    const canManageCatalog =
      ["OWNER", "MANAGER"].includes(authUser.role) || Boolean(authUser.staff_profile?.can_manage_catalog);
    const canManageSettings =
      authUser.role === "OWNER" || Boolean(authUser.staff_profile?.can_manage_settings);

    if (route === "/admin/bays/" && method === "GET") return res.status(200).json(state.bays);
    if (route === "/admin/bays/" && method === "POST") {
      if (!canManageSettings) return res.status(403).json({ detail: "Settings permission required." });
      const bay = {
        id: Math.max(0, ...state.bays.map((b) => b.id)) + 1,
        name: body.name || "New Bay",
        code: body.code || `BAY-0${state.bays.length + 1}`,
        is_active: true,
      };
      state.bays.push(bay);
      await saveStateAsync(state);
      return res.status(201).json(bay);
    }
    if (route.match(/^\/admin\/bays\/\d+\/$/) && method === "PATCH") {
      if (!canManageSettings) return res.status(403).json({ detail: "Settings permission required." });
      const bid = Number(route.split("/")[3]);
      const bay = state.bays.find((b) => b.id === bid);
      if (!bay) return res.status(404).json({ detail: "Bay not found." });
      Object.assign(bay, body);
      await saveStateAsync(state);
      return res.status(200).json(bay);
    }
    if (route.match(/^\/admin\/bays\/\d+\/$/) && method === "DELETE") {
      if (!canManageSettings) return res.status(403).json({ detail: "Settings permission required." });
      const bid = Number(route.split("/")[3]);
      state.bays = state.bays.filter((b) => b.id !== bid);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if ((route === "/admin/slot-blocks/" || route === "/admin/blocked-slots/") && method === "GET") return res.status(200).json(state.slot_blocks);
    if ((route === "/admin/slot-blocks/" || route === "/admin/blocked-slots/") && method === "POST") {
      const sb = { id: Date.now(), ...body };
      state.slot_blocks.push(sb);
      await saveStateAsync(state);
      return res.status(201).json(sb);
    }
    if ((route.startsWith("/admin/slot-blocks/") || route.startsWith("/admin/blocked-slots/")) && method === "DELETE") {
      const id = Number(route.split("/").filter(Boolean).pop());
      state.slot_blocks = state.slot_blocks.filter((x) => x.id !== id);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route === "/admin/services/" && method === "GET") return res.status(200).json(state.services);
    if (route === "/admin/services/" && method === "POST") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Catalog permission required." });
      if (body.image_url !== undefined && !isValidImagePayload(String(body.image_url || ""))) {
        return res.status(400).json({ detail: "Invalid or oversized service photo payload." });
      }
      const svc = {
        id: Math.max(0, ...state.services.map((s) => Number(s.id) || 0)) + 1,
        slug: String(body.name || "service").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        is_active: true,
        addons: [],
        included_work: [],
        compatible_vehicle_type_details: (body.compatible_vehicle_types || [1]).map((vtId) => {
          const vt = state.vehicle_types.find((t) => t.id === Number(vtId));
          return vt || state.vehicle_types[0];
        }),
        ...body,
        image_url: String(body.image_url || "").trim() || "/images/hero-garage.jpg",
        resolved_image_url: String(body.image_url || "").trim() || "/images/hero-garage.jpg",
      };
      state.services.push(svc);
      await saveStateAsync(state);
      return res.status(201).json(svc);
    }
    if (route.match(/^\/admin\/services\/\d+\/$/) && method === "PATCH") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Catalog permission required." });
      if (body.image_url !== undefined && !isValidImagePayload(String(body.image_url || ""))) {
        return res.status(400).json({ detail: "Invalid or oversized service photo payload." });
      }
      const sid = Number(route.split("/")[3]);
      const svc = state.services.find((s) => s.id === sid);
      if (!svc) return res.status(404).json({ detail: "Service not found." });
      Object.assign(svc, body);
      if (body.image_url !== undefined) {
        const nextImg = String(body.image_url || "").trim() || "/images/hero-garage.jpg";
        svc.image_url = nextImg;
        svc.resolved_image_url = nextImg;
      }
      await saveStateAsync(state);
      return res.status(200).json(svc);
    }
    if (route.match(/^\/admin\/services\/\d+\/$/) && method === "DELETE") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Catalog permission required." });
      const sid = Number(route.split("/")[3]);
      state.services = state.services.filter((s) => s.id !== sid);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route === "/admin/categories/" && method === "GET") return res.status(200).json(state.categories);
    if (route === "/admin/vehicle-types/" && method === "GET") return res.status(200).json(state.vehicle_types);
    const enrichOfferLifecycle = (o) => {
      const now = Date.now();
      let lifecycle_status = "ACTIVE";
      if (o.is_active === false) {
        lifecycle_status = "INACTIVE";
      } else if (o.end_at && now > new Date(o.end_at).getTime()) {
        lifecycle_status = "EXPIRED";
      } else if (o.start_at && now < new Date(o.start_at).getTime()) {
        lifecycle_status = "SCHEDULED";
      }
      return {
        ...o,
        is_active: o.is_active !== false,
        lifecycle_status,
        times_used: Number(o.times_used || 0),
        qualified_count: Number(o.qualified_count || 0),
        redeemed_count: Number(o.redeemed_count || 0),
      };
    };
    if (route === "/admin/offers/stats/" && method === "GET") {
      const enriched = state.available_offers.map(enrichOfferLifecycle);
      const total = enriched.length;
      const active = enriched.filter((o) => o.lifecycle_status === "ACTIVE").length;
      const discTotal = state.bookings.reduce((acc, b) => acc + Number(b.offer_discount_amount || b.discount_amount || 0), 0);
      return res.status(200).json({
        total_offers: total,
        active_offers: active,
        total_redemptions: state.bookings.filter((b) => Number(b.offer_discount_amount || b.discount_amount || 0) > 0).length,
        total_offer_discount: discTotal.toFixed(2),
      });
    }
    if (route === "/admin/offers/" && method === "GET") {
      const st = String(url.searchParams.get("status") || "").toLowerCase();
      let list = state.available_offers.map(enrichOfferLifecycle);
      if (st === "active") list = list.filter((o) => o.lifecycle_status === "ACTIVE");
      else if (st === "inactive") list = list.filter((o) => o.lifecycle_status === "INACTIVE");
      else if (st === "scheduled") list = list.filter((o) => o.lifecycle_status === "SCHEDULED");
      else if (st === "expired") list = list.filter((o) => o.lifecycle_status === "EXPIRED");
      return res.status(200).json(list);
    }
    if (route === "/admin/offers/" && method === "POST") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Marketing permission required." });
      if (body.image_url !== undefined && !isValidImagePayload(String(body.image_url || ""))) {
        return res.status(400).json({ detail: "Invalid or oversized offer banner payload." });
      }
      const nextImg = String(body.image_url || "").trim() || "/images/service-wash.jpg";
      const offer = enrichOfferLifecycle({
        id: Math.max(0, ...state.available_offers.map((o) => Number(o.id) || 0)) + 1,
        is_active: true,
        ...body,
        image_url: nextImg,
        resolved_image_url: nextImg,
      });
      state.available_offers.unshift(offer);
      await saveStateAsync(state);
      return res.status(201).json(offer);
    }
    if (route.match(/^\/admin\/offers\/\d+\/$/) && method === "PATCH") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Marketing permission required." });
      if (body.image_url !== undefined && !isValidImagePayload(String(body.image_url || ""))) {
        return res.status(400).json({ detail: "Invalid or oversized offer banner payload." });
      }
      const oid = Number(route.split("/")[3]);
      const offer = state.available_offers.find((o) => o.id === oid);
      if (!offer) return res.status(404).json({ detail: "Offer not found." });
      Object.assign(offer, body);
      if (body.image_url !== undefined) {
        const nextImg = String(body.image_url || "").trim() || "/images/service-wash.jpg";
        offer.image_url = nextImg;
        offer.resolved_image_url = nextImg;
      }
      const updated = enrichOfferLifecycle(offer);
      Object.assign(offer, updated);
      await saveStateAsync(state);
      return res.status(200).json(offer);
    }
    if (route.match(/^\/admin\/offers\/\d+\/$/) && method === "DELETE") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Marketing permission required." });
      const oid = Number(route.split("/")[3]);
      state.available_offers = state.available_offers.filter((o) => o.id !== oid);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route === "/admin/credits/customers/" && method === "GET") {
      return res.status(200).json(
        state.users.map((u) => ({
          id: u.id,
          email: u.email,
          name: `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.username,
          phone: u.phone || "",
          available_balance: state.credits_wallets[String(u.id)]?.available_balance || "0.00",
        }))
      );
    }
    if (route === "/admin/credits/adjust/" && method === "POST") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Credits permission required." });
      const targetId = Number(body.customer_id || body.user_id || 0);
      const targetUser = state.users.find(
        (u) => (targetId && u.id === targetId) || (body.email && u.email.toLowerCase() === String(body.email).trim().toLowerCase())
      );
      if (!targetUser) return res.status(404).json({ detail: "Customer account not found." });
      const key = String(targetUser.id);
      const w = state.credits_wallets[key] || {
        available_balance: "0.00",
        reserved_balance: "0.00",
        lifetime_earned: "0.00",
        lifetime_redeemed: "0.00",
        updated_at: new Date().toISOString(),
        transactions: [],
      };
      const delta = Number(body.amount || 0);
      const nextBal = Math.max(0, Number(w.available_balance || 0) + delta);
      w.available_balance = nextBal.toFixed(2);
      if (delta > 0) w.lifetime_earned = (Number(w.lifetime_earned || 0) + delta).toFixed(2);
      w.updated_at = new Date().toISOString();
      w.transactions.unshift({
        id: Date.now(),
        transaction_type: delta >= 0 ? "EARNED" : "ADJUSTED",
        amount: Math.abs(delta).toFixed(2),
        balance_after: w.available_balance,
        description: body.reason || body.description || "Manual adjustment by studio",
        booking_reference: null,
        invoice_number: null,
        expires_at: null,
        created_at: new Date().toISOString(),
      });
      state.credits_wallets[key] = w;
      await saveStateAsync(state);
      return res.status(200).json(w);
    }
    if (route === "/admin/loyalty-config/" && method === "GET") return res.status(200).json(state.loyalty_config);
    if (route === "/admin/loyalty-config/" && method === "PATCH") {
      if (!canManageCatalog) return res.status(403).json({ detail: "Marketing permission required." });
      state.loyalty_config = { ...state.loyalty_config, ...body };
      await saveStateAsync(state);
      return res.status(200).json(state.loyalty_config);
    }
    if (route === "/admin/settings/" && method === "GET") return res.status(200).json(state.settings);
    if (route === "/admin/settings/" && method === "PATCH") {
      if (!canManageSettings) return res.status(403).json({ detail: "Settings permission required." });
      if (
        body.require_pickup_pin_for_arrived !== undefined &&
        Boolean(body.require_pickup_pin_for_arrived) !==
          (state.settings?.require_pickup_pin_for_arrived !== false) &&
        authUser.role !== "OWNER"
      ) {
        return res.status(403).json({
          detail: "Only the garage Owner can change the Handover PIN security setting.",
        });
      }
      if (body.logo_url !== undefined && !isValidImagePayload(String(body.logo_url || ""))) {
        return res.status(400).json({ detail: "Invalid or oversized garage logo payload." });
      }
      state.settings = { ...state.settings, ...body };
      await saveStateAsync(state);
      return res.status(200).json(state.settings);
    }
    if (route === "/admin/expenses/" && method === "GET") {
      return res.status(200).json(state.expenses || []);
    }
    if (route === "/admin/expenses/" && method === "POST") {
      if (!["OWNER", "MANAGER"].includes(authUser.role)) {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const amt = Number(body.amount || 0);
      if (!body.title || amt <= 0) {
        return res.status(400).json({ detail: "Expense title and positive amount are required." });
      }
      const exp = {
        id: nextUniqueId(),
        title: String(body.title).trim().slice(0, 120),
        category: String(body.category || "Local Parts & Consumables").trim(),
        amount: amt.toFixed(2),
        expense_date: body.expense_date || new Date().toISOString().slice(0, 10),
        payment_method: String(body.payment_method || "CASH").trim().toUpperCase(),
        vendor: String(body.vendor || "").trim().slice(0, 100),
        reference_no: String(body.reference_no || "").trim().slice(0, 60),
        notes: String(body.notes || "").trim().slice(0, 300),
        recorded_by: `${authUser.first_name} ${authUser.last_name}`.trim(),
        created_at: new Date().toISOString(),
      };
      state.expenses.unshift(exp);
      await saveStateAsync(state);
      return res.status(201).json(exp);
    }
    if (route.match(/^\/admin\/expenses\/[^/]+\/$/) && method === "PATCH") {
      if (!["OWNER", "MANAGER"].includes(authUser.role)) {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const eid = Number(route.split("/").filter(Boolean).pop());
      const exp = (state.expenses || []).find((e) => Number(e.id) === eid);
      if (!exp) return res.status(404).json({ detail: "Expense entry not found." });
      if (body.title !== undefined) {
        const t = String(body.title).trim().slice(0, 120);
        if (!t) return res.status(400).json({ detail: "Expense title cannot be empty." });
        exp.title = t;
      }
      if (body.amount !== undefined) {
        const amt = Number(body.amount);
        if (!Number.isFinite(amt) || amt <= 0) {
          return res.status(400).json({ detail: "Positive expense amount is required." });
        }
        exp.amount = amt.toFixed(2);
      }
      if (body.category !== undefined) exp.category = String(body.category).trim();
      if (body.expense_date !== undefined) exp.expense_date = String(body.expense_date);
      if (body.payment_method !== undefined) exp.payment_method = String(body.payment_method).trim().toUpperCase();
      if (body.vendor !== undefined) exp.vendor = String(body.vendor).trim().slice(0, 100);
      if (body.reference_no !== undefined) exp.reference_no = String(body.reference_no).trim().slice(0, 60);
      if (body.notes !== undefined) exp.notes = String(body.notes).trim().slice(0, 300);
      await saveStateAsync(state);
      return res.status(200).json(exp);
    }
    if (route.match(/^\/admin\/expenses\/[^/]+\/$/) && method === "DELETE") {
      if (!["OWNER", "MANAGER"].includes(authUser.role)) {
        return res.status(403).json({ detail: "Owner or Manager permission required." });
      }
      const eid = Number(route.split("/").filter(Boolean).pop());
      state.expenses = (state.expenses || []).filter((e) => Number(e.id) !== eid);
      await saveStateAsync(state);
      return res.status(204).end();
    }
    if (route === "/admin/support-requests/" && method === "GET") {
      return res.status(200).json(state.support_requests || []);
    }
    if (route.match(/^\/admin\/support-requests\/\d+\/$/) && method === "PATCH") {
      const sid = Number(route.split("/").filter(Boolean).pop());
      const reqItem = (state.support_requests || []).find((r) => r.id === sid);
      if (!reqItem) return res.status(404).json({ detail: "Support request not found." });
      reqItem.status = body.status || "RESOLVED";
      await saveStateAsync(state);
      return res.status(200).json(reqItem);
    }
    if (route === "/admin/notifications/" && method === "GET") {
      const logs = [];
      for (const b of state.bookings || []) {
        for (const w of b.whatsapp_logs || []) {
          logs.push({
            id: w.id,
            event_type: "WHATSAPP_INVOICE",
            channel: "WHATSAPP",
            status: w.status || "SENT",
            subject: `${b.booking_reference} -> ${w.recipient_phone || b.guest_name}`,
            created_at: w.created_at,
          });
        }
        for (const act of b.activities || []) {
          if (["BOOKING_CREATED", "REMINDER_SENT", "STATUS_COMPLETED", "PAYMENT_PAID"].includes(act.action)) {
            logs.push({
              id: `${b.id}-${act.id}`,
              event_type: act.action,
              channel: act.action === "REMINDER_SENT" ? "SMS/WHATSAPP" : "SYSTEM",
              status: "SENT",
              subject: `${b.booking_reference}: ${act.note}`,
              created_at: act.created_at,
            });
          }
        }
      }
      logs.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      return res.status(200).json(logs.slice(0, 30));
    }
  }

  return res.status(404).json({ detail: `Endpoint not found: ${route}` });
}
