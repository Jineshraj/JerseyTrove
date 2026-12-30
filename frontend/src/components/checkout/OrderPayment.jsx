import { useState } from "react";
import { toast } from "sonner";
import UpiPaymentModal from "./UpiPaymentModal";
import { apiFetch } from "../../utils/api";

// Used both immediately after checkout and on a later visit to My Orders.
export default function OrderPayment({ order, onSubmitted, ...props }) {
  const [confirmError, setConfirmError] = useState(null);

  const submit = async (upiUtr) => {
    if (!order) return;
    let result;
    try {
      const response = await apiFetch(`/api/orders/${order._id}/confirm`, {
        method: "PATCH",
        body: JSON.stringify({ upiUtr }),
      });
      result = await response.json();
      if (!response.ok || !result.success) {
        setConfirmError({ upiUtr, message: result.message || "Check My Orders before retrying." });
        return;
      }
    } catch {
      setConfirmError({ upiUtr, message: "We lost the connection. Check My Orders or retry with the same UTR." });
      return;
    }

    toast.success("Payment reference submitted. Check My Orders for the latest status.");
    onSubmitted(result.order);
  };

  return (
    <UpiPaymentModal
      {...props}
      open
      orderReady={Boolean(order)}
      orderData={order || props.orderData}
      confirmError={confirmError}
      onPaymentSubmitted={submit}
      onRetryConfirm={submit}
    />
  );
}
