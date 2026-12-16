// "Kadai Veedhi - all products": Kadai Veedhi's own products + the products of every partner shop that
// delivers to the customer's chosen area, in one list. Items bought this way are collected and
// delivered by Kadai Veedhi (the cart may mix shops - see lib/CartContext.jsx).
import { useEffect, useMemo, useState } from "react";
import { useCatalog } from "./catalog";
import { kvDeliversTo, shopsFor, useMyLocation } from "./location";
import { fetchListings, listingToProduct, useApprovedShops } from "./shops";
import { useStoreSettings } from "./storeSettings";

const listingCache = new Map(); // shopId -> { at, list }
const FRESH_MS = 2 * 60 * 1000;

async function listingsOf(shopId) {
  const hit = listingCache.get(shopId);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.list;
  const list = (await fetchListings(shopId).catch(() => hit?.list || [])).filter((l) => l.active !== false);
  listingCache.set(shopId, { at: Date.now(), list });
  return list;
}

/** Partner shops' products for the chosen location (added in Kadai Veedhi's all-products list). */
export function usePartnerProducts() {
  const settings = useStoreSettings();
  const loc = useMyLocation();
  const shops = useApprovedShops();
  // Kadai Veedhi must deliver there, because it collects and delivers these items.
  const near = useMemo(() => (loc && kvDeliversTo(settings, loc) ? shopsFor(shops, loc) : []), [loc, shops, settings]);
  const key = near.map((s) => s.id).join(",");
  const [items, setItems] = useState([]);
  useEffect(() => {
    let alive = true;
    if (!near.length) {
      setItems([]);
      return undefined;
    }
    Promise.all(near.map(async (s) => (await listingsOf(s.id)).map((l) => listingToProduct(l, s, "products")))).then(
      (lists) => alive && setItems(lists.flat()),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the set of shops changes
  }, [key]);
  return items;
}

/** Kadai Veedhi's catalogue + nearby shops' products (for /products and search). */
export function useMarketCatalog() {
  const own = useCatalog();
  const partner = usePartnerProducts();
  return useMemo(() => (partner.length ? [...own, ...partner] : own), [own, partner]);
}
