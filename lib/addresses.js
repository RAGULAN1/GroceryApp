// Customer delivery addresses.
// Saved on the device (AsyncStorage "kadai_addresses") AND in the customer's account
// (users/<uid>.addresses, a JSON string), so they show up on every phone/computer.
// Address: { id, label: "Home" | "Work" | "Other", name, phone, address, house?, street?, landmark?, district?, area?, pincode, lat?, lng? }
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

const LOCAL_KEY = "kadai_addresses";
const MAX = 8;

const keyOf = (a) => `${(a.address || "").trim().toLowerCase().replace(/\s+/g, " ")}|${(a.pincode || "").trim()}`;

function clean(list) {
  const seen = new Set();
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !a.address || !a.pincode) continue;
    const k = keyOf(a);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      id: a.id || `a${Date.now().toString(36)}${out.length}`,
      label: a.label || "Home",
      name: a.name || "",
      phone: a.phone || "",
      address: a.address,
      ...(a.house ? { house: a.house } : {}),
      ...(a.street ? { street: a.street } : {}),
      ...(a.landmark ? { landmark: a.landmark } : {}),
      ...(a.district ? { district: a.district } : {}),
      ...(a.area ? { area: a.area } : {}),
      pincode: String(a.pincode),
      ...(Number.isFinite(a.lat) && Number.isFinite(a.lng) ? { lat: a.lat, lng: a.lng } : {}),
    });
  }
  return out.slice(0, MAX);
}

async function currentUid() {
  try {
    return JSON.parse((await AsyncStorage.getItem("kadai_user")) || "{}").uid || null;
  } catch {
    return null;
  }
}

/** Account addresses first, then any only on this device. */
export async function loadAddresses() {
  let local = [];
  try {
    local = JSON.parse((await AsyncStorage.getItem(LOCAL_KEY)) || "[]");
  } catch {}
  let cloud = [];
  const uid = await currentUid();
  if (uid) {
    try {
      const res = await authFetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}`);
      if (res.ok) cloud = JSON.parse((await res.json()).fields?.addresses?.stringValue || "[]");
    } catch {}
  }
  return clean([...cloud, ...local]);
}

/** Saves the whole list (device + account). */
export async function saveAddresses(list) {
  const cleaned = clean(list);
  await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(cleaned)).catch(() => {});
  const uid = await currentUid();
  if (uid) {
    await authFetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}&updateMask.fieldPaths=addresses`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { addresses: { stringValue: JSON.stringify(cleaned) } } }),
    }).catch(() => {});
  }
  return cleaned;
}

/** Puts this address at the top (updating it if the same address is already saved). */
export async function rememberAddress(addr, list) {
  const k = keyOf(addr);
  const old = list.find((a) => a.id === addr.id || keyOf(a) === k);
  const merged = { ...(old || {}), ...addr, id: old?.id || addr.id };
  return saveAddresses([merged, ...list.filter((a) => a !== old)]);
}

/** Link that opens the spot in the Google Maps app / website (free, no API key). */
export const googleMapsLink = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
