// Kadai Veedhi push sender (Cloudflare Worker, free plan).
// Sends phone/computer notifications even when the website / app is closed:
//   - shops: every new order (only while the shop is open)
//   - the owner (Admin): every new order
//   - customers: "order placed", status changes, and offers sent from Admin
// Browser subscriptions are kept in Workers KV (binding SUBS). Every request carries the caller's
// Firebase login token; we check it with Firebase and read orders/shops with the caller's own
// token, so Firestore security rules still decide what each person may see.
//
// Secrets / vars (wrangler.toml + `wrangler secret put VAPID_PRIVATE_JWK`):
//   VAPID_PUBLIC, VAPID_PRIVATE_JWK, FIREBASE_API_KEY, PROJECT_ID, ADMIN_EMAIL, ALLOWED_ORIGINS
//   SA_EMAIL + SA_PRIVATE_KEY (secrets): a Google service account with only "Firebase Authentication Admin",
//   used for the owner setting a new temporary password for a seller / staff login, and (with the
//   "Cloud Datastore User" role) for the timed jobs in backup.js and jobs.js: daily backup, daily summary,
//   reminders for orders not accepted yet, and the price check of new orders.
import { sendPush } from "./webpush.js";
import { backupFile, backupList, backupStep, checkBackup, timerBackup } from "./backup.js";
import { dailySummary, pendingReminders, priceChecks } from "./jobs.js";

const MAX_PUSHES = 40; // Cloudflare free plan: 50 outgoing requests per call

export default {
  // free timers (wrangler.toml [triggers]):
  //   "*/10 3-5 * * *"  monthly-list reminders, a few each run
  //   "0,30 0-16 * * *" every 30 min (5:30 AM - 10 PM India): orders waiting + price check
  //   "0 16 * * *"      9:30 PM India: daily summary (owner + each shop: counter bills + online orders)
  //   "*/10 6 * * *"    11:30 AM - 12:20 PM India: the daily backup in six short runs (backup.js)
  async scheduled(event, env) {
    if (event.cron === "*/10 3-5 * * *") return monthlyReminders(env).catch(() => {});
    const send = sender(env);
    // before the Google login, so that a broken login is noticed too
    if (event.cron === "0,30 0-16 * * *") await checkBackup(env, send).catch((e) => console.log("backup check", e.message));
    const token = await googleAccessToken(env, DATASTORE_SCOPE);
    if (event.cron === "0 16 * * *") return dailySummary(env, token, send).catch((e) => console.log("summary", e.message));
    if (event.cron === "*/10 6 * * *") return timerBackup(env, token, send).catch((e) => console.log("backup", e.message));
    await pendingReminders(env, token, send).catch((e) => console.log("pending", e.message));
    await priceChecks(env, token, send).catch((e) => console.log("price", e.message));
  },
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
    if (request.method !== "POST") return reply({ ok: true, service: "kadai-veedhi-push" });
    try {
      const path = new URL(request.url).pathname;
      const body = await request.json().catch(() => ({}));
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const user = await whoIs(env, token);
      if (!user) return reply({ error: "Please log in again." }, 401);
      const ctx = { env, token, user };
      // owner only: daily backups (list / one run of "Back up now" / download one day as a file) and running a job now
      if (["/backup-list", "/backup-step", "/backup-file", "/run-job"].includes(path)) {
        if (!isAdmin(ctx)) return reply({ error: "Only the owner can do this." }, 403);
        if (path === "/backup-list") return reply(await backupList(env));
        if (path === "/backup-step") return reply(await backupStep(env, await googleAccessToken(env, DATASTORE_SCOPE), body.state || null));
        if (path === "/run-job") return reply(await runJob(env, body.job));
        const { readable, write } = await backupFile(env, body.day);
        write().catch(() => {});
        return new Response(readable, { headers: { ...cors, "Content-Type": "application/json", "Content-Disposition": `attachment; filename="kadai-veedhi-backup-${body.day}.json"` } });
      }
      if (path === "/subscribe") return reply(await subscribe(ctx, body));
      if (path === "/unsubscribe") return reply(await unsubscribe(ctx, body));
      if (path === "/order-placed") return reply(await orderPlaced(ctx, body));
      if (path === "/order-status") return reply(await orderStatus(ctx, body));
      if (path === "/offer") return reply(await offer(ctx, body));
      if (path === "/nudge") return reply(await nudge(ctx, body));
      if (path === "/test") return reply(await testPush(ctx, body));
      if (path === "/rider-assigned") return reply(await riderAssigned(ctx, body));
      if (path === "/reset-password") return reply(await resetPassword(ctx, body));
      if (path === "/monthly-reminder") return reply(await saveMonthlyReminder(ctx, body));
      if (path === "/list-ready") return reply(await listReady(ctx, body));
      return reply({ error: "Unknown request" }, 404);
    } catch (e) {
      return reply({ error: String(e?.message || e) }, e?.status || 500);
    }
  },
};

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
  const ok = allowed.includes(origin) || /^http:\/\/localhost:\d+$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/** Checks the Firebase login token with Firebase itself. Returns { uid, email } or null. */
async function whoIs(env, idToken) {
  if (!idToken) return null;
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return null;
  const u = (await res.json()).users?.[0];
  return u ? { uid: u.localId, email: String(u.email || "").toLowerCase() } : null;
}

const isAdmin = (ctx) => ctx.user.email === String(ctx.env.ADMIN_EMAIL).toLowerCase();
const docsUrl = (env) => `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;

/** Reads a Firestore document as the caller (their token) - null if missing or not allowed. */
async function readDoc(ctx, path, { asCaller = true } = {}) {
  const res = await fetch(`${docsUrl(ctx.env)}/${path}?key=${ctx.env.FIREBASE_API_KEY}`, {
    headers: asCaller ? { Authorization: `Bearer ${ctx.token}` } : {},
  });
  if (!res.ok) return null;
  const doc = await res.json();
  const out = {};
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = v.stringValue ?? v.integerValue ?? v.doubleValue ?? v.booleanValue ?? "";
  return out;
}

const shopIsOpen = (shop) => !!shop && shop.status === "approved" && shop.open !== false && (!Number(shop.openUntilMs) || Date.now() < Number(shop.openUntilMs));
const orderNo = (id) => String(id).slice(-6).toUpperCase();

// ---------- subscriptions in KV: "s:<role>:<ownerId>:<endpoint hash>", subscription in the metadata ----------

async function hashOf(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function subscribe(ctx, { subscription, role = "customer" }) {
  const s = subscription || {};
  if (!/^https:\/\//.test(s.endpoint || "") || !s.keys?.p256dh || !s.keys?.auth) throw fail("Bad subscription");
  let owner = ctx.user.uid;
  if (role === "shop") {
    const shop = await readDoc(ctx, `shops/${ctx.user.uid}`);
    if (!shop || shop.status !== "approved") throw fail("Only an approved shop can get shop alerts.", 403);
  } else if (role === "admin") {
    if (!isAdmin(ctx)) throw fail("Only the owner can get admin alerts.", 403);
  } else if (role === "rider") {
    if (!(await isRider(ctx))) throw fail("Only delivery riders can get delivery alerts.", 403);
  } else role = "customer";
  const key = `s:${role}:${owner}:${await hashOf(s.endpoint)}`;
  await ctx.env.SUBS.put(key, "1", { metadata: { e: s.endpoint, p: s.keys.p256dh, a: s.keys.auth } });
  return { ok: true, role };
}

async function unsubscribe(ctx, { endpoint, role = "customer" }) {
  if (!endpoint) throw fail("endpoint needed");
  await ctx.env.SUBS.delete(`s:${role}:${ctx.user.uid}:${await hashOf(endpoint)}`);
  return { ok: true };
}

async function subsOf(env, prefix, limit = MAX_PUSHES, cursor) {
  const list = await env.SUBS.list({ prefix, limit, cursor });
  return { subs: list.keys.filter((k) => k.metadata?.e).map((k) => ({ key: k.name, endpoint: k.metadata.e, keys: { p256dh: k.metadata.p, auth: k.metadata.a } })), cursor: list.list_complete ? null : list.cursor };
}

async function pushAll(env, subs, message) {
  const opts = { privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK), publicKey: env.VAPID_PUBLIC, subject: "https://kadaiveedhistore.com" };
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        const status = await sendPush(s, message, opts);
        if (status === 404 || status === 410) await env.SUBS.delete(s.key); // phone unsubscribed / app removed
        else if (status < 300) sent++;
      } catch {}
    }),
  );
  return sent;
}

/** Sends a message once per id (marker kept 7 days), so a page reload cannot send it twice. */
async function once(env, id) {
  const k = `m:${id}`;
  if (await env.SUBS.get(k)) return false;
  await env.SUBS.put(k, "1", { expirationTtl: 7 * 86400 });
  return true;
}

// ---------- events ----------

/** Customer just placed order(s): tell the shop(s), the owner and the customer. */
async function orderPlaced(ctx, { orderIds }) {
  const ids = (Array.isArray(orderIds) ? orderIds : []).filter((x) => /^[A-Za-z0-9_-]{5,40}$/.test(x)).slice(0, 6);
  if (!ids.length) throw fail("orderIds needed");
  let sent = 0;
  let first = null;
  let grandTotal = 0;
  for (const id of ids) {
    const o = await readDoc(ctx, `orders/${id}`);
    if (!o || o.userId !== ctx.user.uid) continue; // only the customer's own orders
    if (Date.now() - new Date(o.createdAt).getTime() > 15 * 60 * 1000) continue; // only new orders
    if (!(await once(ctx.env, `placed:${id}`))) continue;
    first = first || { id, o };
    grandTotal += Number(o.total) || 0;
    let items = [];
    try {
      items = JSON.parse(o.items || "[]");
    } catch {}
    const count = items.reduce((n, i) => n + (Number(i.qty) || 1), 0);
    // no customer name in notifications (they can show on a locked screen); the dashboard has the details
    const line = `₹${o.total} · ${count} ${count === 1 ? "item" : "items"} · ${o.selectedSlot || ""}${o.area ? ` · ${o.area}` : ""}`;
    if (o.shopId) {
      const shop = await readDoc(ctx, `shops/${o.shopId}`, { asCaller: false });
      if (shopIsOpen(shop)) {
        const { subs } = await subsOf(ctx.env, `s:shop:${o.shopId}:`, 10);
        sent += await pushAll(ctx.env, subs, { title: `🆕 New order #${orderNo(id)}`, body: line, url: "/shop", tag: `order-${id}` });
      }
    }
    const { subs: admins } = await subsOf(ctx.env, "s:admin:", 10);
    sent += await pushAll(ctx.env, admins, {
      title: `🆕 New order #${orderNo(id)}${o.shopName ? ` · ${o.shopName}` : ""}`,
      body: `${line}${o.deliveryBy === "kadai" && o.shopId ? " · 🚚 pickup needed" : ""}`,
      url: o.deliveryBy === "kadai" && o.shopId ? "/admin?tab=pickups" : "/admin",
      tag: `admin-order-${id}`,
    });
  }
  if (first) {
    const { subs } = await subsOf(ctx.env, `s:customer:${ctx.user.uid}:`, 5);
    sent += await pushAll(ctx.env, subs, {
      title: `✅ Order placed #${orderNo(first.id)}`,
      body: `Thank you! ₹${grandTotal} · We will deliver in your slot ${first.o.selectedSlot || ""}.`,
      url: "/login",
      tag: `cust-${first.id}`,
    });
  }
  return { ok: true, sent };
}

const STATUS_TEXT = {
  Processing: ["📦", "is being packed"],
  "Out for Delivery": ["🛵", "is on the way"],
  Delivered: ["✅", "is delivered. Thank you!"],
  Cancelled: ["❌", "was cancelled"],
};

/** Shop / owner / staff changed an order's status: tell the customer. */
async function orderStatus(ctx, { orderId }) {
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(orderId || "")) throw fail("orderId needed");
  const o = await readDoc(ctx, `orders/${orderId}`); // works only for people allowed to see the order
  if (!o) throw fail("Order not found", 404);
  if (o.userId === ctx.user.uid) return { ok: true, sent: 0 }; // the customer's own change (cancel)
  const text = STATUS_TEXT[o.status];
  if (!text || !(await once(ctx.env, `st:${orderId}:${o.status}`))) return { ok: true, sent: 0 };
  const { subs } = await subsOf(ctx.env, `s:customer:${o.userId}:`, 5);
  const sent = await pushAll(ctx.env, subs, {
    title: `${text[0]} Order #${orderNo(orderId)} ${text[1]}`,
    body: o.shopName ? `From ${o.shopName}` : "Kadai Veedhi",
    url: "/login",
    tag: `cust-${orderId}`,
  });
  return { ok: true, sent };
}

/** Owner sends an offer to every customer who turned notifications on (40 per call; repeat with cursor). */
async function offer(ctx, { title, body, url = "/offers", cursor }) {
  if (!isAdmin(ctx)) throw fail("Only the owner can send offers.", 403);
  const t = String(title || "").trim().slice(0, 80);
  if (!t) throw fail("Title needed");
  const { subs, cursor: next } = await subsOf(ctx.env, "s:customer:", MAX_PUSHES, cursor || undefined);
  const sent = await pushAll(ctx.env, subs, { title: t, body: String(body || "").slice(0, 200), url: String(url).startsWith("/") ? url : "/offers", tag: "offer" });
  return { ok: true, sent, tried: subs.length, cursor: next };
}

/** Owner: a message to chosen customers (e.g. inactive buyers: "offers are waiting"). Up to 10 per call. */
async function nudge(ctx, { uids, title, body, url = "/offers" }) {
  if (!isAdmin(ctx)) throw fail("Only the owner can send this.", 403);
  const t = String(title || "").trim().slice(0, 80);
  if (!t) throw fail("Title needed");
  const list = [...new Set((Array.isArray(uids) ? uids : []).filter((u) => /^[A-Za-z0-9_-]{6,64}$/.test(String(u))))].slice(0, 10);
  let subs = [];
  let reached = 0;
  for (const uid of list) {
    const mine = (await subsOf(ctx.env, `s:customer:${uid}:`, 3)).subs;
    if (mine.length) reached += 1;
    subs = subs.concat(mine);
  }
  const sent = await pushAll(ctx.env, subs, { title: t, body: String(body || "").slice(0, 200), url: String(url).startsWith("/") ? url : "/offers", tag: "nudge" });
  return { ok: true, sent, reached, tried: list.length };
}

/** Right after turning notifications on: a test notification to the caller's own phones (once a minute). */
async function testPush(ctx, { role = "customer" }) {
  const r = ["shop", "admin", "customer", "rider"].includes(role) ? role : "customer";
  if (!(await once(ctx.env, `test:${ctx.user.uid}:${Math.floor(Date.now() / 60000)}`))) return { ok: true, sent: 0 };
  const { subs } = await subsOf(ctx.env, `s:${r}:${ctx.user.uid}:`, 5);
  const text = {
    shop: ["🔔 New-order alerts are ON", "You will get a notification for every order while your shop is open - even when the app is closed."],
    admin: ["🔔 Order alerts are ON", "You will get a notification for every new order."],
    customer: ["🔔 Notifications are ON", "We will tell you when your order is packed, on the way and delivered."],
    rider: ["🔔 Delivery alerts are ON", "You will get a notification when a delivery is given to you."],
  }[r];
  const sent = await pushAll(ctx.env, subs, { title: text[0], body: text[1], url: r === "shop" ? "/shop" : r === "admin" ? "/admin" : r === "rider" ? "/delivery" : "/", tag: "kv-test" });
  return { ok: true, sent };
}

/** Is the caller an active staff member with "delivery" access? (reads their own staff record) */
async function isRider(ctx) {
  const res = await fetch(`${docsUrl(ctx.env)}/staff/${ctx.user.uid}?key=${ctx.env.FIREBASE_API_KEY}`, { headers: { Authorization: `Bearer ${ctx.token}` } });
  if (!res.ok) return false;
  const f = (await res.json()).fields || {};
  const perms = (f.perms?.arrayValue?.values || []).map((v) => v.stringValue);
  return f.active?.booleanValue !== false && perms.includes("delivery");
}

/** Owner / staff assigned a delivery: tell that rider (once per order + rider). */
async function riderAssigned(ctx, { orderId }) {
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(orderId || "")) throw fail("orderId needed");
  const o = await readDoc(ctx, `orders/${orderId}`); // only people allowed to see the order
  if (!o || !o.riderUid) return { ok: true, sent: 0 };
  if (o.userId === ctx.user.uid) return { ok: true, sent: 0 };
  if (!(await once(ctx.env, `rider:${orderId}:${o.riderUid}`))) return { ok: true, sent: 0 };
  const { subs } = await subsOf(ctx.env, `s:rider:${o.riderUid}:`, 5);
  const from = o.shopName || "Kadai Veedhi store";
  const sent = await pushAll(ctx.env, subs, {
    title: `🛵 New delivery #${orderNo(orderId)}`,
    body: `Pick up: ${from} → ${o.area || "customer"} · ${o.selectedSlot || ""}`,
    url: "/delivery",
    tag: `rider-${orderId}`,
  });
  return { ok: true, sent };
}

// ---------- owner sets a new temporary password for a seller / staff login (free, no SMS) ----------

const pem2der = (pem) => {
  const b64 = String(pem).replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};
const b64url = (data) => btoa(typeof data === "string" ? data : String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

/** send(prefix, message, limit): pushes to the saved phones under a KV prefix ("s:admin:", "s:shop:<id>:"). */
const sender = (env) => async (prefix, message, limit = 5) => {
  const { subs } = await subsOf(env, prefix, limit);
  return subs.length ? pushAll(env, subs, message) : 0;
};

/** Owner: run a timed job now (to try it, or a backup before a big change). */
async function runJob(env, job) {
  const token = await googleAccessToken(env, DATASTORE_SCOPE);
  const send = sender(env);
  // (only a page opened before step 0.4 still asks this way: one larger run)
  if (job === "backup") {
    const { mark } = await backupStep(env, token, null, { max: 45, last: true });
    return { ok: true, day: mark.day, collections: mark.collections.length };
  }
  if (job === "summary") return { ok: true, ...(await dailySummary(env, token, send)) };
  if (job === "pending") return { ok: true, ...(await pendingReminders(env, token, send)) };
  if (job === "price") return { ok: true, ...(await priceChecks(env, token, send)) };
  throw fail("Unknown job");
}

/** OAuth access token for the service account (Google's JWT flow, signed here with WebCrypto). */
async function googleAccessToken(env, scope = "https://www.googleapis.com/auth/identitytoolkit") {
  if (!env.SA_EMAIL || !env.SA_PRIVATE_KEY) throw fail("The service account key is missing on the server.", 501);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: env.SA_EMAIL, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 }));
  const key = await crypto.subtle.importKey("pkcs8", pem2der(env.SA_PRIVATE_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${head}.${claim}.${b64url(sig)}`,
  });
  const j = await res.json().catch(() => ({}));
  if (!j.access_token) throw fail("Could not sign in to Google with the service account.", 502);
  return j.access_token;
}

/** Owner only: sets a new password on a seller's or staff member's login (never the owner's own). */
async function resetPassword(ctx, { uid, password }) {
  if (!isAdmin(ctx)) throw fail("Only the owner can reset passwords.", 403);
  if (!/^[A-Za-z0-9]{10,40}$/.test(uid || "")) throw fail("uid needed");
  if (String(password || "").length < 6) throw fail("The password must be at least 6 characters.");
  if (uid === ctx.user.uid) throw fail("Use 'Forgot password' for your own login.");
  // only logins that belong to a shop or a staff member
  const isShop = !!(await readDoc(ctx, `shops/${uid}`));
  const isStaffLogin = !!(await readDoc(ctx, `staff/${uid}`));
  if (!isShop && !isStaffLogin) throw fail("This login is not a shop or staff login.", 403);
  const token = await googleAccessToken(ctx.env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${ctx.env.PROJECT_ID}/accounts:update`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ localId: uid, password: String(password) }),
  });
  if (!res.ok) throw fail(`Google refused the password change (${res.status}).`, 502);
  return { ok: true };
}

// ---------- monthly list reminders (PLAN.md Phase 1) ----------
// KV "r:<day>:<uid>" = remind on that day of the month; "rd:<uid>" = the customer's current day.

async function saveMonthlyReminder(ctx, { day }) {
  const d = Math.round(Number(day));
  if (!(d >= 1 && d <= 28)) throw fail("day must be 1-28");
  const old = await ctx.env.SUBS.get(`rd:${ctx.user.uid}`);
  if (old && old !== String(d)) await ctx.env.SUBS.delete(`r:${old}:${ctx.user.uid}`);
  await ctx.env.SUBS.put(`r:${d}:${ctx.user.uid}`, "1");
  await ctx.env.SUBS.put(`rd:${ctx.user.uid}`, String(d));
  return { ok: true, day: d };
}

/** Runs from the daily timer: reminds today's customers (India date), up to 35 per run. */
async function monthlyReminders(env) {
  const india = new Date(Date.now() + 5.5 * 3600 * 1000);
  const day = india.getUTCDate();
  const date = india.toISOString().slice(0, 10);
  const list = await env.SUBS.list({ prefix: `r:${day}:`, limit: 200 });
  let pushes = 0;
  for (const k of list.keys) {
    if (pushes >= 35) break; // stay inside the free plan's limit; the next run continues
    const uid = k.name.split(":")[2];
    if (await env.SUBS.get(`rs:${date}:${uid}`)) continue;
    await env.SUBS.put(`rs:${date}:${uid}`, "1", { expirationTtl: 3 * 86400 });
    const { subs } = await subsOf(env, `s:customer:${uid}:`, 3);
    if (!subs.length) continue;
    pushes += subs.length;
    await pushAll(env, subs, {
      title: "📝 மாதப் பட்டியல் / Monthly list",
      body: "உங்கள் மாதாந்திர மளிகைப் பட்டியலை ஆர்டர் செய்யும் நாள் இன்று. Tap to order your monthly list in one go.",
      url: "/login?list=1",
      tag: "monthly-list",
    });
  }
  return pushes;
}

/** The cart made from a customer's photo / voice list is ready: tell the customer (once). */
async function listReady(ctx, { listId }) {
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(listId || "")) throw fail("listId needed");
  const l = await readDoc(ctx, `listOrders/${listId}`); // only the owner / order staff can read every list
  if (!l || l.status !== "ready" || l.userId === ctx.user.uid) return { ok: true, sent: 0 };
  if (!(await once(ctx.env, `list:${listId}`))) return { ok: true, sent: 0 };
  const { subs } = await subsOf(ctx.env, `s:customer:${l.userId}:`, 5);
  const sent = await pushAll(ctx.env, subs, {
    title: "📝 உங்கள் பட்டியல் தயார் / Your list is ready",
    body: "We made your cart from your list. Check it and place the order.",
    url: "/login",
    tag: `list-${listId}`,
  });
  return { ok: true, sent };
}
