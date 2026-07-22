import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { User, Mail, Shield, LogOut, Package, Heart, KeyRound, ChevronRight } from "lucide-react";
import { useWishlist } from "../context/WishlistContext";
import { toast } from "sonner";

const Profile = () => {
  const { user, logout } = useAuth();
  const { wishlistItems } = useWishlist();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    toast.success("Signed out successfully!");
    navigate("/login");
  };

  return (
    <div className="bg-slate-50 min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[800px]">
        {/* Profile Card Header */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 shadow-sm mb-6">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="h-16 w-16 rounded-full bg-slate-900 flex items-center justify-center text-white text-2xl font-black shrink-0">
                {(user?.name || user?.email || "U")[0].toUpperCase()}
              </div>
              <div>
                <h1 className="text-2xl font-black text-slate-900">
                  {user?.name || "JerseyTrove Member"}
                </h1>
                <div className="flex items-center gap-2 mt-1 text-sm text-slate-500">
                  <Mail size={14} />
                  <span>{user?.email || "customer@example.com"}</span>
                </div>
                {user?.isAdmin && (
                  <span className="inline-flex items-center gap-1 mt-2 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 border border-amber-500/20">
                    <Shield size={11} /> Admin Verified
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-none border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 transition"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Quick Dashboard Links Grid */}
        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <Link
            to="/orders"
            className="group flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm hover:border-slate-400 transition"
          >
            <div className="flex items-center gap-4">
              <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-900">
                <Package size={20} />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">My Orders</p>
                <p className="text-xs text-slate-500">Track & view order status</p>
              </div>
            </div>
            <ChevronRight size={18} className="text-slate-400 group-hover:translate-x-1 transition" />
          </Link>

          <Link
            to="/favourite"
            className="group flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm hover:border-slate-400 transition"
          >
            <div className="flex items-center gap-4">
              <div className="h-10 w-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-500">
                <Heart size={20} />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">My Favourites</p>
                <p className="text-xs text-slate-500">{wishlistItems.length} saved kits</p>
              </div>
            </div>
            <ChevronRight size={18} className="text-slate-400 group-hover:translate-x-1 transition" />
          </Link>
        </div>

        {/* Settings Card */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400 border-b border-slate-100 pb-3">
            Account Settings
          </h2>

          <Link
            to="/forgot-password"
            className="flex items-center justify-between py-2 text-sm text-slate-700 hover:text-black transition"
          >
            <div className="flex items-center gap-3">
              <KeyRound size={18} className="text-slate-400" />
              <span>Change Password</span>
            </div>
            <ChevronRight size={16} className="text-slate-400" />
          </Link>

          {user?.isAdmin && (
            <Link
              to="/admin"
              className="flex items-center justify-between py-2 text-sm text-amber-700 font-semibold hover:text-amber-800 transition border-t border-slate-100 pt-3"
            >
              <div className="flex items-center gap-3">
                <Shield size={18} className="text-amber-500" />
                <span>Open Store Admin Dashboard</span>
              </div>
              <ChevronRight size={16} className="text-amber-500" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export default Profile;
