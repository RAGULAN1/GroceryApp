// Saved monthly list (PLAN.md Phase 1): users/<uid>/lists/monthly = { items (cart items JSON), day (1-28), lastOrdered }.
// On the chosen day our free Cloudflare sender sends a reminder notification (push-worker cron),
// and the app shows a "your monthly list is due" banner.
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";
import { setMonthlyReminder } from "./push";

const url = (uid) => `${BASE_URL}/users/${uid}/lists/monthly?key=${FIREBASE_API_KEY}`;

export async function fetchMonthlyList() {
  const uid = await myUid();
  if (!uid) return null;
  const res = await authFetch(url(uid));
  if (!res.ok) return null;
  const f = (await res.json()).fields || {};
  let items = [];
  try {
    items = JSON.parse(f.items?.stringValue || "[]");
  } catch {}
  return { items, day: Number(f.day?.integerValue) || 1, lastOrdered: f.lastOrdered?.stringValue || "", updatedAt: f.updatedAt?.stringValue || "" };
}

/** Saves the list (and tells the reminder sender the day). */
export async function saveMonthlyList({ items, day, lastOrdered }) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const d = Math.min(28, Math.max(1, Math.round(Number(day) || 1)));
  const clean = items.filter((i) => i && i.qty > 0).map(({ id, name, nameTa, price, mrp, unit, category, emoji, imageUrl, productId, variant, comboItems, shopId, shopName, via, qty }) => ({ id, name, nameTa, price, mrp, unit, category, emoji, imageUrl, productId, variant, comboItems, shopId, shopName, via, qty }));
  const fields = {
    items: { stringValue: JSON.stringify(clean) },
    day: { integerValue: String(d) },
    lastOrdered: { stringValue: lastOrdered || "" },
    updatedAt: { stringValue: new Date().toISOString() },
  };
  const res = await authFetch(url(uid), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(JSON.parse(JSON.stringify({ fields }))) });
  if (!res.ok) throw new Error(`Could not save your list (${res.status}).`);
  setMonthlyReminder(d).catch(() => {}); // phone reminder on that day (needs notifications on)
  return { items: clean, day: d, lastOrdered: lastOrdered || "" };
}

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
/** Due = today is on/after the chosen day and the list was not ordered this month. */
export const isListDue = (list, now = new Date()) => !!list?.items?.length && now.getDate() >= list.day && list.lastOrdered !== monthKey(now);
export const markOrderedThisMonth = (list) => saveMonthlyList({ ...list, lastOrdered: monthKey() });

/** The logged-in customer's list (null = none / not logged in). */
export function useMonthlyList() {
  const [list, setList] = useState(undefined);
  useEffect(() => {
    fetchMonthlyList()
      .then(setList)
      .catch(() => setList(null));
  }, []);
  return [list, setList];
}
