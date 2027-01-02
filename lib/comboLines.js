// The products inside a shop's combo (step K2). Plain sums only - also used by the server (push-worker/src/jobs.js).
// In the cart and on an order a combo is ONE item: { id: "<shop>~combo_<id>", price, qty,
//   comboItems: [{ id, name, unit, qty, gstRate, hsn, amount }] } - amount = that product's part of the combo price.
// Stock, the bill, GST and the reports use linesOf(items): each product inside on its own line.
import { parsePrice } from "./price";

export const COMBO_ID = "combo_";
/** "shop1~rice" / "kv~shop1~rice" -> "rice" */
export const listingIdOf = (item) => String(item?.id || "").split("__")[0].split("~").pop();
export const isShopCombo = (item) => !!item?.shopId && listingIdOf(item).startsWith(COMBO_ID);

/**
 * A combo at the shop's products of today: { lines: [{ listing, qty, amount }], total (bought one by one),
 * price, save, max (how many combos the stock allows), ok (can be bought now) }.
 * The combo price is shared over the products by their own price, in paise, so the parts add up exactly.
 */
export function comboOf(combo, listings) {
  const byId = new Map((listings || []).map((l) => [l.id, l]));
  const lines = (combo.items || []).map((i) => ({ listing: byId.get(i.id), qty: Number(i.qty) || 1 }));
  const found = lines.filter((l) => l.listing);
  const worth = (l) => parsePrice(l.listing.price) * l.qty;
  const total = Math.round(found.reduce((s, l) => s + worth(l), 0) * 100) / 100;
  const price = parsePrice(combo.price);
  let left = Math.round(price * 100);
  found.forEach((l, i) => {
    const part = i === found.length - 1 ? left : Math.round((price * 100 * worth(l)) / (total || 1));
    l.amount = part / 100;
    left -= part;
  });
  const stock = (l) => (l.listing.stockQty === "" || l.listing.stockQty == null ? Infinity : Number(l.listing.stockQty));
  const max = Math.max(0, Math.min(99, ...found.map((l) => Math.floor(stock(l) / l.qty))));
  const ok = lines.length > 0 && found.length === lines.length && found.every((l) => l.listing.active !== false && l.listing.inStock !== false && worth(l) > 0) && max > 0 && price > 0;
  return { lines: found, total, price, save: Math.max(0, Math.round((total - price) * 100) / 100), max, ok };
}

/** Order items -> one line for each product sold: { listingId, name, unit, qty, price, gstRate, hsn, combo }. */
export const linesOf = (items) =>
  (items || []).flatMap((it) =>
    isShopCombo(it) && Array.isArray(it.comboItems)
      ? it.comboItems.map((c) => ({
          listingId: c.id, name: c.name, unit: c.unit || "", qty: (Number(c.qty) || 1) * (Number(it.qty) || 1), price: (Number(c.amount) || 0) / (Number(c.qty) || 1),
          ...(c.gstRate ? { gstRate: c.gstRate, hsn: c.hsn || "" } : {}), combo: it.name,
        }))
      : [{ ...it, listingId: listingIdOf(it) }],
  );

/** Price check of a combo in an order against the shop's combo. Returns a note, or "". */
export function comboNote(item, combo) {
  const inside = (list) => (list || []).map((i) => `${i.id}x${Number(i.qty)}`).sort().join();
  let items = combo.items;
  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch {
      items = [];
    }
  }
  const want = parsePrice(combo.price);
  if (parsePrice(item.price) + 0.5 < want) return `${item.name}: ₹${parsePrice(item.price)} in order, combo price ₹${want}`;
  return inside(item.comboItems) === inside(items) ? "" : `${item.name}: the products inside are not the same as in the combo`;
}
