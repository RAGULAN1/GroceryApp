// Delivery proof (PLAN.md): a 4-digit delivery code, or a photo.
// - At checkout the customer's code is saved privately in users/<uid>/codes/<orderId> (the rider can't read it).
// - The rider types the code the customer tells them (saved on the order as deliveryCode) or takes a photo
//   (deliveryProofs/<orderId>). Only the owner compares the code - see firestore.rules.
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

export const newDeliveryCode = () => String(1000 + Math.floor(Math.random() * 9000));

/** Customer: keep the code for each order part (same code for a multi-shop order). */
export async function saveMyCodes(uid, orderIds, code) {
  await Promise.all(
    orderIds.map((id) =>
      authFetch(`${BASE_URL}/users/${uid}/codes/${id}?key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { code: { stringValue: code } } }),
      }).catch(() => {}),
    ),
  );
}

/** Customer (own) / owner: the code of an order, or "". */
export async function codeOf(uid, orderId) {
  const res = await authFetch(`${BASE_URL}/users/${uid}/codes/${orderId}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) return "";
  return (await res.json()).fields?.code?.stringValue || "";
}

/** Rider: saves the delivery photo (data URI). */
export async function saveProofPhoto(orderId, dataUri) {
  if (dataUri.length > 900000) throw new Error("Photo is too big.");
  const res = await authFetch(`${BASE_URL}/deliveryProofs/${orderId}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { data: { stringValue: dataUri }, at: { stringValue: new Date().toISOString() } } }),
  });
  if (!res.ok) throw new Error(`Could not save the photo (${res.status})`);
}

/** Owner / rider / customer: the delivery photo of an order, or "". */
export async function proofPhoto(orderId) {
  const res = await authFetch(`${BASE_URL}/deliveryProofs/${orderId}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) return "";
  return (await res.json()).fields?.data?.stringValue || "";
}
