// Who gets the money, and how a buyer can pay for this cart (used by checkout, cart, shop list and shop page).
//  - a partner shop's own cart: that shop's own UPI ID
//  - Kadai Veedhi's "All shops" cart, delivered by Kadai Veedhi: Kadai Veedhi's UPI ID
//  - "All shops" cart with one shop's items + Tick & Pick (the buyer collects from that shop): that shop's own UPI ID
// A shop without a valid UPI ID has no UPI, and Tick & Pick only if its admin allows full payment at the shop (pickupCash).
import { partsOf } from "./orderShop";
import { shopDelivers } from "./roles";
import { isPartnerShop } from "./shops";
import { paymentMethodsOf, pickupPayMethods } from "./storeSettings";
import { isUpiOrder, shopUpiId, validUpiId } from "./upi";

/** True when a Tick & Pick order from this shop can be paid in some way. */
export const canPickupPay = (shop) => !!shopUpiId(shop) || shop?.pickupCash === true;
/** False for a Billing Pack shop (Tick & Pick only) that nobody could pay: no valid UPI ID and no payment at the shop. */
export const takesOnlineOrders = (shop) => shopDelivers(shop) || canPickupPay(shop);
export const NOT_ONLINE = "This shop is not taking online orders now.";

/** orderShop = useOrderShop(); fulfil = "delivery" | "pickup" (what the buyer tapped). */
export function checkoutPay(orderShop, cartItems, fulfil) {
  const { settings, partner, mixed, shop } = orderShop;
  // Tick & Pick: only from a partner shop, and the whole cart must be from that one shop
  const parts = mixed ? partsOf(cartItems) : [];
  const pickupShop = partner ? shop : parts.length === 1 && isPartnerShop(parts[0].shopId) ? orderShop.shops[parts[0].shopId] : null;
  const pickupPays = pickupPayMethods({ upiId: shopUpiId(pickupShop), pickupCash: pickupShop?.pickupCash });
  // why Tick & Pick can't be used for this cart ("" = it can)
  const tickWhy = settings.allowPickup === false ? "off" : !pickupShop ? "shop" : !pickupPays.length ? "pay" : "";
  const noDelivery = partner && !shopDelivers(shop); // Billing Pack shop
  const pickup = (fulfil === "pickup" || noDelivery) && !tickWhy;
  return {
    pickupShop,
    tickWhy,
    noDelivery,
    pickup,
    notOnline: partner && !!shop && !takesOnlineOrders(shop),
    methods: pickup ? pickupPays : paymentMethodsOf(settings),
    /** { upi, name } for the order, or null when this payment is not UPI. */
    payTo(method) {
      if (!isUpiOrder(method)) return null;
      const upi = pickup ? shopUpiId(pickupShop) : validUpiId(settings.upiId) ? settings.upiId.trim() : "";
      return upi ? { upi, name: (pickup ? pickupShop.shopName : orderShop.shopName || settings.shopName) || "Kadai Veedhi" } : null;
    },
  };
}
