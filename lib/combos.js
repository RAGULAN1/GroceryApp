// Combo offers: a set of products sold together at a discount.
// Built-in example combos are below; the admin creates/edits/deletes combos in Admin -> 🎁 Combos
// (Firestore "combos" collection: anyone can read, only the admin can change - see firestore.rules).
//
// Combo fields: name, nameTa, description, emoji, items [{ productId, qty }],
//   discountType "percent" | "amount" | "slabs", discount (number),
//   slabs [{ min, percent }] - used when discountType is "slabs": the bigger the total, the bigger the % off
//     (e.g. total ₹500+ = 5% off, ₹1000+ = 8% off),
//   customizable (bool) - customers may add/remove products and change quantities before adding to cart,
//   active (bool),
//   festival: "" | "Pongal" | "Deepavali" | ... - a festival kit (PLAN.md), shown in its own section;
//   discountType "fixed" = the kit sells at a fixed price (discount = that price in ₹)
import { useEffect, useMemo, useState } from "react";
import { comboImageKey, saveComboImage } from "./customImages";
import { parsePrice } from "./price";
import { moveToBin } from "./bin";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

export const BUILTIN_COMBOS = [
  {
    id: "daily-home-essentials",
    name: "Daily Home Essentials",
    nameTa: "அன்றாட வீட்டுத் தேவைகள் காம்போ",
    description: "Rice, atta, dal, oil, salt, sugar, masala, tea and cleaning basics - everything for the week in one order.",
    emoji: "🧺",
    items: [
      { productId: "tn8", qty: 1 }, // Ponni Boiled Rice 5kg
      { productId: "tn1", qty: 1 }, // Aashirvaad Atta 1kg
      { productId: "tn21", qty: 1 }, // Udhaiyam Toor Dal 500g
      { productId: "tn28", qty: 1 }, // Gold Winner Sunflower Oil 1L
      { productId: "tn62", qty: 1 }, // Tata Salt 1kg
      { productId: "tn66", qty: 1 }, // Parry's Sugar 1kg
      { productId: "sk1", qty: 1 }, // Sakthi Chilli Powder
      { productId: "sk2", qty: 1 }, // Sakthi Turmeric Powder
      { productId: "sk4", qty: 1 }, // Sakthi Sambar Powder
      { productId: "tn115", qty: 1 }, // 3 Roses Tea
      { productId: "tn158", qty: 2 }, // Rin Detergent Bar
      { productId: "w5", qty: 1 }, // Vim Dishwash Bar
    ],
    discountType: "slabs",
    discount: 0,
    slabs: [
      { min: 500, percent: 5 },
      { min: 1000, percent: 8 },
      { min: 1500, percent: 10 },
    ],
    customizable: true,
    active: true,
  },
];

const str = (f) => f?.stringValue ?? "";
const num = (f) => Number(f?.integerValue ?? f?.doubleValue ?? f?.stringValue ?? 0) || 0;

function parseDoc(doc) {
  const f = doc.fields || {};
  let items = [];
  try {
    items = JSON.parse(str(f.items) || "[]");
  } catch {
    items = [];
  }
  let slabs = [];
  try {
    slabs = JSON.parse(str(f.slabs) || "[]");
  } catch {
    slabs = [];
  }
  const type = str(f.discountType);
  return {
    docId: doc.name.split("/").pop(),
    path: doc.name,
    updateTime: doc.updateTime || "",
    baseId: str(f.baseId),
    name: str(f.name),
    nameTa: str(f.nameTa),
    description: str(f.description),
    emoji: str(f.emoji),
    items: items.map((i) => ({ productId: String(i.productId), qty: Math.max(1, parseInt(i.qty, 10) || 1) })),
    discountType: type === "amount" || type === "slabs" || type === "fixed" ? type : "percent",
    festival: str(f.festival),
    discount: num(f.discount),
    slabs: cleanSlabs(slabs),
    customizable: f.customizable?.booleanValue !== false,
    active: f.active?.booleanValue !== false,
    deleted: f.deleted?.booleanValue === true,
    gone: f.gone?.booleanValue === true, // deleted for good from the 🗑 Bin
    createdAt: str(f.createdAt),
    imageV: str(f.imageV),
  };
}

/** Valid slabs only, sorted from the smallest total up. */
export function cleanSlabs(slabs) {
  return (Array.isArray(slabs) ? slabs : [])
    .map((x) => ({ min: Math.max(0, Number(x.min) || 0), percent: Math.min(90, Math.max(0, Number(x.percent) || 0)) }))
    .filter((x) => x.percent > 0)
    .sort((a, b) => a.min - b.min);
}

/**
 * Discount for a combo total.
 * Returns { amount, percent (null for ₹ off), next: { min, percent, need } | null } -
 * "next" is the next slab the customer can reach by adding more (only for slabs).
 */
export function comboDiscount(combo, total) {
  if (combo.discountType === "slabs") {
    const slabs = cleanSlabs(combo.slabs);
    let hit = null;
    for (const sl of slabs) if (total >= sl.min) hit = sl;
    const nextSlab = slabs.find((sl) => sl.min > total) || null;
    const percent = hit ? hit.percent : 0;
    return {
      amount: Math.min(Math.round((total * percent) / 100), total),
      percent,
      next: nextSlab ? { ...nextSlab, need: Math.ceil(nextSlab.min - total) } : null,
    };
  }
  if (combo.discountType === "amount") {
    return { amount: Math.min(Math.round(Number(combo.discount) || 0), total), percent: null, next: null };
  }
  if (combo.discountType === "fixed") {
    // fixed kit price: the discount is whatever brings the total down to that price (never a price rise)
    const fixed = Math.round(Number(combo.discount) || 0);
    return { amount: fixed > 0 ? Math.max(0, total - fixed) : 0, percent: null, next: null };
  }
  const percent = Number(combo.discount) || 0;
  return { amount: Math.min(Math.round((total * percent) / 100), total), percent, next: null };
}

/** Short text describing the discount rule, e.g. "₹500+ 5% · ₹1000+ 8%" or "10% off". */
export function discountRuleText(combo) {
  if (combo.discountType === "slabs") {
    const slabs = cleanSlabs(combo.slabs);
    return slabs.length ? slabs.map((sl) => `₹${sl.min}+ → ${sl.percent}%`).join(" · ") : "no discount";
  }
  if (combo.discountType === "amount") return `₹${Number(combo.discount) || 0} off`;
  if (combo.discountType === "fixed") return `fixed price ₹${Number(combo.discount) || 0}`;
  return `${Number(combo.discount) || 0}% off`;
}

/** Built-in combos with admin changes applied + admin-created combos. Deleted ones are left out. */
export function mergeCombos(docs = []) {
  const overrides = new Map();
  const extra = [];
  [...docs]
    .sort((a, b) => a.updateTime.localeCompare(b.updateTime))
    .forEach((d) => {
      if (d.baseId && BUILTIN_COMBOS.some((c) => c.id === d.baseId)) overrides.set(d.baseId, d);
      else extra.push(d);
    });
  const builtins = BUILTIN_COMBOS.map((c) => {
    const d = overrides.get(c.id);
    return d ? { ...c, ...d, id: c.id, builtin: true, path: d.path } : { ...c, builtin: true };
  });
  const added = extra.map((d) => ({ ...d, id: d.docId, builtin: false }));
  return [...builtins, ...added].filter((c) => !c.deleted);
}

/**
 * Prices a combo with the current catalogue.
 * Returns { lines: [{ product, qty, lineTotal }], total, discountAmount, price, savePercent, available, missing }
 */
export function priceCombo(combo, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = [];
  let missing = 0;
  for (const it of combo.items || []) {
    const p = byId.get(it.productId);
    if (!p || p.hidden || (p.stock ?? 1) <= 0) {
      missing += 1;
      if (!p) continue;
    }
    lines.push({ product: p, qty: it.qty, lineTotal: parsePrice(p.price) * it.qty });
  }
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  const disc = comboDiscount(combo, total);
  const discountAmount = disc.amount;
  const price = Math.max(0, total - discountAmount);
  return {
    lines,
    total,
    discountAmount,
    discountPercent: disc.percent,
    next: disc.next,
    price,
    savePercent: total ? Math.round((discountAmount / total) * 100) : 0,
    available: missing === 0 && lines.length > 0,
    missing,
  };
}

// ---------- Firestore ----------

export async function fetchComboDocs(withAuth = false) {
  const docs = [];
  let pageToken = "";
  const get = withAuth ? authFetch : fetch;
  do {
    const res = await get(`${BASE_URL}/combos?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
    if (!res.ok) break;
    const json = await res.json();
    (json.documents || []).forEach((d) => docs.push(parseDoc(d)));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return docs;
}

/**
 * Admin only. Saves a combo (new or existing). Returns the saved document path.
 * combo.newImage: a picture data URI to upload, or "" to remove the uploaded picture (undefined = no change).
 */
export async function saveCombo(combo) {
  if (combo.newImage !== undefined) {
    // the picture is stored under the combo's id, so make sure a new combo has its path first
    const withPath = combo.path || combo.builtin ? combo : { ...combo, path: `combos/c_${Date.now()}` };
    const imgKey = comboImageKey(withPath);
    await saveComboImage(imgKey, combo.newImage || null);
    const { newImage, ...rest } = withPath;
    return saveCombo({ ...rest, imageV: newImage ? String(Date.now()) : "" });
  }
  const fields = {
    name: { stringValue: combo.name.trim() },
    nameTa: { stringValue: (combo.nameTa || "").trim() },
    description: { stringValue: (combo.description || "").trim() },
    emoji: { stringValue: combo.emoji || "🎁" },
    items: { stringValue: JSON.stringify(combo.items.map((i) => ({ productId: i.productId, qty: i.qty }))) },
    discountType: { stringValue: ["amount", "slabs", "fixed"].includes(combo.discountType) ? combo.discountType : "percent" },
    festival: { stringValue: (combo.festival || "").trim() },
    discount: { doubleValue: Number(combo.discount) || 0 },
    slabs: { stringValue: JSON.stringify(cleanSlabs(combo.slabs)) },
    customizable: { booleanValue: combo.customizable !== false },
    active: { booleanValue: combo.active !== false },
    deleted: { booleanValue: false },
    createdAt: { stringValue: combo.createdAt || new Date().toISOString() },
    imageV: { stringValue: combo.imageV || "" },
  };
  let docPath;
  if (combo.path) docPath = combo.path.includes("/documents/") ? combo.path.split("/documents/")[1] : combo.path;
  else if (combo.builtin) {
    docPath = `combos/base_${combo.id}`;
    fields.baseId = { stringValue: combo.id };
  } else docPath = `combos/c_${Date.now()}`;
  const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join("&");
  const res = await authFetch(`${BASE_URL}/${docPath}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Save failed (${res.status})`);
  }
  await refreshCombos();
  return `projects/${PROJECT_ID}/databases/(default)/documents/${docPath}`;
}

/** Admin only. Turns a combo on/off on the website. */
export async function setComboActive(combo, active) {
  return saveCombo({ ...combo, active });
}

/** Admin only. Deletes a combo (built-in examples are marked deleted so they don't come back). */
/** Remove: a built-in combo gets deleted = true; an added combo moves to the 🗑 Bin (lib/bin.js). Its picture stays for Restore. */
export async function deleteCombo(combo) {
  if (combo.builtin) {
    const docPath = combo.path ? combo.path.split("/documents/")[1] : `combos/base_${combo.id}`;
    const res = await authFetch(`${BASE_URL}/${docPath}?updateMask.fieldPaths=deleted&updateMask.fieldPaths=baseId&key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { deleted: { booleanValue: true }, baseId: { stringValue: combo.id } } }),
    });
    if (!res.ok) throw new Error(`Delete failed (${res.status})`);
  } else {
    await moveToBin({ kind: "Combo", label: combo.name, paths: [combo.path] });
  }
  await refreshCombos();
}

// ---------- shared cache ----------
let cached = null;
let inflight = null;
const listeners = new Set();

export function refreshCombos() {
  inflight = fetchComboDocs()
    .then((docs) => {
      cached = mergeCombos(docs);
      listeners.forEach((fn) => fn(cached));
      return cached;
    })
    .catch(() => cached)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

const STATIC = mergeCombos([]);

/** All combos (active and inactive). Pass { activeOnly: true } for the shop. */
export function useCombos({ activeOnly = false } = {}) {
  const [all, setAll] = useState(cached || STATIC);
  useEffect(() => {
    listeners.add(setAll);
    if (cached) setAll(cached);
    else if (!inflight) refreshCombos();
    return () => listeners.delete(setAll);
  }, []);
  return useMemo(() => (activeOnly ? all.filter((c) => c.active) : all), [all, activeOnly]);
}
