/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from "react";
import { toast } from "sonner";

const CartContext = createContext(null);
const MAX_ITEM_QTY = 10;

const maxQtyFor = (item) => {
  if (typeof item?.stock === "number") {
    return Math.min(MAX_ITEM_QTY, Math.max(0, item.stock));
  }
  return MAX_ITEM_QTY;
};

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
    const maxQty = maxQtyFor(product);

    if (maxQty <= 0) {
      toast.error("This jersey is out of stock.");
      return;
    }

    const requestedQty = Math.max(1, parseInt(product.qty, 10) || 1);
    const existing = cartItems.find(
      (item) => (item.cartKey || `${item._id || item.id}_${item.size}`) === cartKey,
    );
    const currentQty = existing?.qty || 0;

    if (currentQty >= maxQty) {
      toast.info(`Only ${maxQty} available for this jersey.`);
      return;
    }

    if (currentQty + requestedQty > maxQty) {
      toast.info(`Maximum ${maxQty} units allowed for this jersey.`);
    }

    const allowedQty = Math.min(maxQty, currentQty + requestedQty);

    setCartItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => (item.cartKey || `${item._id || item.id}_${item.size}`) === cartKey,
      );
      if (existingIndex > -1) {
        return prev.map((item, idx) =>
          idx === existingIndex
            ? { ...item, qty: Math.min(maxQty, allowedQty) }
            : item,
        );
      }
      return [
        ...prev,
        {
          ...product,
          cartKey,
          size,
          qty: Math.min(maxQty, requestedQty),
        },
      ];
    });
  };

  const updateQty = (keyOrId, delta) => {
    const item = cartItems.find(
      (cartItem) => (cartItem.cartKey || cartItem._id || cartItem.id) === keyOrId,
    );

    if (!item) return;

    const maxQty = maxQtyFor(item);
    const nextQty = Math.max(0, (item.qty || 1) + delta);

    if (nextQty > maxQty) {
      toast.info(`Maximum ${maxQty} units allowed for this jersey.`);
      return;
    }

    setCartItems((prev) =>
      prev
        .map((cartItem) =>
          (cartItem.cartKey || cartItem._id || cartItem.id) === keyOrId
            ? {
                ...cartItem,
                qty: Math.max(
                  0,
                  Math.min(maxQty, (cartItem.qty || 1) + delta),
                ),
              }
            : cartItem,
        )
        .filter((cartItem) => (cartItem.qty || 0) > 0),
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
