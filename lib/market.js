// "Kadai Veedhi - all shops": the products of every live partner shop in the customer's chosen
// district, in one list (owner's decision 2026-12-23: Kadai Veedhi's own catalogue is not listed here).
// Items bought this way are collected and delivered by Kadai Veedhi (the cart may mix shops -
// see lib/CartContext.jsx).
import { useEffect, useMemo, useState } from "react";
import { useHydrated } from "../hooks/use-store-layout";
import { parsePrice } from "./price";
import { slugify } from "./products";
import { kvDeliversTo, shopsInDistrict, useMyLocation } from "./location";
import { fetchListings, listingToProduct, useApprovedShops } from "./shops";
import { useStoreSettings } from "./storeSettings";
import { shopDelivers } from "./roles";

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
  // only Full Pack shops (home delivery) are in "Kadai Veedhi - All shops"; Billing Pack shops are Tick & Pick only
  const all = useDistrictShops();
  const near = useMemo(() => (all ? all.filter(shopDelivers) : all), [all]);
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

/**
 * For pages that are also built for Google (product and brand pages): the ready-made page and the
 * first draw use our catalogue; then buyers see only the shops' products in their district.
 *   state: "static" (building / first draw) | "place" (choose District & Place) | "loading" | "ready"
 */
export function useShopView(catalogue) {
  const hydrated = useHydrated();
  const loc = useMyLocation();
  const market = useMarketCatalog();
  if (!hydrated) return { products: catalogue, state: "static", loc };
  if (loc === null) return { products: [], state: "place", loc };
  if (loc === undefined || market === null) return { products: [], state: "loading", loc };
  return { products: market, state: "ready", loc };
}

/** The shop item for a product page: same name, same id, or a shop's copy of our catalogue product. Cheapest in stock first. */
export function shopItemFor(list, { slug, id, base }) {
  const hits = (list || []).filter(
    (p) => (slug && slugify(p.name) === slug) || (id && p.id === id) || (base?.id && p.productId && p.productId === base.id),
  );
  const ok = hits.filter((p) => (p.stock ?? 1) > 0);
  return [...(ok.length ? ok : hits)].sort((a, b) => parsePrice(a.price) - parsePrice(b.price))[0];
}
