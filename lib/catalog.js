// Live product catalogue = built-in products (lib/products.js) + products the admin
// adds or edits in the admin panel (Firestore "adminProducts" collection).
//
// How admin documents are combined:
//  - a document with baseId (or the same name as a built-in product) changes that built-in
//    product: price, unit, stock, etc. Its photo stays the same.
//  - any other document is a new product, shown with id "a_<documentId>".
//  - stock 0 shows "Out of stock"; hidden: true removes the product from the shop.
import { useEffect, useMemo, useState } from "react";
import { PRODUCTS_DATA, RETIRED_PRODUCTS } from "./products";
import { productImage } from "./productImages";
import { BASE_URL, FIREBASE_API_KEY } from "./session";

/**
 * Picture for a product (or cart item): the checked photo in assets/products, or for a product
 * the admin added, the image web address saved with it. Null = show the emoji.
 */
export function photoFor(product) {
  if (!product) return null;
  const id = product.productId || String(product.id || "").split("__")[0]; // cart items for a pack size
  const local = productImage(id);
  if (local) return local;
  const url = product.image || product.imageUrl;
  return id.startsWith("a_") && /^https?:\/\//.test(url || "") ? { uri: url } : null;
}

const str = (f) =>
  f?.stringValue ?? (f?.integerValue != null ? String(f.integerValue) : f?.doubleValue != null ? String(f.doubleValue) : undefined);
const int = (f) =>
  f?.integerValue != null ? parseInt(f.integerValue, 10) : f?.doubleValue != null ? Math.round(f.doubleValue) : undefined;

/** Firestore REST document -> plain object. */
export function parseAdminDoc(doc) {
  const f = doc.fields || {};
  return {
    docId: doc.name.split("/").pop(),
    path: doc.name,
    updateTime: doc.updateTime || "",
    baseId: str(f.baseId),
    name: str(f.name),
    nameTa: str(f.nameTa),
    price: str(f.price),
    mrp: str(f.mrp),
    unit: str(f.unit),
    category: str(f.category),
    emoji: str(f.emoji),
    imageUrl: str(f.imageUrl),
    stock: int(f.stock),
    hidden: f.hidden?.booleanValue === true,
    deleted: f.deleted?.booleanValue === true,
    gone: f.gone?.booleanValue === true, // deleted for good from the 🗑 Bin (stays hidden)
    variants: str(f.variants), // pack sizes JSON; "" = automatic sizes (lib/variants.js)
    imageV: str(f.imageV), // set when the admin uploaded a photo (Firestore productImages/<id>)
    lowStockAt: int(f.lowStockAt), // low-stock alert level (Admin -> Dashboard -> ⚠️ Low stock)
    expiry: str(f.expiry), // "YYYY-MM-DD" of the packets in stock (Admin -> Dashboard -> ⏳ Expiry)
    brand: str(f.brand), // products made with Admin -> Products -> Create new product (lib/masters.js)
    type: str(f.type), // website type page, when the name matches no rule in lib/types.js
    typeTa: str(f.typeTa),
  };
}

const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

/**
 * Combine built-in products with admin documents.
 * Each product gets: stock, source ("builtin" | "override" | "admin"), adminPath (Firestore doc to edit).
 */
export function mergeCatalog(adminDocs = [], { includeHidden = false } = {}) {
  const builtinIds = new Set(PRODUCTS_DATA.map((p) => p.id));
  const idByName = new Map(PRODUCTS_DATA.map((p) => [p.name.trim().toLowerCase(), p.id]));
  // Saved admin edits of products the shop no longer sells (e.g. dairy) are ignored.
  const retiredIds = new Set(RETIRED_PRODUCTS.map((p) => p.id));
  const retiredNames = new Set(RETIRED_PRODUCTS.map((p) => p.name.trim().toLowerCase()));
  const overrides = new Map();
  const added = [];

  // Oldest first, so the most recently saved document wins for the same product.
  [...adminDocs]
    .filter((d) => d.name && !retiredIds.has(d.baseId) && !retiredNames.has(d.name.trim().toLowerCase()))
    .sort((a, b) => a.updateTime.localeCompare(b.updateTime))
    .forEach((d) => {
      const baseId = builtinIds.has(d.baseId) ? d.baseId : idByName.get(d.name.trim().toLowerCase());
      if (baseId) overrides.set(baseId, d);
      else added.push(d);
    });

  const builtins = PRODUCTS_DATA.map((p) => {
    const d = overrides.get(p.id);
    if (!d) return { ...p, stock: 100, source: "builtin" };
    return {
      ...p,
      ...defined({ name: d.name, nameTa: d.nameTa, price: d.price, mrp: d.mrp, unit: d.unit, category: d.category, emoji: d.emoji, stock: d.stock, variants: d.variants }),
      stock: d.stock ?? 100,
      hidden: d.hidden || d.deleted,
      deleted: d.deleted,
      gone: d.gone,
      imageV: d.imageV,
      lowStockAt: d.lowStockAt,
      expiry: d.expiry,
      adminPath: d.path,
      source: "override",
    };
  });

  const extra = added.map((d) => ({
    id: `a_${d.docId}`,
    name: d.name,
    nameTa: d.nameTa,
    price: d.price || "0",
    mrp: d.mrp,
    unit: d.unit || "",
    category: d.category || "Other",
    emoji: d.emoji || "🛒",
    image: d.imageUrl,
    ...(d.variants ? { variants: d.variants } : {}),
    ...defined({ brand: d.brand, type: d.type, typeTa: d.typeTa }),
    stock: d.stock ?? 100,
    hidden: d.hidden || d.deleted,
    deleted: d.deleted,
    gone: d.gone,
    imageV: d.imageV,
    lowStockAt: d.lowStockAt,
    expiry: d.expiry,
    adminPath: d.path,
    source: "admin",
  }));

  const all = [...builtins, ...extra];
  return includeHidden ? all : all.filter((p) => !p.hidden);
}

/** Load every adminProducts document (public read). */
export async function fetchAdminDocs() {
  const docs = [];
  let pageToken = "";
  do {
    const url = `${BASE_URL}/adminProducts?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) break;
    const json = await res.json();
    (json.documents || []).forEach((d) => docs.push(parseAdminDoc(d)));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return docs;
}

// Shared in-memory cache so every screen uses one download.
// cachedAll includes inactive (hidden) products; the shop lists only the visible ones.
let cachedAll = null;
let inflight = null;
const listeners = new Set();

export function refreshCatalog() {
  inflight = fetchAdminDocs()
    .then((docs) => {
      cachedAll = mergeCatalog(docs, { includeHidden: true });
      listeners.forEach((fn) => fn(cachedAll));
      return cachedAll;
    })
    .catch(() => cachedAll)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

const STATIC_CATALOG = mergeCatalog([]);

/**
 * Products to show in the shop. Starts with built-in products, then updates with admin changes.
 * { includeHidden: true } also returns inactive products (marked hidden: true) - used by product
 * pages so an inactive product shows "not available" instead of its old details.
 */
export function useCatalog({ includeHidden = false } = {}) {
  const [all, setAll] = useState(cachedAll || STATIC_CATALOG);
  useEffect(() => {
    listeners.add(setAll);
    if (cachedAll) setAll(cachedAll);
    else if (!inflight) refreshCatalog();
    return () => listeners.delete(setAll);
  }, []);
  return useMemo(() => (includeHidden ? all : all.filter((p) => !p.hidden)), [all, includeHidden]);
}
