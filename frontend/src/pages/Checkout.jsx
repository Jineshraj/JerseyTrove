import { Link, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import InputField from "../components/common/InputField";
import { useCart } from "../context/CartContext";
import UpiPaymentModal from "../components/checkout/UpiPaymentModal";
import API_BASE_URL, { apiFetch } from "../utils/api";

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

/**
 * Dynamic shipping rate calculator based on state location:
 * - Kerala: ₹50
 * - Tamil Nadu: ₹60
 * - Karnataka, Andhra Pradesh, Telangana: ₹70
 * - Elsewhere in India: ₹80
 */
export const calculateShippingFee = (stateName) => {
  if (!stateName) return 50;

  const norm = stateName.trim().toLowerCase();

  if (norm.includes("kerala")) return 50;
  if (norm.includes("tamil nadu") || norm.includes("tamilnadu")) return 60;
  if (
    norm.includes("karnataka") ||
    norm.includes("andhra") ||
    norm.includes("telangana")
  ) {
    return 70;
  }
  return 80;
};

const Checkout = () => {
  const { cartItems, clearCart } = useCart();
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [isLoadingPincode, setIsLoadingPincode] = useState(false);
  const [pincodeStatus, setPincodeStatus] = useState("");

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

  const subtotal = cartItems.reduce(
    (acc, item) => acc + (item.price || 0) * (item.qty || 1),
    0,
  );

  // Dynamic shipping fee calculation
  const shipping = calculateShippingFee(checkoutForm.state);
  const total = subtotal + shipping;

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
    setIsLoadingPincode(true);
    setPincodeStatus("Detecting location...");
    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${pincodeVal}`);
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
        setPincodeStatus(`Detected: ${detectedDistrict}, ${detectedState} (Shipping: ₹${calculateShippingFee(matchedState)})`);
        toast.success(`Location detected: ${detectedState} (Shipping: ₹${calculateShippingFee(matchedState)})`);
      } else {
        setPincodeStatus("Pincode valid. Select state below if auto-detection failed.");
      }
    } catch (err) {
      console.error("Pincode lookup error:", err);
      setPincodeStatus("");
    } finally {
      setIsLoadingPincode(false);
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

  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);
  const [pendingOrderData, setPendingOrderData] = useState(null);

  const handleContinue = () => {
    if (cartItems.length === 0) {
      toast.error("Your cart is empty");
      return;
    }

    const isValid = validateCheckoutForm();
    if (!isValid) {
      toast.error("Please complete all required address details");
      return;
    }

    // Generate unique Order ID for matching UPI transaction note with DB
    const clientOrderId = `JT-${Math.random().toString(36).substring(2, 6).toUpperCase()}${Date.now().toString(36).substring(4).toUpperCase()}`;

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
      items: cartItems.map((item) => ({
        id: item._id || item.id,
        name: item.name,
        price: item.price,
        qty: item.qty || 1,
        size: item.size || "M",
        image: item.images?.[0] || item.imageUrl || item.image || "",
      })),
      subtotal,
      shippingFee: shipping,
      totalAmount: total,
      paymentMethod: "UPI",
    };

    setPendingOrderData(orderPayload);
    setIsUpiModalOpen(true);
  };

  const handleOrderSubmitted = async (orderPayload) => {
    try {
      const response = await apiFetch(`/api/orders`, {
        method: "POST",
        body: JSON.stringify(orderPayload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        toast.error(result.message || "Failed to submit order. Please try again.");
        return;
      }

      toast.success("Order submitted! Verification in progress (3-5 mins).");
      clearCart();
      setIsUpiModalOpen(false);
      navigate("/orders");
    } catch (err) {
      console.error("Order submission error:", err);
      toast.error("Network error. Please check server connection.");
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
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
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
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-700">
                      State *
                    </label>
                    <select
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
                <span>₹{subtotal.toLocaleString("en-IN")}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>Shipping Fee ({checkoutForm.state || "Kerala"})</span>
                <span>₹{shipping}</span>
              </div>
              <div className="mt-2 border-t border-slate-200 pt-2 flex items-center justify-between text-base font-bold text-slate-900">
                <span>Total Amount to Pay</span>
                <span className="text-emerald-600">₹{total.toLocaleString("en-IN")}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={handleContinue}
                className="rounded-none bg-black text-white py-4 px-8 text-xs font-bold uppercase tracking-[0.2em] w-full sm:flex-1 text-center hover:bg-slate-800 transition"
              >
                Proceed to Pay (₹{total.toLocaleString("en-IN")})
              </button>
              <Link
                to="/cart"
                className="rounded-none border border-slate-300 bg-white text-slate-900 py-4 px-8 text-xs font-bold uppercase tracking-[0.2em] w-full sm:w-auto text-center hover:border-black transition"
              >
                Back To Cart
              </Link>
            </div>
          </section>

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
                      <img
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
                <span>₹{subtotal.toLocaleString("en-IN")}</span>
              </div>

              <div className="flex items-center justify-between text-sm text-slate-500">
                <span className="flex items-center gap-1.5">
                  Shipping Fee
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {checkoutForm.state || "Kerala"}
                  </span>
                </span>
                <span className="font-semibold text-slate-900">₹{shipping}</span>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-lg font-bold text-slate-900">
                <span>Total</span>
                <span>₹{total.toLocaleString("en-IN")}</span>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-200 pt-5">
              <button
                onClick={() => setPromoOpen((prev) => !prev)}
                className="flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500 transition hover:text-slate-700"
              >
                <span>Add Promo Code</span>
                <span className={`text-xs transition ${promoOpen ? "rotate-180" : "rotate-0"}`}>
                  v
                </span>
              </button>
              {promoOpen && (
                <div className="mt-3 flex items-center gap-2 border-b border-slate-300 pb-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="ENTER CODE"
                    className="flex-1 bg-transparent text-xs font-semibold uppercase tracking-[0.15em] text-slate-900 outline-none placeholder:text-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!promoCode.trim()) {
                        toast.error("Please enter a promo code");
                      } else {
                        toast.info(`Promo code '${promoCode}' is currently invalid or expired.`);
                      }
                    }}
                    className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600 hover:text-black transition"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* UPI Payment Intent & QR Modal */}
      <UpiPaymentModal
        open={isUpiModalOpen}
        onClose={() => setIsUpiModalOpen(false)}
        orderData={pendingOrderData}
        onPaymentSubmitted={handleOrderSubmitted}
      />
    </div>
  );
};

export default Checkout;
