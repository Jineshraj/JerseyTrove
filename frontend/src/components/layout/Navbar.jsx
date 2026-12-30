import { useState, useEffect, useRef } from "react";
import { Search, ShoppingCart, Menu, X, UserRoundX } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/auth";
import NavUserDropdown from "./NavUserDropdown";
import { useCart } from "../../context/CartContext";
import API_BASE_URL from "../../utils/api";

import { useCatalogOnly } from "../../context/store";

const Navbar = () => {
  const catalogOnly = useCatalogOnly();
  const [isOpen, setIsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  const { user } = useAuth();
  const { cartItems } = useCart();
  const navigate = useNavigate();

  const originalOverflow = useRef("");
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);

  const navLinks = [
    { name: "Latest", path: "/latest" },
    { name: "All", path: "/all" },
    { name: "Retro", path: "/retro" },
    { name: "Clubs", path: "/clubs" },
    { name: "National Team", path: "/national" },
  ];

  // Real-time search effect
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const q = searchQuery.trim();
        const res = await fetch(`${API_BASE_URL}/api/products?search=${encodeURIComponent(q)}&limit=5`);
        if (res.ok) {
          const payload = await res.json();
          const items = payload.data || payload.products || [];
          setSearchResults(Array.isArray(items) ? items : []);
        }
      } catch (err) {
        console.error("Navbar search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Handle Search Submission
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const query = searchQuery.trim();
    setIsSearchOpen(false);
    setSearchQuery("");
    navigate(`/all?search=${encodeURIComponent(query)}`);
  };

  // Keyboard navigation & Esc key handler
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 768 && isOpen) setIsOpen(false);
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        setIsSearchOpen(false);
      }
    };

    if (isOpen || isSearchOpen) {
      originalOverflow.current = window.getComputedStyle(
        document.body,
      ).overflow;
      document.body.style.overflow = "hidden";
      if (isSearchOpen && searchInputRef.current) {
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
    } else {
      document.body.style.overflow = originalOverflow.current || "unset";
    }

    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = originalOverflow.current || "unset";
    };
  }, [isOpen, isSearchOpen]);

  return (
    <>
      <nav className="fixed w-full top-0 z-40 bg-white/90 backdrop-blur-md border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* Logo */}
            <div className="flex-shrink-0">
              <Link
                to="/"
                className="text-2xl font-black tracking-tighter text-gray-900"
              >
                JERSEY<span className="text-gray-400">TROVE</span>
              </Link>
            </div>

            {/* Desktop Navigation */}
            <div className="hidden md:flex gap-8">
              {navLinks.map((link) => (
                <NavLink
                  key={link.name}
                  to={link.path}
                  className={({ isActive }) =>
                    `text-sm uppercase tracking-wider transition-colors ${
                      isActive
                        ? "font-black text-gray-900"
                        : "font-semibold text-gray-500 hover:text-gray-900"
                    }`
                  }
                >
                  {link.name}
                </NavLink>
              ))}
            </div>

            {/* Action Icons */}
            <div className="flex items-center gap-5 text-gray-700">
              <button
                onClick={() => setIsSearchOpen(true)}
                aria-label="Search"
                className="hover:text-black transition p-1"
              >
                <Search size={20} />
              </button>

              {catalogOnly === false && (
                <>
                  <div className="nav-actions">
                    {user ? (
                      <NavUserDropdown />
                    ) : (
                      <Link to="/login" className="hover:text-black transition">
                        <UserRoundX size={20} />
                      </Link>
                    )}
                  </div>

                  <button
                    className="relative hover:text-black transition flex items-center p-1"
                    onClick={() => navigate("/cart")}
                    aria-label="Cart"
                  >
                    <ShoppingCart size={20} />
                    {cartItems.length > 0 && (
                      <span className="absolute -top-1 -right-1 bg-gray-900 text-white text-[10px] font-bold h-4 w-4 rounded-full flex items-center justify-center">
                        {cartItems.length}
                      </span>
                    )}
                  </button>
                </>
              )}

              {/* Mobile Menu Button */}
              <button
                className="md:hidden hover:text-black transition"
                onClick={() => setIsOpen(!isOpen)}
                aria-label="Toggle Menu"
              >
                {isOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {isOpen && (
          <div
            ref={menuRef}
            tabIndex={-1}
            className="md:hidden bg-white border-b border-gray-100 px-4 pt-2 pb-4 space-y-1 shadow-xl outline-none overscroll-contain h-[calc(100vh-64px)] overflow-y-auto"
          >
            {navLinks.map((link) => (
              <NavLink
                key={link.name}
                to={link.path}
                onClick={() => setIsOpen(false)}
                className={({ isActive }) =>
                  `block px-3 py-3 text-base uppercase tracking-wider rounded-lg ${
                    isActive
                      ? "font-black text-white bg-gray-900"
                      : "font-bold text-gray-900 hover:bg-gray-50"
                  }`
                }
              >
                {link.name}
              </NavLink>
            ))}
          </div>
        )}
      </nav>

      {/* SEARCH MODAL OVERLAY */}
      {isSearchOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start justify-center pt-20 px-4">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200/80 transition-all">
            {/* Search Input Bar */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center px-5 py-3.5 border-b border-slate-100 gap-3"
            >
              <Search size={18} className="text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search jerseys by team, player, or category..."
                className="w-full bg-transparent text-sm sm:text-base font-medium text-slate-900 placeholder:text-slate-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-slate-400 hover:text-slate-600 text-xs uppercase font-semibold px-2 py-1"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                className="h-7 w-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:bg-slate-200 transition shrink-0"
              >
                <X size={16} />
              </button>
            </form>

            {/* Real-time Search Results */}
            <div className="max-h-[60vh] overflow-y-auto p-4">
              {isSearching ? (
                <div className="py-8 text-center text-slate-400 text-sm">
                  Searching jerseys...
                </div>
              ) : searchQuery.trim() && searchResults.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-sm">
                  No jerseys found matching &quot;{searchQuery}&quot;. Press Enter to view all.
                </div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 px-3 pb-1">
                    Matching Jerseys
                  </p>
                  {searchResults.map((product) => {
                    const img =
                      product.images?.[0] ||
                      product.imageUrl ||
                      product.image;
                    return (
                      <button
                        type="button"
                        key={product._id || product.id}
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                          navigate(`/product/${product._id || product.id}`);
                        }}
                        className="w-full text-left flex items-center gap-4 p-3 rounded-2xl hover:bg-slate-50 cursor-pointer transition border border-transparent hover:border-slate-100 focus:outline-none focus:bg-slate-50"
                      >
                        <div className="h-14 w-12 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                          <img
                            src={img}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {product.name}
                          </p>
                          <p className="text-xs text-slate-500 capitalize">
                            {product.team || product.quality || "Jersey"}
                          </p>
                        </div>
                        <p className="text-sm font-bold text-slate-900 shrink-0">
                          ₹{product.price}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
                  Type to search jerseys across all collections
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Navbar;
