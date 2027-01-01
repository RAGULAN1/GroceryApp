// Timed jobs of the Kadai Veedhi server (Cloudflare Worker, free plan). They run without anyone logged in,
// so they read / write Firestore with the Google service account (secrets SA_EMAIL + SA_PRIVATE_KEY,
// which needs the "Cloud Datastore User" role in Google Cloud -> IAM).
//   1. backup()          - every night: a copy of every collection into Workers KV, kept 14 days
//   2. dailySummary()    - 9:30 PM: "Today: 12 orders · ₹4,560 ..." to the owner and to each shop
//   3. pendingReminders() - every 30 min, 6 AM - 10 PM: orders nobody accepted yet -> owner + shop
//   4. priceChecks()     - every 30 min: new orders' prices vs the price list; a mismatch only warns
// Free plan limits: 50 outgoing requests and little CPU per run - so raw backups are stored without
// reading them, and each run does a limited number of orders.
import { PRODUCTS_DATA } from "../../lib/products.js";
import { customVariant, parseUnit, parseVariants, suggestedVariants } from "../../lib/variants.js";
import { brandOf } from "../../lib/brands.js";
import { parsePrice } from "../../lib/price.js";

// (FIRESTORE_URL is only set for tests against the local Firestore emulator)
const docsUrl = (env) => env.FIRESTORE_URL || `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;
const docRoot = (env) => `projects/${env.PROJECT_ID}/databases/(default)/documents`;
const BUILTIN = new Map(PRODUCTS_DATA.map((p) => [p.id, p]));

// ---------- India time ----------
const IST = 330 * 60 * 1000;
export const istNow = () => new Date(Date.now() + IST); // read with getUTC* = India clock
const ymd = (d) => d.toISOString().slice(0, 10);
/** Start of today in India, as an ISO time (orders' createdAt is ISO UTC). */
const todayStartIso = () => {
  const d = istNow();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST).toISOString();
};
const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const orderNo = (id) => String(id).slice(-6).toUpperCase();
const ago = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

// ---------- Firestore with the service account ----------

/** Flat fields of a Firestore REST document. */
export function flat(doc) {
  const out = { id: String(doc?.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc?.fields || {})) out[k] = v.stringValue ?? v.integerValue ?? v.doubleValue ?? v.booleanValue ?? (v.nullValue === null ? "" : "");
  return out;
}

async function fs(env, token, path, body, method = "POST") {
  const res = await fetch(`${docsUrl(env)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Firestore ${path.split("?")[0]} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

const query = (where, limit) => ({ structuredQuery: { from: [{ collectionId: "orders" }], ...(where ? { where } : {}), ...(limit ? { limit } : {}) } });
const eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } });
const gte = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: value } } });

async function ordersWhere(env, token, where) {
  const rows = await (await fs(env, token, ":runQuery", query(where))).json();
  return rows.filter((r) => r.document).map((r) => flat(r.document));
}

// ---------- 1. nightly backup into KV ----------

// Photos are big: copied once a week (Sunday) and only the last 2 copies kept.
const HEAVY = new Set(["productImages", "comboImages", "images", "deliveryProofs"]);
// sub-collections (under shops, users, credit ...) - read with one "collection group" query each
const SUB = ["products", "bills", "meta", "images", "entries", "lists", "codes",
  // each shop's own books (shops/<id>/...)
  "expenses", "stockIns", "stockOuts", "creditBook", "creditEntries", "suppliers", "supplierDues", "purchaseOrders", "workers", "attendance", "priceLog", "counterPoints", "counterPointEntries"];
const KEEP_DAYS = 14;
const KEEP_HEAVY = 2;

export async function backup(env, token) {
  const day = ymd(istNow());
  const sunday = istNow().getUTCDay() === 0;
  const roots = (await (await fs(env, token, ":listCollectionIds", { pageSize: 100 })).json()).collectionIds || [];
  const ids = [...new Set([...roots, ...SUB])];
  const done = [];
  for (const id of ids) {
    if (HEAVY.has(id) && !sunday) continue;
    // stored as Firestore sent it (not read here - keeps the free plan's CPU limit)
    const res = await fs(env, token, ":runQuery", { structuredQuery: { from: [{ collectionId: id, allDescendants: true }] } });
    const text = await res.text();
    if (text.length > 24 * 1024 * 1024) continue; // over the KV size limit (25 MB) - skipped
    await env.SUBS.put(`bk:${day}:${id}`, text, { metadata: { size: text.length } });
    done.push(id);
  }
  await env.SUBS.put(`bkday:${day}`, JSON.stringify({ day, at: new Date().toISOString(), collections: done }));
  // keep the last 14 days (photos: the last 2 copies)
  const days = (await env.SUBS.list({ prefix: "bkday:" })).keys.map((k) => k.name.slice(6)).sort().reverse();
  const heavyDays = [];
  for (const d of days) {
    const old = days.indexOf(d) >= KEEP_DAYS;
    const keys = (await env.SUBS.list({ prefix: `bk:${d}:` })).keys;
    const hasHeavy = keys.some((k) => HEAVY.has(k.name.split(":")[2]));
    if (hasHeavy) heavyDays.push(d);
    for (const k of keys) {
      const heavy = HEAVY.has(k.name.split(":")[2]);
      if (old || (heavy && heavyDays.length > KEEP_HEAVY)) await env.SUBS.delete(k.name);
    }
    if (old) await env.SUBS.delete(`bkday:${d}`);
  }
  return { day, collections: done.length };
}

/** Owner: the saved backup days. */
export async function backupList(env) {
  const keys = (await env.SUBS.list({ prefix: "bkday:" })).keys.map((k) => k.name).sort().reverse();
  const out = [];
  for (const k of keys.slice(0, KEEP_DAYS + 2)) {
    const info = JSON.parse((await env.SUBS.get(k)) || "{}");
    if (info.day) out.push(info);
  }
  return { ok: true, backups: out };
}

/** Owner: one day's backup as one JSON file { "<collection>": [Firestore rows] } (streamed, not read). */
export async function backupFile(env, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) throw Object.assign(new Error("day needed"), { status: 400 });
  const keys = (await env.SUBS.list({ prefix: `bk:${day}:` })).keys.map((k) => k.name);
  if (!keys.length) throw Object.assign(new Error("No backup for that day"), { status: 404 });
  const { readable, writable } = new TransformStream();
  const write = async () => {
    const w = writable.getWriter();
    const enc = new TextEncoder();
    await w.write(enc.encode(`{"backupDay":"${day}"`));
    for (const k of keys) {
      await w.write(enc.encode(`,\n"${k.split(":")[2]}":`));
      const stream = await env.SUBS.get(k, "stream");
      if (!stream) {
        await w.write(enc.encode("null"));
        continue;
      }
      const r = stream.getReader();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        await w.write(value);
      }
    }
    await w.write(enc.encode("}\n"));
    await w.close();
  };
  return { readable, write };
}

// ---------- 2. daily summary (9:30 PM) ----------

export function summarize(orders) {
  const live = orders.filter((o) => o.status !== "Cancelled");
  return {
    orders: live.length,
    sales: live.reduce((s, o) => s + (Number(o.total) || 0), 0),
    delivered: orders.filter((o) => o.status === "Delivered").length,
    pending: orders.filter((o) => o.status === "Placed").length,
    cancelled: orders.filter((o) => o.status === "Cancelled").length,
  };
}
const summaryLine = (s) =>
  `${s.orders} ${s.orders === 1 ? "order" : "orders"} · ${rupees(s.sales)} · ✅ ${s.delivered} delivered${s.pending ? ` · ⏳ ${s.pending} not accepted` : ""}${s.cancelled ? ` · ❌ ${s.cancelled} cancelled` : ""}`;

/** A shop's counter bills today: { bills, sales, cash, upi, card, credit, cancelled }. */
export function billSummary(bills) {
  const live = bills.filter((b) => b.status !== "void");
  const by = (m) => live.filter((b) => (b.payment || "cash") === m).reduce((s, b) => s + (Number(b.total) || 0), 0);
  return { bills: live.length, sales: live.reduce((s, b) => s + (Number(b.total) || 0), 0), cash: by("cash"), upi: by("upi"), card: by("card"), credit: by("credit"), cancelled: bills.length - live.length };
}

/** The night message for one shop (counter + online), or "" when nothing happened. */
export function shopNightLine(c, o) {
  const parts = [];
  if (c.bills)
    parts.push(
      `🧾 Counter ${rupees(c.sales)} · ${c.bills} ${c.bills === 1 ? "bill" : "bills"} (${[c.cash && `💵 ${rupees(c.cash)}`, c.upi && `📱 ${rupees(c.upi)}`, c.card && `💳 ${rupees(c.card)}`, c.credit && `📒 credit ${rupees(c.credit)}`].filter(Boolean).join(" · ")})`,
    );
  if (o.orders || o.cancelled) parts.push(`📲 Online ${summaryLine(o)}`);
  return parts.join("\n");
}

const SHOP_LIMIT = 12; // free plan: about 3 requests a shop (bills + 2 phones), 50 a run

export async function dailySummary(env, token, send) {
  const orders = await ordersWhere(env, token, gte("createdAt", todayStartIso()));
  const all = summarize(orders);
  let sent = await send("s:admin:", { title: "📊 Today at Kadai Veedhi", body: all.orders || all.cancelled ? summaryLine(all) : "No orders today.", url: "/admin?tab=report", tag: "daily-summary" }, 5);
  // each partner shop with notifications on gets its own night summary: counter bills + online orders
  const byShop = new Map();
  for (const o of orders) if (o.shopId) byShop.set(o.shopId, [...(byShop.get(o.shopId) || []), o]);
  const subscribed = [...new Set((await env.SUBS.list({ prefix: "s:shop:", limit: 1000 })).keys.map((k) => k.name.split(":")[2]))];
  const shops = [...new Set([...byShop.keys(), ...subscribed])].filter((id) => subscribed.includes(id)).slice(0, SHOP_LIMIT);
  for (const shopId of shops) {
    let c = billSummary([]);
    try {
      const rows = await (await fs(env, token, `/shops/${shopId}:runQuery`, { structuredQuery: { from: [{ collectionId: "bills" }], where: gte("createdAt", todayStartIso()), limit: 2000 } })).json();
      c = billSummary(rows.filter((r) => r.document).map((r) => flat(r.document)));
    } catch {
      // bills could not be read - send the online part only
    }
    const body = shopNightLine(c, summarize(byShop.get(shopId) || []));
    if (!body) continue;
    sent += await send(`s:shop:${shopId}:`, { title: "📊 Today's sales · இன்றைய விற்பனை", body, url: "/shop", tag: "daily-summary" }, 2);
  }
  return { ...all, shops: shops.length, sent };
}

// ---------- 3. orders nobody accepted yet ----------

const WAIT_MIN = 30; // remind after 30 minutes in "Placed"

export async function pendingReminders(env, token, send) {
  const h = istNow().getUTCHours();
  if (h < 6 || h >= 22) return { skipped: "night" }; // no reminders 10 PM - 6 AM
  const waiting = (await ordersWhere(env, token, eq("status", "Placed")))
    .filter((o) => o.createdAt && Date.now() - new Date(o.createdAt).getTime() > WAIT_MIN * 60000)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  if (!waiting.length) return { waiting: 0 };
  const list = (os) => os.slice(0, 4).map((o) => `#${orderNo(o.id)} (${ago(o.createdAt)})`).join(", ") + (os.length > 4 ? ` +${os.length - 4} more` : "");
  let sent = await send(
    "s:admin:",
    { title: `⏳ ${waiting.length} ${waiting.length === 1 ? "order is" : "orders are"} waiting to be accepted`, body: list(waiting), url: "/admin", tag: "pending-orders" },
    5,
  );
  const byShop = new Map();
  for (const o of waiting) if (o.shopId) byShop.set(o.shopId, [...(byShop.get(o.shopId) || []), o]);
  for (const [shopId, os] of [...byShop].slice(0, 8)) {
    sent += await send(`s:shop:${shopId}:`, { title: `⏳ ${os.length} ${os.length === 1 ? "order is" : "orders are"} waiting - please accept`, body: list(os), url: "/shop", tag: "pending-orders" }, 2);
  }
  return { waiting: waiting.length, sent };
}

// ---------- 4. price check of new orders ----------

/** The price the item should have, from the price list (null = can't tell, e.g. combos). */
export function listPriceOf(item, product) {
  if (!product) return null;
  if (item.variant) {
    const vs = product.variants != null && product.variants !== "" ? parseVariants(product.variants) || [] : brandOf(product) ? [] : suggestedVariants(product);
    const v = vs.find((x) => String(x.label).toLowerCase() === String(item.variant).toLowerCase());
    if (v) return parsePrice(v.price);
    const size = parseUnit(`per ${item.variant}`);
    const c = size && customVariant(product, size.amount);
    return c ? parsePrice(c.price) : null;
  }
  return parsePrice(product.price);
}

/** Where to look up an item: { kind: "kv"|"shop", docPath, builtinId }. */
export function sourceOf(item) {
  const raw = String(item.id || "").split("__")[0];
  if (item.shopId) {
    const listingId = raw.split("~").pop();
    return { kind: "shop", docPath: `shops/${item.shopId}/products/${listingId}` };
  }
  const id = item.productId || raw;
  if (id.startsWith("a_")) return { kind: "kv", docPath: `adminProducts/${id.slice(2)}` };
  return { kind: "kv", docPath: `adminProducts/base_${id}`, builtinId: id };
}

/** Checks one order against the price list docs ({ path: fields | null }). Returns { ok, notes[] }. */
export function checkOrder(o, docs) {
  let items = [];
  try {
    items = JSON.parse(o.items || "[]");
  } catch {}
  const notes = [];
  let sub = 0;
  for (const it of items) {
    const qty = Number(it.qty) || 0;
    const paid = parsePrice(it.price);
    sub += paid * qty;
    if (it.comboItems) continue; // combo offers: priced from the combo, not checked here
    const src = sourceOf(it);
    const d = docs[src.docPath];
    let product = null;
    if (src.kind === "shop") product = d;
    else if (src.builtinId && BUILTIN.has(src.builtinId)) {
      const b = BUILTIN.get(src.builtinId);
      product = d && !d.deleted ? { ...b, ...Object.fromEntries(Object.entries({ price: d.price, mrp: d.mrp, unit: d.unit, category: d.category, variants: d.variants }).filter(([, v]) => v !== undefined && v !== "")) } : b;
    } else product = d;
    const want = listPriceOf(it, product);
    if (want == null || !(want > 0)) {
      if (!product) notes.push(`${it.name}: not in the price list`);
      continue;
    }
    if (paid + 0.5 < want) notes.push(`${it.name}: ₹${paid} in order, list price ₹${want}`);
  }
  const expected = Math.round(sub + (Number(o.deliveryFee) || 0) - (Number(o.couponDiscount) || 0) - (Number(o.pointsDiscount) || 0));
  if (Math.abs(expected - (Number(o.total) || 0)) > 1) notes.push(`Total ₹${o.total} but items + delivery - discounts = ₹${expected}`);
  return { ok: !notes.some((n) => !n.endsWith("not in the price list")), notes };
}

const PER_RUN = 6;

export async function priceChecks(env, token, send) {
  const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const todo = (await ordersWhere(env, token, gte("createdAt", since))).filter((o) => !o.priceCheck && o.items).slice(0, PER_RUN);
  let warned = 0;
  for (const o of todo) {
    let items = [];
    try {
      items = JSON.parse(o.items || "[]");
    } catch {}
    const paths = [...new Set(items.filter((i) => !i.comboItems).map((i) => sourceOf(i).docPath))];
    const docs = {};
    if (paths.length) {
      const rows = await (await fs(env, token, ":batchGet", { documents: paths.map((p) => `${docRoot(env)}/${p}`) })).json();
      for (const r of rows) {
        const path = String(r.found?.name || r.missing || "").split("/documents/")[1];
        if (path) docs[path] = r.found ? flat(r.found) : null;
      }
    }
    // a cancelled order needs no warning
    const res = o.status === "Cancelled" ? { ok: true, notes: [] } : checkOrder(o, docs);
    const note = res.notes.join(" | ").slice(0, 900);
    await fs(env, token, `/orders/${o.id}?updateMask.fieldPaths=priceCheck&updateMask.fieldPaths=priceNote&updateMask.fieldPaths=priceCheckedAt`, {
      fields: { priceCheck: { stringValue: res.ok ? "ok" : "warn" }, priceNote: { stringValue: note }, priceCheckedAt: { stringValue: new Date().toISOString() } },
    }, "PATCH");
    if (!res.ok) {
      warned += 1;
      await send("s:admin:", { title: `⚠️ Price check: order #${orderNo(o.id)}`, body: note.slice(0, 180), url: "/admin", tag: `price-${o.id}` }, 5);
    }
  }
  return { checked: todo.length, warned };
}
