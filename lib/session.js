// Signed-in session for Firebase REST calls.
//
// Login stores the Firebase ID token + refresh token with the user/admin record.
// authFetch() attaches "Authorization: Bearer <idToken>" so Firestore security rules
// know who is asking (request.auth). Tokens last 1 hour and are refreshed here.
import AsyncStorage from "@react-native-async-storage/async-storage";

export const FIREBASE_API_KEY = "AIzaSyAsJs5DYiCone1Nvo4mDem9mWvt-3ZZZLQ";
export const PROJECT_ID = "kadai-veedhi";
export const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const KEYS = ["kadai_admin", "kadai_user"];
const RIDER_KEY = "kadai_rider"; // delivery riders (/rider-login), kept apart from the Admin login

/** Adds the token fields from a Firebase Auth REST sign-in response to a stored record. */
export function withTokens(record, authResponse) {
  return {
    ...record,
    idToken: authResponse.idToken,
    refreshToken: authResponse.refreshToken,
    expiresAt: Date.now() + (parseInt(authResponse.expiresIn, 10) || 3600) * 1000,
  };
}

// Admin and the rider screen use the staff login (kadai_admin) first.
const onAdminPage = () => typeof window !== "undefined" && /^\/(admin|rider|delivery)/.test(window.location?.pathname || "");
const onRiderPage = () => typeof window !== "undefined" && /^\/(rider|delivery)(\/|$)/.test(window.location?.pathname || "");

// Admin pages use only the admin/staff login (never a shop / customer login saved in the same browser -
// that gave "Missing or insufficient permissions" on Admin -> Shops). The shop (customer) pages use the
// customer login first. (With both saved in one browser, orders must be placed with the customer's own key.)
async function readSession() {
  // rider pages: the rider login, or an older one saved as kadai_admin
  const keys = onRiderPage() ? [RIDER_KEY, "kadai_admin"] : onAdminPage() ? ["kadai_admin"] : [...KEYS].reverse();
  for (const key of keys) {
    const raw = await AsyncStorage.getItem(key);
    if (raw) {
      try {
        return { key, data: JSON.parse(raw) };
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** True when the stored login has tokens (older logins from before this change don't). */
export async function hasValidSession() {
  const s = await readSession();
  return !!s?.data?.refreshToken;
}

// Customer login check for the shop pages, cached for a few minutes per browser tab.
let customerCheck = { at: 0, token: "", ok: false };
const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * True only when a *customer* is logged in and Firebase still accepts the login.
 * An Admin/staff login does not count here (the shop asks them to log in as a customer),
 * and a login whose account was deleted or blocked is removed.
 * If the internet is down we trust the saved login.
 */
export async function hasCustomerSession({ force = false } = {}) {
  const raw = await AsyncStorage.getItem("kadai_user");
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {}
  if (!data?.refreshToken) return false;
  if (!force && customerCheck.token === data.refreshToken && Date.now() - customerCheck.at < CHECK_EVERY_MS) return customerCheck.ok;
  try {
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(data.refreshToken)}`,
    });
    const json = await res.json().catch(() => ({}));
    if (json.id_token) {
      const updated = {
        ...data,
        idToken: json.id_token,
        refreshToken: json.refresh_token || data.refreshToken,
        expiresAt: Date.now() + (parseInt(json.expires_in, 10) || 3600) * 1000,
      };
      await AsyncStorage.setItem("kadai_user", JSON.stringify(updated));
      customerCheck = { at: Date.now(), token: updated.refreshToken, ok: true };
      return true;
    }
    if (res.status >= 400 && res.status < 500) {
      // USER_NOT_FOUND / USER_DISABLED / INVALID_REFRESH_TOKEN / TOKEN_EXPIRED: the login is no good.
      await AsyncStorage.removeItem("kadai_user");
      customerCheck = { at: Date.now(), token: "", ok: false };
      return false;
    }
    return true; // server problem: don't lock the customer out
  } catch {
    return true; // offline: trust the saved login
  }
}

/** Current ID token, refreshed if it expires within a minute. Null when not signed in. */
export async function getIdToken() {
  const s = await readSession();
  if (!s?.data?.refreshToken) return null;
  const { data, key } = s;
  if (data.idToken && data.expiresAt && data.expiresAt - Date.now() > 60_000) return data.idToken;

  try {
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(data.refreshToken)}`,
    });
    const json = await res.json();
    if (!json.id_token) return null;
    const updated = {
      ...data,
      idToken: json.id_token,
      refreshToken: json.refresh_token || data.refreshToken,
      expiresAt: Date.now() + (parseInt(json.expires_in, 10) || 3600) * 1000,
    };
    await AsyncStorage.setItem(key, JSON.stringify(updated));
    return updated.idToken;
  } catch {
    return null;
  }
}

/** fetch() that sends the signed-in user's token to Firestore. */
export async function authFetch(url, options = {}) {
  const token = await getIdToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...options, headers });
}
