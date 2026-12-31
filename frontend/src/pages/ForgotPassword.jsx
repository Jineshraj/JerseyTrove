import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, KeyRound, CheckCircle2 } from "lucide-react";
import InputField from "../components/common/InputField";
import { toast } from "sonner";
import { useAuth } from "../context/auth";
import API_BASE_URL from "../utils/api";

const ForgotPassword = ({ mailSetup }) => {
  const { state } = useLocation();
  const [step, setStep] = useState(1); // 1 = Request Token, 2 = Set New Password
  const [email, setEmail] = useState(state?.email || "");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();
  const { logout } = useAuth();

  // Step 1: Request reset token
  const handleRequestToken = async (e) => {
    e.preventDefault();
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) {
      toast.error("Please enter a valid email address");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`${API_BASE_URL}/api/users/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || "Failed to request password reset");
        return;
      }

      toast.success("If an account with that email exists, a reset token has been sent to it.");
      setStep(2);
    } catch (err) {
      console.error("Forgot password request error:", err);
      toast.error("Network error. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 2: Reset password using verified token
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!token.trim()) {
      toast.error("Reset token is required");
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      toast.error("New password must be 8-72 characters long");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`${API_BASE_URL}/api/users/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token.trim(),
          newPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || "Failed to reset password");
        return;
      }

      logout();
      toast.success("Password updated successfully! Please sign in.");
      if (mailSetup) window.location.replace("/login");
      else navigate("/login", { replace: true });
    } catch (err) {
      console.error("Reset password error:", err);
      toast.error("Network error. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const PasswordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      className="text-gray-400 hover:text-black transition-colors focus:outline-none"
      tabIndex="-1"
    >
      {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
    </button>
  );

  return (
    <div className="px-4 min-h-[calc(100vh-64px)] flex flex-col justify-center py-12 sm:px-6 lg:px-8 bg-gray-50 relative">
      <div className="absolute top-6 left-6 sm:top-8 sm:left-8">
        <Link
          to="/"
          className="text-2xl font-black tracking-tighter text-gray-900 transition-opacity hover:opacity-70"
        >
          JERSEY<span className="text-gray-400">TROVE</span>
        </Link>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="mx-auto h-12 w-12 rounded-full bg-slate-900 flex items-center justify-center text-white mb-4">
          <KeyRound size={22} />
        </div>
        <h2 className="text-3xl font-black text-gray-900 uppercase tracking-tight">
          Reset Password
        </h2>
        <p className="mt-2 text-sm text-gray-600 font-medium">
          {mailSetup && "Completing the admin reset opens checkout for customers. "}
          {step === 1
            ? "Enter your registered email to receive a password reset token."
            : "Enter your verification token and your new password."}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-xl sm:px-10 border border-gray-100 rounded-2xl">
          {step === 1 ? (
            <form className="space-y-6" onSubmit={handleRequestToken} noValidate>
              <InputField
                label="Account Email Address"
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="relative overflow-hidden group w-full py-4 px-4 border-2 border-black bg-transparent text-sm font-black uppercase tracking-widest text-black rounded-none transition"
              >
                <span className="absolute inset-0 w-full h-full bg-black -translate-x-full transition-transform duration-500 ease-out group-hover:translate-x-0"></span>
                <span className="relative z-10 flex items-center justify-center gap-2 transition-colors duration-300 group-hover:text-white">
                  {isSubmitting ? (
                    "Generating Token..."
                  ) : (
                    <>
                      Send Reset Token <ArrowRight size={18} />
                    </>
                  )}
                </span>
              </button>
            </form>
          ) : (
            <form className="space-y-6" onSubmit={handleResetPassword} noValidate>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Reset Token
                </label>
                <input
                  type="text"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste your 64-char reset token"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-900 focus:border-black focus:outline-none"
                  required
                />
              </div>

              <div>
                <InputField
                  label="New Password"
                  type={showPassword ? "text" : "password"}
                  name="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  rightIcon={PasswordToggle}
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="relative overflow-hidden group w-full py-4 px-4 border-2 border-black bg-transparent text-sm font-black uppercase tracking-widest text-black rounded-none transition"
              >
                <span className="absolute inset-0 w-full h-full bg-black -translate-x-full transition-transform duration-500 ease-out group-hover:translate-x-0"></span>
                <span className="relative z-10 flex items-center justify-center gap-2 transition-colors duration-300 group-hover:text-white">
                  {isSubmitting ? (
                    "Updating Password..."
                  ) : (
                    <>
                      Confirm New Password <CheckCircle2 size={18} />
                    </>
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full text-center text-xs font-bold text-slate-500 hover:text-black mt-2 underline"
              >
                Request a different token
              </button>
            </form>
          )}

          <div className="mt-8 border-t border-gray-200 pt-6">
            <p className="text-center text-sm text-gray-600 font-medium">
              {mailSetup ? "Need an owner account?" : "Remembered your password?"}{" "}
              <Link
                to={mailSetup ? "/signup" : "/login"}
                className="font-black text-black underline uppercase tracking-wide"
              >
                {mailSetup ? "Register" : "Back to Sign In"}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
