// Coupons (PLAN.md "Offers and coupons"): coupons/<CODE> = { type: "amount" | "percent", value, maxDiscount,
//   minOrder, firstOrderOnly, validTill ("YYYY-MM-DD" or ""), active, note }.
// Each shop has its own: shops/<id>/coupons/<CODE>, the same fields + show (on the shop's page for buyers).
// They work only on orders from that shop's own page, and the shop pays the discount.
// Anyone can look up one code; only the owner / that shop's admin creates and lists them (firestore.rules,
// which also checks a shop coupon's discount, minimum and last day on every order).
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
    show: f.show?.booleanValue === true,
  };
};
const folder = (shopId) => (shopId ? `shops/${shopId}/coupons` : "coupons");
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => vars?.[k] ?? m);
/** An error the page can show in Tamil too: t(e.text, e.vars). */
const no = (text, vars) => Object.assign(new Error(fill(text, vars)), { text, vars });

/** ₹ discount a coupon gives on a cart total. */
export const couponDiscount = (c, cartTotal) => {
  const d = c.type === "percent" ? Math.round((cartTotal * c.value) / 100) : Math.round(c.value);
  return Math.max(0, Math.min(cartTotal, c.maxDiscount > 0 ? Math.min(d, c.maxDiscount) : d));
};

const today = () => new Date().toISOString().slice(0, 10);

const is = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: typeof value === "boolean" ? { booleanValue: value } : { stringValue: value } } });
const both = (...filters) => ({ compositeFilter: { op: "AND", filters } });

/** Buyers: the coupons a shop shows on its page (on, and not over). */
export async function fetchShopOffers(shopId) {
  const res = await fetch(`${BASE_URL}/shops/${encodeURIComponent(shopId)}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "coupons" }], where: both(is("show", true), is("active", true)), limit: 20 } }),
  });
  if (!res.ok) return [];
  return (await res.json()).filter((r) => r.document).map((r) => parse(r.document)).filter((c) => !c.validTill || c.validTill >= today()).sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Checks a code for this customer and cart (shopId = that shop's own coupon; empty = Kadai Veedhi's). Returns { coupon, discount } or throws a reason
 * ("Coupon not found", "Minimum order ₹199" ...).
 */
export async function checkCoupon(code, cartTotal, shopId = "") {
  const c0 = cleanCode(code);
  if (!c0) throw no("Type a coupon code.");
  const res = await fetch(`${BASE_URL}/${folder(shopId)}/${c0}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw no("This coupon code is not valid.");
  const c = parse(await res.json());
  if (!c.active) throw no("This coupon is not active now.");
  if (c.validTill && c.validTill < today()) throw no("This coupon has expired.");
  if (c.minOrder && cartTotal < c.minOrder) throw no("Add items worth ₹{more} more to use this coupon (minimum ₹{min}).", { more: c.minOrder - cartTotal, min: c.minOrder });
  if (c.firstOrderOnly) {
    const uid = await myUid();
    const q = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "orders" }], where: shopId ? both(is("userId", uid), is("shopId", shopId)) : is("userId", uid), limit: shopId ? 50 : 1 } }),
    });
    const rows = q.ok ? await q.json() : [];
    // (a shop: a cancelled order does not count)
    if (rows.some((r) => r.document && !(shopId && r.document.fields?.status?.stringValue === "Cancelled"))) throw no(shopId ? "This coupon is only for your first order from this shop." : "This coupon is only for your first order.");
  }
  return { coupon: c, discount: couponDiscount(c, cartTotal) };
}

// ---------- owner (shopId empty) / shop admin ----------

export async function fetchCoupons(shopId = "") {
  const res = await authFetch(`${BASE_URL}/${folder(shopId)}?pageSize=200&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw new Error(`Could not load coupons (${res.status})`);
  return ((await res.json()).documents || []).map(parse).sort((a, b) => a.code.localeCompare(b.code));
}

export async function saveCoupon(c, shopId = "") {
  const code = cleanCode(c.code);
  if (code.length < 3) throw no("The code needs at least 3 letters / numbers.");
  if (!(Number(c.value) > 0)) throw no("Type the discount.");
  if (c.type === "percent" && Number(c.value) > 100) throw no("The discount cannot be more than 100%.");
  const fields = {
    type: { stringValue: c.type === "percent" ? "percent" : "amount" },
    value: { integerValue: String(Math.round(Number(c.value))) },
    maxDiscount: { integerValue: String(Math.round(Number(c.maxDiscount) || 0)) },
    minOrder: { integerValue: String(Math.round(Number(c.minOrder) || 0)) },
    firstOrderOnly: { booleanValue: !!c.firstOrderOnly },
    validTill: { stringValue: String(c.validTill || "").slice(0, 10) },
    active: { booleanValue: c.active !== false },
    note: { stringValue: String(c.note || "").slice(0, 100) },
    ...(shopId ? { show: { booleanValue: c.show !== false } } : {}),
  };
  const res = await authFetch(`${BASE_URL}/${folder(shopId)}/${code}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`Could not save (${res.status})`);
  return parse(await res.json());
}

/** Remove: the coupon moves to the 🗑 Bin (only the owner restores or deletes it for good). */
export async function deleteCoupon(code, shopId = "") {
  await moveToBin({ kind: "Coupon", label: cleanCode(code), paths: [`${folder(shopId)}/${cleanCode(code)}`] });
}

/** Short text for a coupon, e.g. "₹50 off · first order only · min ₹199". t = the page's language. */
export const couponText = (c, t = fill) =>
  [
    c.type === "percent" ? (c.maxDiscount ? t("{n}% off (up to ₹{max})", { n: c.value, max: c.maxDiscount }) : t("{n}% off", { n: c.value })) : t("₹{n} off", { n: c.value }),
    c.firstOrderOnly ? t("first order only") : "",
    c.minOrder ? t("min ₹{n}", { n: c.minOrder }) : "",
    c.validTill ? t("till {day}", { day: c.validTill.split("-").reverse().join("-") }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
