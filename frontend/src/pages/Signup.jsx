import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import InputField from "../components/common/InputField";
import { toast } from "sonner";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "../context/auth";
import API_BASE_URL from "../utils/api";

const signupSchema = z.object({
  name: z.string().min(2, "Name must contain at least 2 characters"),
  email: z.string().email("Invalid Email address"),
  password: z
    .string()
    .min(8, "Password must contain at least 8 characters")
    .max(72, "Password must be 72 characters or fewer"),
});

const Signup = ({ mailSetup }) => {
  const { user } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(signupSchema) });

  if (user) {
    return <Navigate to="/" replace />;
  }

  const onRegister = async (data) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/users/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          password: data.password,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        toast.error(result.message || "Registration failed. Please try again.");
        return;
      }

      if (mailSetup) {
        navigate("/forgot-password", { replace: true, state: { email: data.email } });
        return;
      }
      toast.success(
        result.message ||
          "If registration was successful, please sign in with your email and password.",
      );
      navigate("/login", { replace: true });
    } catch (err) {
      console.error("Registration error:", err);
      toast.error("Network error. Please check server connection.");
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
        <h2 className="mt-6 text-3xl font-black text-gray-900 uppercase tracking-tight">
          {mailSetup ? "Store owner setup" : "Create Account"}
        </h2>
        <p className="mt-2 text-sm text-gray-600 font-medium">
          {mailSetup ? "Use the approved admin email. You’ll verify it in the next step."
            : "Join JerseyTrove for fast checkout, order tracking & drop alerts."}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-xl sm:px-10 border border-gray-100 rounded-2xl">
          <form
            className="space-y-6"
            onSubmit={handleSubmit(onRegister)}
            noValidate
          >
            <InputField
              label="Full Name"
              type="text"
              name="name"
              placeholder="Full Name"
              error={errors.name?.message}
              {...register("name")}
              required
            />

            <InputField
              label="Email Address"
              type="email"
              name="email"
              placeholder="you@example.com"
              error={errors.email?.message}
              {...register("email")}
              required
            />

            <div>
              <InputField
                label="Password"
                type={showPassword ? "text" : "password"}
                name="password"
                error={errors.password?.message}
                {...register("password")}
                placeholder="••••••••"
                required
                autoCapitalize="none"
                autoCorrect="off"
                rightIcon={PasswordToggle}
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="relative overflow-hidden group w-full py-4 px-4 border-2 border-black bg-transparent text-sm font-black uppercase tracking-widest text-black rounded-none transition"
              >
                <span className="absolute inset-0 w-full h-full bg-black -translate-x-full transition-transform duration-500 ease-out group-hover:translate-x-0"></span>
                <span className="relative z-10 flex items-center justify-center gap-2 transition-colors duration-300 group-hover:text-white">
                  {isSubmitting ? (
                    "Creating Account..."
                  ) : (
                    <>
                      Register <ArrowRight size={18} />
                    </>
                  )}
                </span>
              </button>
            </div>
          </form>

          <div className="mt-8 border-t border-gray-200 pt-6">
            <p className="text-center text-sm text-gray-600 font-medium">
              Already have an account?{" "}
              <Link
                to={mailSetup ? "/forgot-password" : "/login"}
                className="font-black text-black underline uppercase tracking-wide"
              >
                {mailSetup ? "Verify your email" : "Sign In"}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Signup;
