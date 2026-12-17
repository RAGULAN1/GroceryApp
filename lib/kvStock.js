// Kadai Veedhi's own stock: counts down when the owner accepts an order (status -> Processing).
// Only products that have an Admin record (adminProducts/...) are counted; pack-size items are skipped
// (their stock is not counted per pack). Atomic: Firestore "increment" in one commit.
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;

/** items: cart items of an order; catalog: every product (with adminPath). Returns how many products changed. */
export async function reduceKvStock(items, catalog) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const sold = {};
  const add = (id, qty) => {
    const p = byId.get(id);
    if (!p?.adminPath || !(qty > 0)) return;
    const path = p.adminPath.split("/documents/")[1] || p.adminPath;
    sold[path] = (sold[path] || 0) + qty;
  };
  for (const it of items || []) {
    if (it.shopId) continue; // partner shops count their own stock
    if (Array.isArray(it.comboItems)) {
      it.comboItems.forEach((c) => add(c.productId, (Number(c.qty) || 1) * (Number(it.qty) || 1)));
      continue;
    }
    if (it.variant) continue; // pack sizes (250 g / 500 g ...) are not counted per pack
    add(it.productId || String(it.id).split("__")[0], Number(it.qty) || 1);
  }
  const paths = Object.keys(sold);
  if (!paths.length) return 0;
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: paths.map((p) => ({ transform: { document: `${DOC_ROOT}/${p}`, fieldTransforms: [{ fieldPath: "stock", increment: { integerValue: String(-sold[p]) } }] } })),
    }),
  });
  if (!res.ok) throw new Error(`Could not update stock (${res.status})`);
  return paths.length;
}
