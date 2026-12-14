// Firebase sign-in helpers that need the Firebase web SDK: Google login (free, in use)
// and mobile number login with SMS OTP (Firebase Phone Auth, website only - parked for now).
//
// How accounts work:
//   - The mobile number is the customer's identity. Firebase sends the OTP SMS
//     (needs the Blaze plan + "Phone" sign-in turned on in the Firebase console).
//   - The password is a backup: it is linked to the same account under a hidden login
//     name "91<mobile>@phone.kadaiveedhistore.com", so "mobile + password" works without SMS.
//   - The customer's real email (optional) is kept in users/<uid>.
// After login we copy the tokens into our own session (lib/session.js), like email login.
import { BASE_URL, FIREBASE_API_KEY, authFetch, withTokens } from "./session";

const CONFIG = {
  apiKey: FIREBASE_API_KEY,
  authDomain: "kadai-veedhi.firebaseapp.com",
  projectId: "kadai-veedhi",
  appId: "1:380682132082:web:d5892b06926e75e70940eb",
};

let authPromise = null;
/** Firebase Auth (loaded only when needed, kept in memory - our own session is the real one). */
function getPhoneAuth() {
  if (!authPromise) {
    authPromise = (async () => {
      const { initializeApp, getApps } = await import("firebase/app");
      const mod = await import("firebase/auth");
      const app = getApps().find((a) => a.name === "kv-phone") || initializeApp(CONFIG, "kv-phone");
      let auth;
      try {
        auth = mod.initializeAuth(app, { persistence: mod.inMemoryPersistence, popupRedirectResolver: mod.browserPopupRedirectResolver });
      } catch {
        auth = mod.getAuth(app);
      }
      auth.languageCode = "en";
      return { auth, mod };
    })();
  }
  return authPromise;
}

/** "98765 43210", "+91 9876543210", "09876543210" -> "9876543210" (or "" if not a valid Indian mobile). */
export function cleanMobile(text) {
  let d = String(text || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : "";
}

export const loginEmailFor = (mobile) => `91${mobile}@phone.kadaiveedhistore.com`;

/** Friendly text for Firebase errors. */
export function phoneAuthError(e) {
  const code = e?.code || e?.message || "";
  if (code.includes("invalid-phone-number")) return "Please enter a valid 10-digit mobile number.";
  if (code.includes("invalid-verification-code")) return "Wrong OTP. Please check the SMS and try again.";
  if (code.includes("code-expired")) return "This OTP has expired. Tap \"Resend OTP\".";
  if (code.includes("too-many-requests") || code.includes("TOO_MANY_ATTEMPTS")) return "Too many tries. Please wait a few minutes and try again.";
  if (code.includes("quota-exceeded")) return "OTP limit reached for today. Please use password login or try later.";
  if (code.includes("operation-not-allowed") || code.includes("billing-not-enabled"))
    return "Mobile OTP is not switched on yet. Please use \"Login with password\" for now.";
  if (code.includes("unauthorized-domain")) return "OTP is not allowed on this web address yet (shop owner: add it in Firebase → Authorized domains).";
  if (code.includes("captcha")) return "Security check failed. Please reload the page and try again.";
  if (code.includes("network")) return "No internet connection. Please try again.";
  if (code.includes("INVALID_LOGIN_CREDENTIALS") || code.includes("INVALID_PASSWORD") || code.includes("EMAIL_NOT_FOUND"))
    return "Wrong mobile number or password. You can also login with OTP.";
  return "Something went wrong. Please try again.";
}

let verifier = null;
/**
 * Sends the OTP SMS. containerId: id of an empty element on the page for the (invisible)
 * security check. Returns a "confirmation" to pass to confirmOtp().
 */
export async function sendOtp(mobile, containerId) {
  const { auth, mod } = await getPhoneAuth();
  if (verifier) {
    try {
      verifier.clear();
    } catch {}
    verifier = null;
  }
  const el = typeof document !== "undefined" ? document.getElementById(containerId) : null;
  if (el) el.innerHTML = "";
  verifier = new mod.RecaptchaVerifier(auth, containerId, { size: "invisible" });
  return mod.signInWithPhoneNumber(auth, `+91${mobile}`, verifier);
}

/** Checks the OTP. Returns { user, isNew, hasPassword, tokens } - tokens fit withTokens(). */
export async function confirmOtp(confirmation, code) {
  const { mod } = await getPhoneAuth();
  const result = await confirmation.confirm(String(code).trim());
  const info = mod.getAdditionalUserInfo(result);
  const user = result.user;
  return {
    user,
    isNew: !!info?.isNewUser,
    hasPassword: user.providerData.some((p) => p.providerId === "password"),
    tokens: await tokensOf(user),
  };
}

async function tokensOf(user) {
  const res = await user.getIdTokenResult();
  const secs = Math.max(60, Math.round((new Date(res.expirationTime).getTime() - Date.now()) / 1000));
  return { idToken: res.token, refreshToken: user.refreshToken, expiresIn: String(secs) };
}

/** Adds the backup password to the phone account (so "mobile + password" login works). */
export async function addPassword(user, mobile, password) {
  const { mod } = await getPhoneAuth();
  const cred = mod.EmailAuthProvider.credential(loginEmailFor(mobile), password);
  const res = await mod.linkWithCredential(user, cred);
  return tokensOf(res.user);
}

/** Changes the password of the signed-in customer (any login type). Uses the session token. */
export async function changePassword(idToken, password) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:update?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, password, returnSecureToken: true }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data;
}

/** "Mobile + password" login (no SMS). Returns the Firebase REST sign-in response. */
export async function passwordLogin(mobile, password) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: loginEmailFor(mobile), password, returnSecureToken: true }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data;
}

/**
 * "Continue with Google" (free). Opens Google's window and returns a sign-in result shaped
 * like the REST one: { localId, email, displayName, idToken, refreshToken, expiresIn }.
 * Needs "Google" turned on in Firebase -> Authentication -> Sign-in method.
 */
export async function googleSignIn() {
  const { auth, mod } = await getPhoneAuth();
  const provider = new mod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await mod.signInWithPopup(auth, provider);
  const u = result.user;
  const tokens = await tokensOf(u);
  await mod.signOut(auth).catch(() => {});
  return { localId: u.uid, email: (u.email || "").toLowerCase(), displayName: u.displayName || "", ...tokens };
}

/** Forget the in-memory Firebase login (our own session keeps the tokens). */
export async function endPhoneAuth() {
  try {
    const { auth, mod } = await getPhoneAuth();
    await mod.signOut(auth);
  } catch {}
}

/** Reads users/<uid> (after the session is stored). Returns plain fields or null. */
export async function fetchProfile(uid) {
  try {
    const res = await authFetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}`);
    if (!res.ok) return null;
    const f = (await res.json()).fields || {};
    const out = {};
    for (const [k, v] of Object.entries(f)) out[k] = v.stringValue ?? v.booleanValue ?? v.integerValue ?? null;
    return out;
  } catch {
    return null;
  }
}

/** Saves only the given fields of users/<uid> (others stay as they are). */
export async function saveProfile(uid, fields) {
  const keys = Object.keys(fields);
  const mask = keys.map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const body = { fields: {} };
  for (const k of keys) body.fields[k] = typeof fields[k] === "boolean" ? { booleanValue: fields[k] } : { stringValue: String(fields[k] ?? "") };
  try {
    await authFetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}&${mask}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {}
}

export { withTokens };
