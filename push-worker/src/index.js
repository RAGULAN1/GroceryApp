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
import { sendPush } from "./webpush.js";

const MAX_PUSHES = 40; // Cloudflare free plan: 50 outgoing requests per call

export default {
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
      if (path === "/subscribe") return reply(await subscribe(ctx, body));
      if (path === "/unsubscribe") return reply(await unsubscribe(ctx, body));
      if (path === "/order-placed") return reply(await orderPlaced(ctx, body));
      if (path === "/order-status") return reply(await orderStatus(ctx, body));
      if (path === "/offer") return reply(await offer(ctx, body));
      if (path === "/test") return reply(await testPush(ctx, body));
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
    const line = `${o.name} · ₹${o.total} · ${count} ${count === 1 ? "item" : "items"} · ${o.selectedSlot || ""}`;
    if (o.shopId) {
      const shop = await readDoc(ctx, `shops/${o.shopId}`, { asCaller: false });
      if (shopIsOpen(shop)) {
        const { subs } = await subsOf(ctx.env, `s:shop:${o.shopId}:`, 10);
        sent += await pushAll(ctx.env, subs, { title: `🆕 New order #${orderNo(id)}`, body: line, url: "/seller", tag: `order-${id}` });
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

/** Right after turning notifications on: a test notification to the caller's own phones (once a minute). */
async function testPush(ctx, { role = "customer" }) {
  const r = ["shop", "admin", "customer"].includes(role) ? role : "customer";
  if (!(await once(ctx.env, `test:${ctx.user.uid}:${Math.floor(Date.now() / 60000)}`))) return { ok: true, sent: 0 };
  const { subs } = await subsOf(ctx.env, `s:${r}:${ctx.user.uid}:`, 5);
  const text = {
    shop: ["🔔 New-order alerts are ON", "You will get a notification for every order while your shop is open - even when the app is closed."],
    admin: ["🔔 Order alerts are ON", "You will get a notification for every new order."],
    customer: ["🔔 Notifications are ON", "We will tell you when your order is packed, on the way and delivered."],
  }[r];
  const sent = await pushAll(ctx.env, subs, { title: text[0], body: text[1], url: r === "shop" ? "/seller" : r === "admin" ? "/admin" : "/", tag: "kv-test" });
  return { ok: true, sent };
}
