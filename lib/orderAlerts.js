// New-order alerts for the seller dashboard (free, no server): while the dashboard / installed app
// is open (even in the background), a new order rings a sound and shows a phone notification.
// When the app is fully closed nothing can arrive - that needs a paid push server.
import { Platform } from "react-native";

const web = () => Platform.OS === "web" && typeof window !== "undefined";
export const alertsSupported = () => web() && "Notification" in window;
export const alertsOn = () => alertsSupported() && Notification.permission === "granted";
export const alertsBlocked = () => alertsSupported() && Notification.permission === "denied";

let audio = null;
function audioCtx() {
  if (!web()) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audio) audio = new Ctx();
  return audio;
}

/** Ask permission for notifications (must be called from a button tap; it also unlocks the sound). */
export async function enableAlerts() {
  const ctx = audioCtx();
  if (ctx?.state === "suspended") await ctx.resume().catch(() => {});
  if (!alertsSupported()) return false;
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission().catch(() => "denied")) === "granted";
}

/** "Ding-ding-ding" (three short beeps). */
export function ring() {
  const ctx = audioCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  [0, 0.35, 0.7].forEach((at) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.28);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + at);
    o.stop(ctx.currentTime + at + 0.3);
  });
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
}

/** Phone / computer notification (through the service worker, which Android needs). */
export async function notify(title, body, url = "/seller") {
  if (!alertsOn()) return;
  const options = { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: "kv-new-order", renotify: true, vibrate: [300, 150, 300], data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(title, options);
  } catch {}
  try {
    new Notification(title, options);
  } catch {}
}

/** Shows "(2) 🔔" in front of the browser tab title, or removes it with 0. */
export function setTitleCount(n) {
  if (!web()) return;
  const base = document.title.replace(/^\(\d+\) 🔔 /, "");
  document.title = n > 0 ? `(${n}) 🔔 ${base}` : base;
}
