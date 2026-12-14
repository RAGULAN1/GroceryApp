// Shared product filters / sorting for the customer site (Shop All, Search, brand pages).
import { parsePrice } from "./price";

export const SORTS = [
  { key: "relevance", label: "Relevance" },
  { key: "low", label: "Price: Low to High" },
  { key: "high", label: "Price: High to Low" },
  { key: "rating", label: "Customer rating" },
  { key: "name", label: "Name A–Z" },
];

export const PRICES = [
  { key: "u50", label: "Under ₹50", test: (n) => n < 50 },
  { key: "50-100", label: "₹50 - ₹100", test: (n) => n >= 50 && n <= 100 },
  { key: "100-200", label: "₹100 - ₹200", test: (n) => n > 100 && n <= 200 },
  { key: "200-500", label: "₹200 - ₹500", test: (n) => n > 200 && n <= 500 },
  { key: "500+", label: "Over ₹500", test: (n) => n > 500 },
];

/** True when the product is priced below its MRP (shown as a deal). */
export const isOnOffer = (p) => {
  const mrp = parsePrice(p.mrp);
  return mrp > 0 && mrp > parsePrice(p.price);
};

/**
 * Applies price / stock / offer filters and the sort. Out-of-stock products go last.
 * f = { price, inStock, onOffer, sort }; ratings = { [productId]: { average, count } }
 */
export function filterAndSort(list, f = {}, ratings = {}) {
  const priceTest = PRICES.find((x) => x.key === f.price)?.test;
  let out = list.filter(
    (p) => (!priceTest || priceTest(parsePrice(p.price))) && (!f.inStock || (p.stock ?? 1) > 0) && (!f.onOffer || isOnOffer(p)),
  );
  const s = f.sort;
  if (s === "rating") out = [...out].sort((a, b) => (ratings[b.id]?.average || 0) - (ratings[a.id]?.average || 0) || (ratings[b.id]?.count || 0) - (ratings[a.id]?.count || 0));
  if (s === "low") out = [...out].sort((a, b) => parsePrice(a.price) - parsePrice(b.price));
  if (s === "high") out = [...out].sort((a, b) => parsePrice(b.price) - parsePrice(a.price));
  if (s === "name") out = [...out].sort((a, b) => a.name.localeCompare(b.name));
  return [...out.filter((p) => (p.stock ?? 1) > 0), ...out.filter((p) => (p.stock ?? 1) <= 0)];
}
