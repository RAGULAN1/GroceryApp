// Coupons (PLAN.md "Offers and coupons"): coupons/<CODE> = { type: "amount" | "percent", value, maxDiscount,
//   minOrder, firstOrderOnly, validTill ("YYYY-MM-DD" or ""), active, note }.
// Anyone can look up one code; only the owner creates / lists them (firestore.rules).
import { moveToBin } from "./bin";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";

export const cleanCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? f?.[k]?.booleanValue ?? "";
const parse = (d) => {
  const f = d.fields || {};
  return {
    code: d.name.split("/").pop(),
    type: v(f, "type") === "percent" ? "percent" : "amount",
    value: Number(v(f, "value")) || 0,
    maxDiscount: Number(v(f, "maxDiscount")) || 0,
    minOrder: Number(v(f, "minOrder")) || 0,
    firstOrderOnly: f.firstOrderOnly?.booleanValue === true,
    validTill: v(f, "validTill"),
    active: f.active?.booleanValue !== false,
    note: v(f, "note"),
  };
};

/** ₹ discount a coupon gives on a cart total. */
export const couponDiscount = (c, cartTotal) => {
  const d = c.type === "percent" ? Math.round((cartTotal * c.value) / 100) : Math.round(c.value);
  return Math.max(0, Math.min(cartTotal, c.maxDiscount > 0 ? Math.min(d, c.maxDiscount) : d));
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Checks a code for this customer and cart. Returns { coupon, discount } or throws a reason
 * ("Coupon not found", "Minimum order ₹199" ...).
 */
export async function checkCoupon(code, cartTotal) {
  const c0 = cleanCode(code);
  if (!c0) throw new Error("Type a coupon code.");
  const res = await fetch(`${BASE_URL}/coupons/${c0}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw new Error("This coupon code is not valid.");
  const c = parse(await res.json());
  if (!c.active) throw new Error("This coupon is not active now.");
  if (c.validTill && c.validTill < today()) throw new Error("This coupon has expired.");
  if (c.minOrder && cartTotal < c.minOrder) throw new Error(`Add items worth ₹${c.minOrder - cartTotal} more to use this coupon (minimum ₹${c.minOrder}).`);
  if (c.firstOrderOnly) {
    const uid = await myUid();
    const q = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "orders" }], where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 1 } }),
    });
    const rows = q.ok ? await q.json() : [];
    if (rows.some((r) => r.document)) throw new Error("This coupon is only for your first order.");
  }
  return { coupon: c, discount: couponDiscount(c, cartTotal) };
}

// ---------- owner ----------

export async function fetchCoupons() {
  const res = await authFetch(`${BASE_URL}/coupons?pageSize=200&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw new Error(`Could not load coupons (${res.status})`);
  return ((await res.json()).documents || []).map(parse).sort((a, b) => a.code.localeCompare(b.code));
}

export async function saveCoupon(c) {
  const code = cleanCode(c.code);
  if (code.length < 3) throw new Error("The code needs at least 3 letters / numbers.");
  if (!(Number(c.value) > 0)) throw new Error("Type the discount.");
  const fields = {
    type: { stringValue: c.type === "percent" ? "percent" : "amount" },
    value: { integerValue: String(Math.round(Number(c.value))) },
    maxDiscount: { integerValue: String(Math.round(Number(c.maxDiscount) || 0)) },
    minOrder: { integerValue: String(Math.round(Number(c.minOrder) || 0)) },
    firstOrderOnly: { booleanValue: !!c.firstOrderOnly },
    validTill: { stringValue: String(c.validTill || "").slice(0, 10) },
    active: { booleanValue: c.active !== false },
    note: { stringValue: String(c.note || "").slice(0, 100) },
  };
  const res = await authFetch(`${BASE_URL}/coupons/${code}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`Could not save (${res.status})`);
  return parse(await res.json());
}

/** Remove: the coupon moves to the 🗑 Bin (only the owner restores or deletes it for good). */
export async function deleteCoupon(code) {
  await moveToBin({ kind: "Coupon", label: cleanCode(code), paths: [`coupons/${cleanCode(code)}`] });
}

/** Short text for a coupon, e.g. "₹50 off · first order only · min ₹199". */
export const couponText = (c) =>
  [c.type === "percent" ? `${c.value}% off${c.maxDiscount ? ` (up to ₹${c.maxDiscount})` : ""}` : `₹${c.value} off`, c.firstOrderOnly ? "first order only" : "", c.minOrder ? `min ₹${c.minOrder}` : "", c.validTill ? `till ${c.validTill.split("-").reverse().join("-")}` : ""]
    .filter(Boolean)
    .join(" · ");
