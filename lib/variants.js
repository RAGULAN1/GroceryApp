// Pack sizes (weights) a customer can pick for one product, e.g. 250g / 500g / 1kg.
//
// - Loose items (no brand) in weighed categories get suggested sizes automatically.
//   The price is worked out from the product's own price (same rate per kg / litre).
// - The admin can set their own sizes and prices in Admin → Prices ("Pack sizes").
//   Those are saved on the product as `variants` (a JSON list of { label, price, mrp }).
// - Branded packets (fixed packs) get no sizes unless the admin adds them.
import { brandOf } from "./brands";
import { parsePrice } from "./price";

// Sizes to offer per category, in grams (or ml for Oils).
const SIZE_SETS = {
  Grains: [500, 1000, 2000, 5000],
  "Sugar, Salt & Jaggery": [250, 500, 1000, 2000],
  Millets: [250, 500, 1000, 2000],
  "Dal & Pulses": [250, 500, 1000, 2000],
  "Nuts & Dry Fruits": [100, 250, 500, 1000],
  "Masala & Spices": [50, 100, 200, 500],
  "Pooja Items": [50, 100, 250],
  Oils: [500, 1000, 2000, 5000],
};

/** "per kg" / "per 1kg" / "per 500g" / "per litre" / "per 1L" / "per 500ml" -> { amount, kind } or null. */
export function parseUnit(unit) {
  const u = String(unit || "").toLowerCase().replace(/^per\s+/, "").replace(/\s+/g, "");
  if (u === "kg") return { amount: 1000, kind: "g" };
  if (u === "litre" || u === "liter" || u === "l") return { amount: 1000, kind: "ml" };
  const m = u.match(/^(\d+(?:\.\d+)?)(kg|g|l|ltr|litre|ml)$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (m[2] === "kg") return { amount: n * 1000, kind: "g" };
  if (m[2] === "g") return { amount: n, kind: "g" };
  if (m[2] === "ml") return { amount: n, kind: "ml" };
  return { amount: n * 1000, kind: "ml" };
}

/** 250 g -> "250g", 1000 g -> "1kg", 500 ml -> "500ml", 2000 ml -> "2L". */
export function sizeLabel(amount, kind) {
  if (amount >= 1000) return `${+(amount / 1000).toFixed(2)}${kind === "ml" ? "L" : "kg"}`;
  return `${amount}${kind}`;
}

const cleanLabel = (s) => String(s || "").trim().replace(/^per\s+/i, "");

/** Admin-saved sizes (JSON string or list) -> clean list, or null if none. */
export function parseVariants(raw) {
  try {
    const list = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(list)) return null;
    const out = list
      .map((v) => ({ label: cleanLabel(v.label), price: String(parsePrice(v.price) || ""), mrp: parsePrice(v.mrp) ? String(parsePrice(v.mrp)) : "" }))
      .filter((v) => v.label && parsePrice(v.price) > 0);
    return out;
  } catch {
    return null;
  }
}

/** Suggested sizes for a product (used when the admin has not set any). */
export function suggestedVariants(product) {
  const set = SIZE_SETS[product?.category];
  const base = parseUnit(product?.unit);
  const price = parsePrice(product?.price);
  if (!set || !base || !(price > 0)) return [];
  const mrp = parsePrice(product?.mrp);
  const sizes = [...new Set([...set, base.amount])].sort((a, b) => a - b);
  return sizes.map((amount) => {
    const ratio = amount / base.amount;
    const isBase = amount === base.amount;
    return {
      label: sizeLabel(amount, base.kind),
      price: String(isBase ? price : Math.max(1, Math.round(price * ratio))),
      mrp: mrp > price ? String(isBase ? mrp : Math.round(mrp * ratio)) : "",
      base: isBase,
    };
  });
}

/**
 * Sizes to show for a product: the admin's list if saved, otherwise suggestions for
 * loose items. Fewer than 2 sizes means "no choice" -> returns [].
 */
export function variantsFor(product) {
  if (!product) return [];
  let list;
  if (product.variants != null) {
    list = parseVariants(product.variants) || [];
  } else {
    list = brandOf(product) ? [] : suggestedVariants(product);
  }
  if (list.length < 2) return [];
  const baseLabel = cleanLabel(product.unit).toLowerCase();
  const sameAsBase = (v) => v.base || (cleanLabel(v.label).toLowerCase() === baseLabel && parsePrice(v.price) === parsePrice(product.price));
  return list.map((v) => ({ ...v, base: sameAsBase(v) }));
}

/** The size picked first: the product's own pack size if it is in the list, else the first. */
export function defaultVariant(variants) {
  return variants.find((v) => v.base) || variants[0] || null;
}

/**
 * The product as it should go into the cart for the chosen size.
 * The product's own size keeps the plain product id (so old carts still match);
 * other sizes get "<id>__<size>".
 */
export function withVariant(product, variant) {
  if (!variant || variant.base) return product;
  return {
    ...product,
    id: `${product.id}__${variant.label}`,
    productId: product.id,
    variant: variant.label,
    name: `${product.name} (${variant.label})`,
    nameTa: product.nameTa ? `${product.nameTa} (${variant.label})` : "",
    price: variant.price,
    mrp: variant.mrp || "",
    unit: `per ${variant.label}`,
  };
}

/** Product id behind a cart item (cart items for a size use "<id>__<size>"). */
export const baseProductId = (item) => item?.productId || String(item?.id || "").split("__")[0];

/**
 * Loose (weighed) item: priced per kg / g / litre, no brand, in a weighed category.
 * Returns { amount, kind, price, mrp } for its own pack (e.g. 1000 g at ₹58), or null.
 */
export function looseBase(product) {
  if (!product || brandOf(product) || !SIZE_SETS[product.category]) return null;
  const base = parseUnit(product.unit);
  const price = parsePrice(product.price);
  if (!base || !(price > 0)) return null;
  return { ...base, price, mrp: parsePrice(product.mrp) };
}

/** Any weight the customer types (grams or ml) -> a size like { label: "750g", price: "44" }, or null. */
export function customVariant(product, amount) {
  const b = looseBase(product);
  const n = Math.round(Number(amount) || 0);
  if (!b || n < 50 || n > 25000) return null;
  const ratio = n / b.amount;
  return {
    label: sizeLabel(n, b.kind),
    price: String(Math.max(1, Math.round(b.price * ratio))),
    mrp: b.mrp > b.price ? String(Math.round(b.mrp * ratio)) : "",
    base: n === b.amount,
    custom: true,
  };
}
