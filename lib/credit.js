// Credit book (khata) - PLAN.md Phase 1. Monthly credit for approved families (Kadai Veedhi's own store).
// Firestore:
//   credit/<customer uid>            { name, phone, active, limit, dueDay (1-28), balance, updatedAt }
//   credit/<customer uid>/entries/*  { type: "purchase" | "payment", amount, orderId, note, at }
// Only the owner writes (firestore.rules); each customer can read their own book.
// Reminders are free: a wa.me message in Tamil with a pay link (lib/upi.js) - the owner taps Send.
import { whatsappLink } from "./orderText";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";
import { SITE_URL } from "../constants/store";

export const CREDIT_METHOD = "Credit book";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? f?.[k]?.booleanValue ?? "";

function bookOf(doc) {
  const f = doc.fields || {};
  return {
    uid: doc.name.split("/").pop(),
    name: v(f, "name"),
    phone: v(f, "phone"),
    active: f.active?.booleanValue === true,
    limit: Number(v(f, "limit")) || 0,
    dueDay: Number(v(f, "dueDay")) || 10,
    balance: Number(v(f, "balance")) || 0,
    updatedAt: v(f, "updatedAt"),
  };
}

const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);

/** The customer's own book (or any book, for the owner). null when there is none. */
export async function fetchBook(uid) {
  const res = await authFetch(`${BASE_URL}/credit/${uid}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw await errorOf(res, "Could not load the credit book");
  return bookOf(await res.json());
}

/** Owner: every credit book. */
export async function fetchBooks() {
  const res = await authFetch(`${BASE_URL}/credit?pageSize=500&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load credit books");
  return ((await res.json()).documents || []).map(bookOf).sort((a, b) => b.balance - a.balance);
}

/** Owner: open / change a family's book (limit, due day, on / off). */
export async function saveBook(uid, { name, phone, active, limit, dueDay }) {
  const fields = {
    name: { stringValue: String(name || "") },
    phone: { stringValue: String(phone || "") },
    active: { booleanValue: !!active },
    limit: { integerValue: String(Math.max(0, Math.round(Number(limit) || 0))) },
    dueDay: { integerValue: String(Math.min(28, Math.max(1, Math.round(Number(dueDay) || 10)))) },
    updatedAt: { stringValue: new Date().toISOString() },
  };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/credit/${uid}?${mask}&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save the credit book");
  return bookOf(await res.json());
}

/** Owner: adds a purchase (+) or a payment (-) and changes the balance in one go. */
export async function addEntry(uid, { type, amount, orderId = "", note = "" }) {
  const amt = Math.round(Number(amount) || 0);
  if (!(amt > 0)) throw new Error("Type the amount.");
  const id = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${DOC_ROOT}/credit/${uid}/entries/${id}`,
            fields: { type: { stringValue: type }, amount: { integerValue: String(amt) }, orderId: { stringValue: orderId }, note: { stringValue: String(note).slice(0, 120) }, at: { stringValue: new Date().toISOString() } },
          },
          currentDocument: { exists: false },
        },
        { transform: { document: `${DOC_ROOT}/credit/${uid}`, fieldTransforms: [{ fieldPath: "balance", increment: { integerValue: String(type === "payment" ? -amt : amt) } }] } },
      ],
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return Number((await res.json()).writeResults?.[1]?.transformResults?.[0]?.integerValue) || 0;
}

/** A book's purchases and payments, newest first. */
export async function fetchEntries(uid) {
  const res = await authFetch(`${BASE_URL}/credit/${uid}/entries?pageSize=300&key=${FIREBASE_API_KEY}`);
  if (!res.ok) return [];
  return ((await res.json()).documents || [])
    .map((d) => ({ id: d.name.split("/").pop(), type: v(d.fields, "type"), amount: Number(v(d.fields, "amount")) || 0, orderId: v(d.fields, "orderId"), note: v(d.fields, "note"), at: v(d.fields, "at") }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Next due date for a due day (this month, or next month when it has passed). */
export function nextDue(dueDay, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), dueDay);
  if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setMonth(d.getMonth() + 1);
  return d;
}
/** "due" (today or within 2 days), "overdue" (past this month's due day with a balance), or "". */
export function dueState(book, now = new Date()) {
  if (!(book.balance > 0)) return "";
  const today = now.getDate();
  if (today > book.dueDay) return "overdue";
  if (book.dueDay - today <= 2) return "due";
  return "";
}

/** Pay link (our site's /pay page with the UPI button + QR - WhatsApp can't open upi:// links). */
export const payPageLink = (amount, note) => `${SITE_URL}/pay?am=${Math.round(amount)}&note=${encodeURIComponent(note)}`;

/** Tamil + English reminder on WhatsApp, with the pay link. */
export function reminderLink(book, shopName = "Kadai Veedhi") {
  const due = nextDue(book.dueDay).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const text = [
    `🙏 வணக்கம் ${book.name || ""},`,
    `${shopName} கடன் புத்தகம்: நிலுவைத் தொகை ₹${book.balance}. கடைசி நாள்: ${due}.`,
    `Credit book balance: ₹${book.balance}. Due date: ${due}.`,
    "",
    `💳 UPI மூலம் செலுத்த / Pay by UPI: ${payPageLink(book.balance, `Credit ${book.name || ""}`.trim())}`,
    "",
    "நன்றி! Thank you!",
  ].join("\n");
  return whatsappLink(text, book.phone);
}
