// Master lists (Admin -> Catalogue -> 🗂️ Master), Firestore collection "masters".
// One document per entry:
//   kind:     "category" | "type" | "product" | "brand" | "size"
//   name, nameTa
//   parent:   category id (type, size) or type id (product); "" for category and brand
//   emoji, unitKind ("weight" | "volume" | "count" | "mixed"):  categories only
//   shopTypes: list of shop type ids that see it (category and brand only; none = grocery). Types, product
//              names and quantities follow their category. Names stay unique across ALL shop types.
//   order:    sort order;  active: false = removed (hidden from the lists, can be restored)
//   builtin:  true for the website's own 17 categories (their English name stays fixed)
//   kind "role" (Master -> User roles, owner only): name + perms = comma list of Admin tabs/actions
//             (lib/roles.js). Staff with that role get these ticks.
//   kind "gst" (lib/gst.js) and kind "shoptype" (lib/shopTypes.js): owner only, with their own pages.
// "Create new product" (components/admin/CreateProduct.jsx) builds products from these lists.
import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, EXTRA_CATEGORIES } from "./products";
import { SEED, SEED_BRANDS, BRAND_TA, sizeTa } from "./masterSeed";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { fetchAdminDocs, mergeCatalog } from "./catalog";

// Safe names (MASTER_CRUD.md Step 3): products save the category / type / brand NAME, so once saved
// the English name of these kinds never changes (firestore.rules checks the same). Tamil name and emoji can.
export const NAME_LOCKED_KINDS = ["category", "type", "brand"];

/** A shop with no type, and a category / brand saved before shop types, are grocery (lib/shopTypes.js). */
export const GROCERY_TYPE = "st-grocery";
/** Kinds that say which shop types see them. */
export const TYPED_KINDS = ["category", "brand"];
export const typesOfEntry = (e) => (e?.shopTypes?.length ? e.shopTypes : [GROCERY_TYPE]);
/** Does a shop of this type see the category / brand? "st-other" is seen by every type that works like Others (st-other-...). */
export const forType = (e, typeId) => typesOfEntry(e).some((x) => (typeId || GROCERY_TYPE) === x || (typeId || GROCERY_TYPE).startsWith(`${x}-`));

/**
 * How many products use a category / type / brand: Kadai Veedhi's own products (category only - they
 * have no type / brand) and every partner shop's items (shops/<id>/products). Throws if it cannot check.
 */
export async function countMasterUse(entry, all = []) {
  const name = String(entry.name || "").trim();
  const catName = entry.kind === "type" ? (all.find((e) => e.id === entry.parent)?.name || "").trim() : "";
  const kv = entry.kind === "category" ? mergeCatalog(await fetchAdminDocs(), { includeHidden: true }).filter((p) => !p.gone && String(p.category || "").trim() === name).length : 0;
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "products", allDescendants: true }], select: { fields: [{ fieldPath: "category" }, { fieldPath: "type" }, { fieldPath: "brand" }] } } }),
  });
  if (!res.ok) throw new Error(`Could not check the shops' items (${res.status}).`);
  const v = (f, k) => String(f?.[k]?.stringValue || "").trim();
  const shops = ((await res.json()) || [])
    .filter((r) => r.document)
    .map((r) => r.document.fields || {})
    .filter((f) => (entry.kind === "category" ? v(f, "category") === name : entry.kind === "type" ? v(f, "type") === name && (!catName || v(f, "category") === catName) : v(f, "brand") === name)).length;
  return { kv, shops, total: kv + shops };
}

export const KINDS = [
  { key: "category", label: "Categories", one: "category", emoji: "📂" },
  { key: "type", label: "Types", one: "type", emoji: "🏷️" },
  { key: "product", label: "Products", one: "product name", emoji: "📦" },
  { key: "brand", label: "Brands", one: "brand", emoji: "⭐" },
  { key: "size", label: "Quantities", one: "quantity", emoji: "⚖️" },
];

export const UNIT_KINDS = [
  { key: "weight", label: "Weight (g / kg)", hint: "e.g. 100g, 1kg" },
  { key: "volume", label: "Volume (ml / L)", hint: "e.g. 500ml, 1L" },
  { key: "count", label: "Count (piece / pack)", hint: "e.g. 1 piece, Pack of 3" },
  { key: "mixed", label: "Mixed", hint: "e.g. 500g, 1L, 1 pack" },
];

const DOC_ROOT = BASE_URL.slice(BASE_URL.indexOf("projects/"));
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Seed ids are fixed, so "Add missing starter items" never makes doubles. */
export const seedId = {
  category: (cat) => `c-${slug(cat)}`,
  type: (cat, type) => `t-${slug(cat)}--${slug(type)}`,
  product: (cat, type, name) => `p-${slug(cat)}--${slug(type)}--${slug(name)}`,
  brand: (name) => `b-${slug(name)}`,
  size: (cat, label) => `s-${slug(cat)}--${slug(label)}`,
};

function toFields(e) {
  const f = {};
  for (const k of ["kind", "name", "nameTa", "parent", "emoji", "unitKind"]) if (e[k] !== undefined) f[k] = { stringValue: String(e[k] ?? "") };
  if (e.order !== undefined) f.order = { integerValue: String(Math.round(Number(e.order) || 0)) };
  if (e.active !== undefined) f.active = { booleanValue: !!e.active };
  if (e.builtin !== undefined) f.builtin = { booleanValue: !!e.builtin };
  if (e.gone !== undefined) f.gone = { booleanValue: !!e.gone };
  if (e.shopTypes !== undefined) f.shopTypes = { arrayValue: { values: e.shopTypes.map((x) => ({ stringValue: x })) } };
  if (e.perms !== undefined) f.perms = { stringValue: (e.perms || []).join(",") };
  return f;
}

export function parseMaster(doc) {
  const f = doc.fields || {};
  const s = (k) => f[k]?.stringValue || "";
  return {
    id: doc.name.split("/").pop(),
    kind: s("kind"),
    name: s("name"),
    nameTa: s("nameTa"),
    parent: s("parent"),
    emoji: s("emoji"),
    unitKind: s("unitKind"),
    order: f.order?.integerValue != null ? parseInt(f.order.integerValue, 10) : 0,
    active: f.active?.booleanValue !== false,
    builtin: f.builtin?.booleanValue === true,
    perms: s("perms") ? s("perms").split(",").filter(Boolean) : [],
    shopTypes: (f.shopTypes?.arrayValue?.values || []).map((x) => x.stringValue),
    gone: f.gone?.booleanValue === true, // deleted for good from the 🗑 Bin (starter roles keep a hidden record)
  };
}

const byOrder = (a, b) => a.order - b.order || a.name.localeCompare(b.name);

/** Every master entry (anyone can read). */
export async function loadMasters() {
  const list = [];
  let pageToken = "";
  do {
    const res = await fetch(`${BASE_URL}/masters?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
    if (!res.ok) throw new Error(`Could not load the master lists (${res.status})`);
    const json = await res.json();
    (json.documents || []).forEach((d) => list.push(parseMaster(d)));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return list.sort(byOrder);
}

async function check(res, what) {
  if (res.ok) return res.json().catch(() => ({}));
  const text = await res.text().catch(() => "");
  throw new Error(/PERMISSION|403/.test(text + res.status) ? `You do not have permission to ${what}.` : `Could not ${what} (${res.status}).`);
}

/** Add (no id, or createId = a fixed new id) or change (with id) one entry. Returns the saved entry. */
export async function saveMaster(entry) {
  const { id, createId, ...data } = entry;
  if (!id) {
    const res = await authFetch(`${BASE_URL}/masters?key=${FIREBASE_API_KEY}${createId ? `&documentId=${createId}` : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: toFields({ active: true, order: Date.now() % 1e9, ...data }) }),
    });
    return parseMaster(await check(res, "save"));
  }
  const fields = toFields(data);
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/masters/${id}?key=${FIREBASE_API_KEY}&${mask}&currentDocument.exists=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  return parseMaster(await check(res, "save"));
}

/** Remove (active=false, can be restored) or restore. */
export const setMasterActive = (id, active) => saveMaster({ id, active });

/** Delete for good. */
export async function deleteMaster(id) {
  const res = await authFetch(`${BASE_URL}/masters/${id}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
  await check(res, "delete");
}

/** The whole starter list as entries with fixed ids. */
export function seedEntries() {
  const out = [];
  let order = 0;
  const next = () => (order += 10);
  for (const c of CATEGORIES) {
    const seed = SEED[c.name] || { unit: "weight", sizes: [], types: [] };
    const cid = seedId.category(c.name);
    out.push({ id: cid, kind: "category", name: c.name, nameTa: c.ta, emoji: c.emoji, unitKind: seed.unit, parent: "", order: next(), active: true, builtin: true });
    for (const label of seed.sizes) out.push({ id: seedId.size(c.name, label), kind: "size", name: label, nameTa: sizeTa(label), parent: cid, order: next(), active: true });
    for (const [type, typeTa, products] of seed.types) {
      const tid = seedId.type(c.name, type);
      out.push({ id: tid, kind: "type", name: type, nameTa: typeTa, parent: cid, order: next(), active: true });
      for (const [name, nameTa] of products) out.push({ id: seedId.product(c.name, type, name), kind: "product", name, nameTa, parent: tid, order: next(), active: true });
    }
  }
  for (const b of SEED_BRANDS) out.push({ id: seedId.brand(b), kind: "brand", name: b, nameTa: BRAND_TA[b] || "", parent: "", order: next(), active: true });
  return out;
}

/** Writes the starter entries that are missing (by id). Returns how many were added. */
export async function addMissingSeed(existing) {
  const have = new Set(existing.map((e) => e.id));
  const missing = seedEntries().filter((e) => !have.has(e.id));
  for (let i = 0; i < missing.length; i += 200) {
    const writes = missing.slice(i, i + 200).map(({ id, ...e }) => ({ update: { name: `${DOC_ROOT}/masters/${id}`, fields: toFields(e) } }));
    const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ writes }),
    });
    await check(res, "add the starter list");
  }
  return missing.length;
}

/** Active entries of one kind under a parent (parent omitted = all of that kind). */
export function entriesOf(list, kind, parent) {
  return list.filter((e) => e.kind === kind && e.active && (parent === undefined || e.parent === parent));
}

// ---- Website categories: the built-in 17 plus new categories made in Master ----

let catPromise = null;
let catCache = null;
let catTypes = new Map(); // category name -> its shop types (removed ones too)
const listeners = new Set();

function applyCategories(list) {
  const extras = [];
  const mine = new Map();
  for (const e of list) {
    if (e.kind !== "category") continue;
    if (e.active || !mine.has(e.name)) mine.set(e.name, typesOfEntry(e));
    const builtin = CATEGORIES.find((c) => c.name === e.name);
    if (builtin) {
      // Tamil name / emoji changed in Master show on the website too
      if (e.nameTa) builtin.ta = e.nameTa;
      if (e.emoji) builtin.emoji = e.emoji;
    } else if (e.active && e.name) {
      extras.push({ name: e.name, ta: e.nameTa, emoji: e.emoji || "🛒", color: "#EEF3E3" });
    }
  }
  catTypes = mine;
  EXTRA_CATEGORIES.splice(0, EXTRA_CATEGORIES.length, ...extras);
  catCache = [...CATEGORIES, ...extras];
  return catCache;
}

async function fetchCategoryEntries() {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: { from: [{ collectionId: "masters" }], where: { fieldFilter: { field: { fieldPath: "kind" }, op: "EQUAL", value: { stringValue: "category" } } } },
    }),
  });
  if (!res.ok) return [];
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : []).filter((r) => r.document).map((r) => parseMaster(r.document)).sort(byOrder);
}

/** Load categories again (after the admin changes them in Master). */
export function refreshCategories(list) {
  if (list) {
    catPromise = Promise.resolve(applyCategories(list));
  } else {
    catPromise = fetchCategoryEntries().then(applyCategories).catch(() => [...CATEGORIES]);
  }
  listeners.forEach((fn) => catPromise.then(fn));
  return catPromise;
}


/** Is this category only for other shop types? (A category nobody listed is not.) Known after the list has loaded. */
export const isOtherTypesCategory = (name, typeId = GROCERY_TYPE) => !CATEGORIES.some((c) => c.name === name) && catTypes.has(name) && !forType({ shopTypes: catTypes.get(name) }, typeId);

/** Categories for the website and forms of one shop type: built-in ones first (grocery), then new ones from Master. */
export function useCategories(typeId = GROCERY_TYPE) {
  const [cats, setCats] = useState(catCache || CATEGORIES);
  useEffect(() => {
    let alive = true;
    const set = (c) => alive && setCats(c);
    listeners.add(set);
    if (!catPromise) refreshCategories();
    catPromise.then(set);
    return () => {
      alive = false;
      listeners.delete(set);
    };
  }, []);
  const grocery = forType({}, typeId);
  return useMemo(() => cats.filter((c) => (grocery && CATEGORIES.includes(c)) || forType({ shopTypes: catTypes.get(c.name) }, typeId)), [cats, typeId, grocery]);
}
