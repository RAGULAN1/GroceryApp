// Combos of a partner shop (step K2): shops/<id>/combos/<id> = { name, nameTa, items: JSON [{ id, qty }], price, active, createdAt }.
// Made from the shop's own products, sold on that shop's own page. Only the shop admin and the Super Admin change them (firestore.rules).
import { moveToBin } from "./bin";
import { COMBO_ID, comboOf } from "./comboLines";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? "";
const parse = (d) => {
  const f = d.fields || {};
  let items = [];
  try {
    items = JSON.parse(v(f, "items") || "[]");
  } catch {}
  return { id: d.name.split("/").pop(), name: v(f, "name"), nameTa: v(f, "nameTa"), items, price: Number(v(f, "price")) || 0, active: f.active?.booleanValue === true, createdAt: v(f, "createdAt") };
};
const byName = (a, b) => a.name.localeCompare(b.name);
const no = (text) => Object.assign(new Error(text), { text });

/** Buyers: the combos that are on. */
export async function fetchActiveCombos(shopId) {
  const res = await fetch(`${BASE_URL}/shops/${encodeURIComponent(shopId)}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "combos" }], where: { fieldFilter: { field: { fieldPath: "active" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 50 } }),
  });
  if (!res.ok) return [];
  return (await res.json()).filter((r) => r.document).map((r) => parse(r.document)).sort(byName);
}

/** The shop's own screen: all its combos. */
export async function fetchShopCombos(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/combos?pageSize=200&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw new Error(`Could not load combos (${res.status})`);
  return ((await res.json()).documents || []).map(parse).sort(byName);
}

export async function saveShopCombo(shopId, c) {
  const name = String(c.name || "").trim().slice(0, 60);
  const price = Math.round(Number(c.price) * 100) / 100;
  if (!name) throw no("Type the combo's name.");
  if (!c.items?.length || c.items.reduce((n, i) => n + i.qty, 0) < 2) throw no("Add at least 2 items to the combo.");
  if (!(price > 0)) throw no("Type the combo price.");
  const fields = {
    name: { stringValue: name },
    nameTa: { stringValue: String(c.nameTa || "").trim().slice(0, 60) },
    items: { stringValue: JSON.stringify(c.items.map((i) => ({ id: i.id, qty: i.qty }))) },
    price: { doubleValue: price },
    active: { booleanValue: c.active !== false },
    createdAt: { stringValue: c.createdAt || new Date().toISOString() },
  };
  const id = c.id || `${COMBO_ID}${Date.now()}`;
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/combos/${id}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`Could not save (${res.status})`);
  return parse(await res.json());
}

export const deleteShopCombo = (shopId, c) => moveToBin({ kind: "Combo", label: c.name, paths: [`shops/${shopId}/combos/${c.id}`] });

/** Combo -> what goes in the cart. view = comboOf(combo, listings). */
export const comboToProduct = (combo, view, shop) => ({
  id: `${shop.id}~${combo.id}`,
  name: `Combo: ${combo.name}`,
  nameTa: combo.nameTa ? `காம்போ: ${combo.nameTa}` : "",
  price: String(view.price),
  mrp: view.save > 0 ? String(view.total) : "",
  unit: "combo",
  category: "Combo",
  emoji: "🎁",
  comboItems: view.lines.map(({ listing: l, qty, amount }) => ({ id: l.id, name: l.name, unit: l.unit || "", qty, amount, ...(l.gstRate ? { gstRate: l.gstRate, hsn: l.hsn || "" } : {}) })),
  shopId: shop.id,
  shopName: shop.shopName,
  via: "shop",
});

/** "Order again": the combo at today's price, or null when it cannot be bought now. */
export async function freshCombo(item, listings) {
  const combo = (await fetchActiveCombos(item.shopId)).find((c) => String(item.id).endsWith(`~${c.id}`));
  const view = combo && comboOf(combo, listings);
  return view?.ok ? { ...item, ...comboToProduct(combo, view, { id: item.shopId, shopName: item.shopName }), qty: Math.min(Number(item.qty) || 1, view.max) } : null;
}
