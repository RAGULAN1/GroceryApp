// Partner shops (marketplace). Firestore: shops/<owner uid> - one shop per login.
//
// Shops are created by the owner in Admin -> 🏪 Shops -> Add shop (lib/sellerAccounts.js), together with
// the shop owner's seller login (their mobile number). Only approved shops are shown to customers.
// firestore.rules checks all of this too.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { parseDeliveryAreas } from "./deliveryAreas";
import { moveToBin } from "./bin";
import { gstModeOf, legacyToKeep } from "./gstMode";
import { fetchMyMember } from "./shopTeam";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";
import { DEFAULT_SETTINGS } from "./storeSettings";
import { shopUpiId } from "./upi";

export const SHOP_STATUS = {
  pending: { label: "Waiting for approval", emoji: "⏳", color: "#856404", bg: "#FFF3CD" },
  approved: { label: "Live", emoji: "✅", color: "#155724", bg: "#D4EDDA" },
  rejected: { label: "Not approved", emoji: "✋", color: "#721C24", bg: "#F8D7DA" },
  blocked: { label: "Blocked", emoji: "⛔", color: "#721C24", bg: "#F8D7DA" },
};

export const DELIVERY_MODES = {
  self: { label: "Our own delivery boy delivers", short: "Shop delivers" },
  kadai: { label: "Kadai Veedhi picks up and delivers", short: "Kadai Veedhi pickup" },
};

// The shop's own setting "Who delivers?": its own delivery boy, Kadai Veedhi, or both (the shop picks per order).
export const SHOP_DELIVERY = {
  self: { emoji: "🛵", label: "Our own delivery boy delivers", short: "Shop delivers" },
  kadai: { emoji: "🚚", label: "Kadai Veedhi picks up and delivers", short: "Delivered by Kadai Veedhi" },
  both: { emoji: "🛵🚚", label: "Both - we choose for each order", short: "Shop or Kadai Veedhi delivers" },
};
/** Customer-facing line for a shop, e.g. "🛵 Shop delivers". */
export const shopDeliveryLine = (shop, t = (x) => x) => {
  const m = SHOP_DELIVERY[shop?.defaultDelivery] || SHOP_DELIVERY.self;
  return `${m.emoji} ${t(m.short)}`;
};

// Fields the shop owner fills / may change later (firestore.rules allows only these for owners).
export const SHOP_FIELDS = [
  "shopName",
  "ownerName",
  "mobile",
  "email",
  "address",
  "district",
  "area",
  "pincode",
  "fssai",
  "gstin",
  "about",
  "defaultDelivery",
  "deliveryAreas",
  "open",
  "deliveryFee",
  "freeDeliveryAbove",
  "minOrder",
  "deliveryTime",
  "openUntilMs",
  "closeAt",
  "mustChangePassword",
  "upiId",
  "loyaltyPer100",
  "pointValue",
  "pickupCash", // Tick & Pick: full payment at the shop allowed. Only the shop owner's own login may change it.
];
const BOOL = ["open", "mustChangePassword", "pickupCash"];
const NUM = ["openUntilMs"];

const toValue = (v) =>
  typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { integerValue: String(Math.round(v)) } : { stringValue: String(v ?? "") };

function fromDoc(doc) {
  const out = { id: String(doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields || {})) {
    // perms (Master -> User roles ticks) is a list
    out[k] = v.arrayValue ? (v.arrayValue.values || []).map((x) => x.stringValue) : (v.booleanValue ?? v.stringValue ?? v.integerValue ?? v.doubleValue ?? "");
  }
  return out;
}

const errorOf = async (res, fallback) => {
  const j = await res.json().catch(() => ({}));
  return Object.assign(new Error(j?.error?.message || `${fallback} (${res.status})`), { status: res.status });
};

/** uid of the logged-in customer (shop owners use their customer login), or "". */
export async function myUid() {
  try {
    return JSON.parse((await AsyncStorage.getItem("kadai_user")) || "{}").uid || "";
  } catch {
    return "";
  }
}

/** The logged-in owner's shop, or null when they have not applied. */
let myShopId = ""; // the shop this login works for (its own uid, or the shop of a team member)

/**
 * The shop of the logged-in seller. A shop team member (Shop -> My team) gets their shop with
 * shop.team = { uid, name, role, perms } - lib/roles.js shopCan() then allows only their ticks.
 */
export async function fetchMyShop() {
  myShopId = "";
  const uid = await myUid();
  if (!uid) return null;
  const res = await authFetch(`${BASE_URL}/shops/${uid}?key=${FIREBASE_API_KEY}`);
  if (res.ok) {
    myShopId = uid;
    return fromDoc(await res.json());
  }
  if (res.status !== 404 && res.status !== 403) throw await errorOf(res, "Could not load your shop");
  const member = await fetchMyMember(uid).catch(() => null);
  if (!member?.shopId) return null;
  if (!member.active) throw new Error("Your login is turned off. Please contact your shop owner.");
  const r2 = await authFetch(`${BASE_URL}/shops/${member.shopId}?key=${FIREBASE_API_KEY}`);
  if (!r2.ok) throw await errorOf(r2, "Could not load your shop");
  myShopId = member.shopId;
  return { ...fromDoc(await r2.json()), team: member };
}

/** (Old self-apply flow, no longer used - shops are created by the admin.) */
export async function applyForShop(form) {
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const now = new Date().toISOString();
  const fields = { ownerUid: toValue(uid), status: toValue("pending"), createdAt: toValue(now), updatedAt: toValue(now) };
  for (const k of SHOP_FIELDS.filter((x) => x !== "pickupCash")) fields[k] = toValue(BOOL.includes(k) ? form[k] !== false : NUM.includes(k) ? Number(form[k]) || 0 : (form[k] ?? "").toString().trim());
  const res = await authFetch(`${BASE_URL}/shops/${uid}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not send your application");
  return fromDoc(await res.json());
}

/** Shop owner changes their own details (not the status). */
/** Super Admin: opens any shop's screen (Admin -> Shops -> Open shop screen). Every page is allowed (shop.superView). */
export async function openShopAs(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${encodeURIComponent(shopId)}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load the shop");
  myShopId = shopId;
  return { ...fromDoc(await res.json()), superView: true };
}

/**
 * GST on / off and the GSTIN: { gstMode: "off" | "regular", gstin }. Only the shop admin and the Super Admin (firestore.rules).
 * by = "shop" or "owner" (Super Admin). Saved together with its line in the private log shops/<id>/gstLog/<time>, which nobody can change.
 * At the first GSTIN change the old one is kept (legacyGstin), for the bills made before step A1.
 */
export async function saveGst(id, { gstMode, gstin }, by = "shop") {
  const res = await authFetch(`${BASE_URL}/shops/${id}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not save");
  const doc = await res.json();
  const old = fromDoc(doc);
  const at = new Date().toISOString();
  const legacy = legacyToKeep(old, gstin);
  const change = { gstMode, gstin, updatedAt: at, ...(legacy === undefined ? {} : { legacyGstin: legacy }) };
  const log = { at, by, oldMode: gstModeOf(old), oldGstin: old.gstin || "", newMode: gstMode, newGstin: gstin };
  const name = `projects/${PROJECT_ID}/databases/(default)/documents/shops/${id}`;
  const fieldsOf = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
  const saved = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        { update: { name, fields: fieldsOf(change) }, updateMask: { fieldPaths: Object.keys(change) }, currentDocument: { updateTime: doc.updateTime } },
        { update: { name: `${name}/gstLog/${at}`, fields: fieldsOf(log) }, currentDocument: { exists: false } },
      ],
    }),
  });
  if (!saved.ok) throw await errorOf(saved, "Could not save");
  return { ...old, ...change };
}

/** The shop's GST changes, newest first. */
export async function fetchGstLog(id) {
  const res = await authFetch(`${BASE_URL}/shops/${id}/gstLog?pageSize=100&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load");
  return ((await res.json()).documents || []).map(fromDoc).sort((a, b) => b.at.localeCompare(a.at));
}

// GST has its own save (saveGst), so the other settings never send it
const savable = (k) => SHOP_FIELDS.includes(k) && k !== "gstin";

export async function updateMyShop(changes) {
  const uid = myShopId || (await myUid());
  if (!uid) throw new Error("Please log in first.");
  const keys = Object.keys(changes).filter(savable);
  const fields = { updatedAt: toValue(new Date().toISOString()) };
  for (const k of keys) fields[k] = toValue(BOOL.includes(k) ? !!changes[k] : NUM.includes(k) ? Number(changes[k]) || 0 : String(changes[k] ?? "").trim());
  const mask = [...keys, "updatedAt"].map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${uid}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return fromDoc(await res.json());
}

const newestFirst = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

/** Admin: every shop (any status). */
export async function fetchAllShops() {
  const out = [];
  let pageToken = "";
  do {
    const res = await authFetch(`${BASE_URL}/shops?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}&key=${FIREBASE_API_KEY}`);
    if (!res.ok) throw await errorOf(res, "Could not load shops");
    const j = await res.json();
    (j.documents || []).forEach((d) => out.push(fromDoc(d)));
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out.sort(newestFirst);
}

/** Customers: approved shops only (no login needed). */
export async function fetchApprovedShops() {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "shops" }],
        where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "approved" } } },
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load shops");
  const rows = await res.json();
  return rows.filter((r) => r.document).map((r) => fromDoc(r.document));
}

/** Admin: approve / reject / block / back to pending, with an optional note for the shop. */
export async function setShopStatus(id, status, note = "") {
  const now = new Date().toISOString();
  const fields = { status: toValue(status), adminNote: toValue(note), updatedAt: toValue(now) };
  const keys = ["status", "adminNote", "updatedAt"];
  if (status === "approved") {
    fields.approvedAt = toValue(now);
    keys.push("approvedAt");
  }
  const mask = keys.map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${id}?${mask}&currentDocument.exists=true&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not change the shop");
  return fromDoc(await res.json());
}

// Monthly packs for partner shops (owner's decision 2026-12-31). The pack (shop.role + its ticks, lib/roles.js)
// and the monthly fee are one choice in Admin -> Users -> Shops. Fields on the shop: role, perms, plan,
// planPaidUntil ("YYYY-MM-DD"), trialStart ("YYYY-MM-DD"). Only the owner writes them (firestore.rules).
// Nothing is blocked by itself: Admin, the shop's Dashboard and the shop screen show the warning; the owner decides.
export const TRIAL_DAYS = 30;
export const SHOP_PLANS = {
  trial: { label: "Trial", role: "Trial", fee: 0 },
  billing: { label: "Billing Pack", role: "Billing Pack", fee: 499, yearFee: 4999 },
  full: { label: "Full Pack", role: "Full Pack", fee: 999, yearFee: 9999 },
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayYmd = () => ymd(new Date());
const addDays = (day, n) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const dayGap = (a, b) => Math.round((new Date(`${a}T00:00:00`) - new Date(`${b}T00:00:00`)) / 86400000);

/** The shop's pack key ("trial" | "billing" | "full"), from its pack name; "" = no pack chosen yet. */
export function planOf(shop) {
  const name = String(shop?.role || "").trim().toLowerCase();
  return Object.keys(SHOP_PLANS).find((k) => SHOP_PLANS[k].role.toLowerCase() === name) || "";
}

/** Last free day of the trial (trialStart, else the day the shop was made, + 30 days). */
export function trialEnds(shop) {
  const start = shop?.trialStart || String(shop?.createdAt || "").slice(0, 10) || todayYmd();
  return addDays(start, TRIAL_DAYS - 1);
}

/**
 * Where the shop's monthly payment stands:
 * { key, plan, state: "none" | "trial" | "trial-over" | "paid" | "unpaid", due, daysLeft, till }
 * due = show the warning (no pack, trial over, or this month not paid).
 */
export function planState(shop, now = new Date()) {
  const key = planOf(shop);
  const plan = SHOP_PLANS[key];
  const today = ymd(now);
  if (!plan) return { key, plan, state: "none", due: true, daysLeft: 0, till: "" };
  if (!plan.fee) {
    const till = trialEnds(shop);
    const daysLeft = dayGap(till, today) + 1;
    return { key, plan, state: daysLeft > 0 ? "trial" : "trial-over", due: daysLeft <= 0, daysLeft: Math.max(0, daysLeft), till };
  }
  const till = shop.planPaidUntil || "";
  const paid = !!till && till >= today;
  return { key, plan, state: paid ? "paid" : "unpaid", due: !paid, daysLeft: paid ? dayGap(till, today) + 1 : 0, till };
}

/** True when a live shop needs the owner's attention: no pack, trial over, or this month not paid. */
export function planDue(shop, now = new Date()) {
  if (shop?.status !== "approved") return false;
  return planState(shop, now).due;
}

export const niceDate = (day) => (day ? new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

/** One line for Admin, e.g. "✓ Billing Pack ₹499/month · paid till 31 Jan 2027" or "⚠️ Trial over - choose a pack". */
export function planLine(shop, now = new Date()) {
  const p = planState(shop, now);
  if (p.state === "none") return "⚠️ No pack chosen yet";
  if (p.state === "trial") return `🎁 Trial (free) · ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left, till ${niceDate(p.till)}`;
  if (p.state === "trial-over") return `⚠️ Trial over on ${niceDate(p.till)} · choose a pack`;
  const name = `${p.plan.label} ₹${p.plan.fee}/month`;
  return p.state === "paid" ? `✓ ${name} · paid till ${niceDate(p.till)}` : `⚠️ ${name} · payment due${p.till ? ` (paid till ${niceDate(p.till)})` : ""}`;
}

/** Paid-until date one month after today (or after the current paid-until date, if later). */
export function nextPaidUntil(shop, now = new Date()) {
  const from = shop?.planPaidUntil && shop.planPaidUntil >= ymd(now) ? new Date(`${shop.planPaidUntil}T00:00:00`) : now;
  const d = new Date(from);
  d.setMonth(d.getMonth() + 1);
  return ymd(d);
}

/**
 * Admin: change the shop's pack and / or paid-until date.
 * change: { plan?, role?, perms?, trialStart?, planPaidUntil? } - a pack change sends plan + role + perms together.
 */
export async function setShopPlan(id, change) {
  const fields = { updatedAt: toValue(new Date().toISOString()) };
  for (const k of ["plan", "role", "trialStart", "planPaidUntil"]) if (change[k] !== undefined) fields[k] = toValue(change[k]);
  if (change.perms !== undefined) fields.perms = { arrayValue: { values: change.perms.map((x) => ({ stringValue: String(x) })) } };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${id}?${mask}&currentDocument.exists=true&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save the plan");
  return fromDoc(await res.json());
}

/** Admin: remove a shop - it moves to the 🗑 Bin (its products stay, hidden while the shop is gone). */
export async function deleteShop(id, name = "") {
  await moveToBin({ kind: "Shop", label: name || id, paths: [`shops/${id}`] });
}

// ---------- open / closed ----------
// The shop taps "Open shop" each day; it stays open until its closing time (default 8 PM)
// and then closes by itself, or until it taps "Close shop".

export const DEFAULT_CLOSE_AT = "20:00";
export const CLOSE_TIMES = ["17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"];
export const timeLabel = (hhmm) => {
  const [h, m] = String(hhmm || DEFAULT_CLOSE_AT).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

/** Time (ms) the shop closes when it opens now: today's closing time, or midnight if that has passed. */
export function openUntilFor(closeAt = DEFAULT_CLOSE_AT, now = new Date()) {
  const [h, m] = String(closeAt || DEFAULT_CLOSE_AT).split(":").map(Number);
  const close = new Date(now);
  close.setHours(h, m || 0, 0, 0);
  if (close <= now) close.setHours(23, 59, 0, 0);
  return close.getTime();
}

/** Is the shop taking orders right now? (Approved shops from before "openUntilMs" count as open.) */
export const isShopOpen = (shop, now = Date.now()) =>
  !!shop && shop.open !== false && (!Number(shop.openUntilMs) || now < Number(shop.openUntilMs));

export const validMobile = (m) => /^[6-9]\d{9}$/.test(String(m || "").replace(/\D/g, "").slice(-10));
export const validFssai = (f) => !f || /^\d{14}$/.test(String(f).replace(/\s/g, ""));

// ---------- marketplace: shops near the customer ----------

/** Id used for Kadai Veedhi's own shop (the main catalogue). Orders without shopId belong to it too. */
export const KV_SHOP_ID = "kadaiveedhi";
export const isPartnerShop = (id) => !!id && id !== KV_SHOP_ID;

/** One approved shop (no login needed), or null. */
export async function fetchShop(id) {
  if (!id) return null;
  const res = await fetch(`${BASE_URL}/shops/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) return null;
  const shop = fromDoc(await res.json());
  return shop.status === "approved" ? shop : null;
}

/** Areas a shop delivers to: [{district, areas}]. If the shop has not set any, its own area. */
export function shopAreas(shop) {
  const list = parseDeliveryAreas(shop?.deliveryAreas).filter((d) => d.areas.length);
  if (list.length) return list;
  return shop?.district && shop?.area ? [{ district: shop.district, areas: [shop.area] }] : [];
}

const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
export const shopDeliversTo = (shop, district, area) =>
  shopAreas(shop).some((d) => same(d.district, district) && d.areas.some((a) => same(a, area)));

const money = (v, fallback = 0) => {
  const n = Math.round(Number(String(v ?? "").replace(/[^\d.]/g, "")));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : fallback;
};

/**
 * A partner shop's delivery rules in the same shape as settings/store, so checkout works the same:
 * its own delivery fee / minimum order / areas / UPI ID; slots and cash on delivery come from Kadai Veedhi.
 */
export function shopAsSettings(shop, base = DEFAULT_SETTINGS) {
  return {
    ...base,
    shopName: shop.shopName,
    deliveryFee: money(shop.deliveryFee, 30),
    freeDeliveryAbove: money(shop.freeDeliveryAbove, 0),
    minOrder: money(shop.minOrder, 0),
    deliveryTime: shop.deliveryTime || base.deliveryTime,
    deliveryAreas: JSON.stringify(shopAreas(shop)),
    // UPI goes only to the shop's own UPI ID, never to Kadai Veedhi's. Without a valid one: no UPI at all.
    upiId: shopUpiId(shop),
    upiOnDelivery: base.upiOnDelivery && !!shopUpiId(shop),
    servicePincodes: "",
    distanceDelivery: false,
  };
}

let shopsCache = null;
let shopsInflight = null;
const shopListeners = new Set();
export function refreshShops() {
  shopsInflight = fetchApprovedShops()
    .then((list) => {
      shopsCache = list;
      shopListeners.forEach((fn) => fn(list));
      return list;
    })
    .catch(() => shopsCache || [])
    .finally(() => {
      shopsInflight = null;
    });
  return shopsInflight;
}
/** Approved partner shops (null while loading). */
export function useApprovedShops() {
  const [list, setList] = useState(shopsCache);
  useEffect(() => {
    shopListeners.add(setList);
    if (shopsCache) setList(shopsCache);
    else if (!shopsInflight) refreshShops();
    return () => shopListeners.delete(setList);
  }, []);
  return list;
}

// ---------- a shop's products: shops/<shopId>/products/<listingId> ----------
// listingId = the catalogue product id (picked from Kadai Veedhi's list) or "own_<time>" (shop's own item).

const LISTING_TEXT = ["productId", "name", "nameTa", "unit", "category", "emoji", "price", "mrp", "imageV", "barcode", "gstRate", "hsn", "expiry", "updatedAt", "brand", "type"];
// Starting GST list (India, from 22 Sep 2025). The live list is Admin -> Master -> GST rates (lib/gst.js).
export const GST_RATES = ["0", "5", "18", "40"];

/** Stock count of a listing: a number when the shop counts stock, null when it does not. */
export const stockOf = (listing) => (listing?.stockQty === "" || listing?.stockQty == null ? null : Number(listing.stockQty));
const LISTING_BOOL = ["inStock", "active"];

function listingFields(item) {
  const fields = {};
  for (const k of LISTING_TEXT) fields[k] = { stringValue: String(item[k] ?? "").trim() };
  for (const k of LISTING_BOOL) fields[k] = { booleanValue: item[k] !== false };
  // stock count (so sales can count it down), or empty = not counted. Loose items may have part of a kg (12.5).
  const qty = String(item.stockQty ?? "").trim();
  const nq = Math.round((Number(qty) || 0) * 1000) / 1000;
  fields.stockQty = qty === "" ? { nullValue: null } : Number.isInteger(nq) ? { integerValue: String(nq) } : { doubleValue: nq };
  fields.updatedAt = { stringValue: new Date().toISOString() };
  // product code (#MA01 - lib/productCodes.js): written only when known, so a save never wipes it
  if (item.code) fields.code = { stringValue: String(item.code) };
  if (item.createdAt) fields.createdAt = { stringValue: String(item.createdAt) };
  return fields;
}

/** Every listing of a shop (customers see only active ones). */
export async function fetchListings(shopId, { signedIn = false } = {}) {
  const out = [];
  let pageToken = "";
  do {
    const url = `${BASE_URL}/shops/${encodeURIComponent(shopId)}/products?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}&key=${FIREBASE_API_KEY}`;
    const res = signedIn ? await authFetch(url) : await fetch(url);
    if (!res.ok) throw await errorOf(res, "Could not load products");
    const j = await res.json();
    (j.documents || []).forEach((d) => out.push(fromDoc(d)));
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/**
 * Saves a product. before = the product as the screen had it: then only what the person changed is sent, so a stock
 * count (or a price) changed meanwhile by a bill or another phone stays right. Without before: a new product.
 */
export async function saveListing(shopId, item, before) {
  const id = item.id || item.productId || `own_${Date.now()}`;
  const fields = listingFields(item);
  if (before) {
    const old = listingFields(before);
    for (const k of Object.keys(fields)) if (k !== "updatedAt" && JSON.stringify(fields[k]) === JSON.stringify(old[k])) delete fields[k];
  }
  // only the fields sent are changed - others (the product code, photo info) stay as they are
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  // a product removed meanwhile does not come back half-filled; one from our list, added on another phone, is not overwritten
  const only = before ? "&currentDocument.exists=true" : item.id ? "" : "&currentDocument.exists=false";
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/products/${encodeURIComponent(id)}?${mask}${only}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (before && res.status === 404) throw new Error("This product was removed on another phone. Please refresh the page.");
  if (only && !before && res.status === 409) throw new Error("This product is already in your list. Please refresh the page.");
  if (!res.ok) throw await errorOf(res, "Could not save the product");
  return fromDoc(await res.json());
}

/** The shop removes a product: it moves to Kadai Veedhi's 🗑 Bin with its photo (only the owner restores or deletes it). */
export async function deleteListing(shopId, id, label = "") {
  await moveToBin({ kind: "Shop product", label: label || id, paths: [`shops/${shopId}/products/${encodeURIComponent(id)}`, `shops/${shopId}/images/${encodeURIComponent(id)}`] });
}

/**
 * Shop owner: saves their own photo for a product (dataUri from pickPhotoWeb), or removes it (null)
 * so our catalogue photo (or the emoji) shows again. Returns the updated listing.
 */
export async function saveListingPhoto(shopId, listing, dataUri) {
  const url = `${BASE_URL}/shops/${shopId}/images/${encodeURIComponent(listing.id)}?key=${FIREBASE_API_KEY}`;
  if (dataUri) {
    if (dataUri.length > 900000) throw new Error("Photo is too big even after resizing. Please choose a smaller picture.");
    const res = await authFetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { data: { stringValue: dataUri }, updatedAt: { stringValue: new Date().toISOString() } } }),
    });
    if (!res.ok) throw await errorOf(res, "Could not save the photo");
  } else {
    await authFetch(url, { method: "DELETE" });
  }
  return saveListing(shopId, { ...listing, imageV: dataUri ? String(Date.now()) : "" }, listing);
}

/**
 * Listing -> product object for ProductCard / the cart.
 * via "shop": bought on the shop's own page (one-shop cart, the shop chooses who delivers).
 * via "products": bought in Kadai Veedhi's all-products list (mixed cart, Kadai Veedhi delivers).
 */
export function listingToProduct(listing, shop, via = "shop") {
  return {
    // different cart ids for the two ways of buying, so the two kinds of cart never mix
    id: via === "products" ? `kv~${shop.id}~${listing.id}` : `${shop.id}~${listing.id}`,
    // catalogue id, so the product photo is found (own items show their emoji)
    productId: listing.productId || "",
    variant: "",
    name: listing.name,
    nameTa: listing.nameTa || "",
    price: String(money(listing.price, 0)),
    mrp: listing.mrp ? String(money(listing.mrp, 0)) : "",
    unit: listing.unit || "",
    category: listing.category || "Other",
    emoji: listing.emoji || "🛒",
    variants: "[]", // shops sell one pack size per listing
    // the shop's own photo (shops/<shopId>/images/<listingId>), else our catalogue photo, else the emoji
    ...(listing.imageV ? { photoPath: `shops/${shop.id}/images`, photoId: listing.id, imageV: listing.imageV } : {}),
    stock: listing.inStock === false || (stockOf(listing) !== null && stockOf(listing) <= 0) ? 0 : 100,
    ...(listing.gstRate ? { gstRate: listing.gstRate, hsn: listing.hsn || "" } : {}),
    shopId: shop.id,
    shopName: shop.shopName,
    via,
  };
}

// ---------- the seller's orders ----------

export const ORDER_STEPS = ["Placed", "Processing", "Out for Delivery", "Delivered"];

/** Orders placed with the logged-in seller's shop (newest first). */
export async function fetchShopOrders(shopId) {
  const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "orders" }],
        where: { fieldFilter: { field: { fieldPath: "shopId" }, op: "EQUAL", value: { stringValue: shopId } } },
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load orders");
  const rows = await res.json();
  return rows
    .filter((r) => r.document)
    .map((r) => {
      const d = r.document;
      const f = d.fields || {};
      const v = (k) => f[k]?.stringValue ?? f[k]?.integerValue ?? f[k]?.doubleValue ?? "";
      let items = [];
      try {
        items = JSON.parse(v("items") || "[]");
      } catch {}
      return {
        id: d.name.split("/").pop(),
        path: d.name,
        name: v("name"),
        phone: v("phone"),
        address: v("address"),
        area: v("area"),
        district: v("district"),
        landmark: v("landmark"),
        location: v("location"),
        status: v("status") || "Placed",
        total: Number(v("total")) || 0,
        deliveryFee: Number(v("deliveryFee")) || 0,
        paymentMethod: v("paymentMethod"),
        selectedSlot: v("selectedSlot"),
        createdAt: v("createdAt"),
        deliveryBy: v("deliveryBy") || "self",
        sellerNote: v("sellerNote"),
        cancelledBy: v("cancelledBy"),
        mode: v("mode"),
        fulfilment: v("fulfilment") || "delivery",
        hasCode: f.hasCode?.booleanValue === true, // pickup: the shop must type the customer's code
        noCodeReason: v("noCodeReason"), // ... or the shop owner wrote why it was given without the code
        paymentStatus: v("paymentStatus"),
        advanceAmount: Number(v("advanceAmount")) || 0,
        deliveryDate: v("deliveryDate"),
        balanceStatus: v("balanceStatus"), // lib/pickupBalance.js
        balanceAt: v("balanceAt"),
        balanceUpi: v("balanceUpi"),
        gstMode: v("gstMode"), // the shop's GST details when the order was placed (lib/gstMode.js)
        shopGstin: v("shopGstin"),
        riderName: v("riderName"),
        riderPhone: v("riderPhone"),
        groupId: v("groupId"),
        couponCode: v("couponCode"),
        couponDiscount: Number(v("couponDiscount")) || 0,
        pointsDiscount: Number(v("pointsDiscount")) || 0,
        priceCheck: v("priceCheck"), // the Kadai Veedhi server's check (every 30 min): "ok" | "warn"
        priceNote: v("priceNote"),
        stockTaken: v("stockTaken"), // lib/orderStock.js
        stockBack: f.stockBack?.booleanValue === true,
        items,
      };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** Seller changes an order: status, who delivers, a note. (firestore.rules allows only these.) */
export async function updateShopOrder(path, changes) {
  const allowed = ["status", "deliveryBy", "sellerNote", "paymentStatus", "paidAt", "balanceStatus", "balanceAt", "balanceUpi", "deliveryCode", "noCodeReason"];
  const keys = Object.keys(changes).filter((k) => allowed.includes(k));
  const fields = { sellerUpdatedAt: { stringValue: new Date().toISOString() } };
  keys.forEach((k) => (fields[k] = { stringValue: String(changes[k]) }));
  const mask = [...keys, "sellerUpdatedAt"].map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`https://firestore.googleapis.com/v1/${path}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not update the order");
}

/** Admin: changes any of a shop's details (Admin -> Shops -> ✏️ Edit), its role and ticks (role, perms list). */
export async function adminUpdateShop(id, changes) {
  const keys = Object.keys(changes).filter((k) => savable(k) || ["adminNote", "commissionPercent", "role", "perms", "shopType"].includes(k));
  const fields = { updatedAt: toValue(new Date().toISOString()) };
  for (const k of keys)
    fields[k] = k === "perms" ? { arrayValue: { values: (changes.perms || []).map((x) => ({ stringValue: String(x) })) } } : toValue(BOOL.includes(k) ? !!changes[k] : NUM.includes(k) ? Number(changes[k]) || 0 : String(changes[k] ?? "").trim());
  const mask = [...keys, "updatedAt"].map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${id}?${mask}&currentDocument.exists=true&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await errorOf(res, "Could not save the shop");
  return fromDoc(await res.json());
}
