import { useState, useEffect } from "react";
import { Check, X, Clock, Package, RefreshCw, Volume2 } from "lucide-react";
import { toast } from "sonner";
import API_BASE_URL, { apiFetch } from "../../utils/api";

const AdminOrdersSection = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState("PENDING_VERIFICATION");

  const fetchOrders = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await apiFetch(`/api/orders`);
      if (res.ok) {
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
      }
    } catch (err) {
      console.error("Error fetching admin orders:", err);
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

  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const res = await apiFetch(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus, verifiedBy: "WEB_ADMIN" }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        toast.error(result.message || "Failed to update order status");
        return;
      }

      toast.success(
        newStatus === "CONFIRMED"
          ? "✅ Order accepted & confirmed!"
          : "❌ Order payment rejected.",
      );
      fetchOrders(true);
    } catch (err) {
      console.error("Status update error:", err);
      toast.error("Network error updating order status.");
    }
  };

  const filteredOrders = orders.filter((o) => {
    const s = o.paymentStatus || "PENDING_VERIFICATION";
    if (filterTab === "ALL") return true;
    return s === filterTab;
  });

  const pendingCount = orders.filter(
    (o) => o.paymentStatus === "PENDING_VERIFICATION",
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
            Verify incoming UPI payments and confirm orders for customer dispatch.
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
          { key: "CONFIRMED", label: "Confirmed Orders" },
          { key: "REJECTED", label: "Rejected" },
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
        {loading ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            Loading customer orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            No orders found in &quot;{filterTab}&quot;.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const isPending = order.paymentStatus === "PENDING_VERIFICATION";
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
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-slate-900">
                        #{order.orderId}
                      </span>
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
                      Total Paid (UPI)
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
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default AdminOrdersSection;
