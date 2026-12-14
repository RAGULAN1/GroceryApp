import { createContext, useContext, useState } from "react";
import { parsePrice } from "./price";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);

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
