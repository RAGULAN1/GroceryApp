import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { parsePrice } from "./price";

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

  const addToCart = (product, qty) => {
    setCartItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + qty } : item,
        );
      }
      return [
        ...prev,
        {
          id: product.id || "",
          name: product.name || "",
          nameTa: product.nameTa || "",
          price: product.price || "0",
          mrp: product.mrp || "",
          unit: product.unit || "",
          category: product.category || "",
          emoji: product.emoji || "",
          imageUrl: product.imageUrl || product.image || "",
          // pack size picked by the customer (lib/variants.js)
          ...(product.productId ? { productId: product.productId, variant: product.variant || "" } : {}),
          // combo offers: the products inside, e.g. [{ name, qty }]
          ...(product.comboItems ? { comboItems: product.comboItems } : {}),
          qty,
        },
      ];
    });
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
