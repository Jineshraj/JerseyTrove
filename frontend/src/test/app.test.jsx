import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import ErrorBoundary from "../components/common/ErrorBoundary";
import { AuthProvider } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";

describe("App smoke test", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (String(url).includes("/api/products")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: [] }),
          };
        }
        return {
          ok: true,
          json: async () => ({ success: true }),
        };
      }),
    );
  });

  it("renders the storefront shell", async () => {
    render(
      <ErrorBoundary>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <App />
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </ErrorBoundary>,
    );

    expect((await screen.findAllByText(/Shop All/i)).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/JerseyTrove Studio/i).length,
    ).toBeGreaterThan(0);
  });
});
