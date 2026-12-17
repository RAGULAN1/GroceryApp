// Same-day rule (PLAN.md): orders placed before the cut-off time (default 6 PM) can be delivered today;
// later orders - or when today's slots have passed - go to tomorrow. Works for pickup times too.
import { slotsOf } from "./storeSettings";

export const DEFAULT_CUTOFF = "18:00";

/** "3 PM" / "6:30 PM" -> 15 / 18.5 (hours), or null. */
function hourOf(text) {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(String(text || ""));
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/pm/i.test(m[3])) h += 12;
  return h + Number(m[2] || 0) / 60;
}
/** End of a slot like "3 PM - 6 PM" -> 18. */
export const slotEnd = (slot) => hourOf(String(slot).split("-").pop());

const cutoffHour = (settings) => {
  const [h, m] = String(settings?.sameDayCutoff || DEFAULT_CUTOFF).split(":").map(Number);
  return (Number.isFinite(h) ? h : 18) + (Number(m) || 0) / 60;
};

/**
 * Days the customer can choose: [{ key: "today" | "tomorrow", date, slots }].
 * Today is offered only before the cut-off, with the slots that still end at least an hour from now.
 */
export function deliveryDays(settings, now = new Date()) {
  const all = slotsOf(settings);
  const nowH = now.getHours() + now.getMinutes() / 60;
  const today = nowH < cutoffHour(settings) ? all.filter((s) => slotEnd(s) == null || slotEnd(s) - nowH >= 1) : [];
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return [...(today.length ? [{ key: "today", date: now, slots: today }] : []), { key: "tomorrow", date: tomorrow, slots: all }];
}

/** "Wed 17 Dec" */
export const shortDate = (d) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
/** "2026-12-17" (local date) */
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
