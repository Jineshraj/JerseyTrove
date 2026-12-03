import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import InputField from "../components/common/InputField";
import ProductImage from "../components/common/ProductImage";
import { useCart } from "../context/CartContext";
import UpiPaymentModal from "../components/checkout/UpiPaymentModal";
import { apiFetch } from "../utils/api";

const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal"
];

const createClientOrderId = () =>
  `JT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

const buildOrderItems = (cartItems) =>
  cartItems.map((item) => ({
    id: item._id || item.id,
    name: item.name,
    price: item.price,
    qty: item.qty || 1,
    size: item.size || "M",
    image: item.images?.[0] || item.imageUrl || item.image || "",
  }));

const formatRupees = (value) =>
  value == null ? "—" : `₹${Number(value).toLocaleString("en-IN")}`;

const Checkout = () => {
  const navigate = useNavigate();
  const { cartItems, clearCart } = useCart();
  const [pincodeStatus, setPincodeStatus] = useState("");
  const [clientOrderId] = useState(createClientOrderId);

  const [checkoutForm, setCheckoutForm] = useState({
    customerName: "",
    email: "",
    mobileNumber: "",
    altMobileNumber: "",
    flatNo: "",
    streetAddress: "",
    city: "",
    state: "Kerala",
    pincode: "",
  });

  const [checkoutErrors, setCheckoutErrors] = useState({});

  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);
  const [pendingOrderData, setPendingOrderData] = useState(null);
  const [serverOrder, setServerOrder] = useState(null);
  const [createPayload, setCreatePayload] = useState(null);
  const [createError, setCreateError] = useState("");
  const [confirmError, setConfirmError] = useState(null);

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  // Server quote is the single source of truth for the displayed total
  useEffect(() => {
    if (cartItems.length === 0) return undefined;

    let cancelled = false;

    const fetchQuote = async () => {
      setQuoteLoading(true);
      setQuoteError("");
      try {
        const res = await apiFetch(`/api/orders/quote`, {
          method: "POST",
          body: JSON.stringify({
            items: buildOrderItems(cartItems),
            state: checkoutForm.state,
          }),
        });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok || !data.success) {
          setQuote(null);
          setQuoteError(data.message || "Unable to calculate order total");
          return;
        }

        setQuote({
          subtotal: data.subtotal,
          shippingFee: data.shippingFee,
          totalAmount: data.totalAmount,
        });
      } catch (err) {
        if (cancelled) return;
        console.error("Order quote error:", err);
        setQuote(null);
        setQuoteError(
          err.name === "TimeoutError"
            ? "Request timed out — please check your connection and try again."
            : "Unable to calculate order total",
        );
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    };

    fetchQuote();

    return () => {
      cancelled = true;
    };
  }, [cartItems, checkoutForm.state]);

  const totalsReady = Boolean(quote) && !quoteLoading && !quoteError;

  const handleCheckoutFieldChange = (e) => {
    const { name, value } = e.target;

    setCheckoutForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    setCheckoutErrors((prev) => ({
      ...prev,
      [name]: "",
    }));

    // Auto-detect State & City when 6-digit Indian Pincode is entered
    if (name === "pincode" && value.length === 6 && /^\d{6}$/.test(value)) {
      fetchPincodeDetails(value);
    }
  };

  const fetchPincodeDetails = async (pincodeVal) => {
    setPincodeStatus("Detecting location...");
    try {
      const res = await fetch(
        `https://api.postalpincode.in/pincode/${pincodeVal}`,
        { signal: AbortSignal.timeout(10000) },
      );
      const data = await res.json();
      if (data?.[0]?.Status === "Success" && data[0].PostOffice?.[0]) {
        const postOffice = data[0].PostOffice[0];
        const detectedState = postOffice.State;
        const detectedDistrict = postOffice.District;

        // Find matching state in list
        const matchedState = INDIAN_STATES.find(
          (s) => s.toLowerCase() === detectedState.toLowerCase()
        ) || detectedState;

        setCheckoutForm((prev) => ({
          ...prev,
          state: matchedState,
          city: detectedDistrict || prev.city || "",
        }));
        setPincodeStatus(`Detected: ${detectedDistrict}, ${detectedState}`);
        toast.success(`Location detected: ${detectedState}`);
      } else {
        setPincodeStatus("Pincode valid. Select state below if auto-detection failed.");
      }
    } catch (err) {
      console.error("Pincode lookup error:", err);
      if (err.name === "TimeoutError") {
        setPincodeStatus(
          "Location lookup timed out — please select City and State manually.",
        );
        toast.error(
          "Request timed out — please check your connection and try again.",
        );
      } else {
        setPincodeStatus("");
      }
    }
  };

  const validateCheckoutForm = () => {
    const errors = {};
    const emailRegex = /\S+@\S+\.\S+/;
    const mobileRegex = /^[6-9]\d{9}$/;
    const pincodeRegex = /^\d{6}$/;

    if (!checkoutForm.customerName.trim()) {
      errors.customerName = "Name is required";
    }
    if (!checkoutForm.email.trim()) {
      errors.email = "Email is required";
    } else if (!emailRegex.test(checkoutForm.email.trim())) {
      errors.email = "Enter valid email";
    }
    if (!checkoutForm.mobileNumber.trim()) {
      errors.mobileNumber = "Mobile number is required";
    } else if (!mobileRegex.test(checkoutForm.mobileNumber.trim())) {
      errors.mobileNumber = "Enter valid 10-digit mobile number";
    }
    if (!checkoutForm.streetAddress.trim()) {
      errors.streetAddress = "Street address / Area is required";
    }
    if (!checkoutForm.city.trim()) {
      errors.city = "City / Town is required";
    }
    if (!checkoutForm.pincode.trim()) {
      errors.pincode = "6-digit Pincode is required";
    } else if (!pincodeRegex.test(checkoutForm.pincode.trim())) {
      errors.pincode = "Enter valid 6-digit Indian pincode";
    }

    setCheckoutErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submitOrder = async (payload) => {
    try {
      const response = await apiFetch(`/api/orders`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setCreateError(result.message || "Failed to create order. Please try again.");
        return;
      }

      setServerOrder(result.order);
      setPendingOrderData(result.order);
      setCreateError("");
    } catch (err) {
      console.error("Order creation error:", err);
      setCreateError(
        err.name === "TimeoutError"
          ? "Request timed out — please check your connection and try again."
          : "Network error. Please check the server connection and retry.",
      );
    }
  };

  const handleContinue = async () => {
    if (cartItems.length === 0) {
      toast.error("Your cart is empty");
      return;
    }

    const isValid = validateCheckoutForm();
    if (!isValid) {
      toast.error("Please complete all required address details");
      return;
    }

    if (!totalsReady) {
      toast.error("Please wait while we calculate your total, then try again.");
      return;
    }

    const orderPayload = {
      orderId: clientOrderId,
      customer: {
        fullName: checkoutForm.customerName.trim(),
        email: checkoutForm.email.trim(),
        primaryPhone: checkoutForm.mobileNumber.trim(),
        altPhone: (checkoutForm.altMobileNumber || "").trim(),
        flatBuilding: (checkoutForm.flatNo || "").trim() || "N/A",
        streetColony: checkoutForm.streetAddress.trim(),
        cityTown: checkoutForm.city.trim(),
        pincode: checkoutForm.pincode.trim(),
        state: checkoutForm.state,
      },
      items: buildOrderItems(cartItems),
      totalAmount: quote.totalAmount,
      paymentMethod: "UPI",
    };

    setCreatePayload(orderPayload);
    setPendingOrderData(orderPayload);
    setServerOrder(null);
    setCreateError("");
    setConfirmError(null);
    setIsUpiModalOpen(true);

    await submitOrder(orderPayload);
  };

  const handleCheckoutSubmit = (event) => {
    event.preventDefault();
    handleContinue();
  };

  const handleRetryCreate = async () => {
    if (!createPayload) return;
    setCreateError("");
    await submitOrder(createPayload);
  };

  const handlePaymentSubmitted = async (upiUtr) => {
    if (!serverOrder) {
      setCreateError("Order is not ready yet. Please retry creating the order.");
      return;
    }

    const orderRef = serverOrder._id || serverOrder.orderId;

    try {
      const response = await apiFetch(`/api/orders/${orderRef}/confirm`, {
        method: "PATCH",
        body: JSON.stringify({ upiUtr }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setConfirmError({
          message:
            result.message ||
            "Payment received, but the order could not be saved. Please retry.",
          upiUtr,
        });
        return;
      }

      toast.success("Payment submitted! Verification in progress (3-5 mins).");
      setConfirmError(null);
      clearCart();
      setIsUpiModalOpen(false);
      navigate("/orders");
    } catch (err) {
      console.error("Payment confirm error:", err);
      setConfirmError({
        message:
          err.name === "TimeoutError"
            ? "Request timed out while saving your order. Your payment may have been received — retry or contact support with your UTR."
            : "Network error. Your payment was received but the order could not be saved.",
        upiUtr,
      });
    }
  };

  if (cartItems.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <h2 className="text-2xl font-bold text-slate-900">Your Cart is Empty</h2>
          <p className="mt-2 text-sm text-slate-500">
            Please select a jersey and size before proceeding to checkout.
          </p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-full bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Explore Jerseys
          </Link>
        </div>
      </div>
    );
  }

  const subtotalLabel = quoteLoading
    ? "Calculating…"
    : quoteError
      ? "—"
      : formatRupees(quote?.subtotal);
  const shippingLabel = quoteLoading
    ? "Calculating…"
    : quoteError
      ? "—"
      : formatRupees(quote?.shippingFee);
  const totalLabel = quoteLoading
    ? "Calculating…"
    : quoteError
      ? "—"
      : formatRupees(quote?.totalAmount);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-[1200px] px-3 pb-10 pt-4 sm:px-6 sm:pt-8 lg:px-8">
        <div className="mb-4 border-b border-slate-200 pb-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            Cart / Checkout
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Checkout
          </h1>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <form
            className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
            onSubmit={handleCheckoutSubmit}
            noValidate
          >
            {/* Step 1: Contact Information */}
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-700">
                1
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Contact Information
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <InputField
                label="Full Name *"
                name="customerName"
                type="text"
                placeholder="Enter your full name"
                value={checkoutForm.customerName}
                onChange={handleCheckoutFieldChange}
                error={checkoutErrors.customerName}
              />
              <InputField
                label="Email Address *"
                name="email"
                type="email"
                placeholder="you@example.com"
                value={checkoutForm.email}
                onChange={handleCheckoutFieldChange}
                error={checkoutErrors.email}
              />
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <InputField
                label="Primary Mobile (WhatsApp) *"
                name="mobileNumber"
                type="tel"
                placeholder="10-digit mobile number"
                value={checkoutForm.mobileNumber}
                onChange={handleCheckoutFieldChange}
                error={checkoutErrors.mobileNumber}
              />
              <InputField
                label="Alternative Mobile (Optional)"
                name="altMobileNumber"
                type="tel"
                placeholder="Backup contact for delivery agent"
                value={checkoutForm.altMobileNumber || ""}
                onChange={handleCheckoutFieldChange}
              />
            </div>

            {/* Step 2: Structured Shipping Address */}
            <div className="mb-2 mt-6 border-t border-slate-200 pt-4">
              <div className="mb-4 flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 text-xs font-semibold text-slate-700">
                  2
                </span>
                <h2 className="text-base font-bold text-slate-900">
                  Shipping Address
                </h2>
              </div>

              <div className="grid gap-3">
                <InputField
                  label="House / Flat / Building No. (Optional)"
                  name="flatNo"
                  type="text"
                  placeholder="e.g. Flat 4B, Emerald Heights"
                  value={checkoutForm.flatNo}
                  onChange={handleCheckoutFieldChange}
                />

                <InputField
                  label="Street / Area / Colony *"
                  name="streetAddress"
                  type="text"
                  placeholder="e.g. MG Road, Near City Mall"
                  value={checkoutForm.streetAddress}
                  onChange={handleCheckoutFieldChange}
                  error={checkoutErrors.streetAddress}
                />

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <InputField
                      label="6-Digit Pincode *"
                      name="pincode"
                      type="text"
                      placeholder="e.g. 682001"
                      value={checkoutForm.pincode}
                      onChange={handleCheckoutFieldChange}
                      error={checkoutErrors.pincode}
                    />
                    {pincodeStatus && (
                      <p className="mt-1 text-[11px] font-medium text-emerald-600">
                        {pincodeStatus}
                      </p>
                    )}
                  </div>

                  <InputField
                    label="City / Town *"
                    name="city"
                    type="text"
                    placeholder="e.g. Kochi"
                    value={checkoutForm.city}
                    onChange={handleCheckoutFieldChange}
                    error={checkoutErrors.city}
                  />

                  <div className="space-y-1">
                    <label
                      htmlFor="state"
                      className="block text-xs font-bold uppercase tracking-wider text-gray-700"
                    >
                      State *
                    </label>
                    <select
                      id="state"
                      name="state"
                      value={checkoutForm.state}
                      onChange={handleCheckoutFieldChange}
                      className="w-full rounded-2xl border border-gray-300 bg-white px-4 py-3.5 text-sm text-gray-900 shadow-sm outline-none transition focus:border-black focus:ring-1 focus:ring-black"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Subtotal ({cartItems.reduce((a, b) => a + (b.qty || 1), 0)} items)</span>
                <span>{subtotalLabel}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>Shipping Fee ({checkoutForm.state || "Kerala"})</span>
                <span>{shippingLabel}</span>
              </div>
              <div className="mt-2 border-t border-slate-200 pt-2 flex items-center justify-between text-base font-bold text-slate-900">
                <span>Total Amount to Pay</span>
                <span className="text-emerald-600">{totalLabel}</span>
              </div>
              {quoteError && (
                <p className="mt-2 text-[11px] font-medium text-rose-600">
                  {quoteError}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-center gap-3">
              <button
                type="submit"
                disabled={!totalsReady}
                className="rounded-none bg-black text-white py-4 px-8 text-xs font-bold uppercase tracking-[0.2em] w-full sm:flex-1 text-center hover:bg-slate-800 transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                Proceed to Pay
                {totalsReady ? ` (${totalLabel})` : ""}
              </button>
              <Link
                to="/cart"
                className="rounded-none border border-slate-300 bg-white text-slate-900 py-4 px-8 text-xs font-bold uppercase tracking-[0.2em] w-full sm:w-auto text-center hover:border-black transition"
              >
                Back To Cart
              </Link>
            </div>
          </form>

          {/* Order Summary */}
          <aside className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="text-xl font-bold text-slate-900">
              Order Summary
            </h2>

            <div className="mt-6 space-y-4">
              {cartItems.map((item) => {
                const lineTotal = (item.price || 0) * (item.qty || 1);
                const image =
                  item.images?.[0] || item.imageUrl || item.image || item.img;
                return (
                  <div
                    key={item.cartKey || item._id || item.id}
                    className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3"
                  >
                    <div className="h-16 w-14 overflow-hidden rounded-xl bg-slate-200">
                      <ProductImage
                        src={image}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Qty: {item.qty || 1} {item.size ? `| Size: ${item.size}` : ""}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      ₹{lineTotal.toLocaleString("en-IN")}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 space-y-3 border-t border-slate-200 pt-5">
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Subtotal ({cartItems.reduce((a, b) => a + (b.qty || 1), 0)} items)</span>
                <span>{subtotalLabel}</span>
              </div>

              <div className="flex items-center justify-between text-sm text-slate-500">
                <span className="flex items-center gap-1.5">
                  Shipping Fee
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {checkoutForm.state || "Kerala"}
                  </span>
                </span>
                <span className="font-semibold text-slate-900">{shippingLabel}</span>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-lg font-bold text-slate-900">
                <span>Total</span>
                <span>{totalLabel}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* UPI Payment Intent & QR Modal */}
      <UpiPaymentModal
        open={isUpiModalOpen}
        onClose={() => setIsUpiModalOpen(false)}
        orderData={pendingOrderData}
        orderReady={Boolean(serverOrder)}
        createError={createError}
        confirmError={confirmError}
        onPaymentSubmitted={handlePaymentSubmitted}
        onRetryCreate={handleRetryCreate}
        onRetryConfirm={handlePaymentSubmitted}
      />
    </div>
  );
};

export default Checkout;
