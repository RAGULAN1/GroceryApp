// Shop team (shop screen -> Settings -> 👥 My team): a shop owner's Manager / Billing person.
// Firestore shopTeam/<their login uid> = { shopId, name, email, phone, role, perms, active, createdAt }
//   perms: shop page ticks ("billing", "billing:add", "sales" ...) - never more than the shop's plan
//   (firestore.rules checks the plan AND these ticks). Roles come from Admin -> Master -> User roles -> Shop team.
// They log in at /shop-login and open the same shop screen with only their ticked pages.
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { createLogin } from "./staff";
import { moveToBin } from "./bin";

const str = (f) => f?.stringValue || "";

export function parseMember(doc) {
  const f = doc.fields || {};
  return {
    uid: doc.name.split("/").pop(),
    shopId: str(f.shopId),
    name: str(f.name),
    email: str(f.email),
    phone: str(f.phone),
    role: str(f.role),
    perms: (f.perms?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean),
    active: f.active?.booleanValue !== false,
    createdAt: str(f.createdAt),
  };
}

const toFields = (m) => ({
  shopId: { stringValue: m.shopId },
  name: { stringValue: String(m.name || "").trim() },
  email: { stringValue: String(m.email || "").trim().toLowerCase() },
  phone: { stringValue: String(m.phone || "").replace(/\D/g, "").slice(-10) },
  role: { stringValue: String(m.role || "").trim() },
  perms: { arrayValue: { values: [...new Set(m.perms || [])].map((k) => ({ stringValue: k })) } },
  active: { booleanValue: m.active !== false },
  createdAt: { stringValue: m.createdAt || new Date().toISOString() },
});

const failed = async (res, what) => {
  const j = await res.json().catch(() => ({}));
  const msg = j?.error?.message || "";
  return new Error(/PERMISSION|403/.test(msg + res.status) ? `You do not have permission to ${what}.` : `Could not ${what} (${res.status}).`);
};

/** The team of one shop (that shop's owner, or Kadai Veedhi). */
export async function fetchTeam(shopId) {
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "shopTeam" }], where: { fieldFilter: { field: { fieldPath: "shopId" }, op: "EQUAL", value: { stringValue: shopId } } } } }),
  });
  if (!res.ok) throw await failed(res, "load your team");
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : []).filter((r) => r.document).map((r) => parseMember(r.document)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Kadai Veedhi only: every team member of every shop. */
export async function fetchAllTeam() {
  const res = await authFetch(`${BASE_URL}/shopTeam?key=${FIREBASE_API_KEY}&pageSize=300`);
  if (!res.ok) return [];
  return ((await res.json()).documents || []).map(parseMember);
}

/** Saves name / role / ticks / on-off of a member (the shop owner or Kadai Veedhi). */
export async function saveMember(m) {
  const res = await authFetch(`${BASE_URL}/shopTeam/${m.uid}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFields(m) }),
  });
  if (!res.ok) throw await failed(res, "save");
  return parseMember(await res.json());
}

/** The shop owner adds a person: makes their login (email or mobile + password), then their record. */
export async function createMember(shopId, m) {
  const { uid, email } = await createLogin(m);
  const res = await authFetch(`${BASE_URL}/shopTeam/${uid}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFields({ ...m, email, shopId }) }),
  });
  if (!res.ok) throw await failed(res, "add this person");
  return parseMember(await res.json());
}

/** Removes a member: the record goes to the 🗑 Bin (their login then opens nothing). */
export const removeMember = (m, shopName = "") => moveToBin({ kind: "Shop team", label: `${m.name || m.email}${shopName ? ` · ${shopName}` : ""}`, paths: [`shopTeam/${m.uid}`] });

/** The logged-in person's own team record, or null. idToken: right after login, before the session is saved. */
export async function fetchMyMember(uid, idToken) {
  const url = `${BASE_URL}/shopTeam/${uid}?key=${FIREBASE_API_KEY}`;
  const res = idToken ? await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } }) : await authFetch(url);
  if (!res.ok) return null;
  return parseMember(await res.json());
}
