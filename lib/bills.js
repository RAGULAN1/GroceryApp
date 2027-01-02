// Shop billing: counter bills (walk-in customers) saved in shops/<shopId>/bills/<billId>,
// numbered by an atomic counter in shops/<shopId>/meta/counter (no two bills get the same number,
// even from two phones). Only the shop itself can read or write them (firestore.rules).
// Online orders use the same bill layout (lib/billPrint.js) with the order number.
import { parsePrice } from "./price";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";
import { billInBook, creditWrites } from "./shopBooks";
import { parseUnit, sizeLabel } from "./variants";

export const PAYMENT_MODES = [
  ["cash", "💵 Cash"],
  ["upi", "📱 UPI"],
  ["card", "💳 Card"],
  ["credit", "📒 Credit"], // pay later - goes in the shop's Credit book (lib/shopBooks.js)
];
export const paymentLabel = (k) => PAYMENT_MODES.find(([m]) => m === k)?.[1]?.replace(/^\S+\s/, "") || k || "";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;

const errorOf = async (res, fallback) => {
  const j = await res.json().catch(() => ({}));
  return new Error(j?.error?.message || `${fallback} (${res.status})`);
};

/** Next bill number for the shop (1, 2, 3 ...), safe with several phones billing at once. */
export async function nextBillNo(shopId) {
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          transform: {
            document: `${DOC_ROOT}/shops/${shopId}/meta/counter`,
            fieldTransforms: [{ fieldPath: "billNo", increment: { integerValue: "1" } }],
          },
        },
      ],
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not get a bill number");
  const j = await res.json();
  return Number(j.writeResults?.[0]?.transformResults?.[0]?.integerValue) || Date.now() % 100000;
}

export const billLabel = (no, offlineNo) => (no ? `B-${String(no).padStart(5, "0")}` : `OFF-${offlineNo || "?"}`);

/** Totals for a list of lines [{ price, qty }] and a discount in ₹. */
export function billTotals(lines, discount = 0) {
  const subtotal = lines.reduce((s, l) => s + parsePrice(l.price) * (Number(l.qty) || 0), 0);
  const d = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  return { subtotal: Math.round(subtotal * 100) / 100, discount: d, total: Math.round((subtotal - d) * 100) / 100 };
}

const s = (v) => ({ stringValue: String(v ?? "") });
const n = (v) => ({ doubleValue: Number(v) || 0 });

/** Loose item sold by weight: "750g" / "1.5L" for the bill (qty 0.75 of "per kg"). */
const weightLabel = (l) => {
  const b = parseUnit(l.unit);
  const q = Number(l.qty) || 0;
  return b && q > 0 && !Number.isInteger(q) ? sizeLabel(Math.round(q * b.amount), b.kind) : "";
};

const lineItems = (lines) =>
  lines.map((l) => ({
    name: l.name,
    unit: l.unit || "",
    qty: Number(l.qty) || 1,
    ...(weightLabel(l) ? { weight: weightLabel(l) } : {}),
    price: parsePrice(l.price),
    ...(l.gstRate ? { gstRate: String(l.gstRate), hsn: l.hsn || "" } : {}),
    ...(l.listingId ? { listingId: l.listingId } : {}),
    ...(l.tracked ? { tracked: true } : {}),
  }));

const isNetworkError = (e) => (typeof navigator !== "undefined" && navigator.onLine === false) || e instanceof TypeError;

/**
 * Saves a counter bill. Returns it with its number.
 * No internet? The bill is kept on this phone (bill.offline = true, number OFF-1, OFF-2 ...) and
 * uploaded later by syncOfflineBills() - billing keeps working while the app is open.
 * A credit bill (payload.credit = { admin, by }) is saved together with its credit-book entry, and never kept offline.
 */
export async function saveBill(shopId, payload) {
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) throw new TypeError("offline");
    return await uploadBill(shopId, payload);
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    if (payload.credit) throw Object.assign(new Error("No internet"), { text: "No internet. Check today's bills below before you make this credit bill again." });
    return queueOffline(shopId, payload);
  }
}

async function uploadBill(shopId, { lines, discount, payment, cashGiven, customerName, customerPhone, customerGstin, createdAt: when, pointsUsed = 0, pointsEarned = 0, gstMode, shopGstin, credit }) {
  const t = billTotals(lines, discount);
  const inBook = (billId) => creditWrites(shopId, { id: `b_${billId}`, phone: customerPhone, name: customerName, type: "credit", amount: t.total, billId, admin: credit.admin }, credit.by);
  if (credit) await inBook("check"); // no open book / over the limit: say so before a bill number is used
  const no = await nextBillNo(shopId);
  const createdAt = when || new Date().toISOString();
  const items = lineItems(lines);
  const bill = {
      fields: {
        billNo: { integerValue: String(no) },
        createdAt: s(createdAt),
        items: s(JSON.stringify(items)),
        subtotal: n(t.subtotal),
        discount: n(t.discount),
        total: n(t.total),
        payment: s(payment),
        cashGiven: n(cashGiven),
        customerName: s(String(customerName || "").trim()),
        customerPhone: s(String(customerPhone || "").replace(/\D/g, "").slice(-10)),
        customerGstin: s(String(customerGstin || "").toUpperCase().trim()),
        status: s("paid"),
        // the shop's GST details when the bill was made (lib/gstMode.js)
        ...(gstMode ? { gstMode: s(gstMode), shopGstin: s(shopGstin) } : {}),
        source: s("counter"),
        // counter loyalty points (lib/counterLoyalty.js) - kept so a cancelled bill can give them back
        ...(pointsUsed > 0 ? { pointsUsed: { integerValue: String(Math.round(pointsUsed)) } } : {}),
        ...(pointsEarned > 0 ? { pointsEarned: { integerValue: String(Math.round(pointsEarned)) } } : {}),
      },
  };
  const send = (path, body) => authFetch(`${BASE_URL}${path}key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const res = credit
    ? await send(":commit?", { writes: [{ update: { name: `${DOC_ROOT}/shops/${shopId}/bills/${billLabel(no)}`, ...bill }, currentDocument: { exists: false } }, ...(await inBook(billLabel(no)))] })
    : await send(`/shops/${shopId}/bills?documentId=${billLabel(no)}&`, bill);
  if (!res.ok) throw await errorOf(res, "Could not save the bill");
  await reduceStock(shopId, items).catch(() => {}); // stock counts go down (if the shop counts stock)
  return { id: billLabel(no), billNo: no, createdAt, items, ...t, payment, cashGiven: Number(cashGiven) || 0, customerName, customerPhone, customerGstin, status: "paid", pointsUsed: Math.round(pointsUsed) || 0, pointsEarned: Math.round(pointsEarned) || 0, gstMode, shopGstin };
}

// ---------- stock counts ----------

/** Counts stock down for sold items [{ listingId, qty, tracked }]. Returns { listingId: newCount }. */
export async function reduceStock(shopId, items) {
  const sold = {};
  items.filter((i) => i.listingId && i.tracked).forEach((i) => (sold[i.listingId] = (sold[i.listingId] || 0) + (Number(i.qty) || 0)));
  const ids = Object.keys(sold);
  if (!ids.length) return {};
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: ids.map((id) => ({
        transform: {
          document: `${DOC_ROOT}/shops/${shopId}/products/${id}`,
          // loose items sold by weight take off part of a kg / litre
          fieldTransforms: [{ fieldPath: "stockQty", increment: Number.isInteger(sold[id]) ? { integerValue: String(-sold[id]) } : { doubleValue: -Math.round(sold[id] * 1000) / 1000 } }],
        },
      })),
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not update stock");
  const j = await res.json();
  return Object.fromEntries(ids.map((id, i) => { const v = j.writeResults?.[i]?.transformResults?.[0]; return [id, Number(v?.integerValue ?? v?.doubleValue)]; }));
}

/** New stock arrived: adds qty to a product's stock count (starts counting if it was not counted). Returns the new count. */
export async function addStock(shopId, listingId, qty) {
  const n = Math.round(Number(qty) * 1000) / 1000;
  if (!(n > 0)) throw new Error("Type how many came in");
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [{ transform: { document: `${DOC_ROOT}/shops/${shopId}/products/${listingId}`, fieldTransforms: [{ fieldPath: "stockQty", increment: Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n } }] } }],
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not add stock");
  const v = (await res.json()).writeResults?.[0]?.transformResults?.[0];
  return Number(v?.integerValue ?? v?.doubleValue);
}

// ---------- billing without internet ----------

const queueKey = (shopId) => `kv_offline_bills_${shopId}`;
const readQueue = (shopId) => {
  try {
    return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(queueKey(shopId))) || "[]");
  } catch {
    return [];
  }
};
const writeQueue = (shopId, q) => typeof localStorage !== "undefined" && localStorage.setItem(queueKey(shopId), JSON.stringify(q));

/** A waiting offline bill as a normal bill object (number OFF-1, OFF-2 ...). */
function previewOf(e) {
  const p = e.payload;
  return {
    id: `OFF-${e.offlineNo}`,
    offline: true,
    offlineNo: e.offlineNo,
    billNo: null,
    createdAt: e.createdAt,
    items: lineItems(p.lines),
    ...billTotals(p.lines, p.discount),
    payment: p.payment,
    cashGiven: Number(p.cashGiven) || 0,
    customerName: p.customerName,
    customerPhone: p.customerPhone,
    customerGstin: p.customerGstin,
    status: "paid",
    gstMode: p.gstMode,
    shopGstin: p.shopGstin,
  };
}

function queueOffline(shopId, payload) {
  const q = readQueue(shopId);
  const offlineNo = q.reduce((m, x) => Math.max(m, x.offlineNo || 0), 0) + 1;
  const createdAt = new Date().toISOString();
  // loyalty points need the internet - an offline bill keeps no points
  const entry = { offlineNo, payload: { ...payload, pointsUsed: 0, pointsEarned: 0, createdAt }, createdAt };
  writeQueue(shopId, [...q, entry]);
  return previewOf(entry);
}

/** Bills made without internet that are not uploaded yet. */
export const offlineBills = (shopId) => readQueue(shopId).map(previewOf);

const syncing = new Set(); // shops whose offline bills are uploading right now (never twice at once)

/** Uploads waiting offline bills (when the internet is back). Returns how many were uploaded. */
export async function syncOfflineBills(shopId) {
  if (syncing.has(shopId)) return 0;
  syncing.add(shopId);
  try {
    return await uploadQueue(shopId);
  } finally {
    syncing.delete(shopId);
  }
}

async function uploadQueue(shopId) {
  let done = 0;
  for (const e of readQueue(shopId)) {
    try {
      await uploadBill(shopId, e.payload);
      writeQueue(shopId, readQueue(shopId).filter((x) => x.offlineNo !== e.offlineNo));
      done++;
    } catch {
      break; // still offline - try again later
    }
  }
  return done;
}

function fromDoc(d) {
  const f = d.fields || {};
  const v = (k) => f[k]?.stringValue ?? f[k]?.integerValue ?? f[k]?.doubleValue ?? "";
  let items = [];
  try {
    items = JSON.parse(v("items") || "[]");
  } catch {}
  return {
    id: d.name.split("/").pop(),
    billNo: Number(v("billNo")),
    createdAt: v("createdAt"),
    items,
    subtotal: Number(v("subtotal")) || 0,
    discount: Number(v("discount")) || 0,
    total: Number(v("total")) || 0,
    payment: v("payment"),
    cashGiven: Number(v("cashGiven")) || 0,
    customerName: v("customerName"),
    customerPhone: v("customerPhone"),
    customerGstin: v("customerGstin"),
    status: v("status") || "paid",
    gstMode: v("gstMode"),
    shopGstin: v("shopGstin"),
    pointsUsed: Number(v("pointsUsed")) || 0,
    pointsEarned: Number(v("pointsEarned")) || 0,
  };
}

/** Bills made on/after `fromIso` (and before `toIso`), newest first. */
export async function fetchBills(shopId, fromIso, toIso) {
  const filters = [{ fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: s(fromIso) } }];
  if (toIso) filters.push({ fieldFilter: { field: { fieldPath: "createdAt" }, op: "LESS_THAN", value: s(toIso) } });
  const res = await authFetch(`${BASE_URL}/shops/${shopId}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "bills" }],
        where: filters.length > 1 ? { compositeFilter: { op: "AND", filters } } : filters[0],
        orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
        limit: 1000,
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load bills");
  return (await res.json()).filter((r) => r.document).map((r) => fromDoc(r.document));
}

/** Cancels (voids) a bill - it stays in the list, crossed out, and is left out of the totals. */
export async function voidBill(shopId, bill, by = "") {
  const fields = { status: s("void"), voidedAt: s(new Date().toISOString()) };
  const writes = [{ update: { name: `${DOC_ROOT}/shops/${shopId}/bills/${bill.id}`, fields }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument: { exists: true } }];
  // a credit bill comes off the customer's balance in the same save (shop owner only)
  if (bill.payment === "credit" && (await billInBook(shopId, bill))) writes.push(...(await creditWrites(shopId, { id: `v_${bill.id}`, phone: bill.customerPhone, type: "void", amount: bill.total, billId: bill.id, note: "Bill cancelled" }, by)));
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
  if (!res.ok) throw await errorOf(res, "Could not cancel the bill");
}

/** Start of a day / period, as ISO text (local time). */
export function periodRange(key, now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === "yesterday") return [new Date(d0 - 86400000).toISOString(), d0.toISOString()];
  if (key === "week") return [new Date(d0 - 6 * 86400000).toISOString(), null];
  if (key === "month") return [new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), null];
  if (key === "lastmonth") return [new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(), new Date(now.getFullYear(), now.getMonth(), 1).toISOString()];
  if (key === "year") return [new Date(now.getFullYear(), 0, 1).toISOString(), null];
  return [d0.toISOString(), null]; // today
}
