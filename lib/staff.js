// Staff logins (workers / office staff), managed by the owner in Admin -> 🧑‍💼 Staff.
//
// Each staff member is a normal Firebase login (email + password) plus a Firestore record
// staff/<their uid> = { name, email, phone, role, perms: ["orders", ...], active, createdAt, level }.
// level "admin" = an Admin (created only by the Super Admin = the owner): every Admin page, can manage
// staff & riders and store settings; only the Bin (restore / delete for good) and Server stay owner-only.
// perms decides which Admin tabs they see - and firestore.rules checks the same list,
// so a worker can only read/change what their ticks allow. Only the owner can change staff records.
import { moveToBin } from "./bin";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { claimMobile, emailForMobile } from "./emailAuth";

export const STAFF_EMAIL_DOMAIN = "staff.kadaiveedhistore.com";

/** Admin tabs a staff member can be given. (Store settings and Staff are owner-only.) */
export const STAFF_PERMS = [
  { key: "dashboard", label: "Dashboard", help: "Sales summary" },
  { key: "orders", label: "Orders", help: "See orders and change their status" },
  { key: "products", label: "Products", help: "Add, edit, delete products and photos" },
  { key: "prices", label: "Prices", help: "Change prices, MRP, stock" },
  { key: "combos", label: "Combos", help: "Create and edit combo offers" },
  { key: "customers", label: "Users", help: "See the customer list (names, phones)" },
  { key: "report", label: "Report", help: "Sales reports" },
  { key: "delivery", label: "🛵 Delivery rider", help: "Rider screen only: their assigned deliveries, mark picked up / delivered" },
];

/**
 * What a staff member may DO in those tabs. Without these they can only look (view only).
 * Only the owner can give them.
 */
export const STAFF_ACTIONS = [
  { key: "edit", label: "✏️ Can add & edit", help: "Add products/combos, change prices, stock, photos, order status, Active/Inactive" },
  { key: "delete", label: "🗑 Can remove", help: "Remove products, combos and orders (they go to your 🗑 Bin - only you delete for good)" },
];

/** Every Admin tab + edit + delete: what an Admin (level "admin") gets. */
export const ADMIN_LEVEL_PERMS = [...STAFF_PERMS.filter((p) => p.key !== "delivery").map((p) => p.key), "edit", "delete"];

/** Which tabs + actions the logged-in person has. The owner (Super Admin) can do everything; an Admin almost everything. */
export function accessOf(info) {
  if (!info) return { owner: false, admin: false, edit: false, del: false, perms: [] };
  if (!info.isStaff) return { owner: true, admin: true, edit: true, del: true, perms: [] };
  if (info.level === "admin") return { owner: false, admin: true, edit: true, del: true, perms: ADMIN_LEVEL_PERMS };
  const perms = info.perms || [];
  return { owner: false, admin: false, edit: perms.includes("edit"), del: perms.includes("delete"), perms };
}

/** Starter presets - the owner can change them (and add more) in Admin -> Master -> User roles (lib/roles.js). */
export const ROLE_PRESETS = [
  { role: "Manager", perms: ["dashboard", "orders", "products", "prices", "combos", "customers", "report"] },
  { role: "Order packing", perms: ["orders"] },
  { role: "Stock & prices", perms: ["products", "prices", "combos"] },
  { role: "Office / accounts", perms: ["dashboard", "orders", "report"] },
  { role: "Delivery rider", perms: ["delivery"] },
];

/** A rider-only login (only the 🛵 Delivery access, no Admin tabs) opens the rider screen /rider. */
export const isRiderOnly = (perms = []) => perms.includes("delivery") && !perms.some((k) => STAFF_PERMS.some((p) => p.key === k && k !== "delivery"));

/** Delivery app (/delivery) ticks for riders (Master -> User roles). Seeing their own deliveries is always on. */
export const RIDER_PERMS = [
  { key: "r-pickup", label: "📦 Mark picked up", help: "Tap 'Picked up' when they collect the order" },
  { key: "r-deliver", label: "✅ Mark delivered", help: "Finish the delivery with the customer's 4-digit code" },
  { key: "r-photo", label: "📷 Photo proof", help: "Finish with a photo when there is no code" },
  { key: "r-cash", label: "💵 Collect cash", help: "Take cash from the customer (shown in Users → Delivery riders)" },
  { key: "r-call", label: "📞 Call customer & shop", help: "See and call the phone numbers" },
  { key: "r-done", label: "📋 See delivered list", help: "See today's finished deliveries" },
];
export const RIDER_KEYS = RIDER_PERMS.map((p) => p.key);

const VALID = new Set([...STAFF_PERMS, ...STAFF_ACTIONS, ...RIDER_PERMS].map((p) => p.key));
const str = (f) => f?.stringValue ?? "";

export function parseStaff(doc) {
  const f = doc.fields || {};
  return {
    uid: doc.name.split("/").pop(),
    path: doc.name,
    name: str(f.name),
    email: str(f.email),
    phone: str(f.phone),
    role: str(f.role),
    perms: (f.perms?.arrayValue?.values || []).map((v) => v.stringValue).filter((k) => VALID.has(k)),
    active: f.active?.booleanValue !== false,
    createdAt: str(f.createdAt),
    level: str(f.level) === "admin" ? "admin" : "",
  };
}

function toFields(s) {
  return {
    name: { stringValue: (s.name || "").trim() },
    email: { stringValue: (s.email || "").trim().toLowerCase() },
    phone: { stringValue: (s.phone || "").trim() },
    role: { stringValue: (s.role || "").trim() },
    perms: { arrayValue: { values: (s.perms || []).filter((k) => VALID.has(k)).map((k) => ({ stringValue: k })) } },
    active: { booleanValue: s.active !== false },
    createdAt: { stringValue: s.createdAt || new Date().toISOString() },
    level: { stringValue: s.level === "admin" ? "admin" : "" },
  };
}

/** Owner only: every staff member. */
export async function fetchStaffList() {
  const res = await authFetch(`${BASE_URL}/staff?key=${FIREBASE_API_KEY}&pageSize=300`);
  if (!res.ok) throw new Error(`Could not load staff (${res.status}). Publish the latest security rules first.`);
  const json = await res.json();
  return (json.documents || []).map(parseStaff).sort((a, b) => a.name.localeCompare(b.name));
}

const AUTH_ERRORS = {
  EMAIL_EXISTS: "This email already has a login on the website. Please use a different email for this staff member.",
  INVALID_EMAIL: "That email address is not valid.",
  WEAK_PASSWORD: "Password must be at least 6 characters.",
  MISSING_PASSWORD: "Please type a password.",
};

/**
 * Owner only: creates the staff member's login (email + password) and their staff record.
 * The owner stays logged in - the new account's tokens are not kept.
 */
export async function createStaff(s) {
  const { uid, email } = await createLogin(s);
  await saveStaff({ ...s, email, uid });
  return uid;
}

/**
 * Makes a new login (email + password, or mobile number + password) without logging anyone out.
 * Used for staff / riders (Admin) and for a shop's team (Shop -> My team). Returns { uid, email }.
 */
export async function createLogin(s) {
  // No email (e.g. a delivery rider)? The login is their mobile number (private address r<mobile>@staff...).
  const mobile = String(s.phone || "").replace(/\D/g, "").slice(-10);
  const email = (s.email || "").trim() || (/^[6-9]\d{9}$/.test(mobile) ? `r${mobile}@${STAFF_EMAIL_DOMAIN}` : "");
  if (!email) throw new Error("Type an email, or a 10-digit mobile number to use as the login.");
  if (!s.email?.trim() && (await emailForMobile(mobile))) throw new Error("This mobile number already has a login. Use a different number or an email.");
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: s.password, returnSecureToken: true }),
  });
  const data = await res.json();
  if (data.error) {
    const code = (data.error.message || "").split(" ")[0];
    throw new Error(AUTH_ERRORS[code] || data.error.message || "Could not create the login.");
  }
  // Set the display name on the new login (uses the new account's own token, once).
  fetch(`https://identitytoolkit.googleapis.com/v1/accounts:update?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: data.idToken, displayName: s.name.trim(), returnSecureToken: false }),
  }).catch(() => {});
  // mobile number -> login (so they can log in with their mobile number)
  if (/^[6-9]\d{9}$/.test(mobile)) await claimMobile(data.idToken, data.localId, mobile, email).catch(() => {});
  return { uid: data.localId, email };
}

/** Owner only: saves name/phone/role/permissions/active for an existing staff member. */
export async function saveStaff(s) {
  const res = await authFetch(`${BASE_URL}/staff/${s.uid}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFields(s) }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Save failed (${res.status}). Make sure you are logged in as the owner or an Admin.`);
  }
}

/** Owner only: removes staff access - the record moves to the 🗑 Bin. (Their login still exists but opens nothing.) */
export async function deleteStaff(s) {
  await moveToBin({ kind: isRiderOnly(s.perms) ? "Delivery rider" : "Staff", label: s.name || s.email, paths: [`staff/${s.uid}`] });
}

/** Emails the staff member a link to set a new password. */
export async function sendStaffPasswordReset(email) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestType: "PASSWORD_RESET", email: email.trim() }),
  });
  if (!res.ok) throw new Error("Could not send the reset email.");
}

/**
 * The logged-in person's own staff record, or null if they are not staff.
 * idToken: pass it right after login (before the session is saved); otherwise the saved session is used.
 */
export async function fetchMyStaffRecord(uid, idToken) {
  const url = `${BASE_URL}/staff/${uid}?key=${FIREBASE_API_KEY}`;
  const res = idToken ? await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } }) : await authFetch(url);
  if (!res.ok) return null;
  return parseStaff(await res.json());
}
