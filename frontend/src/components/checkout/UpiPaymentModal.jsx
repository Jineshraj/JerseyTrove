import { useState, useEffect, useRef } from "react";
import {
  X,
  QrCode,
  Smartphone,
  CheckCircle,
  Copy,
  Check,
  Hash,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { generateQRDataURL, buildUPIString } from "qraft-upi-qr";
import API_BASE_URL from "../../utils/api";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DialogShell = ({ onClose, children }) => {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const panel = panelRef.current;

    const getFocusable = () =>
      panel ? Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)) : [];

    const first = getFocusable()[0];
    (first || panel)?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        panel?.focus();
        return;
      }

      const firstNode = focusable[0];
      const lastNode = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === firstNode) {
        event.preventDefault();
        lastNode.focus();
      } else if (!event.shiftKey && document.activeElement === lastNode) {
        event.preventDefault();
        firstNode.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="UPI payment"
        tabIndex={-1}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 outline-none max-h-[90vh] overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
};

const UpiPaymentModal = ({
  open,
  onClose,
  orderData,
  orderReady = false,
  resume = false,
  createError = "",
  confirmError = null,
  onPaymentSubmitted,
  onRetryCreate,
  onRetryConfirm,
}) => {
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [upiList, setUpiList] = useState([]);
  const [selectedUpiId, setSelectedUpiId] = useState("");
  const [configError, setConfigError] = useState("");
  const [configLoaded, setConfigLoaded] = useState(false);
  const [configReloadKey, setConfigReloadKey] = useState(0);
  const [upiUtr, setUpiUtr] = useState("");
  const [showPayment, setShowPayment] = useState(!resume);
  const [now, setNow] = useState(() => Date.now());
  const expiresAt = Date.parse(orderData?.reservationExpiresAt);
  const expired = orderReady && (!orderData?.activeHold || !Number.isFinite(expiresAt) || now >= expiresAt);

  useEffect(() => {
    if (!open || !orderReady || expired) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [open, orderReady, expired]);

  const [qrState, setQrState] = useState({ key: null, url: null });

  useEffect(() => {
    const fetchUpiConfig = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/config/upi`, {
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.upiIds) && data.upiIds.length > 0) {
            setUpiList(data.upiIds);
            setSelectedUpiId(data.primaryUpiId || data.upiIds[0]);
            return;
          }
        }
        setConfigError("Payment configuration missing — please contact support");
      } catch (err) {
        console.error("Fetch UPI config error:", err);
        setConfigError(
          err.name === "TimeoutError"
            ? "Request timed out — please check your connection and try again."
            : "Payment configuration missing — please contact support",
        );
      } finally {
        setConfigLoaded(true);
      }
    };

    if (open && showPayment && !expired) {
      setConfigError("");
      setSelectedUpiId("");
      setConfigLoaded(false);
      fetchUpiConfig();
    }
  }, [open, configReloadKey, showPayment, expired]);

  const upiId = selectedUpiId;
  const orderId = orderData?.orderId;
  const totalAmount = orderData?.totalAmount;
  const qrKey = `${selectedUpiId}:${orderId}:${totalAmount}`;
  const qrDataUrl = qrState.key === qrKey ? qrState.url : null;

  // Generate the UPI QR locally so payment details never reach a third party
  useEffect(() => {
    let cancelled = false;

    if (!open || !showPayment || expired || !orderReady || !selectedUpiId || !orderId || !totalAmount) {
      return undefined;
    }

    const generate = async () => {
      try {
        const url = await generateQRDataURL(
          {
            upiId: selectedUpiId,
            payee: "JerseyTrove",
            amount: totalAmount,
            note: orderId,
          },
          { width: 240, margin: 1 },
        );
        if (!cancelled) {
          setQrState({ key: qrKey, url });
        }
      } catch (err) {
        console.error("QR generation error:", err);
        if (!cancelled) {
          setQrState({ key: qrKey, url: null });
        }
      }
    };

    generate();

    return () => {
      cancelled = true;
    };
  }, [open, showPayment, expired, orderReady, selectedUpiId, orderId, totalAmount, qrKey]);

  if (!open || !orderData) return null;

  if (expired) {
    return (
      <DialogShell onClose={onClose}>
        <div className="space-y-4 p-8 text-center">
          <h3 className="text-lg font-black">Reservation expired</h3>
          <p>Do not pay for #{orderId}. If you already paid, contact support with this order ID and your UTR.</p>
          <button className="bg-black px-6 py-3 text-white" onClick={onClose}>Close</button>
        </div>
      </DialogShell>
    );
  }

  if (showPayment && !configLoaded) {
    return (
      <DialogShell onClose={onClose}>
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Loading payment configuration…
        </div>
      </DialogShell>
    );
  }

  if (showPayment && (configError || !selectedUpiId)) {
    return (
      <DialogShell onClose={onClose}>
        <div className="p-8 text-center">
          <h3 className="text-lg font-black text-slate-900">
            Payment configuration missing
          </h3>
          <p className="mt-2 text-sm font-medium text-slate-500">
            {configError || "Please contact support."}
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => {
                setConfigError("");
                setConfigLoaded(false);
                setConfigReloadKey((key) => key + 1);
              }}
              className="flex flex-1 items-center justify-center gap-2 bg-black px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-white hover:bg-slate-800"
            >
              <RefreshCw size={14} /> Retry
            </button>
            <button
              onClick={onClose}
              aria-label="Close payment dialog"
              className="flex-1 border border-slate-300 bg-white px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-slate-700 hover:border-black"
            >
              Close
            </button>
          </div>
        </div>
      </DialogShell>
    );
  }

  if (!totalAmount) {
    return (
      <DialogShell onClose={onClose}>
        <div className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertCircle size={24} />
          </div>
          <h3 className="mt-4 text-lg font-black text-slate-900">
            Order total missing
          </h3>
          <p className="mt-2 text-sm font-medium text-slate-500">
            Please go back and try again.
          </p>
          <button
            onClick={onClose}
            aria-label="Close payment dialog"
            className="mt-6 bg-black px-8 py-3 text-xs font-bold uppercase tracking-[0.2em] text-white hover:bg-slate-800"
          >
            Go Back
          </button>
        </div>
      </DialogShell>
    );
  }

  if (createError) {
    return (
      <DialogShell onClose={onClose}>
        <div className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertCircle size={24} />
          </div>
          <h3 className="mt-4 text-lg font-black text-slate-900">
            Could not create your order
          </h3>
          <p className="mt-2 text-sm font-medium text-slate-500">
            {createError}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Check My Orders before retrying order{" "}
            <span className="font-mono font-bold text-slate-600">#{orderId}</span>{" "}
            to avoid paying twice.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={onRetryCreate}
              disabled={submitting}
              className="flex flex-1 items-center justify-center gap-2 bg-black px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw size={14} />
              <span>{submitting ? "Retrying…" : "Retry"}</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close payment dialog"
              className="flex-1 border border-slate-300 bg-white px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-slate-700 hover:border-black"
            >
              Close
            </button>
          </div>
        </div>
      </DialogShell>
    );
  }

  if (!orderReady) {
    return (
      <DialogShell onClose={onClose}>
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Creating your order…
        </div>
      </DialogShell>
    );
  }

  const upiUri = showPayment ? buildUPIString({
    upiId,
    payee: "JerseyTrove",
    amount: totalAmount,
    note: orderId,
  }) : "";

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(upiId);
    setCopied(true);
    toast.success("UPI ID copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmPaid = async () => {
    const cleanUtr = upiUtr.trim();
    if (!cleanUtr) {
      toast.error("Please enter the 12-digit UPI UTR / Transaction Reference number");
      return;
    }
    if (!/^\d{12}$/.test(cleanUtr)) {
      toast.error("UTR must be exactly 12 digits (numbers only)");
      return;
    }

    try {
      setSubmitting(true);
      await onPaymentSubmitted(cleanUtr);
    } catch (err) {
      console.error("Payment submission error:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryConfirm = async () => {
    if (!confirmError?.upiUtr) return;
    try {
      setSubmitting(true);
      await onRetryConfirm(confirmError.upiUtr);
    } catch (err) {
      console.error("Payment retry error:", err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogShell onClose={onClose}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              UPI Instant Payment
            </span>
            <h3 className="text-lg font-black text-slate-900">
              Order #{orderId}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close payment dialog"
            className="h-8 w-8 rounded-full bg-slate-200/80 flex items-center justify-center text-slate-600 hover:bg-slate-300 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 text-center">
          {confirmError ? (
            <div className="space-y-4 text-left">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <AlertCircle size={24} />
              </div>
              <h3 className="text-center text-lg font-black text-slate-900">
                Could not confirm your payment reference
              </h3>
              <p className="text-center text-sm font-medium text-slate-500">
                {confirmError.message ||
                  "We could not save your order. Please contact support with the UTR below."}
              </p>
              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">
                    Order ID
                  </span>
                  <span className="font-mono font-bold text-slate-900">#{orderId}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">
                    Order total
                  </span>
                  <span className="font-bold text-slate-900">
                    ₹{Number(totalAmount).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">
                    UTR
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {confirmError.upiUtr}
                  </span>
                </div>
              </div>
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
                Do not pay again. Check My Orders or contact support with the UTR above.
              </p>
              <button
                onClick={handleRetryConfirm}
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 bg-black py-3.5 px-6 text-xs font-bold uppercase tracking-widest text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw size={16} />
                <span>{submitting ? "Retrying…" : "Retry Confirm"}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Amount Badge */}
              <div className="bg-slate-900 text-white rounded-2xl p-4">
                <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
                  Total Payable Amount
                </p>
                <p className="text-3xl font-black mt-1">
                  ₹{Number(totalAmount).toLocaleString("en-IN")}
                </p>
              </div>

              <p className="text-sm font-bold text-slate-700">
                #{orderId} · Reserved for {Math.ceil((expiresAt - now) / 60000)} more min
              </p>
              <p className="text-xs text-slate-600">
                Submit your UTR before the hold expires. You can resume from My Orders.
              </p>
              {showPayment ? (
              <>
              {/* If Multiple UPI IDs configured in .env, offer selector */}
              {upiList.length > 1 && (
                <div className="text-left bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <label
                    htmlFor="upi-vpa-select"
                    className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                  >
                    Select UPI VPA Account:
                  </label>
                  <select
                    id="upi-vpa-select"
                    value={selectedUpiId}
                    onChange={(e) => setSelectedUpiId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  >
                    {upiList.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Desktop QR Code */}
              <div className="flex flex-col items-center justify-center space-y-3 pt-1">
                <div className="p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-sm inline-block">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Scan to Pay UPI QR Code"
                      className="h-48 w-48 object-contain rounded-lg"
                    />
                  ) : (
                    <div className="flex h-48 w-48 items-center justify-center text-xs font-semibold text-slate-400">
                      Generating QR…
                    </div>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <QrCode size={14} /> Scan with Google Pay, PhonePe, Paytm or BHIM
                </p>
              </div>

              {/* Mobile Direct Deep-Link Button */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <a
                  href={upiUri}
                  target="_self"
                  rel="noreferrer"
                  className="w-full flex items-center justify-center gap-2 rounded-none bg-black py-3.5 px-4 text-xs font-bold uppercase tracking-widest text-white shadow-md hover:bg-slate-800 transition"
                >
                  <Smartphone size={16} />
                  <span>Open Mobile UPI App to Pay</span>
                </a>

                {/* Manual UPI ID Copy Bar */}
                <div className="flex items-center justify-between rounded-xl bg-slate-100 px-3.5 py-2 text-xs">
                  <span className="text-slate-500 font-medium">
                    VPA:{" "}
                    <strong className="text-slate-900 font-bold">{upiId}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-800 hover:text-black"
                  >
                    {copied ? (
                      <Check size={14} className="text-emerald-600" />
                    ) : (
                      <Copy size={14} />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>

              </>
              ) : (
                <div className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm">
                  <p>If you already paid, enter your UTR below. Do not pay again.</p>
                  <button type="button" onClick={() => setShowPayment(true)} className="font-bold underline">
                    I haven’t paid yet. Show QR code
                  </button>
                </div>
              )}
              {/* Required UTR Input */}
              <div className="pt-2 text-left space-y-1.5 border-t border-slate-100">
                <label htmlFor="upi-utr" className="block text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Hash size={14} /> 12-Digit UPI Transaction ID / UTR{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  id="upi-utr"
                  inputMode="numeric"
                  pattern="[0-9]{12}"
                  value={upiUtr}
                  onChange={(e) =>
                    setUpiUtr(e.target.value.replace(/\D/g, "").slice(0, 12))
                  }
                  placeholder="e.g. 412345678901 (from GPay / PhonePe)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-900 placeholder:text-slate-400 focus:border-black focus:outline-none"
                  maxLength={12}
                />
                <p className="text-[10px] text-slate-400">
                  Found in your UPI app under transaction details. Admin verifies
                  this against bank records.
                </p>
              </div>

              {/* Confirmation Action */}
              <div className="pt-2">
                <button
                  onClick={handleConfirmPaid}
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 rounded-none bg-emerald-600 py-4 px-6 text-xs font-black uppercase tracking-widest text-white shadow-md hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  <CheckCircle size={18} />
                  <span>
                    {submitting ? "Submitting…" : "I Have Paid — Submit Order"}
                  </span>
                </button>
                <p className="mt-2 text-[11px] text-slate-400 font-medium">
                  Store owner will verify payment in 3-5 mins and confirm your order.
                </p>
              </div>
            </>
          )}
        </div>
    </DialogShell>
  );
};

export default UpiPaymentModal;
