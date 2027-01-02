// Shop types (COMMON_APP_PLAN.md, stage B): grocery, hotel, electrical and plumbing, others.
// What a type can do is fixed here under four keys. Screens ask typeOf(shop).stock and so on;
// they never check for "hotel" directly.
// The names are in "masters" (Admin -> Master -> Shop types, owner only - firestore.rules):
//   { kind: "shoptype", name, nameTa, emoji, active, order, parent: the fixed key it works like }
// The record id says the key too: "st-hotel", or "st-other-<code>" for a type the owner adds (Bakery).
// So a shop's type still works when the list cannot load.
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY } from "./session";
import { GROCERY_TYPE, parseMaster } from "./masters";
import { shopDelivers } from "./roles";

export const SHOPTYPE_KIND = "shoptype";
export const DEFAULT_TYPE = GROCERY_TYPE; // a shop with no type; this one is never removed

/**
 * stock: "optional" (counted if the shop wants) | "counted" | "none" (only "Sold out today")
 * extras: more details of an item;  steps: order steps between accepting and handing over
 * delivery: "slot" | "asap";  licence: "fssai" | "ask";  allShops: in the "Kadai Veedhi - All shops" list
 */
const CAN = {
  grocery: { units: ["kg", "g", "litre", "piece"], stock: "optional", extras: ["expiry"], steps: [], delivery: "slot", licence: "fssai", allShops: true },
  hotel: { units: ["plate", "piece"], stock: "none", extras: ["food"], steps: ["cooking", "ready"], delivery: "asap", licence: "fssai", allShops: false },
  electrical: { units: ["piece", "metre", "roll"], stock: "counted", extras: ["size", "warranty"], steps: [], delivery: "slot", licence: "ask", allShops: false },
  other: { units: [], stock: "optional", extras: [], steps: [], delivery: "slot", licence: "ask", allShops: false },
};
export const TYPE_KEYS = Object.keys(CAN);

const starter = (key, name, nameTa, emoji, order) => ({ id: `st-${key}`, kind: SHOPTYPE_KIND, parent: key, name, nameTa, emoji, order, active: true });
/** The four types, used until the owner changes something and when the list cannot load. */
export const STARTER_TYPES = [
  starter("grocery", "Grocery", "மளிகை", "🛒", 10),
  starter("hotel", "Hotel", "ஹோட்டல்", "🍽️", 20),
  starter("electrical", "Electrical and plumbing", "எலக்ட்ரிக்கல் மற்றும் பிளம்பிங்", "🔌", 30),
  starter("other", "Others", "மற்றவை", "🏪", 40),
];
export const isStarterType = (id) => STARTER_TYPES.some((t) => t.id === id);

/** "st-other-lx3f" -> "other"; no type, or one this version does not know -> "grocery". */
export function typeKey(id) {
  const key = /^st-([a-z]+)(-|$)/.exec(String(id || ""))?.[1];
  return Object.hasOwn(CAN, key || "") ? key : "grocery";
}

/** What this shop's type can do: typeOf(shop).stock, .delivery ... */
export const typeOf = (shop) => ({ key: typeKey(shop?.shopType), ...CAN[typeKey(shop?.shopType)] });

/** In "Kadai Veedhi - All shops": Full Pack shops (home delivery) whose type belongs there (groceries). Same in firestore.rules. */
export const inAllShops = (shop) => shopDelivers(shop) && typeOf(shop).allShops;

/** Name, Tamil name and emoji of a shop's type. A type that is not in the list shows the one it works like. */
export function shopTypeInfo(shop, list = STARTER_TYPES) {
  const id = shop?.shopType || DEFAULT_TYPE;
  return list.find((t) => t.id === id) || list.find((t) => t.id === `st-${typeKey(id)}`) || STARTER_TYPES.find((t) => t.parent === typeKey(id));
}

/** The id of a type the owner adds. */
export const newTypeId = (key) => `st-${key}-${Date.now().toString(36)}`;

/** Saved records over the four starting types, removed ones too (active = false). `saved` = it is in the database. */
export function mergeTypes(entries = []) {
  const mine = entries.filter((e) => e.kind === SHOPTYPE_KIND);
  return [...STARTER_TYPES.filter((t) => !mine.some((e) => e.id === t.id)), ...mine.map((e) => ({ ...e, saved: true }))].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** Checks a new / changed name. Returns "" when fine, else the reason. */
export function typeProblem(name, list, ownId = "") {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return "Type the English name, for example Bakery.";
  const twin = list.find((t) => t.id !== ownId && t.name.trim().toLowerCase() === n);
  return twin ? `"${twin.name}" is already in the list${twin.active ? "" : " (removed - restore it below)"}.` : "";
}

/** The list from the database (anyone can read). Throws when it cannot load: then use mergeTypes(). */
export async function loadShopTypes() {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: { from: [{ collectionId: "masters" }], where: { fieldFilter: { field: { fieldPath: "kind" }, op: "EQUAL", value: { stringValue: SHOPTYPE_KIND } } } },
    }),
  });
  if (!res.ok) throw new Error(`Could not load the shop types (${res.status}).`);
  const rows = await res.json();
  return mergeTypes((Array.isArray(rows) ? rows : []).filter((r) => r.document).map((r) => parseMaster(r.document)));
}

/** The list for a screen: the four starting types until it loads, and when it cannot load. needed = false: do not load it. */
export function useShopTypes(needed = true) {
  const [types, setTypes] = useState(STARTER_TYPES);
  useEffect(() => {
    if (!needed) return undefined;
    let alive = true;
    loadShopTypes().then((l) => alive && setTypes(l)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [needed]);
  return types;
}
