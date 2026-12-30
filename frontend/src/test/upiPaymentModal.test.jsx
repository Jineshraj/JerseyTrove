import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateQRDataURL, buildUPIString } = vi.hoisted(() => ({
  generateQRDataURL: vi.fn(
    async () => "data:image/png;base64,LOCAL_QR_DATA",
  ),
  buildUPIString: vi.fn(
    () =>
      "upi://pay?pa=test@upi&pn=JerseyTrove&am=100.00&tn=JT-1234&cu=INR",
  ),
}));

vi.mock("qraft-upi-qr", () => ({
  generateQRDataURL,
  buildUPIString,
}));

import UpiPaymentModal from "../components/checkout/UpiPaymentModal";

describe("UPI payment modal", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          primaryUpiId: "test@upi",
          upiIds: ["test@upi"],
        }),
      })),
    );
  });

  it("renders a locally generated QR code, not an external image URL", async () => {
    render(
      <UpiPaymentModal
        open
        onClose={() => {}}
        orderData={{ orderId: "JT-1234", totalAmount: 100, activeHold: true, reservationExpiresAt: new Date(Date.now() + 60000).toISOString() }}
        orderReady
        onPaymentSubmitted={() => {}}
      />,
    );

    const qrImage = await screen.findByAltText(/Scan to Pay UPI QR Code/i);

    expect(generateQRDataURL).toHaveBeenCalled();
    expect(qrImage.getAttribute("src")).toBe(
      "data:image/png;base64,LOCAL_QR_DATA",
    );
    expect(qrImage.getAttribute("src")).not.toMatch(/^https?:\/\//);
  });
  it("hides payment links for expired reservations", async () => {
    render(
      <UpiPaymentModal
        open orderReady onClose={() => {}}
        orderData={{ orderId: "JT-1234", totalAmount: 100, activeHold: true, reservationExpiresAt: new Date(0).toISOString() }}
      />,
    );
    expect(screen.getByText("Reservation expired")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
