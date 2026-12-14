/** Turns "Rs.60", "₹60", "60" or 60 into the number 60 (0 if it can't be read). */
export function parsePrice(value) {
  const n = parseFloat(String(value ?? "0").replace("Rs.", "").replace("₹", "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

/** Formats a number or price string as "₹1,234". */
export function formatPrice(value) {
  const n = parsePrice(value);
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/** Percentage saved when mrp is higher than price, otherwise 0. */
export function discountPercent(price, mrp) {
  const p = parsePrice(price);
  const m = parsePrice(mrp);
  if (!m || m <= p) return 0;
  return Math.round(((m - p) / m) * 100);
}
