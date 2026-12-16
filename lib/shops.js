// Partner shops (marketplace). Firestore: shops/<owner uid> - one shop per login.
//
// A shop owner logs in as a normal customer, fills "Sell on Kadai Veedhi" (/sell) and the
// shop is saved with status "pending". The owner approves it in Admin -> 🏪 Shops.
// Only approved shops are shown to customers. firestore.rules checks all of this too.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

export const SHOP_STATUS = {
  pending: { label: "Waiting for approval", emoji: "⏳", color: "#856404", bg: "#FFF3CD" },
  approved: { label: "Live", emoji: "✅", color: "#155724", bg: "#D4EDDA" },
  rejected: { label: "Not approved", emoji: "✋", color: "#721C24", bg: "#F8D7DA" },
  blocked: { label: "Blocked", emoji: "⛔", color: "#721C24", bg: "#F8D7DA" },
};

export const DELIVERY_MODES = {
  self: { label: "Our own delivery boy delivers", short: "Shop delivers" },
  kadai: { label: "Kadai Veedhi picks up and delivers", short: "Kadai Veedhi pickup" },
};

// Fields the shop owner fills / may change later (firestore.rules allows only these for owners).
export const SHOP_FIELDS = [
  "shopName",
  "ownerName",
  "mobile",
  "email",
  "address",
  "district",
  "area",
  "pincode",
  "fssai",
  "gstin",
  "about",
  "defaultDelivery",
  "deliveryAreas",
  "open",
];
const BOOL = ["open"];

const toValue = (v) => (typeof v === "boolean" ? { booleanValue: v } : { stringValue: String(v ?? "") });

function fromDoc(doc) {
  const out = { id: String(doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = v.booleanValue ?? v.stringValue ?? v.integerValue ?? v.doubleValue ?? "";
  }
  return out;
}

const errorOf = async (res, fallback) => {
  const j = await res.json().catch(() => ({}));
  return new Error(j?.error?.message || `${fallback} (${res.status})`);
};

/** uid of the logged-in customer (shop owners use their customer login), or "". */
export async function myUid() {
  try {
    return JSON.parse((await AsyncStorage.getItem("kadai_user")) || "{}").uid || "";
  } catch {
    return "";
  }
}

/** The logged-in owner's shop, or null when they have not applied. */
export async function fetchMyShop() {
  const uid = await myUid();
  if (!uid) return null;
  const res = await authFetch(`${BASE_URL}/shops/${uid}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await errorOf(res, "Could not load your shop");
  return fromDoc(await res.json());
}

/** New application from /sell. Saved as "pending". */
export async function applyForShop(form) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const now = new Date().toISOString();
  const fields = { ownerUid: toValue(uid), status: toValue("pending"), createdAt: toValue(now), updatedAt: toValue(now) };
  for (const k of SHOP_FIELDS) fields[k] = toValue(BOOL.includes(k) ? form[k] !== false : (form[k] ?? "").toString().trim());
  const res = await authFetch(`${BASE_URL}/shops/${uid}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not send your application");
  return fromDoc(await res.json());
}

/** Shop owner changes their own details (not the status). */
export async function updateMyShop(changes) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const keys = Object.keys(changes).filter((k) => SHOP_FIELDS.includes(k));
  const fields = { updatedAt: toValue(new Date().toISOString()) };
  for (const k of keys) fields[k] = toValue(BOOL.includes(k) ? !!changes[k] : String(changes[k] ?? "").trim());
  const mask = [...keys, "updatedAt"].map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${uid}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return fromDoc(await res.json());
}

const newestFirst = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

/** Admin: every shop (any status). */
export async function fetchAllShops() {
  const out = [];
  let pageToken = "";
  do {
    const res = await authFetch(`${BASE_URL}/shops?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}&key=${FIREBASE_API_KEY}`);
    if (!res.ok) throw await errorOf(res, "Could not load shops");
    const j = await res.json();
    (j.documents || []).forEach((d) => out.push(fromDoc(d)));
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out.sort(newestFirst);
}

/** Customers: approved shops only (no login needed). */
export async function fetchApprovedShops() {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "shops" }],
        where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "approved" } } },
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load shops");
  const rows = await res.json();
  return rows.filter((r) => r.document).map((r) => fromDoc(r.document));
}

/** Admin: approve / reject / block / back to pending, with an optional note for the shop. */
export async function setShopStatus(id, status, note = "") {
  const now = new Date().toISOString();
  const fields = { status: toValue(status), adminNote: toValue(note), updatedAt: toValue(now) };
  const keys = ["status", "adminNote", "updatedAt"];
  if (status === "approved") {
    fields.approvedAt = toValue(now);
    keys.push("approvedAt");
  }
  const mask = keys.map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${id}?${mask}&currentDocument.exists=true&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not change the shop");
  return fromDoc(await res.json());
}

/** Admin: remove an application completely. */
export async function deleteShop(id) {
  const res = await authFetch(`${BASE_URL}/shops/${id}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
  if (!res.ok) throw await errorOf(res, "Could not delete");
}

export const validMobile = (m) => /^[6-9]\d{9}$/.test(String(m || "").replace(/\D/g, "").slice(-10));
export const validFssai = (f) => !f || /^\d{14}$/.test(String(f).replace(/\s/g, ""));
