import { useEffect, useState } from "react";
import { useAuth } from "../context/auth";
import { Navigate, Outlet } from "react-router-dom";
import { toast } from "sonner";
import { apiFetch } from "../utils/api";

const AdminRoute = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState(user ? "checking" : "unauthenticated");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const verifyAdmin = async () => {
      if (!user) {
        setStatus("unauthenticated");
        return;
      }

      setStatus("checking");
      try {
        const res = await apiFetch("/api/users/me");

        if (cancelled) return;

        if (res.status === 401 || res.status === 403) {
          setStatus("unauthorized");
          return;
        }

        if (!res.ok) {
          throw new Error("Failed to verify admin session");
        }

        const payload = await res.json();
        const serverUser = payload.user || payload;

        if (!serverUser?.isAdmin) {
          setStatus("unauthorized");
          return;
        }

        setStatus("authorized");
      } catch (err) {
        if (cancelled) return;
        console.error("Admin verification error:", err);
        setStatus("error");
      }
    };

    verifyAdmin();

    return () => {
      cancelled = true;
    };
  }, [user, attempt]);

  useEffect(() => {
    if (status === "unauthenticated") {
      toast.error("Admin access required. Please login first.");
    } else if (status === "unauthorized") {
      toast.error("Unauthorized: Admin privileges required.");
    }
  }, [status]);

  if (status === "authorized") {
    return <Outlet />;
  }

  if (status === "unauthenticated" || status === "unauthorized") {
    return <Navigate to="/login" replace />;
  }

  if (status === "error") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-sm font-semibold text-slate-600">
          We couldn&apos;t verify your admin access. Please try again.
        </p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="rounded-none border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold uppercase tracking-[0.2em] text-slate-700 transition hover:border-black hover:text-black"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-black"></div>
    </div>
  );
};

export default AdminRoute;
