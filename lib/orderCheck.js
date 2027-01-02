// Shop screen -> Orders: an instant price check of an online order against the shop's own price list,
// before the shop packs it (MASTER_CRUD.md section 6). The rules cannot check item prices, so a person
// with technical skill could send a wrong total. The Kadai Veedhi server also checks every 30 minutes
// (push-worker/src/jobs.js priceChecks) - this is the same check, done at once in the shop's browser.
// It only warns; it never changes the order.
import { comboNote, isShopCombo, linesOf, listingIdOf } from "./comboLines";
import { hasRate } from "./gstMode";
import { parsePrice } from "./price";

const round = (v) => Math.round(Number(v) * 100) / 100;

/**
 * order: from fetchShopOrders; listings: the shop's products [{ id, name, price, active }]; combos: its combos.
 * Returns { ok, notes[] } - notes in English with numbers, e.g. "Ponni Rice: ₹40 in order, your price ₹60".
 */
export function checkShopOrder(order, listings = [], combos = []) {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const notes = [];
  let sub = 0;
  for (const it of order.items || []) {
    const qty = Number(it.qty) || 0;
    const paid = parsePrice(it.price);
    sub += paid * qty;
    if (!(qty > 0)) notes.push(`${it.name}: quantity ${it.qty}`);
    if (isShopCombo(it)) {
      const combo = combos.find((c) => c.id === listingIdOf(it));
      const note = combo ? comboNote(it, combo) : "";
      if (note) notes.push(note);
      continue;
    }
    const listing = byId.get(listingIdOf(it));
    if (!listing) continue; // removed since, or not this shop's item - the server check looks at it
    const want = parsePrice(listing.price);
    if (want > 0 && paid + 0.5 < want) notes.push(`${it.name}: ₹${round(paid)} in order, your price ₹${round(want)}`);
  }
  // a part of a Kadai Veedhi "all shops" order has no discounts; a shop's own order may have a coupon
  const expected = Math.round(sub + (Number(order.deliveryFee) || 0) - (Number(order.couponDiscount) || 0) - (Number(order.pointsDiscount) || 0));
  if (Math.abs(expected - (Number(order.total) || 0)) > 1) notes.push(`Total ₹${order.total} but items + delivery - discounts = ₹${expected}`);
  return { ok: notes.length === 0, notes };
}

/**
 * A GST shop's order: products whose GST rate in the order is not the shop's own rate now, or that have no rate.
 * The order keeps the rate from when the buyer chose the product. Returns [{ name, got, want }]; "" = no rate.
 */
export function checkOrderGst(order, listings = []) {
  if (order.gstMode !== "regular") return [];
  const rate = (v) => (hasRate(v) ? String(Number(v)) : "");
  const byId = new Map(listings.map((l) => [l.id, l]));
  return linesOf(order.items).flatMap((it) => {
    const listing = byId.get(it.listingId);
    const got = rate(it.gstRate);
    const want = listing ? rate(listing.gstRate) : got;
    return got !== want || !got ? [{ name: it.name, got, want }] : [];
  });
}
