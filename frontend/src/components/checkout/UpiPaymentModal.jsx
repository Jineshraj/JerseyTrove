import { useState, useEffect } from "react";
import { X, QrCode, Smartphone, CheckCircle, Copy, Check, Hash } from "lucide-react";
import { toast } from "sonner";
import API_BASE_URL from "../../utils/api";

const UpiPaymentModal = ({ open, onClose, orderData, onPaymentSubmitted }) => {
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [upiList, setUpiList] = useState(["jineshr101@okaxis"]);
  const [selectedUpiId, setSelectedUpiId] = useState("jineshr101@okaxis");
  const [upiUtr, setUpiUtr] = useState("");

  useEffect(() => {
    const fetchUpiConfig = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/config/upi`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.upiIds) && data.upiIds.length > 0) {
            setUpiList(data.upiIds);
            setSelectedUpiId(data.primaryUpiId || data.upiIds[0]);
          }
        }
      } catch (err) {
        console.error("Fetch UPI config error:", err);
      }
    };

    if (open) {
      fetchUpiConfig();
      setUpiUtr("");
    }
  }, [open]);

  if (!open || !orderData) return null;

  const upiId = selectedUpiId || "jineshr101@okaxis";
  const orderId = orderData.orderId || `JT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const totalAmount = orderData.totalAmount || 399;

  // Build standard NPCI UPI Deep Link URI
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=JerseyTrove&am=${totalAmount}&tn=${encodeURIComponent(orderId)}`;

  // Generate dynamic QR Code URL
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(upiUri)}`;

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
    if (cleanUtr.length < 6) {
      toast.error("Please enter a valid UPI transaction reference / UTR number");
      return;
    }

    try {
      setSubmitting(true);
      await onPaymentSubmitted({
        ...orderData,
        orderId,
        upiVpa: upiId,
        upiUtr: cleanUtr,
      });
    } catch (err) {
      console.error("Payment submission error:", err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 transition-all">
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
            className="h-8 w-8 rounded-full bg-slate-200/80 flex items-center justify-center text-slate-600 hover:bg-slate-300 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 text-center">
          {/* Amount Badge */}
          <div className="bg-slate-900 text-white rounded-2xl p-4">
            <p className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
              Total Payable Amount
            </p>
            <p className="text-3xl font-black mt-1">₹{totalAmount.toLocaleString("en-IN")}</p>
          </div>

          {/* If Multiple UPI IDs configured in .env, offer selector */}
          {upiList.length > 1 && (
            <div className="text-left bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Select UPI VPA Account:
              </label>
              <select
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
              <img
                src={qrCodeUrl}
                alt="Scan to Pay UPI QR Code"
                className="h-48 w-48 object-contain rounded-lg"
              />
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
              <span className="text-slate-500 font-medium">VPA: <strong className="text-slate-900 font-bold">{upiId}</strong></span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-800 hover:text-black"
              >
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          {/* Required UTR Input */}
          <div className="pt-2 text-left space-y-1.5 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 flex items-center gap-1">
              <Hash size={14} /> 12-Digit UPI Transaction ID / UTR <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={upiUtr}
              onChange={(e) => setUpiUtr(e.target.value)}
              placeholder="e.g. 412345678901 (from GPay / PhonePe)"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-900 placeholder:text-slate-400 focus:border-black focus:outline-none"
              maxLength={22}
            />
            <p className="text-[10px] text-slate-400">
              Found in your UPI app under transaction details. Admin verifies this against bank records.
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
              <span>{submitting ? "Submitting Order..." : "I Have Paid — Submit Order"}</span>
            </button>
            <p className="mt-2 text-[11px] text-slate-400 font-medium">
              Store owner will verify payment in 3-5 mins and confirm your order.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UpiPaymentModal;
