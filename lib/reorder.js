// "Order again" / monthly list: rebuilds cart items from a saved list at today's prices.
// Items that are gone or out of stock are left out (and returned in `missing`).
import { isShopCombo } from "./comboLines";
import { freshCombo } from "./shopCombos";
import { fetchListings, stockOf } from "./shops";

const rs = (n) => `Rs.${n}`;

/**
 * items: cart items saved with an order (or a monthly list); catalog: useCatalog({ includeHidden: true }).
 * Returns { items, missing: [names] }.
 */
export async function freshCartItems(items, catalog) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const shopLists = {};
  const out = [];
  const missing = [];
  for (const it of items || []) {
    if (it.shopId) {
      // partner shop item: today's price from that shop's list
      if (!shopLists[it.shopId]) shopLists[it.shopId] = await fetchListings(it.shopId).catch(() => []);
      if (isShopCombo(it)) {
        const fresh = await freshCombo(it, shopLists[it.shopId]).catch(() => null);
        if (fresh) out.push(fresh);
        else missing.push(it.name);
        continue;
      }
      const l = shopLists[it.shopId].find((x) => x.id === String(it.id).split("~").pop());
      const out0 = !l || l.active === false || l.inStock === false || (stockOf(l) !== null && stockOf(l) <= 0);
      if (out0) missing.push(it.name);
      else out.push({ ...it, price: rs(Number(l.price) || 0), mrp: l.mrp || "" });
      continue;
    }
    if (it.comboItems) {
      out.push(it); // combo offer: as it was
      continue;
    }
    const baseId = it.productId || String(it.id).split("__")[0];
    const p = byId.get(baseId);
    if (!p || p.hidden || (p.stock ?? 1) <= 0) {
      missing.push(it.name);
      continue;
    }
    // a pack size keeps its own price; the plain product takes today's price
    out.push(it.variant ? it : { ...it, price: rs(p.price), mrp: p.mrp || "" });
  }
  return { items: out, missing };
}
