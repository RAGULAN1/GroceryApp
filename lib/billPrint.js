// One bill layout for counter bills and online orders: print (58 mm / 80 mm thermal or A4),
// "Save as PDF" from the print window, or plain text for WhatsApp.
import { Platform } from "react-native";
import { linesOf } from "./comboLines";
import { gstinOn } from "./gstMode";
import { formatPrice, parsePrice } from "./price";
import { SITE_URL } from "../constants/store";

export const PAPERS = [
  ["58", "58 mm roll"],
  ["80", "80 mm roll"],
  ["a4", "A4 / PDF"],
];
const PAPER_KEY = "kv_bill_paper";
export const getPaper = () => (Platform.OS === "web" && typeof localStorage !== "undefined" && localStorage.getItem(PAPER_KEY)) || "58";
export const setPaper = (p) => Platform.OS === "web" && typeof localStorage !== "undefined" && localStorage.setItem(PAPER_KEY, p);

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);

/**
 * bill = { title, number, date (ISO), shop: { name, address, phone, gstin, fssai, link },
 *          customer: { name, phone, address }, items: [{ name, unit, qty, price }],
 *          subtotal, discount, deliveryFee, total, payment, cashGiven, note, cancelled }
 */
/**
 * GST split for a tax invoice (prices include GST). The bill discount is shared over the items.
 * Returns [{ rate, taxable, cgst, sgst }] per GST rate, or [] when the shop has no GSTIN / no rates.
 */
export function gstSummary(bill) {
  if (!bill.shop?.gstin) return [];
  const items = (bill.items || []).filter((i) => Number(i.gstRate) > 0);
  if (!items.length) return [];
  const gross = (bill.items || []).reduce((s, i) => s + parsePrice(i.price) * (Number(i.qty) || 1), 0);
  const factor = gross > 0 ? (gross - (Number(bill.discount) || 0)) / gross : 1;
  const by = {};
  for (const i of items) {
    const r = Number(i.gstRate);
    const amount = parsePrice(i.price) * (Number(i.qty) || 1) * factor;
    const taxable = amount / (1 + r / 100);
    const row = by[r] || (by[r] = { rate: r, taxable: 0, cgst: 0, sgst: 0 });
    row.taxable += taxable;
    row.cgst += (amount - taxable) / 2;
    row.sgst += (amount - taxable) / 2;
  }
  return Object.values(by).sort((a, b) => a.rate - b.rate);
}

export function billHtml(bill, paper = getPaper()) {
  const narrow = paper !== "a4";
  const width = paper === "58" ? "48mm" : paper === "80" ? "72mm" : "180mm";
  const fs = paper === "58" ? 10.5 : paper === "80" ? 12 : 13;
  const sh = bill.shop || {};
  const cu = bill.customer || {};
  const date = bill.date ? new Date(bill.date).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const count = (bill.items || []).reduce((n, i) => n + (i.weight ? 1 : Number(i.qty) || 0), 0);
  const rows = (bill.items || [])
    .map((i) => {
      const qty = Number(i.qty) || 1;
      const price = parsePrice(i.price);
      const shown = i.weight || qty; // loose item: "750g" instead of 0.75
      const tax = bill.shop?.gstin && Number(i.gstRate) > 0 ? ` <span class="mu">${i.hsn ? `HSN ${esc(i.hsn)} · ` : ""}GST ${esc(i.gstRate)}%</span>` : "";
      return narrow
        ? `<tr><td colspan="3" class="nm">${esc(i.name)}${i.unit ? ` <span class="mu">(${esc(i.unit)})</span>` : ""}${tax}</td></tr>
           <tr><td class="mu">${esc(shown)} × ${esc(rs(price))}</td><td></td><td class="r">${esc(rs(price * qty))}</td></tr>`
        : `<tr><td>${esc(i.name)}${i.unit ? ` <span class="mu">(${esc(i.unit)})</span>` : ""}${tax}</td><td class="r">${esc(shown)}</td><td class="r">${esc(rs(price))}</td><td class="r">${esc(rs(price * qty))}</td></tr>`;
    })
    .join("");
  const line = (label, value, cls = "") => `<tr class="${cls}"><td colspan="${narrow ? 2 : 3}">${esc(label)}</td><td class="r">${esc(value)}</td></tr>`;
  const change = bill.cashGiven > 0 && bill.payment === "Cash" ? bill.cashGiven - bill.total : 0;
  const gst = gstSummary(bill);
  const title = gst.length ? "Tax Invoice" : bill.title || "Bill";
  const gstTable = gst.length
    ? `<table style="margin-top:6px" class="mu">
        <tr><td><b>GST %</b></td><td class="r"><b>Taxable</b></td><td class="r"><b>CGST</b></td><td class="r"><b>SGST</b></td></tr>
        ${gst.map((g) => `<tr><td>${g.rate}%</td><td class="r">${esc(rs(g.taxable))}</td><td class="r">${esc(rs(g.cgst))}</td><td class="r">${esc(rs(g.sgst))}</td></tr>`).join("")}
        <tr><td colspan="4">Prices include GST. Total GST: ${esc(rs(gst.reduce((s, g) => s + g.cgst + g.sgst, 0)))}</td></tr>
      </table>`
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} ${esc(bill.number || "")}</title>
<style>
  @page { size: ${narrow ? `${paper}mm auto` : "A4"}; margin: ${narrow ? "2mm" : "12mm"}; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; font-size: ${fs}px; color: #000; }
  .bill { width: ${width}; margin: 0 auto; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .mu { color: #444; font-size: 0.9em; }
  h1 { font-size: 1.45em; margin: 0 0 2px; } .hd { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; } td { padding: 1px 0; vertical-align: top; }
  ${narrow ? "" : "th { text-align: left; border-bottom: 1px solid #000; padding: 4px 0; } th.r { text-align: right; } td { padding: 4px 0; border-bottom: 1px solid #eee; }"}
  .nm { font-weight: 600; padding-top: 4px; }
  .sep td { border-top: 1px dashed #000; padding-top: 4px; }
  .tot td { font-size: 1.25em; font-weight: 800; border-top: 1px solid #000; padding-top: 4px; }
  .void { color: #b00; font-size: 1.4em; font-weight: 800; border: 2px solid #b00; padding: 4px; margin: 6px 0; }
  .ft { border-top: 1px dashed #000; margin-top: 8px; padding-top: 6px; }
</style></head><body><div class="bill">
  <div class="hd c">
    <h1>${esc(sh.name || "Kadai Veedhi")}</h1>
    ${sh.address ? `<div>${esc(sh.address)}</div>` : ""}
    ${sh.phone ? `<div>📞 ${esc(sh.phone)}</div>` : ""}
    ${sh.gstin ? `<div>GSTIN: ${esc(sh.gstin)}</div>` : ""}
    ${sh.fssai ? `<div>FSSAI: ${esc(sh.fssai)}</div>` : ""}
  </div>
  <table>
    <tr><td><b>${esc(title)} ${esc(bill.number || "")}</b></td><td class="r">${esc(date)}</td></tr>
    ${cu.name || cu.phone ? `<tr><td colspan="2">Customer: ${esc([cu.name, cu.phone].filter(Boolean).join(" · "))}</td></tr>` : ""}
    ${cu.address ? `<tr><td colspan="2" class="mu">${esc(cu.address)}</td></tr>` : ""}
    ${cu.gstin ? `<tr><td colspan="2">Customer GSTIN: ${esc(cu.gstin)}</td></tr>` : ""}
    ${bill.offline ? `<tr><td colspan="2" class="mu">Made without internet - uploaded later</td></tr>` : ""}
  </table>
  ${bill.cancelled ? `<div class="void c">CANCELLED</div>` : ""}
  <table style="margin-top:6px">
    ${narrow ? "" : `<tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr>`}
    ${rows}
    ${line(`Items: ${count}`, rs(bill.subtotal), "sep")}
    ${bill.discount > 0 ? line("Discount", `- ${rs(bill.discount)}`) : ""}
    ${bill.deliveryFee > 0 ? line("Delivery", rs(bill.deliveryFee)) : ""}
    ${line("TOTAL", rs(bill.total), "tot")}
    ${bill.payment ? line("Paid by", bill.payment) : ""}
    ${bill.cashGiven > 0 && bill.payment === "Cash" ? line("Cash given", rs(bill.cashGiven)) + line("Change", rs(Math.max(0, change))) : ""}
  </table>
  ${gstTable}
  ${bill.note ? `<div class="mu" style="margin-top:6px">${esc(bill.note)}</div>` : ""}
  <div class="ft c">Thank you! Visit again 🙏${sh.link ? `<br><span class="mu">Order online: ${esc(sh.link.replace(/^https?:\/\//, ""))}</span>` : ""}</div>
</div></body></html>`;
}

/** Opens the print window for a bill (choose the printer, or "Save as PDF"). Web only. */
export function printBill(bill, paper = getPaper()) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(billHtml(bill, paper));
  doc.close();
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }, 300);
}

/** The bill as WhatsApp text. */
export function billText(bill) {
  const out = [`🧾 *${bill.shop?.name || "Kadai Veedhi"}* - ${bill.title || "Bill"} ${bill.number || ""}`.trim()];
  if (bill.date) out.push(new Date(bill.date).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" }));
  if (bill.cancelled) out.push("*CANCELLED*");
  out.push("");
  for (const i of bill.items || []) out.push(`• ${i.weight || i.qty} × ${i.name}${i.unit ? ` (${i.unit})` : ""} - ${rs(parsePrice(i.price) * (Number(i.qty) || 1))}`);
  out.push("");
  if (bill.discount > 0) out.push(`Discount: - ${rs(bill.discount)}`);
  if (bill.deliveryFee > 0) out.push(`Delivery: ${rs(bill.deliveryFee)}`);
  out.push(`*Total: ${rs(bill.total)}*`);
  const gst = gstSummary(bill);
  if (gst.length) out.push(`(incl. GST ${rs(gst.reduce((s, g) => s + g.cgst + g.sgst, 0))} · GSTIN ${bill.shop.gstin})`);
  if (bill.payment) out.push(`Paid by: ${bill.payment}`);
  out.push("");
  const ids = [bill.shop?.fssai ? `FSSAI ${bill.shop.fssai}` : "", bill.shop?.gstin && !gst.length ? `GSTIN ${bill.shop.gstin}` : ""].filter(Boolean).join(" · ");
  if (ids) out.push(ids);
  out.push("Thank you! Visit again 🙏");
  if (bill.shop?.link) out.push(`Order online: ${bill.shop.link}`);
  return out.join("\n");
}

/** Shop details for the bill header. shop = partner shop record, or null for Kadai Veedhi (settings). made = the saved bill / order. */
export function shopHeader(shop, settings, made) {
  if (shop) {
    return {
      name: shop.shopName,
      address: [shop.address, shop.area, shop.district].filter(Boolean).join(", ") + (shop.pincode ? ` - ${shop.pincode}` : ""),
      phone: shop.mobile,
      gstin: gstinOn(made, shop),
      fssai: shop.fssai,
      link: `${SITE_URL}/shop?id=${shop.id}`,
    };
  }
  return { name: settings?.shopName || "Kadai Veedhi", address: settings?.address || "", phone: settings?.phone || "", gstin: gstinOn(made, settings), fssai: settings?.fssai || "", link: SITE_URL };
}

/** The buyer's and Admin's copy of an order. (A shop's order from before step A1 shows no GST there, as before.) */
export const orderHeader = (order, settings) =>
  order.shopId ? { name: order.shopName, link: `${SITE_URL}/shop?id=${order.shopId}`, ...(order.shopGstin ? { gstin: order.shopGstin } : {}) } : shopHeader(null, settings, order);

/** Online order (plain object: name, phone, address, items, total, deliveryFee, paymentMethod, createdAt) -> bill. */
export function orderBill(order, header) {
  // a shop's combo prints each product inside, with its part of the combo price and its own GST rate
  const items = linesOf(order.items).map((i) => ({ name: i.combo ? `${i.name} - ${i.combo}` : i.name, unit: i.unit, qty: Number(i.qty) || 1, price: parsePrice(i.price), ...(i.gstRate ? { gstRate: i.gstRate, hsn: i.hsn || "" } : {}) }));
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const deliveryFee = Number(order.deliveryFee) || 0;
  return {
    title: "Order",
    number: `#${String(order.id || "").slice(-6).toUpperCase()}`,
    date: order.createdAt,
    shop: header,
    customer: { name: order.name, phone: order.phone, address: order.address },
    items,
    subtotal,
    discount: Math.max(0, Math.round(subtotal + deliveryFee - (Number(order.total) || 0))),
    deliveryFee,
    total: Number(order.total) || subtotal + deliveryFee,
    payment: order.paymentMethod || order.payment || "",
    cancelled: order.status === "Cancelled",
    note: order.selectedSlot ? `Delivery slot: ${order.selectedSlot}` : "",
  };
}
