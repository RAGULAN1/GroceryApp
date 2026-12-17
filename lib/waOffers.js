// WhatsApp offers (PLAN.md): ON for every customer by default. users/<uid>.waOffers = false only when the
// customer unticks "Send me offers on WhatsApp" (they can tick it again any time). The owner sends with free wa.me links.
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";

export async function getWaOffers() {
  const uid = await myUid();
  if (!uid) return true;
  const res = await authFetch(`${BASE_URL}/users/${uid}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) return true;
  return (await res.json()).fields?.waOffers?.booleanValue !== false;
}

export async function setWaOffers(on) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const res = await authFetch(`${BASE_URL}/users/${uid}?updateMask.fieldPaths=waOffers&updateMask.fieldPaths=waOffersAt&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { waOffers: { booleanValue: !!on }, waOffersAt: { stringValue: new Date().toISOString() } } }),
  });
  if (!res.ok) throw new Error(`Could not save (${res.status})`);
  return !!on;
}
