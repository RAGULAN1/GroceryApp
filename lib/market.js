// "Kadai Veedhi - all shops": the products of every live partner shop in the customer's chosen
// district, in one list (owner's decision 2026-12-23: Kadai Veedhi's own catalogue is not listed here).
// Items bought this way are collected and delivered by Kadai Veedhi (the cart may mix shops -
// see lib/CartContext.jsx).
import { useEffect, useMemo, useState } from "react";
import { kvDeliversTo, shopsInDistrict, useMyLocation } from "./location";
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

/** Live partner shops in the chosen district (Kadai Veedhi must deliver to the chosen place). */
export function useDistrictShops() {
  const settings = useStoreSettings();
  const loc = useMyLocation();
  const shops = useApprovedShops();
  return useMemo(() => {
    if (loc === undefined || shops === null) return null; // still loading
    return loc && kvDeliversTo(settings, loc) ? shopsInDistrict(shops, loc) : [];
  }, [loc, shops, settings]);
}

/** Products of the live shops in the chosen district. null while loading. */
export function useMarketCatalog() {
  const near = useDistrictShops();
  const key = near ? near.map((s) => s.id).join(",") : "?";
  const [state, setState] = useState({ key: "", items: null });
  useEffect(() => {
    let alive = true;
    if (!near) return undefined;
    if (!near.length) {
      setState({ key, items: [] });
      return undefined;
    }
    Promise.all(near.map(async (s) => (await listingsOf(s.id)).map((l) => listingToProduct(l, s, "products")))).then(
      (lists) => alive && setState({ key, items: lists.flat() }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the set of shops changes
  }, [key]);
  return state.key === key ? state.items : null;
}
