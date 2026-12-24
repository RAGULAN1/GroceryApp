// GST rate master (Admin -> Master -> GST rates). Saved in the "masters" collection as
//   { kind: "gst", name: "5", active, order }   (name = the rate as text)
// Only the owner and Admins can change it (firestore.rules). Anyone can read it (it holds only numbers).
// If nothing is saved yet, or it cannot load, the starting list (GST_RATES in lib/shops.js) is used.
// Old bills / orders / listings keep their own saved rate - nothing is changed here.
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY } from "./session";
import { parseMaster } from "./masters";
import { GST_RATES } from "./shops";

export const GST_KIND = "gst";
export const gstId = (rate) => `g-${String(rate).replace(".", "-")}`;

/** "5" / "5.0" / " 05 " -> "5"; "" when it is not a number from 0 to 100. */
export function cleanRate(text) {
  const s = String(text ?? "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return "";
  const n = Number(s);
  return n >= 0 && n <= 100 ? String(n) : "";
}

/** Checks a new / changed rate. Returns "" when fine, else the reason. */
export function rateProblem(text, entries, ownId = "") {
  if (!String(text ?? "").trim()) return "Type the GST rate, for example 5.";
  const rate = cleanRate(text);
  if (!rate) return "Type only a number from 0 to 100, for example 5 or 18.";
  const twin = entries.find((e) => e.id !== ownId && cleanRate(e.name) === rate);
  if (twin) return `${rate}% is already in the list${twin.active ? "" : " (removed - restore it below)"}.`;
  return "";
}

const byRate = (a, b) => Number(a) - Number(b);

/** Active rates from a masters list, sorted; the starting list when none are saved. */
export function ratesFrom(entries) {
  const saved = (entries || []).filter((e) => e.kind === GST_KIND);
  if (!saved.length) return [...GST_RATES];
  return [...new Set(saved.filter((e) => e.active).map((e) => cleanRate(e.name)).filter(Boolean))].sort(byRate);
}

/** Only the gst entries (anyone can read). */
export async function loadGstEntries() {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: { from: [{ collectionId: "masters" }], where: { fieldFilter: { field: { fieldPath: "kind" }, op: "EQUAL", value: { stringValue: GST_KIND } } } },
    }),
  });
  if (!res.ok) throw new Error(`Could not load the GST rates (${res.status})`);
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : []).filter((r) => r.document).map((r) => parseMaster(r.document));
}

let ratesPromise = null;
/** Load again after the Admin changes the list. */
export function refreshGstRates(entries) {
  ratesPromise = entries ? Promise.resolve(ratesFrom(entries)) : loadGstEntries().then(ratesFrom).catch(() => [...GST_RATES]);
  return ratesPromise;
}

/** Active GST rates for the shop screens: ["0", "5", "18", "40"] until the master loads. */
export function useGstRates() {
  const [rates, setRates] = useState(GST_RATES);
  useEffect(() => {
    let alive = true;
    if (!ratesPromise) refreshGstRates();
    ratesPromise.then((r) => alive && setRates(r));
    return () => {
      alive = false;
    };
  }, []);
  return rates;
}
