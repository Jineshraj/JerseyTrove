import { useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { Navigate, Outlet } from "react-router-dom";
import { toast } from "sonner";

const AdminRoute = () => {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) {
      toast.error("Admin access required. Please login first.");
    } else if (user.role !== "admin" && !user.isAdmin) {
      toast.error("Unauthorized: Admin privileges required.");
    }
  }, [user]);

  if (!user || (user.role !== "admin" && !user.isAdmin)) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};

export default AdminRoute;
