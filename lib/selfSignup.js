// New shops and delivery riders sign up themselves (/shop-login and /rider-login -> Sign Up).
// Both wait until the Kadai Veedhi owner approves them in Admin:
//   shop  -> shops/<uid> with status "pending" (Admin -> Shops -> 🆕 New -> ✅ Approve)
//   rider -> riderRequests/<uid> (Admin -> Users -> 🛵 Delivery riders -> New requests -> ✅ Approve)
// No email? The login is their mobile number (a private address nobody reads), like logins made in Admin.
import { claimMobile, deleteAccount, emailForMobile, isEmail, setDisplayName, signUpEmail, writeProfile } from "./emailAuth";
import { cleanMobile } from "./phoneAuth";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { placeholderEmail } from "./sellerAccounts";
import { DEFAULT_CLOSE_AT } from "./shops";
import { RIDER_KEYS } from "./roles";
import { STAFF_EMAIL_DOMAIN, saveStaff } from "./staff";

const s = (v) => ({ stringValue: String(v ?? "").trim() });
const TAKEN = "Please log in - this mobile number already has a login. If it is your customer login and you want to add a shop, call Kadai Veedhi. இந்த மொபைல் எண்ணுக்கு ஏற்கனவே உள்நுழைவு உள்ளது.";

/** Checks the common fields; returns { mobile, email } or throws a "Please ..." error. */
async function check(form, fakeEmail) {
  const mobile = cleanMobile(form.mobile);
  if (!mobile) throw new Error("Please enter a valid 10-digit mobile number. சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்.");
  const real = String(form.email || "").trim();
  if (real && !isEmail(real)) throw new Error("Please check the email address (or leave it empty). மின்னஞ்சலைச் சரிபார்க்கவும் (அல்லது காலியாக விடவும்).");
  if (String(form.password || "").length < 6) throw new Error("Please choose a password of at least 6 characters. குறைந்தது 6 எழுத்துகள் கொண்ட கடவுச்சொல்லைத் தேர்வு செய்யவும்.");
  if (await emailForMobile(mobile)) throw new Error(TAKEN);
  return { mobile, email: real || fakeEmail(mobile) };
}

/** Makes the login and claims the mobile number; undoes the login if a later step fails. */
async function makeLogin(email, password, mobile, name, then) {
  let auth;
  try {
    auth = await signUpEmail(email, password);
  } catch (e) {
    if (String(e?.message || e).includes("EMAIL_EXISTS")) throw new Error("Please log in - this email already has a login. இந்த மின்னஞ்சலுக்கு ஏற்கனவே உள்நுழைவு உள்ளது.");
    throw e;
  }
  try {
    await claimMobile(auth.idToken, auth.localId, mobile, email);
    await setDisplayName(auth.idToken, name).catch(() => {});
    await then(auth);
  } catch (e) {
    await fetch(`${BASE_URL}/phoneIndex/${mobile}?key=${FIREBASE_API_KEY}`, { method: "DELETE", headers: { Authorization: `Bearer ${auth.idToken}` } }).catch(() => {});
    await deleteAccount(auth.idToken).catch(() => {});
    throw e;
  }
  return auth;
}

/** form: { shopName, ownerName, mobile, email?, password, district, area, address?, shopType }. Returns the new login's auth. */
export async function signUpShop(form) {
  const shopName = String(form.shopName || "").trim();
  const ownerName = String(form.ownerName || "").trim();
  if (!shopName) throw new Error("Please enter your shop name. உங்கள் கடையின் பெயரை உள்ளிடவும்.");
  if (shopName.length > 60) throw new Error("Please keep the shop name to 60 letters. கடையின் பெயர் 60 எழுத்துகளுக்குள் இருக்கட்டும்.");
  if (!form.shopType) throw new Error("Please choose your shop type. உங்கள் கடை வகையைத் தேர்வு செய்யவும்.");
  if (!ownerName) throw new Error("Please enter the owner's name. உரிமையாளர் பெயரை உள்ளிடவும்.");
  if (!String(form.area || "").trim()) throw new Error("Please enter your shop's area / town. கடையின் பகுதி / ஊரை உள்ளிடவும்.");
  const { mobile, email } = await check(form, placeholderEmail);
  return makeLogin(email, form.password, mobile, ownerName, async (auth) => {
    const now = new Date().toISOString();
    await writeProfile(auth.idToken, auth.localId, { uid: auth.localId, displayName: ownerName, phone: `+91${mobile}`, email, role: "seller", createdAt: now });
    const fields = {
      shopName: s(shopName),
      ownerName: s(ownerName),
      mobile: s(mobile),
      email: s(String(form.email || "").trim()),
      district: s(form.district),
      area: s(form.area),
      address: s(form.address),
      shopType: s(form.shopType), // once; after this only Kadai Veedhi changes it
      open: { booleanValue: false },
      openUntilMs: { integerValue: "0" },
      closeAt: s(DEFAULT_CLOSE_AT),
      mustChangePassword: { booleanValue: false },
      ownerUid: s(auth.localId),
      status: s("pending"),
      createdBy: s("self"),
      createdAt: s(now),
      updatedAt: s(now),
    };
    const res = await fetch(`${BASE_URL}/shops/${auth.localId}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.idToken}` },
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) throw new Error(`Please try again - could not send your shop details (${res.status}).`);
  });
}

/** form: { name, mobile, email?, password, area, vehicle }. Sends the request; they log in after approval. */
export async function signUpRider(form) {
  const name = String(form.name || "").trim();
  if (!name) throw new Error("Please enter your name. உங்கள் பெயரை உள்ளிடவும்.");
  if (name.length > 60) throw new Error("Please keep the name to 60 letters.");
  const { mobile, email } = await check(form, (m) => `r${m}@${STAFF_EMAIL_DOMAIN}`);
  return makeLogin(email, form.password, mobile, name, async (auth) => {
    const fields = {
      name: s(name),
      phone: s(mobile),
      email: s(email),
      area: s(form.area),
      vehicle: s(form.vehicle),
      status: s("pending"),
      createdAt: s(new Date().toISOString()),
    };
    const res = await fetch(`${BASE_URL}/riderRequests/${auth.localId}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.idToken}` },
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) throw new Error(`Please try again - could not send your request (${res.status}).`);
  });
}

const parseRequest = (doc) => {
  const f = doc.fields || {};
  const g = (k) => f[k]?.stringValue || "";
  return { uid: doc.name.split("/").pop(), name: g("name"), phone: g("phone"), email: g("email"), area: g("area"), vehicle: g("vehicle"), status: g("status"), createdAt: g("createdAt") };
};

/** Login screen: this login's own rider request (with its own token), or null. */
export async function myRiderRequest(uid, idToken) {
  const res = await fetch(`${BASE_URL}/riderRequests/${uid}?key=${FIREBASE_API_KEY}`, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!res.ok) return null;
  return parseRequest(await res.json());
}

/** Owner: every rider request, newest first. */
export async function fetchRiderRequests() {
  const res = await authFetch(`${BASE_URL}/riderRequests?key=${FIREBASE_API_KEY}&pageSize=300`);
  if (res.status === 403) return [];
  if (!res.ok) throw new Error(`Could not load rider requests (${res.status}).`);
  return ((await res.json()).documents || []).map(parseRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function setRequestStatus(uid, status) {
  const res = await authFetch(`${BASE_URL}/riderRequests/${uid}?updateMask.fieldPaths=status&updateMask.fieldPaths=decidedAt&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { status: s(status), decidedAt: s(new Date().toISOString()) } }),
  });
  if (!res.ok) throw new Error(`Could not save (${res.status}).`);
}

/** Owner: approves - makes the rider's staff record (Delivery rider, every rider tick) so they can log in. */
export async function approveRiderRequest(r) {
  await saveStaff({ uid: r.uid, name: r.name, email: r.email, phone: r.phone, role: "Delivery rider", perms: ["delivery", ...RIDER_KEYS], active: true });
  await setRequestStatus(r.uid, "approved");
}

/** Owner: rejects - the rider sees "not approved" when they try to log in. */
export const rejectRiderRequest = (r) => setRequestStatus(r.uid, "rejected");
