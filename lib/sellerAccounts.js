// Seller logins are created by Kadai Veedhi (Admin -> 🏪 Shops -> ➕ Add shop), not by sign-up.
// Login ID = the shop owner's mobile number (+ a temporary password the owner changes at first login).
// If the owner gives an email we use it (then "Forgot password" works by email); otherwise the
// login gets a private address s<mobile>@seller.kadaiveedhistore.com that nobody reads.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { claimMobile, deleteAccount, isEmail, sendPasswordReset, setDisplayName, signUpEmail, writeProfile } from "./emailAuth";
import { cleanMobile } from "./phoneAuth";
import { BASE_URL, FIREBASE_API_KEY, authFetch, getIdToken, withTokens } from "./session";
import { DEFAULT_CLOSE_AT, SHOP_FIELDS, adminUpdateShop } from "./shops";
import { resetLoginPassword } from "./push";
import { SITE_URL } from "../constants/store";

export const SELLER_EMAIL_DOMAIN = "seller.kadaiveedhistore.com";
export const placeholderEmail = (mobile) => `s${mobile}@${SELLER_EMAIL_DOMAIN}`;
export const hasRealEmail = (email) => isEmail(email) && !String(email).toLowerCase().endsWith(`@${SELLER_EMAIL_DOMAIN}`);
export const SIGNIN_LINK = `${SITE_URL}/shop-login`; // shop owners log in here (kept apart from the Admin login)

/** Easy to read out on the phone, e.g. "KV4821tm". */
export function makeTempPassword() {
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const pick = () => letters[Math.floor(Math.random() * letters.length)];
  return `KV${digits}${pick()}${pick()}`;
}

/** phoneIndex/<mobile> -> { uid, email } or null (public lookup of one number). */
async function phoneEntry(mobile) {
  const res = await fetch(`${BASE_URL}/phoneIndex/${mobile}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Could not check the mobile number. Please try again.");
  const f = (await res.json()).fields || {};
  return { uid: f.uid?.stringValue || "", email: f.email?.stringValue || "" };
}

const value = (v) => (typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { integerValue: String(v) } : { stringValue: String(v ?? "").trim() });

/** Admin: creates the approved shop record for a login (uid). */
async function createShopDoc(uid, form, { mustChangePassword }) {
  const now = new Date().toISOString();
  const fields = {};
  for (const k of [...SHOP_FIELDS, "shopType"]) if (form[k] !== undefined) fields[k] = value(form[k]);
  Object.assign(fields, {
    ownerUid: value(uid),
    status: value("approved"),
    open: value(false), // the shop taps "Open shop" when it is ready
    openUntilMs: value(0),
    closeAt: value(form.closeAt || DEFAULT_CLOSE_AT),
    mustChangePassword: value(!!mustChangePassword),
    createdBy: value("admin"),
    createdAt: value(now),
    approvedAt: value(now),
    updatedAt: value(now),
  });
  const res = await authFetch(`${BASE_URL}/shops/${uid}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (res.status === 409 || res.status === 400) throw new Error("This login already has a shop.");
  if (!res.ok) throw new Error(`Could not create the shop (${res.status}). Are you logged in as the owner?`);
}

/**
 * Admin: creates a seller login + approved shop.
 * form: { shopName, ownerName, mobile, email?, address, district, area, pincode, fssai, gstin, defaultDelivery, shopType, password }
 * Returns { loginId, password, linked } - linked = the mobile already had a customer account, now also a shop
 * (they keep their own password).
 */
export async function createSellerAccount(form) {
  const mobile = cleanMobile(form.mobile);
  if (!mobile) throw new Error("Please enter the shop owner's 10-digit mobile number.");
  if (form.email && !isEmail(form.email)) throw new Error("The email address is not valid (or leave it empty).");
  const shopForm = { ...form, mobile, email: hasRealEmail(form.email) ? form.email.trim() : "" };

  const existing = await phoneEntry(mobile);
  if (existing?.uid) {
    // Same person already shops with us: their login becomes a seller login too.
    await createShopDoc(existing.uid, { ...shopForm, email: shopForm.email || (hasRealEmail(existing.email) ? existing.email : "") }, { mustChangePassword: false });
    return { loginId: mobile, password: "", linked: true };
  }

  const password = form.password || makeTempPassword();
  if (password.length < 6) throw new Error("The password must be at least 6 characters.");
  const email = shopForm.email || placeholderEmail(mobile);
  const auth = await signUpEmail(email, password); // the new seller's own login (the admin stays logged in)
  try {
    await claimMobile(auth.idToken, auth.localId, mobile, email);
    await setDisplayName(auth.idToken, form.ownerName || form.shopName).catch(() => {});
    await writeProfile(auth.idToken, auth.localId, {
      uid: auth.localId,
      displayName: form.ownerName || form.shopName,
      phone: `+91${mobile}`,
      email,
      role: "seller",
      createdAt: new Date().toISOString(),
    });
    await createShopDoc(auth.localId, shopForm, { mustChangePassword: true });
  } catch (e) {
    // undo, so the admin can try again cleanly
    await fetch(`${BASE_URL}/phoneIndex/${mobile}?key=${FIREBASE_API_KEY}`, { method: "DELETE", headers: { Authorization: `Bearer ${auth.idToken}` } }).catch(() => {});
    await deleteAccount(auth.idToken).catch(() => {});
    throw e;
  }
  return { loginId: mobile, password, linked: false };
}

/** WhatsApp message with the seller's login details. */
export function loginMessage({ shopName, ownerName }, { loginId, password, linked }) {
  return [
    `🏪 *${shopName}* is now on Kadai Veedhi!`,
    "",
    `Hello ${ownerName || ""},`.trim(),
    "Your seller login:",
    `🔗 ${SIGNIN_LINK}`,
    `📱 Login ID: ${loginId}`,
    linked ? "🔑 Password: the same password you already use on Kadai Veedhi" : `🔑 Password: ${password}`,
    linked ? "" : "(You will set your own password when you log in first.)",
    "",
    "Every morning tap 🟢 *Open shop* - you will get a notification for every new order.",
    "Use 🧾 *Billing* for your shop counter bills too.",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
}

/** Admin: sends a "reset password" email, when the shop has a real email. */
export async function resetSellerPassword(shop) {
  if (!hasRealEmail(shop.email)) {
    throw new Error("This shop has no email, so a reset email cannot be sent. Use 🔑 New temporary password instead.");
  }
  await sendPasswordReset(shop.email);
}

/**
 * Admin: sets a new temporary password on a seller's login (no email / SMS needed) and makes them
 * choose their own password at the next login. Returns the temporary password to send them.
 */
export async function newTempPasswordForShop(shop) {
  const password = makeTempPassword();
  await resetLoginPassword(shop.id, password);
  await adminUpdateShop(shop.id, { mustChangePassword: true });
  return password;
}

/** Seller (logged in): sets their own password. Keeps them logged in with the new tokens. */
export async function changeMyPassword(newPassword) {
  if (String(newPassword).length < 6) throw new Error("The password must be at least 6 characters.");
  const idToken = await getIdToken();
  if (!idToken) throw new Error("Please log in again.");
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:update?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, password: newPassword, returnSecureToken: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.idToken) {
    const code = data?.error?.message || "";
    throw new Error(code.startsWith("CREDENTIAL_TOO_OLD") ? "Please log out and log in again, then set the password." : code.startsWith("WEAK_PASSWORD") ? "Please choose a stronger password (at least 6 characters)." : "Could not change the password.");
  }
  const raw = await AsyncStorage.getItem("kadai_user");
  const user = raw ? JSON.parse(raw) : {};
  await AsyncStorage.setItem("kadai_user", JSON.stringify(withTokens(user, data)));
}

/** Login screen: the shop record of a login (with that login's own token), or null. */
export async function shopOfLogin(uid, idToken) {
  const res = await fetch(`${BASE_URL}/shops/${uid}?key=${FIREBASE_API_KEY}`, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!res.ok) return null;
  const f = (await res.json()).fields || {};
  return { status: f.status?.stringValue || "", shopName: f.shopName?.stringValue || "" };
}
