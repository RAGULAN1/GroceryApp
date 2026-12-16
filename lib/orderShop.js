// Which shop the current cart is from, and that shop's delivery rules (fee, minimum, areas).
// Kadai Veedhi's own items use settings/store; a partner shop's items use the shop's own settings.
import { useEffect, useState } from "react";
import { cartShopId, useCart } from "./CartContext";
import { fetchShop, isPartnerShop, shopAsSettings } from "./shops";
import { useStoreSettings } from "./storeSettings";

export function useOrderShop() {
  const { cartItems } = useCart();
  const base = useStoreSettings();
  const shopId = cartShopId(cartItems);
  const partner = isPartnerShop(shopId);
  const [shop, setShop] = useState(undefined); // undefined = loading, null = not available
  useEffect(() => {
    if (!partner) {
      setShop(null);
      return undefined;
    }
    let alive = true;
    setShop(undefined);
    fetchShop(shopId)
      .then((s) => alive && setShop(s))
      .catch(() => alive && setShop(null));
    return () => {
      alive = false;
    };
  }, [shopId, partner]);

  return {
    shopId,
    partner,
    shop,
    loading: partner && shop === undefined,
    // the shop was blocked / removed, or is closed now: no orders
    unavailable: partner && shop === null,
    closed: partner && !!shop && shop.open === false,
    shopName: partner ? shop?.shopName || cartItems[0]?.shopName || "" : "Kadai Veedhi",
    settings: partner && shop ? shopAsSettings(shop, base) : base,
  };
}
