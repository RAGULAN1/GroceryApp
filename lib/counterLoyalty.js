// Counter loyalty points for partner shops (separate from lib/loyalty.js = Kadai Veedhi online points).
// Shop settings -> ⭐ Loyalty points; private to the shop and the Super Admin:
//   shops/<id>/counterPoints/<mobile>        { name, phone, points, updatedAt }
//   shops/<id>/counterPointEntries/<id>     { phone, type: "earn" | "use" | "void", points (+ / −), billId, at, by }
// A bill earns floor(total ÷ 100 × loyaltyPer100) points; a point is worth pointValue ₹ off a later bill.
// The balance can never go below 0 (firestore.rules). Entries are never changed.
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";
import { cleanMobile } from "./shopBooks";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const s = (v) => ({ stringValue: String(v ?? "") });
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);
const num = (f) => Number(f?.integerValue ?? f?.doubleValue ?? 0) || 0;

export const loyaltyOn = (shop) => Number(shop?.loyaltyPer100) > 0;
export const pointValueOf = (shop) => Number(shop?.pointValue) > 0 ? Number(shop.pointValue) : 1;
/** Points a bill of this total earns. */
export const pointsFor = (shop, total) => (loyaltyOn(shop) ? Math.floor(((Number(total) || 0) / 100) * Number(shop.loyaltyPer100)) : 0);
/** How many points can be used on a bill of this amount (not more than the balance, nor more than the bill). */
export const usablePoints = (shop, balance, amount) => Math.max(0, Math.min(Math.floor(Number(balance) || 0), Math.floor((Number(amount) || 0) / pointValueOf(shop))));

/** One customer's points (0 when none). */
export async function loadPoints(shopId, phone) {
  const m = cleanMobile(phone);
  if (!m) return 0;
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/counterPoints/${m}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return 0;
  if (!res.ok) throw await errorOf(res, "Could not load the points");
  return num((await res.json()).fields?.points);
}

/** { mobile: points } for every customer with points. */
export async function loadAllPoints(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/counterPoints?pageSize=1000&key=${FIREBASE_API_KEY}`);
  if (!res.ok) return {};
  const out = {};
  for (const d of (await res.json()).documents || []) out[String(d.name).split("/").pop()] = num(d.fields?.points);
  return out;
}

/** Changes the balance by the entries ([{ type, points }]) together, all at once. */
async function commitPoints(shopId, { phone, name = "" }, entries, billId, by) {
  const m = cleanMobile(phone);
  const list = entries.filter((e) => e.points);
  if (!m || !list.length) return;
  const now = new Date().toISOString();
  const head = { phone: s(m), updatedAt: s(now) };
  if (String(name).trim()) head.name = s(String(name).trim().slice(0, 60));
  const change = list.reduce((a, e) => a + e.points, 0);
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        { update: { name: `${DOC_ROOT}/shops/${shopId}/counterPoints/${m}`, fields: head }, updateMask: { fieldPaths: Object.keys(head) }, updateTransforms: [{ fieldPath: "points", increment: { integerValue: String(change) } }] },
        ...list.map((e) => ({
          update: { name: `${DOC_ROOT}/shops/${shopId}/counterPointEntries/${newId()}`, fields: { phone: s(m), type: s(e.type), points: { integerValue: String(e.points) }, billId: s(billId), at: s(now), by: s(by) } },
          currentDocument: { exists: false },
        })),
      ],
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save the points");
}

/** After a bill: take off the points used, add the points earned. */
export const billPoints = (shopId, { phone, name, used = 0, earned = 0, billId }, by = "") =>
  commitPoints(shopId, { phone, name }, [{ type: "use", points: -Math.abs(used) }, { type: "earn", points: Math.abs(earned) }], billId, by);

/** A cancelled bill: the points it earned go, the points it used come back (never below 0). */
export async function voidBillPoints(shopId, { phone, used = 0, earned = 0, billId }, by = "") {
  const now = await loadPoints(shopId, phone);
  const change = Math.max(-now, Math.abs(used) - Math.abs(earned));
  if (change) await commitPoints(shopId, { phone }, [{ type: "void", points: change }], billId, by);
}
