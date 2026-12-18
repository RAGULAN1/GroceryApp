// Short product codes for quick billing: 2 letters for the category + a number, e.g. Masala #MA01,
// Snacks #SN01, Soaps #SO01. Each shop has its own numbers (its first masala is #MA01). A code is saved
// with the shop's product ("code", without the #) so it never changes, even when products are added.
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

export const CODE_PREFIX = {
  Grains: "GR",
  Millets: "MI",
  "Dal & Pulses": "DA",
  "Nuts & Dry Fruits": "NU",
  Oils: "OI",
  "Masala & Spices": "MA",
  "Sugar, Salt & Jaggery": "SU",
  "Pickles & Ready Mixes": "PI",
  "Instant Foods": "IN",
  Snacks: "SN",
  Beverages: "BE",
  "Soaps & Body Wash": "SO",
  "Shampoo & Hair Care": "SH",
  "Washing & Cleaning": "WA",
  "Home Cleaning": "HC",
  "Pooja Items": "PO",
  "Dental Care": "DE",
};
const OTHER = "OT";

export const prefixOf = (category) => CODE_PREFIX[category] || OTHER;

/** "#ma1", "ma01", " MA01 " -> "MA01"; "" when it is not a code. */
export function cleanCode(text) {
  const m = String(text || "").trim().toUpperCase().match(/^#?\s*([A-Z]{2})\s*0*(\d{1,4})$/);
  return m ? `${m[1]}${m[2].padStart(2, "0")}` : "";
}

/** "MA01" -> "#MA01" (shown on screen and on labels). */
export const showCode = (code) => (code ? `#${code}` : "");

/** Next free code for a category in this shop's list. */
export function nextCode(listings, category) {
  const pre = prefixOf(category);
  let max = 0;
  for (const l of listings || []) {
    const m = String(l.code || "").match(/^([A-Z]{2})(\d+)$/);
    if (m && m[1] === pre) max = Math.max(max, Number(m[2]));
  }
  return `${pre}${String(max + 1).padStart(2, "0")}`;
}

/**
 * Gives a code to every listing that has none (oldest first, so numbers follow the order they were
 * added) and saves only the "code" field. Returns the list with codes filled in.
 */
export async function ensureCodes(shopId, listings) {
  const list = (listings || []).map((l) => ({ ...l }));
  const missing = list
    .filter((l) => !l.code)
    .sort((a, b) => String(a.createdAt || a.updatedAt || "").localeCompare(String(b.createdAt || b.updatedAt || "")) || String(a.id).localeCompare(String(b.id)));
  for (const l of missing) {
    l.code = nextCode(list, l.category);
    await authFetch(`${BASE_URL}/shops/${shopId}/products/${encodeURIComponent(l.id)}?updateMask.fieldPaths=code&key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { code: { stringValue: l.code } } }),
    }).catch(() => {});
  }
  return list;
}

/** Finds a product by its code ("#MA01" / "ma1") or barcode. */
export function findByCode(listings, text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const code = cleanCode(raw);
  return (listings || []).find((p) => (code && p.code === code) || (String(p.barcode || "").trim() === raw)) || null;
}

/** Saves a packet's barcode on a product (so the next scan finds it). */
export async function linkBarcode(shopId, listingId, barcode) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/products/${encodeURIComponent(listingId)}?updateMask.fieldPaths=barcode&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { barcode: { stringValue: String(barcode).trim() } } }),
  });
  if (!res.ok) throw new Error(`Could not save the barcode (${res.status})`);
}
