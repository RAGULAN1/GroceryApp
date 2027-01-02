// Is the daily backup healthy? Worked out on the owner's phone, so it also shows if the server has stopped (COMMON_APP_PLAN.md step 0.4).
const NAMES = {
  orders: "Orders", bills: "Bills", shops: "Shops", users: "Customers", products: "Shop products", adminProducts: "Kadai Veedhi products",
  creditBook: "Credit books", creditEntries: "Credit entries", credit: "Kadai Veedhi credit book", entries: "Kadai Veedhi credit entries",
  productImages: "Product photos", comboImages: "Combo photos", images: "Shop photos", deliveryProofs: "Delivery photos", suppliers: "Suppliers", coupons: "Coupons", combos: "Combos", masters: "Master lists", settings: "Settings", everything: "Everything",
};
const WHY = {
  reads: "It stopped at the backup's read limit, so the shops keep their free reads.",
  limit: "The free database limit for today was reached.",
};
export const isGoodBackup = (b) => !!b && (!b.status || b.status === "complete"); // (no status = from before this step)
export const missingText = (ids = []) => ids.slice(0, 5).map((id) => NAMES[id] || id).join(", ") + (ids.length > 5 ? ` and ${ids.length - 5} more` : "");
export const dayText = (day) => String(day).split("-").reverse().join("-");

/** backups: newest first, from the server. Gives { ok, text, why }. */
export function backupHealth(backups, now = Date.now()) {
  const good = (backups || []).find(isGoodBackup);
  const newest = backups?.[0];
  if (!good || now - new Date(good.at).getTime() > 26 * 3600000) {
    return { ok: false, text: `No good backup for over 26 hours.${good ? ` The last one: ${dayText(good.day)}.` : ""}`, why: newest && newest !== good ? problem(newest) : "Tap Back up now." };
  }
  if (newest !== good) return { ok: false, text: `The backup of ${dayText(newest.day)} is not complete. Missing: ${missingText(newest.missing)}.`, why: WHY[newest.stopped] || "It is tried again tomorrow, or tap Back up now." };
  return { ok: true, text: `Complete: ${dayText(good.day)}`, why: "" };
}
const problem = (b) => [WHY[b.stopped], `Missing: ${missingText(b.missing)}.`].filter(Boolean).join(" ");
