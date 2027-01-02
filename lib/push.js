// Notifications that arrive even when the website / app is closed (Web Push).
// The phone's browser gives us a "subscription"; we hand it to our free Cloudflare sender
// (push-worker/), which sends:
//   - to shops (role "shop"): each new order while the shop is open
//   - to the owner (role "admin"): each new order
//   - to customers (role "customer"): order placed, status changes, offers
// On iPhone this works only after "Add to Home Screen" (iOS 16.4+).
import { Platform } from "react-native";
import { getIdToken } from "./session";

export const PUSH_URL = "https://kadai-push.kadaiveedhi.workers.dev";
const VAPID_PUBLIC = "BGE6osxtQawUqB9pp-8D-R1s2digoKGpPwNAdx65jVEOx7vufqW51Ya7ZvqTLmKUGhyqek1DSR_DlxOupvYP3zU";

const web = () => Platform.OS === "web" && typeof window !== "undefined";
export const pushSupported = () => web() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const notificationsBlocked = () => pushSupported() && Notification.permission === "denied";

const keyBytes = (b64u) => {
  const s = b64u.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
};

async function call(path, body) {
  const token = await getIdToken();
  if (!token) throw new Error("Please log in first.");
  const res = await fetch(`${PUSH_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Notification service error (${res.status})`);
  return json;
}

async function registration() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready.then(() => reg);
}

/** This phone's push subscription (null when notifications are not on). */
export async function currentSubscription() {
  if (!pushSupported() || Notification.permission !== "granted") return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) || null;
}

/** Remembered per role on this device, so we know which switches are on. */
const flagKey = (role) => `kv_push_${role}`;
export const pushOnFor = (role) => web() && localStorage.getItem(flagKey(role)) === "1" && Notification.permission === "granted";

/**
 * Turns notifications on for a role ("shop" | "admin" | "customer"). Call from a button tap.
 * Returns true when on. Throws with a friendly message when not possible.
 */
export async function enablePush(role) {
  if (!pushSupported()) throw new Error("This browser cannot show notifications. On iPhone, first tap Share -> Add to Home Screen and open the app from there.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked. Allow them in the browser settings (🔒 next to the address), then try again.");
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) });
  await call("/subscribe", { subscription: sub.toJSON(), role });
  localStorage.setItem(flagKey(role), "1");
  call("/test", { role }).catch(() => {}); // a test notification right away, so they see it works
  return true;
}

/** Stops notifications for a role on this device (the browser subscription stays for other roles). */
export async function disablePush(role) {
  const sub = await currentSubscription();
  if (sub) await call("/unsubscribe", { endpoint: sub.endpoint, role }).catch(() => {});
  if (web()) localStorage.removeItem(flagKey(role));
}

/** After checkout: tell the shop(s), the owner and the customer. Never blocks the order. */
export const pushOrderPlaced = (orderIds) => call("/order-placed", { orderIds }).catch(() => null);

/** After a shop / the owner changes an order's status: tell the customer. */
export const pushOrderStatus = (orderPathOrId) => call("/order-status", { orderId: String(orderPathOrId).split("/").pop() }).catch(() => null);

/** Admin / staff assigned a delivery: tell the rider. */
export const pushRiderAssigned = (orderPathOrId) => call("/rider-assigned", { orderId: String(orderPathOrId).split("/").pop() }).catch(() => null);

/** Owner: sets a new temporary password on a seller / staff login (through our Cloudflare sender). */
export const resetLoginPassword = (uid, password) => call("/reset-password", { uid, password });

/** Customer: remind me about my monthly list on this day of the month (1-28). */
export const setMonthlyReminder = (day) => call("/monthly-reminder", { day });

/** Owner / staff made the cart from a customer's photo / voice list: tell the customer. */
export const pushListReady = (listId) => call("/list-ready", { listId }).catch(() => null);

/** Owner: send an offer to every customer with notifications on. Calls onProgress(sentSoFar). */
export async function pushOffer({ title, body, url }, onProgress) {
  let cursor = null;
  let sent = 0;
  let tried = 0;
  do {
    const r = await call("/offer", { title, body, url, cursor });
    sent += r.sent || 0;
    tried += r.tried || 0;
    cursor = r.cursor;
    onProgress?.(sent, tried);
  } while (cursor);
  return { sent, tried };
}

/** Owner: send a message to chosen customers (10 per call). Returns { sent, reached, tried }. */
export async function pushNudge(uids, { title, body, url = "/offers" }, onProgress) {
  const total = { sent: 0, reached: 0, tried: 0 };
  for (let i = 0; i < uids.length; i += 10) {
    const r = await call("/nudge", { uids: uids.slice(i, i + 10), title, body, url });
    total.sent += r.sent || 0;
    total.reached += r.reached || 0;
    total.tried += r.tried || 0;
    onProgress?.(total);
  }
  return total;
}

// ---------- the server's timed jobs (owner only): backups, daily summary, waiting orders, price check ----------

/** Runs a job now: "summary" | "pending" | "price". (A backup: backupNow.) */
export const runServerJob = (job) => call("/run-job", { job });

const SEEN = "kv_backup_seen";
const ASKED = "kv_backup_asked";

/** The daily backups on the server and the free limits: { backups, phones, reads, readLimit, readWarn, storage, saves, estimate }. */
export async function backupStatus(made) {
  const j = await call("/backup-list", {});
  const r = { ...j, backups: j.backups || [] };
  // made: the record of a backup that has just finished. The server's list can be a minute behind.
  const same = made && r.backups.find((b) => b.day === made.day);
  if (made && same?.set !== made.set && (made.status === "complete" || !same)) r.backups = [made, ...r.backups.filter((b) => b !== same)].sort((a, b) => b.day.localeCompare(a.day));
  if (web()) {
    localStorage.setItem(SEEN, JSON.stringify(r.backups));
    localStorage.setItem(ASKED, String(Date.now()));
  }
  return r;
}

/** The backups from the last answer this phone got (null = never asked), so that a stopped server is noticed too. */
export function seenBackups() {
  try {
    return web() ? JSON.parse(localStorage.getItem(SEEN) || "null") : null;
  } catch {
    return null;
  }
}
/** For the red bar: asks the server at most every 30 minutes. */
export async function checkBackups() {
  const seen = seenBackups();
  if (seen && web() && Date.now() - Number(localStorage.getItem(ASKED) || 0) < 30 * 60000) return seen;
  return backupStatus().then((r) => r.backups).catch(() => seen);
}

/** "Back up now": short runs on the server until it is finished. This page carries the place reached. Returns the day's record. */
export async function backupNow(onProgress) {
  let state = null;
  let failed = 0;
  for (let i = 0; i < 400; i++) {
    try {
      state = await call("/backup-step", { state });
      failed = 0;
    } catch (e) {
      // (a weak connection: the same run again)
      if (++failed >= 3) throw e;
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    if (state.finished) return state.mark;
    onProgress?.(state);
  }
  throw new Error("The backup did not finish. Please try again.");
}

/** Downloads one day's backup as a JSON file on this computer / phone. */
export async function downloadBackup(day) {
  const token = await getIdToken();
  if (!token) throw new Error("Please log in first.");
  const res = await fetch(`${PUSH_URL}/backup-file`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ day }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `kadai-veedhi-backup-${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
