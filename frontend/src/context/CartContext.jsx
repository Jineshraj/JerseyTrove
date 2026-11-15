/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from "react";

const CartContext = createContext(null);

export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem("jt_cart");
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error("Failed to parse cart from localStorage:", e);
      return [];
    }
  });

  // Persist cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("jt_cart", JSON.stringify(cartItems));
    } catch (e) {
      console.error("Failed to persist cart to localStorage:", e);
    }
  }, [cartItems]);

  const addToCart = (product) => {
    const size = product.size || product.selectedSize || "M";
    const incomingId = product._id || product.id;
    const cartKey = `${incomingId}_${size}`;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => (item.cartKey || `${item._id || item.id}_${item.size}`) === cartKey,
      );
      if (existingIndex > -1) {
        return prev.map((item, idx) =>
          idx === existingIndex
            ? { ...item, qty: (item.qty || 1) + (product.qty || 1) }
            : item,
        );
      }
      return [...prev, { ...product, cartKey, size, qty: product.qty || 1 }];
    });
  };

  const updateQty = (keyOrId, delta) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          (item.cartKey || item._id || item.id) === keyOrId
            ? { ...item, qty: Math.max(0, (item.qty || 1) + delta) }
            : item,
        )
        .filter((item) => (item.qty || 0) > 0),
    );
  };

  const removeItem = (keyOrId) => {
    setCartItems((prev) =>
      prev.filter((item) => (item.cartKey || item._id || item.id) !== keyOrId),
    );
  };

  const clearCart = () => {
    setCartItems([]);
    try {
      localStorage.removeItem("jt_cart");
    } catch (e) {
      console.error("Failed to clear cart in localStorage:", e);
    }
  };

  return (
    <CartContext.Provider
      value={{ cartItems, addToCart, updateQty, removeItem, clearCart }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === null) {
    throw new Error("useCart should be used inside CartContext Provider");
  }
  return context;
};
