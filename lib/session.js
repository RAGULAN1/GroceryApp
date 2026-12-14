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

/** Adds the token fields from a Firebase Auth REST sign-in response to a stored record. */
export function withTokens(record, authResponse) {
  return {
    ...record,
    idToken: authResponse.idToken,
    refreshToken: authResponse.refreshToken,
    expiresAt: Date.now() + (parseInt(authResponse.expiresIn, 10) || 3600) * 1000,
  };
}

async function readSession() {
  for (const key of KEYS) {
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
