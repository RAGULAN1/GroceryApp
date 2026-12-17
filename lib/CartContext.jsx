import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { showAlert } from "./alert";
import { parsePrice } from "./price";
import { KV_SHOP_ID, isPartnerShop } from "./shops";

/** True for an item put in the cart on a partner shop's own page (not Kadai Veedhi's all-products list). */
const fromShopPage = (item) => isPartnerShop(item?.shopId) && item.via !== "products";

/**
 * Two kinds of cart:
 *  - a partner shop's cart (items added on /shop): one shop only, the shop chooses who delivers;
 *  - Kadai Veedhi's cart (everything else): our products + any nearby shop's products, Kadai Veedhi delivers.
 * Returns the shop id for the first kind, KV_SHOP_ID for the second.
 */
export const cartShopId = (items) => (fromShopPage(items?.[0]) ? items[0].shopId : KV_SHOP_ID);
const shopOfNew = (product) => (fromShopPage(product) ? product.shopId : KV_SHOP_ID);

const CartContext = createContext(null);

// The cart is saved on the device, so it survives a page refresh, closing the tab,
// or going to the login page. Old carts (3+ days) are dropped (prices may have changed).
const CART_KEY = "kadai_cart";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(CART_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (Array.isArray(saved.items) && Date.now() - (saved.savedAt || 0) < MAX_AGE_MS) {
            // Keep anything added while we were loading.
            setCartItems((now) => (now.length ? now : saved.items));
          }
        }
      } catch {}
      loaded.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(CART_KEY, JSON.stringify({ items: cartItems, savedAt: Date.now() })).catch(() => {});
  }, [cartItems]);

  const makeItem = (product, qty) => ({
    id: product.id || "",
    name: product.name || "",
    nameTa: product.nameTa || "",
    price: product.price || "0",
    mrp: product.mrp || "",
    unit: product.unit || "",
    category: product.category || "",
    emoji: product.emoji || "",
    imageUrl: product.imageUrl || product.image || "",
    // pack size picked by the customer (lib/variants.js); for a partner shop's item: the catalogue photo id
    ...(product.productId ? { productId: product.productId, variant: product.variant || "" } : {}),
    // combo offers: the products inside, e.g. [{ name, qty }]
    ...(product.comboItems ? { comboItems: product.comboItems } : {}),
    // marketplace: which shop sells it (none = Kadai Veedhi's own shop)
    ...(isPartnerShop(product.shopId) ? { shopId: product.shopId, shopName: product.shopName || "", via: product.via === "products" ? "products" : "shop" } : {}),
    ...(product.gstRate ? { gstRate: product.gstRate, hsn: product.hsn || "" } : {}),
    qty,
  });

  /**
   * One shop per order: adding an item from another shop asks to empty the cart first.
   * Returns false when the item was not added straight away.
   */
  const addToCart = (product, qty) => {
    const newShop = shopOfNew(product);
    const cartShop = cartItems.length ? cartShopId(cartItems) : newShop;
    if (cartShop !== newShop) {
      const from = cartShop === KV_SHOP_ID ? "Kadai Veedhi" : cartItems[0]?.shopName || "another shop";
      const to = newShop === KV_SHOP_ID ? "Kadai Veedhi" : product.shopName || "this shop";
      showAlert(
        "Start a new cart?",
        `Your cart is from ${from}. One order is either from one shop, or from Kadai Veedhi (all products).\n\nEmpty the cart and add this item from ${to}?`,
        [
          { text: "Keep my cart", style: "cancel" },
          { text: "Empty cart & add", onPress: () => setCartItems([makeItem(product, qty)]) },
        ],
      );
      return false;
    }
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) => (item.id === product.id ? { ...item, qty: item.qty + qty } : item));
      }
      return [...prev, makeItem(product, qty)];
    });
    return true;
  };

  const updateQty = (id, change) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.id === id
            ? { ...item, qty: Math.max(0, item.qty + change) }
            : item,
        )
        .filter((item) => item.qty > 0),
    );
  };

  const getQty = (id) => cartItems.find((item) => item.id === id)?.qty || 0;

  const clearCart = () => setCartItems([]);
  /** Puts a whole list of cart items in the cart at once (reorder / monthly list). */
  const replaceCart = (items) => setCartItems(items.filter((i) => i && i.qty > 0));

  const cartCount = cartItems.reduce((sum, item) => sum + item.qty, 0);

  const cartTotal = cartItems.reduce(
    (sum, item) => sum + parsePrice(item.price) * item.qty,
    0,
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        updateQty,
        getQty,
        clearCart,
        replaceCart,
        cartCount,
        cartTotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}

export default CartProvider;
