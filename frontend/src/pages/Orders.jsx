import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package, Clock, CheckCircle2, Truck, ArrowRight, RefreshCw, XCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";

const Orders = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await apiFetch(`/api/orders`);
      if (res.ok) {
        const payload = await res.json();
        const items = payload.orders || payload.data || [];
        setOrders(Array.isArray(items) ? items : []);
      } else {
        setOrders([]);
      }
    } catch (err) {
      console.error("Fetch orders error:", err);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [user]);

  const getStatusBadge = (status) => {
    const s = (status || "PENDING_VERIFICATION").toUpperCase();
    if (s.includes("CONFIRM")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-600 border border-emerald-500/20">
          <CheckCircle2 size={13} /> Order Confirmed & Packing
        </span>
      );
    }
    if (s.includes("REJECT")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-600 border border-rose-500/20">
          <XCircle size={13} /> Order Payment Rejected
        </span>
      );
    }
    if (s.includes("SHIP") || s.includes("DISPATCH")) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-600 border border-blue-500/20">
          <Truck size={13} /> Shipped / Out for Delivery
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-600 border border-amber-500/20">
        <Clock size={13} /> Verification in Progress (3-5 mins)
      </span>
    );
  };

  return (
    <div className="bg-slate-50 min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1000px]">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              Account Overview
            </span>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">
              My Orders
            </h1>
          </div>
          <button
            onClick={fetchOrders}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-100"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Refresh Status</span>
          </button>
        </div>

        {/* Orders Content */}
        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-black"></div>
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-16 w-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Package size={28} />
            </div>
            <h3 className="text-lg font-bold text-slate-900">No active orders</h3>
            <p className="mt-2 text-sm text-slate-500 max-w-sm mx-auto">
              You haven&apos;t placed any orders yet. Discover our latest retro and matchday drops!
            </p>
            <div className="mt-6">
              <Link
                to="/all"
                className="inline-flex items-center gap-2 rounded-none bg-black px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-slate-800"
              >
                <span>Explore Kits</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {orders.map((order) => {
              const formattedDate = new Date(
                order.createdAt || Date.now()
              ).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={order._id || order.orderId}
                  className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:shadow-md sm:p-8"
                >
                  {/* Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        Order ID
                      </span>
                      <p className="text-base font-black text-slate-900">
                        #{order.orderId}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{formattedDate}</p>
                    </div>

                    <div className="text-right">
                      {getStatusBadge(order.paymentStatus)}
                      {order.upiUtr && (
                        <p className="text-[11px] font-mono font-medium text-slate-400 mt-1">
                          UTR: {order.upiUtr}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Items List */}
                  <div className="divide-y divide-slate-100">
                    {(order.items || []).map((item, idx) => (
                      <div key={idx} className="flex items-center gap-4 py-3">
                        <div className="h-16 w-14 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-slate-300">
                              <Package size={20} />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Size: <span className="font-semibold text-slate-700">{item.size || "M"}</span> | Qty: {item.qty || item.quantity || 1}
                          </p>
                        </div>
                        <p className="text-sm font-bold text-slate-900 shrink-0">
                          ₹{item.price || 399}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Footer Info */}
                  <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="text-slate-600 max-w-md">
                      <span className="font-bold text-slate-900">Delivery Address: </span>
                      {order.customer?.flatBuilding && order.customer.flatBuilding !== "N/A"
                        ? `${order.customer.flatBuilding}, `
                        : ""}
                      {order.customer?.streetColony || order.customer?.street || ""},{" "}
                      {order.customer?.cityTown || order.customer?.city || ""},{" "}
                      {order.customer?.state} - {order.customer?.pincode}
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 uppercase tracking-wider font-semibold">Total Paid: </span>
                      <span className="text-base font-black text-slate-900">₹{(order.totalAmount || order.subtotal || 399).toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Orders;
