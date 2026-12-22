// Delivery riders (staff with "🛵 Delivery rider" access): their assigned orders, picked up / delivered.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

/** The logged-in rider ({ uid, displayName, perms }) or null. perms are read fresh (the owner may have changed their role). */
export async function myRider() {
  try {
    const a = JSON.parse((await AsyncStorage.getItem("kadai_rider")) || (await AsyncStorage.getItem("kadai_admin")) || "null");
    if (!(a?.isStaff && (a.perms || []).includes("delivery"))) return null;
    try {
      const res = await authFetch(`${BASE_URL}/staff/${a.uid}?key=${FIREBASE_API_KEY}`);
      if (res.ok) {
        const perms = ((await res.json()).fields?.perms?.arrayValue?.values || []).map((x) => x.stringValue);
        if (perms.includes("delivery")) return { ...a, perms };
      }
    } catch {
      // offline: use the saved ticks
    }
    return a;
  } catch {
    return null;
  }
}

const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? "";

/** Orders assigned to this rider (newest first). */
export async function fetchMyDeliveries(uid) {
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "orders" }],
        where: { fieldFilter: { field: { fieldPath: "riderUid" }, op: "EQUAL", value: { stringValue: uid } } },
        limit: 300,
      },
    }),
  });
  if (!res.ok) throw new Error(`Could not load your deliveries (${res.status}).`);
  return (await res.json())
    .filter((r) => r.document)
    .map((r) => {
      const f = r.document.fields || {};
      let items = [];
      try {
        items = JSON.parse(v(f, "items") || "[]");
      } catch {}
      return {
        id: r.document.name.split("/").pop(),
        path: r.document.name,
        status: v(f, "status") || "Placed",
        name: v(f, "name"),
        phone: v(f, "phone"),
        address: v(f, "address"),
        area: v(f, "area"),
        location: v(f, "location"),
        total: Number(v(f, "total")) || 0,
        paymentMethod: v(f, "paymentMethod"),
        selectedSlot: v(f, "selectedSlot"),
        createdAt: v(f, "createdAt"),
        assignedAt: v(f, "assignedAt"),
        deliveredAt: v(f, "deliveredAt"),
        hasCode: f.hasCode?.booleanValue === true,
        shopId: v(f, "shopId"),
        shopName: v(f, "shopName"),
        groupId: v(f, "groupId"),
        groupSize: Number(v(f, "groupSize")) || 0,
        items,
      };
    })
    .sort((a, b) => String(b.assignedAt || b.createdAt).localeCompare(String(a.assignedAt || a.createdAt)));
}

/** Rider: "Out for Delivery" (picked up) or "Delivered" (+ cash collected on cash orders). */
export async function setDeliveryStatus(path, status, cashCollected, proof) {
  const now = new Date().toISOString();
  const fields = { status: { stringValue: status }, [status === "Delivered" ? "deliveredAt" : "pickedUpAt"]: { stringValue: now } };
  if (proof?.code) fields.deliveryCode = { stringValue: proof.code };
  if (proof?.type) fields.proofType = { stringValue: proof.type };
  if (status === "Delivered" && cashCollected > 0) fields.cashCollected = { integerValue: String(Math.round(cashCollected)) };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`https://firestore.googleapis.com/v1/${path}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Could not update (${res.status}).`);
}

/** Google Maps link: directions to a map pin, else a search for the address. */
export const mapsLink = (location, address) =>
  location ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || "")}`;
