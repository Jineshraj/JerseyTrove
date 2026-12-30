import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package, Clock, CheckCircle2, Truck, ArrowRight, RefreshCw, XCircle } from "lucide-react";
import OrderPayment from "../components/checkout/OrderPayment";
import { useCart } from "../context/CartContext";
import ProductImage from "../components/common/ProductImage";
import { useAuth } from "../context/auth";
import { apiFetch } from "../utils/api";
import { formatPrice } from "../utils/formatPrice";

const PAGE_SIZE = 20;

const formatAmount = (value) =>
  typeof value === "number" && Number.isFinite(value)
    ? formatPrice(value)
    : "—";

const Orders = () => {
  const { user } = useAuth();
  const { cartItems, clearCart } = useCart();
  const [resuming, setResuming] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const fetchOrders = async (pageNum = 1, { append = false } = {}) => {
    try {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError("");
      setAuthError(false);

      const res = await apiFetch(
        `/api/orders?mine=true&page=${pageNum}&limit=${PAGE_SIZE}`,
      );

      if (res.status === 401) {
        setAuthError(true);
        setOrders([]);
        setHasMore(false);
        return;
      }

      if (!res.ok) {
        throw new Error("Failed to fetch orders");
      }

      const payload = await res.json();
      const items = payload.orders || payload.data || [];
      const nextOrders = Array.isArray(items) ? items : [];

      setOrders((prev) => (append ? [...prev, ...nextOrders] : nextOrders));
      setPage(pageNum);
      setHasMore(
        Number.isFinite(Number(payload.totalPages)) &&
          pageNum < Number(payload.totalPages),
      );
    } catch (err) {
      console.error("Fetch orders error:", err);
      setError(
        err.name === "TimeoutError"
          ? "The request timed out. Please check your connection and try again."
          : "We couldn't load your orders. Please try again.",
      );
      if (!append) setOrders([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchOrders(1);
  }, [user]);

  const getStatusBadge = (status) => {
    const s = (status || "PENDING_VERIFICATION").toUpperCase();
    if (s === "EXPIRED") return <span className="font-bold text-slate-600">Reservation expired</span>;
    if (s === "DELIVERED") return <span className="font-bold text-emerald-700">Delivered</span>;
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
    if (s === "AWAITING_PAYMENT") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-600 border border-slate-500/20">
          <Clock size={13} /> Awaiting payment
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
            onClick={() => fetchOrders(1)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-100"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Refresh Status</span>
          </button>
        </div>

        {resuming && (
          <OrderPayment
            order={resuming}
            resume
            onClose={() => setResuming(null)}
            onSubmitted={() => {
              const matches = (item, line) =>
                (item._id || item.id) === line.id && item.size === line.size && item.qty === line.qty;
              if (cartItems.length === resuming.items.length &&
                  cartItems.every((item, i) => matches(item, resuming.items[i]))) clearCart();
              setResuming(null);
              fetchOrders(1);
            }}
          />
        )}

        {/* Orders Content */}
        {authError ? (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-sm">
            <h3 className="text-lg font-bold text-slate-900">
              Please sign in to view your orders
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Your session may have expired.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex items-center gap-2 rounded-none bg-black px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-slate-800"
            >
              Sign In
            </Link>
          </div>
        ) : loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-black"></div>
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-rose-200 bg-white p-12 text-center shadow-sm">
            <h3 className="text-lg font-bold text-slate-900">
              Could not load orders
            </h3>
            <p className="mt-2 text-sm text-slate-500">{error}</p>
            <button
              type="button"
              onClick={() => fetchOrders(1)}
              className="mt-6 inline-flex items-center gap-2 rounded-none border border-slate-300 bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-slate-700 transition hover:border-black hover:text-black"
            >
              <RefreshCw size={14} /> Retry
            </button>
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

                  {order.paymentStatus === "AWAITING_PAYMENT" && order.activeHold && (
                    <div className="my-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4">
                      <p className="text-sm">Already paid? Submit the UTR from your payment app. Do not pay again.</p>
                      <button type="button" onClick={() => setResuming(order)}
                        className="bg-black px-5 py-3 text-sm font-bold text-white">
                        Resume payment or enter UTR
                      </button>
                    </div>
                  )}
                  {(order.paymentStatus === "EXPIRED" ||
                    (order.paymentStatus === "AWAITING_PAYMENT" && !order.activeHold)) && (
                    <p className="my-4 bg-amber-50 p-4 text-sm">
                      This order has no active reservation. If you paid, contact support with your order ID and UTR. Do not pay again.
                    </p>
                  )}

                  {/* Items List */}
                  <div className="divide-y divide-slate-100">
                    {(order.items || []).map((item, idx) => (
                      <div key={idx} className="flex items-center gap-4 py-3">
                        <div className="h-16 w-14 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                          <ProductImage
                            src={item.image}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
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
                          {formatAmount(item.price)}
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
                      <span className="text-slate-400 uppercase tracking-wider font-semibold">Order total: </span>
                      <span className="text-base font-black text-slate-900">
                        {formatAmount(order.totalAmount ?? order.subtotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!authError && !loading && !error && hasMore && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => fetchOrders(page + 1, { append: true })}
              disabled={loadingMore}
              className="inline-flex items-center gap-2 rounded-none border border-slate-300 bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-slate-700 transition hover:border-black hover:text-black disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={14} className={loadingMore ? "animate-spin" : ""} />
              {loadingMore ? "Loading…" : "Load More Orders"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Orders;
