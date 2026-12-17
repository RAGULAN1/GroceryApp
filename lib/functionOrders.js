// Bulk function orders with an advance payment (PLAN.md Phase 2): weddings, temple functions, parties.
// Firestore functionOrders/<id> = { userId, name, phone, event, eventDate (YYYY-MM-DD), people, items, address,
//   status: "new" | "quoted" | "advancePaid" | "delivered" | "cancelled",
//   quoteTotal, advance (₹, set by the owner), ownerNote, createdAt, quotedAt, advancePaidAt }
// Free: the customer pays the advance by UPI link / QR; the owner marks it received.
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";

export const EVENTS = [
  ["wedding", "💍 Wedding", "💍 திருமணம்"],
  ["temple", "🛕 Temple function", "🛕 கோவில் விழா"],
  ["birthday", "🎂 Birthday / party", "🎂 பிறந்தநாள் / விருந்து"],
  ["other", "🎉 Other function", "🎉 மற்ற விழா"],
];
export const eventLabel = (k, ta) => {
  const e = EVENTS.find(([key]) => key === k) || EVENTS[3];
  return ta ? e[2] : e[1];
};
export const STATUS = {
  new: ["⏳ Waiting for price", "⏳ விலைக்காகக் காத்திருக்கிறது"],
  quoted: ["💰 Price ready - pay advance", "💰 விலை தயார் - முன்பணம் செலுத்தவும்"],
  advancePaid: ["✅ Advance paid - order confirmed", "✅ முன்பணம் பெறப்பட்டது - ஆர்டர் உறுதி"],
  delivered: ["📦 Delivered", "📦 டெலிவரி செய்யப்பட்டது"],
  cancelled: ["✕ Cancelled", "✕ ரத்து செய்யப்பட்டது"],
};

const v = (f, k) => f?.[k]?.stringValue ?? "";
const num = (f, k) => Number(f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? 0) || 0;
const parse = (d) => {
  const f = d.fields || {};
  return {
    id: d.name.split("/").pop(),
    path: d.name,
    userId: v(f, "userId"),
    name: v(f, "name"),
    phone: v(f, "phone"),
    event: v(f, "event"),
    eventDate: v(f, "eventDate"),
    people: num(f, "people"),
    items: v(f, "items"),
    address: v(f, "address"),
    status: v(f, "status") || "new",
    quoteTotal: num(f, "quoteTotal"),
    advance: num(f, "advance"),
    ownerNote: v(f, "ownerNote"),
    createdAt: v(f, "createdAt"),
  };
};
const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);

/** Customer: asks for a function order price. */
export async function sendFunctionOrder({ name, phone, event, eventDate, people, items, address }) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const fields = {
    userId: { stringValue: uid },
    name: { stringValue: String(name || "").trim().slice(0, 80) },
    phone: { stringValue: String(phone || "").replace(/\D/g, "").slice(-10) },
    event: { stringValue: EVENTS.some(([k]) => k === event) ? event : "other" },
    eventDate: { stringValue: eventDate },
    people: { integerValue: String(Math.max(0, Math.round(Number(people) || 0))) },
    items: { stringValue: String(items || "").slice(0, 3000) },
    address: { stringValue: String(address || "").slice(0, 300) },
    status: { stringValue: "new" },
    createdAt: { stringValue: new Date().toISOString() },
  };
  const res = await authFetch(`${BASE_URL}/functionOrders?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not send");
  return parse(await res.json());
}

/** Customer: my function orders (newest first). */
export async function myFunctionOrders() {
  const uid = await myUid();
  if (!uid) return [];
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "functionOrders" }], where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 30 } }),
  });
  if (!res.ok) return [];
  return (await res.json()).filter((r) => r.document).map((r) => parse(r.document)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Owner: every function order (newest first). */
export async function fetchFunctionOrders() {
  const res = await authFetch(`${BASE_URL}/functionOrders?pageSize=200&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load function orders");
  return ((await res.json()).documents || []).map(parse).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Owner: changes a function order (price, advance, note, status). */
export async function updateFunctionOrder(path, changes) {
  const fields = {};
  for (const [k, val] of Object.entries(changes)) fields[k] = typeof val === "number" ? { integerValue: String(Math.round(val)) } : { stringValue: String(val) };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`https://firestore.googleapis.com/v1/${path}?${mask}&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
}

/** WhatsApp message to the customer with the price and the advance pay link (Tamil + English). */
export function quoteMessage(o, shopName, site) {
  const date = o.eventDate.split("-").reverse().join("-");
  const lines = [
    `🎉 ${shopName} - ${eventLabel(o.event, true)} / ${eventLabel(o.event, false)} (${date})`,
    "",
    `மொத்த விலை / Total price: ₹${o.quoteTotal}`,
    `முன்பணம் / Advance: ₹${o.advance}`,
  ];
  if (o.ownerNote) lines.push("", o.ownerNote);
  lines.push("", `முன்பணம் செலுத்த / Pay the advance by UPI: ${site}/pay?am=${o.advance}&note=${encodeURIComponent(`Function ${o.id.slice(0, 6)}`)}`);
  lines.push("முன்பணம் கிடைத்தவுடன் ஆர்டர் உறுதி செய்யப்படும். / The order is confirmed once the advance is received.");
  return lines.join("\n");
}
