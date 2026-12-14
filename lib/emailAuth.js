// Free customer accounts: email + password, with the email verified by a link
// (Firebase sends it at no cost). The mobile number is saved and can be used to log in:
// phoneIndex/<mobile> = { uid, email } maps a mobile number to the account's email.
// (SMS OTP login is ready in screens/LoginOtpScreen.jsx for when SMS is paid for.)
import { BASE_URL, FIREBASE_API_KEY } from "./session";

const IDT = "https://identitytoolkit.googleapis.com/v1/accounts";

async function call(path, body) {
  const res = await fetch(`${IDT}:${path}?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "ERROR");
  return data;
}

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());

/** Friendly text for Firebase error codes. */
export function authErrorText(e) {
  const m = String(e?.message || e || "");
  if (m.includes("EMAIL_EXISTS")) return "This email already has an account. Please login.";
  if (m.includes("INVALID_LOGIN_CREDENTIALS") || m.includes("INVALID_PASSWORD") || m.includes("EMAIL_NOT_FOUND")) return "Wrong mobile number / email or password.";
  if (m.includes("WEAK_PASSWORD")) return "Password must be at least 6 characters.";
  if (m.includes("INVALID_EMAIL")) return "Please check your email address.";
  if (m.includes("TOO_MANY_ATTEMPTS")) return "Too many tries. Please wait a few minutes and try again.";
  if (m.includes("USER_DISABLED")) return "This account is turned off. Please contact the shop.";
  if (m.includes("MOBILE_TAKEN")) return "This mobile number is already registered. Please login.";
  if (m.includes("NO_MOBILE")) return "No account found with this mobile number. Please sign up, or login with your email.";
  if (m.includes("Failed to fetch") || m.includes("Network")) return "No internet connection. Please try again.";
  return "Something went wrong. Please try again.";
}

export const signUpEmail = (email, password) => call("signUp", { email: email.trim(), password, returnSecureToken: true });
export const signInEmail = (email, password) => call("signInWithPassword", { email: email.trim(), password, returnSecureToken: true });
export const setDisplayName = (idToken, displayName) => call("update", { idToken, displayName, returnSecureToken: false });
export const sendVerifyEmail = (idToken) => call("sendOobCode", { requestType: "VERIFY_EMAIL", idToken });
export const deleteAccount = (idToken) => call("delete", { idToken });
export const sendPasswordReset = (email) => call("sendOobCode", { requestType: "PASSWORD_RESET", email: email.trim() });

/** True when the account's email has been verified (link clicked). */
export async function isEmailVerified(idToken) {
  const data = await call("lookup", { idToken });
  return !!data.users?.[0]?.emailVerified;
}

/** Email of the account that owns this mobile number, or null. */
export async function emailForMobile(mobile) {
  const res = await fetch(`${BASE_URL}/phoneIndex/${mobile}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Network");
  const f = (await res.json()).fields || {};
  return f.email?.stringValue || null;
}

/** Reserves the mobile number for this account (fails with MOBILE_TAKEN if someone has it). */
export async function claimMobile(idToken, uid, mobile, email) {
  const res = await fetch(`${BASE_URL}/phoneIndex/${mobile}?key=${FIREBASE_API_KEY}&currentDocument.exists=false`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ fields: { uid: { stringValue: uid }, email: { stringValue: email.trim().toLowerCase() } } }),
  });
  if (!res.ok) throw new Error(res.status === 400 || res.status === 403 || res.status === 409 ? "MOBILE_TAKEN" : "Network");
}

/** Writes the given fields of users/<uid> with an explicit token (before the session is stored). */
export async function writeProfile(idToken, uid, fields) {
  const keys = Object.keys(fields);
  const mask = keys.map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const body = { fields: {} };
  for (const k of keys) body.fields[k] = typeof fields[k] === "boolean" ? { booleanValue: fields[k] } : { stringValue: String(fields[k] ?? "") };
  await fetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}&${mask}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  }).catch(() => {});
}

/** Reads users/<uid> with an explicit token. Plain fields or null. */
export async function readProfile(idToken, uid) {
  try {
    const res = await fetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!res.ok) return null;
    const f = (await res.json()).fields || {};
    const out = {};
    for (const [k, v] of Object.entries(f)) out[k] = v.stringValue ?? v.booleanValue ?? null;
    return out;
  } catch {
    return null;
  }
}
