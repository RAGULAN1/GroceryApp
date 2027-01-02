// Pack fee GST invoices: Kadai Veedhi's bill to a shop for its monthly / yearly pack (Admin -> Users -> Shops).
// Owner only (firestore.rules). Invoices are never changed or deleted (GST rule: numbers must run in order).
//   feeInvoices/count-<fy>        { fy, n }                       - last number used in the financial year
//   feeInvoices/KV-<fy>-<nnn>     { no, fy, date, shopId, shopName, shopGstin, shopAddress, item, sac,
//                                   from, to, taxable, rate, cgst, sgst, igst, total, placeOfSupply, by, createdAt }
// Prices are before GST (price sheet): GST 18% is added. Same state as Kadai Veedhi -> CGST 9% + SGST 9%, else IGST 18%.
import { gstinNow } from "./gstMode";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
export const FEE_GST_RATE = 18;
export const KV_STATE = "33"; // Tamil Nadu (Kadai Veedhi's GSTIN starts with 33)
const STATES = { "33": "Tamil Nadu", "32": "Kerala", "29": "Karnataka", "28": "Andhra Pradesh", "37": "Andhra Pradesh", "36": "Telangana", "34": "Puducherry", "27": "Maharashtra", "07": "Delhi" };
export const stateName = (code) => STATES[code] || `State ${code}`;

const money = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pad = (x) => String(x).padStart(2, "0");
export const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Financial year of a day: April to March, e.g. 2026-12-31 -> "2026-27". */
export function fyOf(day) {
  const [y, m] = String(day).split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${pad((start + 1) % 100)}`;
}

/** Last day of a period of `months` months starting on `from` ("YYYY-MM-DD"). */
export function periodEnd(from, months) {
  const [y, m, day] = String(from).split("-").map(Number);
  const last = new Date(y, m - 1 + Number(months || 1) + 1, 0).getDate(); // days in the end month
  const d = new Date(y, m - 1 + Number(months || 1), Math.min(day, last)); // Jan 31 + 1 month -> Feb 28, not Mar 3
  d.setDate(d.getDate() - 1);
  return ymdOf(d);
}

/** The GST state code of a GSTIN ("33..." -> "33"); no GSTIN -> the shop is in Kadai Veedhi's state. */
export const stateOfGstin = (gstin) => (/^\d{2}/.test(String(gstin || "").trim()) ? String(gstin).trim().slice(0, 2) : KV_STATE);

/** Tax split of a taxable amount for a shop: { taxable, rate, cgst, sgst, igst, total, intra, placeOfSupply }. */
export function feeTax(taxable, shopGstin, kvGstin = "") {
  const t = money(taxable);
  const kvState = stateOfGstin(kvGstin);
  const shopState = stateOfGstin(shopGstin);
  const intra = kvState === shopState;
  const gst = money((t * FEE_GST_RATE) / 100);
  const half = money(gst / 2);
  return {
    taxable: t,
    rate: FEE_GST_RATE,
    cgst: intra ? half : 0,
    sgst: intra ? money(gst - half) : 0,
    igst: intra ? 0 : gst,
    total: money(t + gst),
    intra,
    placeOfSupply: `${shopState} - ${stateName(shopState)}`,
  };
}

const NUMS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const upto99 = (n) => (n < 20 ? NUMS[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${NUMS[n % 10]}` : ""}`);
const upto999 = (n) => [n >= 100 ? `${NUMS[Math.floor(n / 100)]} Hundred` : "", upto99(n % 100)].filter(Boolean).join(" ");
/** Rupees in words, Indian style: 1178.82 -> "Rupees One Thousand One Hundred Seventy Eight and Paise Eighty Two Only". */
export function rupeesInWords(amount) {
  const a = money(amount);
  let r = Math.floor(a);
  const p = Math.round((a - r) * 100);
  const parts = [];
  for (const [size, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]]) {
    if (r >= size) {
      parts.push(`${upto999(Math.floor(r / size))} ${name}`);
      r %= size;
    }
  }
  if (r) parts.push(upto999(r));
  const words = parts.join(" ") || "Zero";
  return `Rupees ${words}${p ? ` and Paise ${upto99(p)}` : ""} Only`;
}

const s = (v) => ({ stringValue: String(v ?? "") });
const n = (v) => ({ doubleValue: money(v) });
const val = (x) => (x ? (x.stringValue ?? x.doubleValue ?? (x.integerValue !== undefined ? Number(x.integerValue) : undefined) ?? "") : "");
const plain = (doc) => {
  const out = { id: String(doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = val(v);
  return out;
};
const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);

/** Saved invoices of one shop, newest first. */
export async function loadFeeInvoices(shopId) {
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "feeInvoices" }],
        where: { fieldFilter: { field: { fieldPath: "shopId" }, op: "EQUAL", value: s(shopId) } },
        limit: 200,
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load invoices");
  return (await res.json())
    .filter((r) => r.document)
    .map((r) => plain(r.document))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * Save a new invoice with the next number of its financial year.
 * inv: { date, shop, item, sac, from, to, taxable, kvGstin }. Returns the saved invoice.
 * Two saves at once can't take the same number: the counter is written only if it is unchanged.
 */
export async function saveFeeInvoice(inv) {
  const fy = fyOf(inv.date);
  const countName = `${DOC_ROOT}/feeInvoices/count-${fy}`;
  const cr = await authFetch(`${BASE_URL}/feeInvoices/count-${fy}?key=${FIREBASE_API_KEY}`);
  let last = 0;
  let precondition = { exists: false };
  if (cr.ok) {
    const doc = await cr.json();
    last = Number(val(doc.fields?.n)) || 0;
    precondition = { updateTime: doc.updateTime };
  } else if (cr.status !== 404) throw await errorOf(cr, "Could not read the invoice number");
  const num = last + 1;
  const no = `KV/${fy}/${String(num).padStart(3, "0")}`;
  const id = `KV-${fy}-${String(num).padStart(3, "0")}`;
  const shop = inv.shop || {};
  const tax = feeTax(inv.taxable, gstinNow(shop), inv.kvGstin);
  const doc = {
    no,
    fy,
    date: inv.date,
    shopId: shop.id,
    shopName: shop.shopName || "",
    shopGstin: gstinNow(shop).trim().toUpperCase(),
    shopAddress: [shop.address, shop.area, shop.district, shop.pincode].filter(Boolean).join(", "),
    item: inv.item || "",
    sac: inv.sac || "",
    from: inv.from || "",
    to: inv.to || "",
    placeOfSupply: tax.placeOfSupply,
    by: "owner",
    createdAt: new Date().toISOString(),
  };
  const fields = {};
  for (const [k, v] of Object.entries(doc)) fields[k] = s(v);
  for (const k of ["taxable", "rate", "cgst", "sgst", "igst", "total"]) fields[k] = n(tax[k]);
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        { update: { name: countName, fields: { fy: s(fy), n: { integerValue: String(num) } } }, currentDocument: precondition },
        { update: { name: `${DOC_ROOT}/feeInvoices/${id}`, fields }, currentDocument: { exists: false } },
      ],
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save the invoice (try again)");
  return { id, ...doc, ...tax };
}

const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const rs = (v) => `₹${money(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nice = (day) => (day ? new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Printable A4 tax invoice. kv = store settings (shopName, address, gstin, phone, email). */
export function feeInvoiceHtml(inv, kv = {}) {
  const intra = !Number(inv.igst);
  const taxRows = intra
    ? `<tr><td>CGST @ ${inv.rate / 2}%</td><td class="r">${rs(inv.cgst)}</td></tr><tr><td>SGST @ ${inv.rate / 2}%</td><td class="r">${rs(inv.sgst)}</td></tr>`
    : `<tr><td>IGST @ ${inv.rate}%</td><td class="r">${rs(inv.igst)}</td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tax invoice ${esc(inv.no)}</title><style>
@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#1A2E1A;font-size:13px}
h1{font-size:20px;margin:0}.top{display:flex;justify-content:space-between;border-bottom:2px solid #1A2E1A;padding-bottom:8px}
.box{display:flex;gap:16px;margin:12px 0}.box>div{flex:1;border:1px solid #ccc;border-radius:6px;padding:8px}
.lab{font-size:11px;color:#666;text-transform:uppercase}table{width:100%;border-collapse:collapse;margin-top:8px}
th,td{border:1px solid #ccc;padding:6px;text-align:left}.r{text-align:right}th{background:#F3EEE6}
.tot td{font-weight:bold;font-size:15px}.small{font-size:11px;color:#555;margin-top:14px}
</style></head><body>
<div class="top"><div><h1>${esc(kv.shopName || "Kadai Veedhi")}</h1><div>${esc(kv.address || "")}</div>
<div>GSTIN: <b>${esc(kv.gstin || "")}</b></div>${kv.phone ? `<div>📞 ${esc(kv.phone)}</div>` : ""}${kv.email ? `<div>${esc(kv.email)}</div>` : ""}</div>
<div style="text-align:right"><h1>TAX INVOICE</h1><div>No: <b>${esc(inv.no)}</b></div><div>Date: ${esc(nice(inv.date))}</div></div></div>
<div class="box"><div><div class="lab">Bill to</div><b>${esc(inv.shopName)}</b><div>${esc(inv.shopAddress)}</div>
<div>GSTIN: ${inv.shopGstin ? `<b>${esc(inv.shopGstin)}</b>` : "Unregistered"}</div></div>
<div><div class="lab">Place of supply</div><b>${esc(inv.placeOfSupply)}</b>${inv.from ? `<div class="lab" style="margin-top:6px">Period</div>${esc(nice(inv.from))} to ${esc(nice(inv.to))}` : ""}</div></div>
<table><tr><th style="width:6%">#</th><th>Description</th><th style="width:14%">SAC</th><th class="r" style="width:20%">Amount</th></tr>
<tr><td>1</td><td>${esc(inv.item)}</td><td>${esc(inv.sac)}</td><td class="r">${rs(inv.taxable)}</td></tr></table>
<table style="width:50%;margin-left:50%"><tr><td>Taxable value</td><td class="r">${rs(inv.taxable)}</td></tr>${taxRows}
<tr class="tot"><td>Total</td><td class="r">${rs(inv.total)}</td></tr></table>
<p><b>${esc(rupeesInWords(inv.total))}</b></p>
<p class="small">This is a computer-made invoice. Whether tax is payable on reverse charge: No.</p>
<script>window.onload=function(){print()}</script></body></html>`;
}
