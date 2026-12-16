// Shop billing: counter bills (walk-in customers) saved in shops/<shopId>/bills/<billId>,
// numbered by an atomic counter in shops/<shopId>/meta/counter (no two bills get the same number,
// even from two phones). Only the shop itself can read or write them (firestore.rules).
// Online orders use the same bill layout (lib/billPrint.js) with the order number.
import { parsePrice } from "./price";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

export const PAYMENT_MODES = [
  ["cash", "💵 Cash"],
  ["upi", "📱 UPI"],
  ["card", "💳 Card"],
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

export const billLabel = (no) => `B-${String(no).padStart(5, "0")}`;

/** Totals for a list of lines [{ price, qty }] and a discount in ₹. */
export function billTotals(lines, discount = 0) {
  const subtotal = lines.reduce((s, l) => s + parsePrice(l.price) * (Number(l.qty) || 0), 0);
  const d = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  return { subtotal: Math.round(subtotal * 100) / 100, discount: d, total: Math.round((subtotal - d) * 100) / 100 };
}

const s = (v) => ({ stringValue: String(v ?? "") });
const n = (v) => ({ doubleValue: Number(v) || 0 });

/** Saves a counter bill. Returns it with its number. */
export async function saveBill(shopId, { lines, discount, payment, cashGiven, customerName, customerPhone }) {
  const no = await nextBillNo(shopId);
  const t = billTotals(lines, discount);
  const createdAt = new Date().toISOString();
  const items = lines.map((l) => ({ name: l.name, unit: l.unit || "", qty: Number(l.qty) || 1, price: parsePrice(l.price) }));
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/bills?documentId=${billLabel(no)}&key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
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
        status: s("paid"),
        source: s("counter"),
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save the bill");
  return { id: billLabel(no), billNo: no, createdAt, items, ...t, payment, cashGiven: Number(cashGiven) || 0, customerName, customerPhone, status: "paid" };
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
    status: v("status") || "paid",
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
export async function voidBill(shopId, billId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/bills/${billId}?updateMask.fieldPaths=status&updateMask.fieldPaths=voidedAt&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { status: s("void"), voidedAt: s(new Date().toISOString()) } }),
  });
  if (!res.ok) throw await errorOf(res, "Could not cancel the bill");
}

/** Start of a day / period, as ISO text (local time). */
export function periodRange(key, now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === "yesterday") return [new Date(d0 - 86400000).toISOString(), d0.toISOString()];
  if (key === "week") return [new Date(d0 - 6 * 86400000).toISOString(), null];
  if (key === "month") return [new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), null];
  return [d0.toISOString(), null]; // today
}
