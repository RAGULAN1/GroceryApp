// Shop settings edited by the admin (Admin panel -> Store tab) and read by the website.
// Stored in Firestore at settings/store (anyone can read, only the admin can change - see firestore.rules).
// Anything not set yet falls back to DEFAULT_SETTINGS below.
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { legacyToKeep } from "./gstMode";
import { validUpiId } from "./upi";

export const DEFAULT_SETTINGS = {
  // Shop details
  shopName: "Kadai Veedhi",
  tagline: "Quality groceries at your doorstep",
  phone: "",
  whatsapp: "",
  email: "",
  address: "",
  hours: "",
  mapsUrl: "",
  ownerName: "",
  gstin: "",
  upiId: "", // shop UPI ID (e.g. kadaiveedhi@okaxis) - "Pay now by UPI" link + QR (free, no gateway)
  fssai: "", // 14-digit FSSAI licence / registration number (shown in the footer and on bills)
  // Delivery & payment
  deliveryFee: 40,
  freeDeliveryAbove: 0, // 0 = no free delivery
  minOrder: 0, // 0 = no minimum
  servicePincodes: "", // comma separated; empty = deliver everywhere (used only when no deliveryAreas)
  deliveryAreas: "[]", // JSON [{ district, areas: [...] }] - see lib/deliveryAreas.js
  deliveryPeople: "[]", // JSON [{ name, phone }] - Admin -> 🚚 Pickups
  deliverySlots: "9 AM - 12 PM, 12 PM - 3 PM, 3 PM - 6 PM, 6 PM - 9 PM",
  deliveryTime: "2 hours",
  sameDayCutoff: "18:00", // orders before this time can be delivered today (PLAN.md); later -> tomorrow
  allowPickup: true,
  // Loyalty points: earn per ₹100, worth ₹ each, use up to this % of an order
  loyaltyOn: true,
  pointsPer100: 1,
  pointValue: 1,
  maxPointsPercent: 20,
  dailyPriceIds: "[]", // JSON product ids pinned to Admin -> Prices -> ⚡ Today's prices // customers may choose "Pick up from shop" at checkout
  cashOnDelivery: true,
  upiOnDelivery: true,
  // Delivery charge by distance (Admin -> Store -> Delivery by distance)
  distanceDelivery: false, // false = flat deliveryFee above
  shopLat: "", // shop location, e.g. "13.0827"
  shopLng: "", // e.g. "80.2707"
  deliveryRates: "[]", // JSON: [{ "upToKm": 3, "perKm": 5 }, ...]
  minDeliveryCharge: 0, // ₹, 0 = no minimum
  maxDeliveryKm: 0, // 0 = no limit
  pincodeKm: "[]", // JSON: [{ "pincode": "600040", "km": 3 }, ...] - used when the customer doesn't share GPS
  // Website text
  announcement: "Groceries delivered in 2 hours  ·  Pick a slot from 9 AM to 9 PM",
  aboutText: "",
  privacyPolicy: "",
  termsText: "",
  refundPolicy: "",
  deliveryPolicy: "",
  cancellationPolicy: "",
  grievanceText: "",
  // Grievance Officer (Consumer Protection (E-Commerce) Rules, 2020) - empty = owner name / phone / email
  grievanceName: "",
  grievancePhone: "",
  grievanceEmail: "",
};

const NUMBER_FIELDS = ["deliveryFee", "freeDeliveryAbove", "minOrder", "minDeliveryCharge", "maxDeliveryKm", "pointsPer100", "pointValue", "maxPointsPercent"];
const BOOL_FIELDS = ["cashOnDelivery", "upiOnDelivery", "distanceDelivery", "allowPickup", "loyaltyOn"];
const DOC_URL = `${BASE_URL}/settings/store`;

// ---------- helpers used by the website ----------

/** "600001, 600002 600003" -> ["600001", "600002", "600003"] */
export const parseList = (text, sep = /[\s,]+/) =>
  String(text || "")
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);

export const pincodesOf = (s) => parseList(s.servicePincodes).filter((p) => /^\d{6}$/.test(p));
export const slotsOf = (s) => parseList(s.deliverySlots, /,/);
export const deliversToPincode = (s, pincode) => {
  const list = pincodesOf(s);
  return list.length === 0 || list.includes(String(pincode || "").trim());
};

// ---------- delivery charge by distance ----------

const ROAD_FACTOR = 1.3; // roads are ~30% longer than a straight line

const parseJson = (text, fallback) => {
  try {
    const v = JSON.parse(text || "");
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
};

/** Rate table rows sorted by distance: [{ upToKm, perKm }] */
export const ratesOf = (s) =>
  parseJson(s.deliveryRates, [])
    .map((r) => ({ upToKm: Number(r.upToKm) || 0, perKm: Number(r.perKm) || 0 }))
    .filter((r) => r.upToKm > 0)
    .sort((a, b) => a.upToKm - b.upToKm);

/** Pincode distance rows: [{ pincode, km }] */
export const pincodeKmOf = (s) =>
  parseJson(s.pincodeKm, [])
    .map((r) => ({ pincode: String(r.pincode || "").trim(), km: Number(r.km) || 0 }))
    .filter((r) => /^\d{6}$/.test(r.pincode) && r.km > 0);

export const hasShopLocation = (s) => Number.isFinite(parseFloat(s.shopLat)) && Number.isFinite(parseFloat(s.shopLng));

/** Approximate road distance (km) from the shop to a GPS point, or null. */
export function kmFromShop(s, lat, lng) {
  if (!hasShopLocation(s) || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const lat1 = parseFloat(s.shopLat);
  const lng1 = parseFloat(s.shopLng);
  const dLat = toRad(lat - lat1);
  const dLng = toRad(lng - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat)) * Math.sin(dLng / 2) ** 2;
  const straight = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straight * ROAD_FACTOR * 10) / 10;
}

/** Distance from the pincode table, or null. */
export const kmForPincode = (s, pincode) => pincodeKmOf(s).find((r) => r.pincode === String(pincode || "").trim())?.km ?? null;

/**
 * Delivery charge for an order.
 * Returns { fee, km, rate, mode: "flat" | "distance" | "unknown" | "tooFar" | "free" }.
 *   km: distance (from GPS or pincode) - pass null when not known yet.
 */
export function deliveryQuote(s, subtotal, km) {
  if (s.freeDeliveryAbove > 0 && subtotal >= s.freeDeliveryAbove) return { fee: 0, km, mode: "free" };
  const rates = ratesOf(s);
  if (!s.distanceDelivery || rates.length === 0) return { fee: Number(s.deliveryFee) || 0, km, mode: "flat" };
  if (km === null || km === undefined || !Number.isFinite(km)) return { fee: null, km: null, mode: "unknown" };
  if (s.maxDeliveryKm > 0 && km > s.maxDeliveryKm) return { fee: null, km, mode: "tooFar" };
  const row = rates.find((r) => km <= r.upToKm) || rates[rates.length - 1];
  const fee = Math.max(Math.round(km * row.perKm), Number(s.minDeliveryCharge) || 0);
  return { fee, km, rate: row.perKm, mode: "distance" };
}

/** Short text for the delivery charge rule, e.g. "₹5 per km" or "₹40 delivery". */
export function deliveryRuleText(s) {
  const rates = ratesOf(s);
  if (s.distanceDelivery && rates.length) {
    const min = Math.min(...rates.map((r) => r.perKm));
    return { perKm: min, distance: true };
  }
  return { fee: Number(s.deliveryFee) || 0, distance: false };
}

/** Delivery fee for a cart subtotal, using free-delivery-above. */
export const deliveryFeeFor = (s, subtotal) =>
  s.freeDeliveryAbove > 0 && subtotal >= s.freeDeliveryAbove ? 0 : Number(s.deliveryFee) || 0;

export function paymentMethodsOf(s) {
  const list = [];
  if (s.cashOnDelivery) list.push({ id: "Cash on Delivery", label: "Cash on delivery", icon: "💵", note: "Pay in cash when your order arrives" });
  if (validUpiId(s.upiId)) list.push({ id: "UPI (pay now)", label: "Pay now by UPI", icon: "⚡", note: "Pay from your phone right after ordering - GPay, PhonePe, Paytm" });
  if (s.upiOnDelivery) list.push({ id: "UPI on Delivery", label: "UPI on delivery", icon: "📱", note: "Scan & pay with GPay, PhonePe or Paytm at your door" });
  if (list.length === 0) list.push({ id: "Cash on Delivery", label: "Cash on delivery", icon: "💵", note: "Pay in cash when your order arrives" });
  return list;
}

// 🛍️ Tick & Pick (order online, collect from the shop): the full amount by UPI, or half now as an advance to
// confirm the order and the rest at the shop (both need a valid UPI ID), or the full amount at the shop if the
// shop admin allows it (pickupCash). firestore.rules accepts only these three names. Empty = no Tick & Pick.
export const UPI_NOW = "UPI (pay now)";
export const UPI_ADVANCE = "UPI advance (half now)";
export const PAY_AT_SHOP = "Cash at the shop"; // "cash": Day closing counts it in the drawer
export const PAY_AT_SHOP_LABEL = "Pay the full amount at the shop";
export const advanceOf = (total) => Math.ceil(Number(total || 0) / 2);
export function pickupPayMethods(s) {
  const list = [];
  if (validUpiId(s.upiId)) list.push(
    { id: UPI_NOW, label: "Pay full now by UPI", icon: "⚡", note: "Pay from your phone right after ordering - GPay, PhonePe, Paytm" },
    { id: UPI_ADVANCE, label: "Pay half now, rest at the shop", icon: "🌓", note: "Pay half by UPI now to confirm the order. Pay the rest when you collect it." },
  );
  if (s.pickupCash === true) list.push({ id: PAY_AT_SHOP, label: PAY_AT_SHOP_LABEL, icon: "🏪", note: "Nothing to pay now. Pay when you collect your order." });
  return list;
}

// ---------- Firestore read / write ----------

function fromFirestore(doc) {
  const out = {};
  for (const [key, v] of Object.entries(doc?.fields || {})) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    if (NUMBER_FIELDS.includes(key)) out[key] = Number(v.integerValue ?? v.doubleValue ?? v.stringValue ?? 0) || 0;
    else if (BOOL_FIELDS.includes(key)) out[key] = v.booleanValue ?? v.stringValue === "true";
    else out[key] = v.stringValue ?? "";
  }
  if (doc?.fields?.legacyGstin) out.legacyGstin = doc.fields.legacyGstin.stringValue ?? ""; // lib/gstMode.js
  return out;
}

function toFirestore(settings) {
  const fields = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const value = settings[key] ?? DEFAULT_SETTINGS[key];
    if (NUMBER_FIELDS.includes(key)) fields[key] = { integerValue: String(Math.max(0, Math.round(Number(value) || 0))) };
    else if (BOOL_FIELDS.includes(key)) fields[key] = { booleanValue: !!value };
    else fields[key] = { stringValue: String(value ?? "") };
  }
  fields.updatedAt = { stringValue: new Date().toISOString() };
  return { fields };
}

export async function fetchStoreSettings() {
  const res = await fetch(`${DOC_URL}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return { ...DEFAULT_SETTINGS };
  if (!res.ok) throw new Error(`Could not load settings (${res.status})`);
  return { ...DEFAULT_SETTINGS, ...fromFirestore(await res.json()) };
}

/** Admin only (Firestore rules refuse everyone else). Returns the saved settings. */
export async function saveStoreSettings(settings) {
  const body = toFirestore(settings);
  // the GSTIN before its first change is kept for older orders' bills
  const before = await fetchStoreSettings();
  const legacy = before.legacyGstin ?? legacyToKeep(before, body.fields.gstin.stringValue);
  if (legacy !== undefined) body.fields.legacyGstin = { stringValue: legacy };
  const res = await authFetch(`${DOC_URL}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Save failed (${res.status})`);
  }
  const saved = { ...DEFAULT_SETTINGS, ...fromFirestore(await res.json()) };
  cached = saved;
  listeners.forEach((fn) => fn(saved));
  return saved;
}

// ---------- shared cache + hook ----------

let cached = null;
let inflight = null;
const listeners = new Set();

export function refreshStoreSettings() {
  inflight = fetchStoreSettings()
    .then((s) => {
      cached = s;
      listeners.forEach((fn) => fn(s));
      return s;
    })
    .catch(() => cached || DEFAULT_SETTINGS)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Current shop settings (defaults first, then the saved ones once loaded). */
export function useStoreSettings() {
  const [settings, setSettings] = useState(cached || DEFAULT_SETTINGS);
  useEffect(() => {
    listeners.add(setSettings);
    if (cached) setSettings(cached);
    else if (!inflight) refreshStoreSettings();
    return () => listeners.delete(setSettings);
  }, []);
  return settings;
}
