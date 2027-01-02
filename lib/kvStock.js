// Kadai Veedhi's own stock: which products an order takes, when the owner accepts it (lib/orderStock.js saves it).
// Only products that have an Admin record (adminProducts/...) are counted; pack-size items are skipped
// (their stock is not counted per pack).

/** items: cart items of an order; catalog: every product (with adminPath). Returns [{ path, qty, name }]. */
export function kvSold(items, catalog) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const out = [];
  const add = (id, qty) => {
    const p = byId.get(id);
    if (p?.adminPath && qty > 0) out.push({ path: p.adminPath.split("/documents/")[1] || p.adminPath, qty, name: p.name });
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
  return out;
}
