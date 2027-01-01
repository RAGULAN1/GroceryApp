// Which shop the current cart is from, and whose delivery rules apply (fee, minimum, areas).
//  - a partner shop's cart (added on its own page): that shop's rules; the shop chooses who delivers.
//  - Kadai Veedhi's cart: settings/store rules; it may hold items of nearby shops too
//    (added in the all-products list) - Kadai Veedhi collects them and delivers everything.
import { useEffect, useMemo, useState } from "react";
import { cartShopId, useCart } from "./CartContext";
import { KV_SHOP_ID, fetchShop, isPartnerShop, isShopOpen, shopAsSettings } from "./shops";
import { useStoreSettings } from "./storeSettings";

/** Splits cart items into one part per shop: [{ shopId, shopName, items }] (Kadai Veedhi's own items first). */
export function partsOf(items) {
  const map = new Map();
  for (const it of items) {
    const id = isPartnerShop(it.shopId) ? it.shopId : KV_SHOP_ID;
    if (!map.has(id)) map.set(id, { shopId: id, shopName: id === KV_SHOP_ID ? "Kadai Veedhi" : it.shopName || "", items: [] });
    map.get(id).items.push(it);
  }
  return [...map.values()].sort((a, b) => (a.shopId === KV_SHOP_ID ? -1 : b.shopId === KV_SHOP_ID ? 1 : 0));
}

export function useOrderShop() {
  const { cartItems } = useCart();
  const base = useStoreSettings();
  const shopId = cartShopId(cartItems);
  const partner = isPartnerShop(shopId);
  // every partner shop whose items are in the cart
  const ids = useMemo(() => [...new Set(cartItems.map((i) => i.shopId).filter(isPartnerShop))].sort(), [cartItems]);
  const key = ids.join(",");
  const [shops, setShops] = useState(undefined); // undefined = loading; { id: shop | null }
  useEffect(() => {
    if (!ids.length) {
      setShops({});
      return undefined;
    }
    let alive = true;
    setShops(undefined);
    Promise.all(ids.map((id) => fetchShop(id).catch(() => null))).then((list) => alive && setShops(Object.fromEntries(ids.map((id, i) => [id, list[i]]))));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the shops in the cart change
  }, [key]);

  const loading = shops === undefined;
  const shop = partner ? (loading ? undefined : shops[shopId]) : null;
  const notTaking = loading ? [] : ids.filter((id) => !isShopOpen(shops[id]));
  const nameOf = (id) => shops?.[id]?.shopName || cartItems.find((i) => i.shopId === id)?.shopName || "A shop";

  return {
    shopId,
    partner,
    shop,
    shops: shops || {},
    loading,
    // a shop was blocked / removed, or is closed now: no orders
    unavailable: partner && !loading && !shop,
    closed: notTaking.length > 0,
    notTakingNames: notTaking.map(nameOf),
    shopName: partner ? shop?.shopName || cartItems[0]?.shopName || "" : "Kadai Veedhi",
    // Kadai Veedhi's cart with items from other shops too
    mixed: !partner && ids.length > 0,
    // (a shop that is still loading, or gone: never Kadai Veedhi's UPI ID)
    settings: !partner ? base : shop ? shopAsSettings(shop, base) : { ...base, upiId: "", upiOnDelivery: false },
  };
}
