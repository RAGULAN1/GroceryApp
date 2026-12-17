// Expiry date alerts (PLAN.md): each product can carry the expiry date of the packets in stock
// ("YYYY-MM-DD"). Items that expire within 15 days (or already expired) are shown to the owner.
export const EXPIRY_WARN_DAYS = 15;

/** Whole days from today to the date (negative = already expired), or null for no / bad date. */
export function daysLeft(date, now = new Date()) {
  const m = String(date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const end = new Date(+m[1], +m[2] - 1, +m[3]);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end - today) / 86400000);
}

/** Items with an expiry date within the next 15 days (soonest first). getDate(item) -> "YYYY-MM-DD". */
export function expiringSoon(items, getDate = (i) => i.expiry, now = new Date()) {
  return items
    .map((i) => ({ item: i, left: daysLeft(getDate(i), now) }))
    .filter((x) => x.left !== null && x.left <= EXPIRY_WARN_DAYS)
    .sort((a, b) => a.left - b.left);
}

/** "Expired 2 days ago" / "Expires today" / "5 days left". */
export function leftText(left) {
  if (left < 0) return `Expired ${-left} day${left === -1 ? "" : "s"} ago`;
  if (left === 0) return "Expires today";
  return `${left} day${left === 1 ? "" : "s"} left`;
}

/** "17-12-2026" or "2026-12-17" -> "2026-12-17"; anything else -> "". */
export function cleanDate(v) {
  const s = String(v || "").trim();
  let y, mo, d;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [y, mo, d] = [+m[3], +m[2], +m[1]];
  else return "";
  const dt = new Date(y, mo - 1, d);
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return ""; // e.g. 31-02-2027
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
