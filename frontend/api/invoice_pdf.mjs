import { generateQrMatrix } from "./qr.mjs";

const A4_W = 595.28;
const A4_H = 841.89;
const MARGIN = 36;

function esc(str) {
  return String(str ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
}

function rgb(hex) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function fmtMoney(currency, val) {
  const n = Number(val || 0);
  return `${currency} ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function drawPolygon(ops, pts, fillHex, ox, oy, scale, flipH = 44) {
  ops.push(`${rgb(fillHex)} rg`);
  pts.forEach(([px, py], i) => {
    const x = (ox + px * scale).toFixed(2);
    const y = (oy + (flipH - py) * scale).toFixed(2);
    ops.push(`${x} ${y} ${i === 0 ? "m" : "l"}`);
  });
  ops.push("h f");
}

function drawAxionLogo(ops, ox, oy, scale = 0.72) {
  // Fastback A chassis (white)
  drawPolygon(ops, [[3, 38], [17, 6], [23, 6], [32, 38], [26, 38], [19.5, 13.5], [9, 38]], "#FFFFFF", ox, oy, scale);
  // Crimson aero crossbar (#EF233C)
  drawPolygon(ops, [[12, 25.5], [24.5, 25.5], [25.5, 29.5], [10.5, 29.5]], "#EF233C", ox, oy, scale);
  // Primary X diagonal (white)
  drawPolygon(ops, [[38, 6], [44.5, 6], [64, 38], [57.5, 38]], "#FFFFFF", ox, oy, scale);
  // Counter-slash lower blade (white)
  drawPolygon(ops, [[34.5, 38], [45.4, 23.76], [48.28, 28.5], [41, 38]], "#FFFFFF", ox, oy, scale);
  // Counter-slash upper blade (white)
  drawPolygon(ops, [[51.72, 15.5], [59, 6], [65.5, 6], [54.6, 20.24]], "#FFFFFF", ox, oy, scale);
}

function drawCircle(ops, cx, cy, r, strokeHex, lineWidth = 1.6) {
  const k = 0.5522847498 * r;
  ops.push(`${rgb(strokeHex)} RG ${lineWidth} w`);
  ops.push(`${(cx + r).toFixed(2)} ${cy.toFixed(2)} m`);
  ops.push(`${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c`);
  ops.push(`${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c`);
  ops.push(`${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c`);
  ops.push(`${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c`);
  ops.push("S");
}

function drawVehicleSilhouette(ops, vehicleType, ox, oy) {
  const vt = String(vehicleType || "car").toLowerCase();
  if (vt.includes("bike") || vt.includes("scooter") || vt.includes("moto")) {
    // Sport motorcycle vector silhouette (26x18 box)
    drawCircle(ops, ox + 6, oy + 5, 4.2, "#090A0D", 1.6);
    drawCircle(ops, ox + 22, oy + 5, 4.2, "#090A0D", 1.6);
    ops.push(`${rgb("#EF233C")} RG 1.8 w`);
    ops.push(`${ox + 6} ${oy + 5} m ${ox + 13} ${oy + 5} l ${ox + 17.5} ${oy + 13} l ${ox + 22} ${oy + 5} l S`);
    ops.push(`${rgb("#090A0D")} RG 1.5 w`);
    ops.push(`${ox + 9} ${oy + 12} m ${ox + 15} ${oy + 13} l ${ox + 19} ${oy + 15.5} l ${ox + 22} ${oy + 15.5} l S`);
  } else {
    // Sleek sedan/SUV silhouette
    drawCircle(ops, ox + 7.5, oy + 4.5, 3.3, "#090A0D", 1.6);
    drawCircle(ops, ox + 22.5, oy + 4.5, 3.3, "#090A0D", 1.6);
    ops.push(`${rgb("#090A0D")} RG 1.5 w`);
    ops.push(`${ox + 2} ${oy + 5.5} m ${ox + 2} ${oy + 9.5} l ${ox + 6} ${oy + 11} l ${ox + 9.5} ${oy + 15} l ${ox + 19} ${oy + 15} l ${ox + 23} ${oy + 11} l ${ox + 28} ${oy + 9.5} l ${ox + 28} ${oy + 5.5} l S`);
    ops.push(`${rgb("#EF233C")} RG 1.4 w`);
    ops.push(`${ox + 10.8} ${oy + 5} m ${ox + 19.2} ${oy + 5} l S`);
  }
}

export function buildCorporateInvoicePdf(booking, settings = {}) {
  const pages = [];
  let ops = [];
  const currency = settings.currency_symbol === "₹" || !settings.currency_code ? "INR" : settings.currency_code;
  const garageName = (settings.garage_name || "AXION AUTOWORKS").toUpperCase();
  const tagline = settings.tagline || "Precision Automotive Detailing, Diagnostics & Mechanical Care";
  const bizPhone = settings.phone || "+91 80 4123 9900";
  const bizEmail = settings.email || "concierge@axionautoworks.local";
  const bizAddress = settings.address || "42 Motorsport Boulevard, Indiranagar, Bengaluru 560038";
  const tableW = A4_W - MARGIN * 2;
  const invNum = `INV-${booking.booking_reference}`;

  const drawText = (x, y, text, font = "F1", size = 9, hex = "#0F172A", align = "left") => {
    const clean = esc(text);
    let tx = x;
    if (align === "right") {
      const approxW = clean.length * size * (font === "F2" ? 0.55 : 0.51);
      tx = x - approxW;
    }
    ops.push(`BT /${font} ${size} Tf ${rgb(hex)} rg ${tx.toFixed(2)} ${y.toFixed(2)} Td (${clean}) Tj ET`);
  };

  const drawFooter = (pageNum) => {
    ops.push(`${rgb("#EF233C")} rg ${MARGIN} 66 ${tableW} 1.5 re f`);
    drawText(MARGIN, 50, `${garageName}  |  ${bizPhone}  |  ${bizEmail}`, "F2", 8, "#090A0D");
    drawText(MARGIN, 38, bizAddress, "F1", 7.8, "#64748B");
    drawText(A4_W - MARGIN, 50, `Authorized Digital Tax Invoice (Page ${pageNum})`, "F2", 8, "#090A0D", "right");
    drawText(A4_W - MARGIN, 38, "Thank you for trusting us with your machine.", "F3", 7.8, "#64748B", "right");
  };

  const startContinuationPage = () => {
    drawFooter(pages.length + 1);
    pages.push(ops.join("\n"));
    ops = [];
    ops.push(`${rgb("#090A0D")} rg 0 ${(A4_H - 42).toFixed(2)} ${A4_W} 42 re f`);
    ops.push(`${rgb("#EF233C")} rg 0 ${(A4_H - 44.5).toFixed(2)} ${A4_W} 2.5 re f`);
    drawText(MARGIN, A4_H - 26, `${garageName} — TAX INVOICE (${invNum})`, "F2", 10, "#FFFFFF");
    drawText(A4_W - MARGIN, A4_H - 26, `Ref: ${booking.booking_reference}`, "F1", 8.5, "#CBD5E1", "right");
    return A4_H - 64;
  };

  // ---- 1. PREMIUM BLACK-RED-WHITE HEADER ----
  const headerH = 112;
  ops.push(`${rgb("#090A0D")} rg 0 ${(A4_H - headerH).toFixed(2)} ${A4_W} ${headerH} re f`);
  ops.push(`${rgb("#EF233C")} rg 0 ${(A4_H - headerH - 3.5).toFixed(2)} ${A4_W} 3.5 re f`);

  if (String(garageName).trim().toLowerCase() === "axion autoworks") {
    drawAxionLogo(ops, MARGIN, A4_H - 58, 0.72);
  } else {
    const words = String(garageName).trim().split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0] || ""}${words[1][0] || ""}`.toUpperCase()
        : String(garageName).trim().slice(0, 2).toUpperCase() || "GA";
    ops.push(`${rgb("#17191B")} rg ${MARGIN.toFixed(2)} ${(A4_H - 60).toFixed(2)} 38 32 re f`);
    ops.push(`${rgb("#EF233C")} RG 1.5 w ${MARGIN.toFixed(2)} ${(A4_H - 60).toFixed(2)} 38 32 re S`);
    drawText(MARGIN + 19, A4_H - 49, initials, "F2", 14, "#FFFFFF", "center");
  }
  drawText(MARGIN + 54, A4_H - 38, garageName, "F2", 17, "#FFFFFF");
  drawText(MARGIN + 54, A4_H - 52, tagline.slice(0, 68), "F1", 8.5, "#94A3B8");
  drawText(MARGIN, A4_H - 78, `${bizPhone}   |   ${bizEmail}`, "F1", 8.5, "#CBD5E1");
  drawText(MARGIN, A4_H - 92, bizAddress.slice(0, 78), "F1", 8, "#94A3B8");
  if (settings?.gstin) {
    drawText(MARGIN, A4_H - 104, `GSTIN: ${String(settings.gstin).toUpperCase().slice(0, 24)}`, "F2", 8, "#CBD5E1");
  }

  // Right header block
  const issuedDate = String(booking.created_at || new Date().toISOString()).slice(0, 16).replace("T", " ");
  drawText(A4_W - MARGIN, A4_H - 36, "TAX INVOICE", "F2", 16, "#EF233C", "right");
  drawText(A4_W - MARGIN, A4_H - 52, `Invoice No: ${invNum}`, "F2", 9, "#FFFFFF", "right");
  drawText(A4_W - MARGIN, A4_H - 65, `Booking Ref: ${booking.booking_reference}`, "F1", 8.5, "#CBD5E1", "right");
  drawText(A4_W - MARGIN, A4_H - 78, `Issued: ${issuedDate}`, "F1", 8, "#94A3B8", "right");

  const payStatus = String(booking.payment_status || "PENDING").toUpperCase();
  const pillColor = payStatus === "PAID" ? "#10B981" : payStatus === "PARTIAL" ? "#0EA5E9" : "#F59E0B";
  ops.push(`${rgb(pillColor)} rg ${(A4_W - MARGIN - 88).toFixed(2)} ${(A4_H - 101).toFixed(2)} 88 15 re f`);
  drawText(A4_W - MARGIN - 44 - (payStatus.length * 2.5 + 12), A4_H - 96.5, `PAY: ${payStatus}`, "F2", 8, "#090A0D");

  // ---- 2. CUSTOMER & VEHICLE CARDS ----
  let y = A4_H - 134;
  const colW = (A4_W - MARGIN * 2 - 14) / 2;
  const cardH = 92;

  // Left card: Customer
  ops.push(`${rgb("#F8FAFC")} rg ${MARGIN} ${(y - cardH).toFixed(2)} ${colW.toFixed(2)} ${cardH} re f`);
  ops.push(`${rgb("#E2E8F0")} RG 0.8 w ${MARGIN} ${(y - cardH).toFixed(2)} ${colW.toFixed(2)} ${cardH} re S`);
  ops.push(`${rgb("#EF233C")} rg ${MARGIN} ${(y - 18).toFixed(2)} 3 14 re f`);
  drawText(MARGIN + 10, y - 14, "BILLED TO", "F2", 8.5, "#EF233C");
  drawText(MARGIN + 10, y - 30, booking.guest_name || "Valued Customer", "F2", 11, "#090A0D");
  drawText(MARGIN + 10, y - 44, `Phone: ${booking.guest_phone || "N/A"}`, "F1", 8.5, "#334155");
  drawText(MARGIN + 10, y - 57, `Email: ${booking.guest_email || "N/A"}`, "F1", 8.5, "#334155");
  drawText(
    MARGIN + 10,
    y - 70,
    `Service Mode: ${String(booking.pickup_drop_preference || "DROP_OFF").replaceAll("_", " ")}`,
    "F1",
    8.5,
    "#475569"
  );
  drawText(
    MARGIN + 10,
    y - 83,
    `Payment Mode: ${String(booking.payment_method || "PAY_AT_GARAGE").replaceAll("_", " ")}`,
    "F2",
    8.5,
    "#090A0D"
  );

  // Right card: Vehicle & Appointment
  const rx = MARGIN + colW + 14;
  ops.push(`${rgb("#F8FAFC")} rg ${rx.toFixed(2)} ${(y - cardH).toFixed(2)} ${colW.toFixed(2)} ${cardH} re f`);
  ops.push(`${rgb("#E2E8F0")} RG 0.8 w ${rx.toFixed(2)} ${(y - cardH).toFixed(2)} ${colW.toFixed(2)} ${cardH} re S`);
  ops.push(`${rgb("#EF233C")} rg ${rx.toFixed(2)} ${(y - 18).toFixed(2)} 3 14 re f`);
  drawText(rx + 10, y - 14, "VEHICLE & APPOINTMENT", "F2", 8.5, "#EF233C");

  const veh = booking.vehicle_snapshot || {};
  drawVehicleSilhouette(ops, veh.vehicle_type || veh.vehicle_type_name, rx + colW - 38, y - 24);
  const vehLabel = `${veh.brand || "Vehicle"} ${veh.model || ""}`.trim();
  const vehTypeLabel = String(veh.vehicle_type_name || veh.vehicle_type || "Car").toUpperCase();
  drawText(rx + 10, y - 30, `${vehLabel} (${vehTypeLabel})`, "F2", 10.5, "#090A0D");
  drawText(rx + 10, y - 44, `Reg No: ${veh.registration_number || "N/A"}`, "F2", 8.5, "#EF233C");
  drawText(
    rx + 10,
    y - 57,
    `Date & Slot: ${booking.scheduled_date || ""} at ${String(booking.start_time || "").slice(0, 5)}`,
    "F1",
    8.5,
    "#334155"
  );
  drawText(rx + 10, y - 70, `Bay: ${booking.assigned_bay_name || "Standard"}${booking.assigned_staff_name ? ` | Tech: ${booking.assigned_staff_name}` : ""}`, "F1", 8.2, "#334155");
  drawText(rx + 10, y - 83, `Job Status: ${booking.status || "PENDING"}`, "F2", 8.5, "#090A0D");

  // ---- 3. SERVICE BREAKDOWN TABLE ----
  y -= cardH + 20;
  const drawTableHeader = () => {
    ops.push(`${rgb("#090A0D")} rg ${MARGIN} ${(y - 22).toFixed(2)} ${tableW} 22 re f`);
    drawText(MARGIN + 10, y - 14.5, "#", "F2", 8.5, "#FFFFFF");
    drawText(MARGIN + 32, y - 14.5, "SERVICE DESCRIPTION & ADD-ONS", "F2", 8.5, "#FFFFFF");
    drawText(MARGIN + 340, y - 14.5, "DURATION", "F2", 8.5, "#FFFFFF", "right");
    drawText(MARGIN + 430, y - 14.5, "BASE", "F2", 8.5, "#FFFFFF", "right");
    drawText(A4_W - MARGIN - 10, y - 14.5, "LINE TOTAL", "F2", 8.5, "#FFFFFF", "right");
    y -= 22;
  };
  drawTableHeader();

  const items = booking.items || [];
  items.forEach((item, idx) => {
    const addons = item.addons_snapshot || item.addons || [];
    const rowH = addons.length > 0 ? 34 : 24;
    if (y - rowH < 92) {
      y = startContinuationPage();
      drawTableHeader();
    }
    if (idx % 2 === 1) {
      ops.push(`${rgb("#F8FAFC")} rg ${MARGIN} ${(y - rowH).toFixed(2)} ${tableW} ${rowH} re f`);
    }
    drawText(MARGIN + 10, y - 15, String(idx + 1).padStart(2, "0"), "F1", 8.5, "#64748B");
    drawText(MARGIN + 32, y - 15, String(item.service_name_snapshot || item.service_name || "Service").slice(0, 48), "F2", 9, "#090A0D");
    drawText(MARGIN + 340, y - 15, `${item.duration_snapshot || item.duration_minutes || 30} min`, "F1", 8.5, "#475569", "right");
    drawText(MARGIN + 430, y - 15, fmtMoney(currency, item.base_price_snapshot ?? item.unit_price ?? item.line_total), "F1", 8.5, "#475569", "right");
    drawText(A4_W - MARGIN - 10, y - 15, fmtMoney(currency, item.line_total), "F2", 9, "#090A0D", "right");

    if (addons.length > 0) {
      const addonStr = addons.map((a) => `+ ${a.name} (${fmtMoney(currency, a.price)})`).join(", ");
      drawText(MARGIN + 32, y - 27, addonStr.slice(0, 74), "F3", 7.8, "#64748B");
    }
    ops.push(`${rgb("#E2E8F0")} RG 0.6 w ${MARGIN} ${(y - rowH).toFixed(2)} m ${(A4_W - MARGIN).toFixed(2)} ${(y - rowH).toFixed(2)} l S`);
    y -= rowH;
  });

  // ---- 4. QR CODE (LEFT) & FINANCIAL SUMMARY (RIGHT) ----
  y -= 18;
  if (y < 245) {
    y = startContinuationPage();
  }
  const qrText = `https://axion-autoworks.vercel.app/track?ref=${booking.booking_reference}`;
  const matrix = generateQrMatrix(qrText);
  const qrSize = 86;
  const modSize = qrSize / matrix.length;
  const qrX = MARGIN + 8;
  const qrTopY = y - 8;

  // QR Frame
  ops.push(`${rgb("#FFFFFF")} rg ${MARGIN} ${(y - 122).toFixed(2)} 190 122 re f`);
  ops.push(`${rgb("#E2E8F0")} RG 0.8 w ${MARGIN} ${(y - 122).toFixed(2)} 190 122 re S`);
  ops.push(`${rgb("#090A0D")} rg`);
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        const mx = qrX + c * modSize;
        const my = qrTopY - (r + 1) * modSize;
        ops.push(`${mx.toFixed(2)} ${my.toFixed(2)} ${modSize.toFixed(2)} ${modSize.toFixed(2)} re f`);
      }
    }
  }
  drawText(MARGIN + 104, y - 24, "VERIFY INVOICE", "F2", 8.5, "#EF233C");
  drawText(MARGIN + 104, y - 37, "Scan QR to track", "F1", 8, "#334155");
  drawText(MARGIN + 104, y - 48, "live service status", "F1", 8, "#334155");
  drawText(MARGIN + 104, y - 64, booking.booking_reference, "F2", 7.5, "#090A0D");
  drawText(MARGIN + 104, y - 76, `Status: ${payStatus}`, "F1", 7.5, "#64748B");
  drawText(MARGIN + 10, y - 109, `${garageName} Verified Digital Record`, "F1", 7.5, "#64748B");

  // Right financial breakdown
  const sumX = MARGIN + 215;
  const sumR = A4_W - MARGIN;
  const subtotal = Number(booking.subtotal_amount || 0);
  const pickupFee = Number(booking.pickup_fee || 0);
  const offerDisc = Number(booking.offer_discount_amount || booking.discount_amount || 0);
  const creditsDisc = Number(booking.credits_discount_amount || 0);
  const taxRate = Number(settings.tax_percentage || booking.tax_rate || 18);
  const taxAmt = Number(booking.tax_amount || 0);
  const totalAmt = Number(booking.total_amount || 0);
  const paidAmt = payStatus === "PAID" ? totalAmt : Number(booking.amount_paid || 0);
  const balanceDue = Math.max(0, totalAmt - paidAmt);

  let sy = y - 10;
  const addSummaryRow = (label, val, color = "#334155", font = "F1") => {
    drawText(sumX, sy, label, font, 9, color);
    drawText(sumR - 8, sy, val, font === "F2" ? "F2" : "F1", 9, color, "right");
    sy -= 16;
  };

  addSummaryRow("Services Subtotal", fmtMoney(currency, subtotal));
  if (pickupFee > 0) {
    addSummaryRow("Pickup & Drop Service", fmtMoney(currency, pickupFee));
  }
  if (offerDisc > 0) {
    addSummaryRow(`Offer Discount (${booking.offer_snapshot?.title || "Promo"})`, `- ${fmtMoney(currency, offerDisc)}`, "#059669", "F2");
  }
  if (creditsDisc > 0) {
    addSummaryRow(`Wallet Credits (${booking.credits_redeemed || 0} pts)`, `- ${fmtMoney(currency, creditsDisc)}`, "#EF233C", "F2");
  }
  if (currency === "INR" && taxAmt > 0) {
    const halfRate = (taxRate / 2).toFixed(taxRate % 2 === 0 ? 0 : 1);
    const cgst = Number((taxAmt / 2).toFixed(2));
    const sgst = Number((taxAmt - cgst).toFixed(2));
    addSummaryRow(`CGST (${halfRate}%)`, fmtMoney(currency, cgst));
    addSummaryRow(`SGST (${halfRate}%)`, fmtMoney(currency, sgst));
  } else {
    addSummaryRow(`GST / Tax (${taxRate}%)`, fmtMoney(currency, taxAmt));
  }

  // Grand total black-red-white bar
  ops.push(`${rgb("#090A0D")} rg ${sumX - 8} ${(sy - 8).toFixed(2)} ${(sumR - sumX + 8).toFixed(2)} 24 re f`);
  ops.push(`${rgb("#EF233C")} rg ${sumX - 8} ${(sy - 8).toFixed(2)} 4 24 re f`);
  drawText(sumX + 2, sy + 1, "GRAND TOTAL (INCL. TAX)", "F2", 9.5, "#FFFFFF");
  drawText(sumR - 8, sy + 1, fmtMoney(currency, totalAmt), "F2", 10.5, "#FFFFFF", "right");
  sy -= 26;

  addSummaryRow(`Amount Paid (${String(booking.payment_method || "GARAGE").replaceAll("_", " ")})`, fmtMoney(currency, paidAmt), "#059669", "F2");
  addSummaryRow("Balance Due", fmtMoney(currency, balanceDue), balanceDue > 0 ? "#EF233C" : "#334155", "F2");
  if (Number(booking.credits_earned || 0) > 0) {
    addSummaryRow("Loyalty Credits Earned", `+${booking.credits_earned} pts`, "#059669", "F2");
  }

  // ---- 5. PREMIUM BRANDED FOOTER ----
  drawFooter(pages.length + 1);
  pages.push(ops.join("\n"));

  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "", // placeholder for Pages
    "3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >> endobj\n",
  ];
  const pageIds = [];
  let nextId = 6;
  for (const stream of pages) {
    const pId = nextId++;
    const cId = nextId++;
    pageIds.push(pId);
    objs.push(`${pId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W} ${A4_H}] /Contents ${cId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> >> endobj\n`);
    objs.push(`${cId} 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`);
  }
  objs[1] = `2 0 obj << /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >> endobj\n`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += o;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}
