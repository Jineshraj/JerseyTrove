import { useState, useEffect } from "react";
import {
  Check,
  X,
  Clock,
  Package,
  PackageCheck,
  RefreshCw,
  Truck,
  Volume2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../../utils/api";

const STATUS_TOASTS = {
  CONFIRMED: "✅ Order accepted & confirmed!",
  REJECTED: "❌ Order payment rejected.",
  SHIPPED: "🚚 Order marked as shipped.",
  DELIVERED: "📦 Order marked as delivered.",
};

const AdminOrdersSection = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState(false);
  const [filterTab, setFilterTab] = useState("PENDING_VERIFICATION");

  const fetchOrders = async (silent = false) => {
    try {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      setAuthError(false);
      const res = await apiFetch(`/api/orders`);

      if (res.status === 401) {
        setAuthError(true);
        return;
      }

      if (!res.ok) {
        throw new Error("Failed to fetch admin orders");
      }

      const payload = await res.json();
      const items = payload.data || payload.orders || payload;
      const fetchedOrders = Array.isArray(items) ? items : [];

      // Check if there is a newly arrived pending order to trigger audio chime
      setOrders((prev) => {
        const prevPendingCount = prev.filter(
          (o) => o.paymentStatus === "PENDING_VERIFICATION",
        ).length;
        const newPendingCount = fetchedOrders.filter(
          (o) => o.paymentStatus === "PENDING_VERIFICATION",
        ).length;

        if (silent && newPendingCount > prevPendingCount) {
          try {
            const chime = new Audio(
              "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3",
            );
            chime.play().catch(() => {});
            toast.info("🚨 New incoming UPI order requires verification!");
          } catch (err) {
            console.error("Audio playback error:", err);
          }
        }
        return fetchedOrders;
      });
      setError("");
    } catch (err) {
      console.error("Error fetching admin orders:", err);
      setError(
        err.name === "TimeoutError"
          ? "The request timed out. Please check your connection and try again."
          : "We couldn't load customer orders. Please try again.",
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Initial load + periodic polling every 15 seconds for live orders
  useEffect(() => {
    fetchOrders(false);
    const interval = setInterval(() => fetchOrders(true), 15000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (orderId, newStatus, note = "") => {
    try {
      const res = await apiFetch(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
          verifiedBy: "WEB_ADMIN",
          ...(note ? { note } : {}),
        }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        toast.error(result.message || "Failed to update order status");
        return;
      }

      toast.success(STATUS_TOASTS[newStatus] || `Order updated to ${newStatus}`);
      fetchOrders(true);
    } catch (err) {
      console.error("Status update error:", err);
      toast.error("Network error updating order status.");
    }
  };

  const handleRejectConfirmed = (order) => {
    const reason = window.prompt(
      `Enter the refund reason for order #${order.orderId}. This will restore stock and is recorded on the order.`,
    );

    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A refund reason is required to reject a confirmed order.");
      return;
    }

    handleUpdateStatus(order._id, "REJECTED", reason.trim());
  };

  const filteredOrders = orders.filter((o) => {
    const s = o.paymentStatus || "PENDING_VERIFICATION";
    if (filterTab === "ALL") return true;
    return s === filterTab;
  });

  const pendingCount = orders.filter(
    (o) => o.paymentStatus === "PENDING_VERIFICATION",
  ).length;

  const awaitingCount = orders.filter(
    (o) => o.paymentStatus === "AWAITING_PAYMENT",
  ).length;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm mb-10">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-black text-slate-900">
              Customer Orders & Payment Verification
            </h2>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-black text-white animate-pulse">
                <Volume2 size={12} /> {pendingCount} Pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Verify incoming UPI payments, confirm orders, and move them through
            packing, shipping and delivery.
          </p>
        </div>

        <button
          onClick={() => fetchOrders(false)}
          className="inline-flex items-center gap-2 rounded-none border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-700 hover:border-black hover:text-black transition"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mt-6">
        {[
          { key: "PENDING_VERIFICATION", label: `Pending Verification (${pendingCount})` },
          { key: "AWAITING_PAYMENT", label: `Awaiting Payment (${awaitingCount})` },
          { key: "CONFIRMED", label: "Confirmed Orders" },
          { key: "SHIPPED", label: "Shipped" },
          { key: "DELIVERED", label: "Delivered" },
          { key: "REJECTED", label: "Rejected" },
          { key: "EXPIRED", label: "Expired" },
          { key: "ALL", label: `All Orders (${orders.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilterTab(tab.key)}
            className={`rounded-none px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              filterTab === tab.key
                ? "bg-black text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Orders List */}
      <div className="mt-6 space-y-4">
        {authError ? (
          <div className="py-12 text-center text-sm text-rose-600">
            Your admin session has expired. Please sign in again.
          </div>
        ) : loading ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            Loading customer orders...
          </div>
        ) : error && orders.length === 0 ? (
          <div className="py-12 text-center text-sm text-rose-600">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchOrders(false)}
              className="mt-4 inline-flex items-center gap-2 rounded-none border border-slate-300 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-700 transition hover:border-black hover:text-black"
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            No orders found in &quot;{filterTab}&quot;.
          </div>
        ) : (
          <>
            {error && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-800">
                <span>{error} Showing the last loaded orders.</span>
                <button
                  type="button"
                  onClick={() => fetchOrders(false)}
                  className="font-bold uppercase tracking-wider underline"
                >
                  Retry
                </button>
              </div>
            )}
            {filteredOrders.map((order) => {
            const isPending = order.paymentStatus === "PENDING_VERIFICATION";
            const telegramFailed =
              order.paymentStatus === "PENDING_VERIFICATION" &&
              !order.telegramNotified;
            return (
              <div
                key={order._id}
                className={`rounded-2xl border p-5 transition ${
                  isPending
                    ? "border-amber-300 bg-amber-50/40 shadow-sm"
                    : "border-slate-100 bg-slate-50"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/60 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900">
                        #{order.orderId}
                      </span>
                      {order.paymentStatus === "AWAITING_PAYMENT" && (
                        <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-600">
                          Awaiting payment
                        </span>
                      )}
                      {telegramFailed && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-700">
                          <AlertTriangle size={11} /> Telegram alert failed
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        ({new Date(order.createdAt).toLocaleString("en-IN")})
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 mt-1">
                      {order.customer?.fullName} • {order.customer?.primaryPhone}
                      {order.customer?.altPhone ? ` (Alt: ${order.customer?.altPhone})` : ""}
                    </p>
                    <p className="text-xs text-slate-600">
                      {order.customer?.flatBuilding}, {order.customer?.streetColony},{" "}
                      {order.customer?.cityTown}, {order.customer?.state} - {order.customer?.pincode}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                      Order total (UPI)
                    </p>
                    <p className="text-lg font-black text-slate-900">
                      ₹{order.totalAmount}
                    </p>
                    {order.upiUtr && (
                      <span className="inline-block mt-1 rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-mono font-bold text-indigo-900">
                        UTR: {order.upiUtr}
                      </span>
                    )}
                    {order.verifiedBy && (
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Verified via {order.verifiedBy}
                      </p>
                    )}
                    {order.notes && (
                      <p className="text-[10px] text-rose-500 mt-0.5 max-w-[220px]">
                        Reason: {order.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Items */}
                <div className="py-3 space-y-2">
                  {(order.items || []).map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3 text-xs">
                      <Package size={14} className="text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-900 truncate max-w-xs">
                        {item.name}
                      </span>
                      <span className="text-slate-500">
                        Size: <strong className="text-slate-700">{item.size}</strong> | Qty: {item.qty}
                      </span>
                      <span className="ml-auto font-bold text-slate-900">₹{item.price}</span>
                    </div>
                  ))}
                </div>

                {/* Action Buttons */}
                {isPending && (
                  <div className="pt-3 border-t border-amber-200/80 flex items-center justify-end gap-3">
                    <button
                      onClick={() => handleUpdateStatus(order._id, "REJECTED")}
                      className="inline-flex items-center gap-1.5 rounded-none border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                    >
                      <X size={14} />
                      <span>Reject Order</span>
                    </button>

                    <button
                      onClick={() => handleUpdateStatus(order._id, "CONFIRMED")}
                      className="inline-flex items-center gap-1.5 rounded-none bg-emerald-600 px-5 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-700 shadow-sm transition"
                    >
                      <Check size={14} />
                      <span>Accept Order</span>
                    </button>
                  </div>
                )}

                {order.paymentStatus === "CONFIRMED" && (
                  <div className="pt-3 border-t border-emerald-200 flex items-center justify-end gap-3">
                    <button
                      onClick={() => handleRejectConfirmed(order)}
                      className="inline-flex items-center gap-1.5 rounded-none border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                    >
                      <X size={14} />
                      <span>Reject / Refund</span>
                    </button>
                    <button
                      onClick={() => handleUpdateStatus(order._id, "SHIPPED")}
                      className="inline-flex items-center gap-1.5 rounded-none bg-blue-600 px-5 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-blue-700 shadow-sm transition"
                    >
                      <Truck size={14} />
                      <span>Mark Shipped</span>
                    </button>
                  </div>
                )}

                {order.paymentStatus === "SHIPPED" && (
                  <div className="pt-3 border-t border-blue-200 flex items-center justify-end gap-3">
                    <button
                      onClick={() => handleUpdateStatus(order._id, "DELIVERED")}
                      className="inline-flex items-center gap-1.5 rounded-none bg-emerald-600 px-5 py-2 text-xs font-black uppercase tracking-wider text-white hover:bg-emerald-700 shadow-sm transition"
                    >
                      <PackageCheck size={14} />
                      <span>Mark Delivered</span>
                    </button>
                  </div>
                )}

                {order.paymentStatus === "AWAITING_PAYMENT" && (
                  <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2 text-[11px] font-semibold text-slate-500">
                    <Clock size={13} />
                    <span>Customer has not submitted a UTR yet.</span>
                  </div>
                )}
              </div>
            );
          })}
          </>
        )}
      </div>
    </div>
  );
};

export default AdminOrdersSection;
