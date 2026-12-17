// Order by photo of a handwritten list or a voice note (PLAN.md "Photo or voice order").
// Firestore listOrders/<id> = { userId, name, phone, note, photo (jpeg data URI), voice (audio data URI),
//   status: "new" | "ready" | "ordered", cart (cart items JSON, built by the owner), createdAt, readyAt }
// The owner reads the photo / plays the voice note and builds the cart; the customer reviews and orders.
// Free: no OCR / speech service - photos are shrunk and voice notes kept short (Firestore limit 1 MB).
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";

const v = (f, k) => f?.[k]?.stringValue ?? "";
const parse = (d) => {
  const f = d.fields || {};
  let cart = [];
  try {
    cart = JSON.parse(v(f, "cart") || "[]");
  } catch {}
  return { id: d.name.split("/").pop(), path: d.name, userId: v(f, "userId"), name: v(f, "name"), phone: v(f, "phone"), note: v(f, "note"), photo: v(f, "photo"), voice: v(f, "voice"), status: v(f, "status") || "new", cart, createdAt: v(f, "createdAt"), readyAt: v(f, "readyAt") };
};
const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);

/** Customer: sends a list (photo and/or voice note and/or typed note). */
export async function sendListOrder({ name, phone, note, photo, voice }) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  if (!photo && !voice && !String(note || "").trim()) throw new Error("Add a photo, a voice note or type your list.");
  const size = (photo || "").length + (voice || "").length;
  if (size > 950000) throw new Error("The photo / voice note is too big. Please take a smaller photo or a shorter voice note.");
  const fields = {
    userId: { stringValue: uid },
    name: { stringValue: String(name || "").trim() },
    phone: { stringValue: String(phone || "").replace(/\D/g, "").slice(-10) },
    note: { stringValue: String(note || "").slice(0, 1000) },
    photo: { stringValue: photo || "" },
    voice: { stringValue: voice || "" },
    status: { stringValue: "new" },
    cart: { stringValue: "[]" },
    createdAt: { stringValue: new Date().toISOString() },
  };
  const res = await authFetch(`${BASE_URL}/listOrders?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not send your list");
  return parse(await res.json());
}

/** Customer: my lists (newest first). */
export async function myListOrders() {
  const uid = await myUid();
  if (!uid) return [];
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "listOrders" }], where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 50 } }),
  });
  if (!res.ok) return [];
  return (await res.json()).filter((r) => r.document).map((r) => parse(r.document)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Owner: every list (newest first). */
export async function fetchListOrders() {
  const res = await authFetch(`${BASE_URL}/listOrders?pageSize=200&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load lists");
  return ((await res.json()).documents || []).map(parse).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Owner: saves the cart built from the list ("ready" = sent to the customer). */
export async function saveListCart(path, cart, ready) {
  const fields = { cart: { stringValue: JSON.stringify(cart) }, ...(ready ? { status: { stringValue: "ready" }, readyAt: { stringValue: new Date().toISOString() } } : {}) };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`https://firestore.googleapis.com/v1/${path}?${mask}&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
}

/** Customer: marks their list as ordered (after putting it in the cart). */
export async function markListOrdered(path) {
  await authFetch(`https://firestore.googleapis.com/v1/${path}?updateMask.fieldPaths=status&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { status: { stringValue: "ordered" } } }),
  }).catch(() => {});
}

// ---------- voice note (browser MediaRecorder, free) ----------

export const canRecord = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== "undefined";

/** Starts recording; returns { stop(): Promise<dataURI> }. Low bit-rate so a minute stays small. */
export async function startRecording(maxSeconds = 60) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"].find((t) => window.MediaRecorder.isTypeSupported?.(t)) || "";
  const rec = new window.MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 16000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    };
  });
  rec.start();
  const timer = setTimeout(() => rec.state === "recording" && rec.stop(), maxSeconds * 1000);
  return {
    stop: () => {
      clearTimeout(timer);
      if (rec.state === "recording") rec.stop();
      return done;
    },
    done,
  };
}
