import { ArrowLeftCircle, LucideShoppingCart, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { toast } from "sonner";
import ProductImage from "../components/common/ProductImage";
import { formatPrice } from "../utils/formatPrice";
import API_BASE_URL from "../utils/api";

import { useCatalogOnly } from "../context/store";

const ProductDetails = () => {
  const catalogOnly = useCatalogOnly();
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [selectedImage, setSelectedImage] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const navigate = useNavigate();

  useEffect(() => {
    const fetchProduct = async () => {
      try {
        setLoading(true);
        setError("");
        const response = await fetch(
          `${API_BASE_URL}/api/products/${id}`,
        );
        if (response.status === 404) {
          throw new Error("NOT_FOUND");
        }
        if (!response.ok) {
          throw new Error("Failed to fetch product");
        }
        const payload = await response.json();
        const data = payload.data || payload.product || payload;
        setProduct(data);
        const firstImage =
          data?.images?.[0] || data?.imageUrl || data?.image || "";
        setSelectedImage(firstImage);
        setSelectedSize(data?.sizes?.[0] || "");
      } catch (err) {
        console.error(err);
        setProduct(null);
        setError(
          err.message === "NOT_FOUND"
            ? "This jersey could not be found. It may have been removed."
            : err.name === "TimeoutError"
              ? "The request timed out. Please check your connection and try again."
              : "Could not load this jersey. Please try again.",
        );
      } finally {
        setLoading(false);
      }
    };

    fetchProduct();
  }, [id, reloadKey]);

  const { addToCart } = useCart();
  const outOfStock = typeof product?.stock === "number" && product.stock === 0;

  const handleCart = (product) => {
    if (outOfStock) {
      toast.error("This jersey is out of stock.");
      return;
    }
    const sizeToUse = selectedSize || product.sizes?.[0] || "";
    addToCart({ ...product, size: sizeToUse });
    toast.success(`Item Added to Cart ${sizeToUse ? `(Size: ${sizeToUse})` : ""}`);
  };

  const handleBuyNow = (product) => {
    if (outOfStock) {
      toast.error("This jersey is out of stock.");
      return;
    }
    const sizeToUse = selectedSize || product.sizes?.[0] || "";
    addToCart({ ...product, size: sizeToUse });
    navigate("/checkout");
  };

  return (
    <div className="bg-white">
      <div className="relative mx-auto max-w-[1200px] px-4 pb-16 pt-8 sm:px-6 lg:px-8">
        <button
          className="flex gap-2 items-center absolute cursor-pointer bg-amber-50/50 rounded-2xl text-gray-500 font-bold text-sm uppercase hover:underline hover:underline-offset-4 hover:text-black transition"
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
            } else {
              navigate("/");
            }
          }}
        >
          <ArrowLeftCircle size={16} />
          <span>Back</span>
        </button>

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-300 border-t-black"></div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-slate-500">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              className="inline-flex items-center gap-2 rounded-none border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold uppercase tracking-[0.2em] text-slate-700 transition hover:border-black hover:text-black"
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        ) : (
          product && (
            <div className="mt-8 grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
              <div className="space-y-4">
                <div className="aspect-[4/5] w-full overflow-hidden rounded-3xl bg-slate-100">
                  <ProductImage
                    src={selectedImage}
                    alt={product.name}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                </div>

                {product.images?.length > 1 && (
                  <div className="grid grid-cols-5 gap-3">
                    {product.images.map((img) => (
                      <button
                        key={img}
                        type="button"
                        onClick={() => setSelectedImage(img)}
                        className={`aspect-square overflow-hidden rounded-2xl border ${
                          selectedImage === img
                            ? "border-slate-900"
                            : "border-slate-200"
                        }`}
                      >
                        <ProductImage
                          src={img}
                          alt={`${product.name} thumbnail`}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <h1 className="text-3xl font-semibold text-slate-900">
                    {product.name}
                  </h1>
                  <p className="text-base text-slate-500">{product.team}</p>
                </div>

                <div className="text-2xl font-bold text-slate-900">
                  {typeof product.price === "number" &&
                  Number.isFinite(product.price)
                    ? formatPrice(product.price)
                    : "Price unavailable"}
                </div>

                {typeof product.stock === "number" && (
                  <p
                    className={`text-sm font-semibold ${
                      product.stock === 0 ? "text-rose-600" : "text-slate-500"
                    }`}
                  >
                    {product.stock === 0
                      ? "Out of stock"
                      : `${product.stock} left in stock`}
                  </p>
                )}

                <div className="grid gap-3 text-sm text-slate-600">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Quality</span>
                    <span>{product.quality}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Fit</span>
                    <span>{product.fitType}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Collar</span>
                    <span>{product.collarType}</span>
                  </div>
                </div>

                {product.sizes?.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                        Select Size
                      </p>
                      {selectedSize && (
                        <span className="text-xs font-medium text-emerald-600">
                          Selected: {selectedSize}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {product.sizes.map((size) => {
                        const isSelected = selectedSize === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setSelectedSize(size)}
                            className={`border px-5 py-2 text-sm font-semibold transition cursor-pointer ${
                              isSelected
                                ? "border-black bg-black text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:border-black"
                            }`}
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(() => {
                  if (catalogOnly !== false) {
                    return catalogOnly ? (
                      <p className="border-t border-slate-200 pt-4 text-sm text-slate-600">
                        Online ordering is temporarily paused. Please check back soon.
                      </p>
                    ) : null;
                  }
                  const lastVerified = product.lastVerifiedDate ? new Date(product.lastVerifiedDate) : new Date(product.createdAt || Date.now());
                  const daysAgo = Math.max(0, Math.floor((Date.now() - lastVerified.getTime()) / (1000 * 60 * 60 * 24)));
                  const isUnverified = daysAgo > 30;
                  const storeWhatsApp = import.meta.env.VITE_STORE_WHATSAPP || "";
                  const hasStoreWhatsApp = Boolean(storeWhatsApp.trim());

                  return (
                    <>
                      {isUnverified && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 shadow-sm">
                          <p className="text-xs font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
                            ⚠️ Unverified Stock
                          </p>
                          <p className="mt-1 text-xs text-amber-800">
                            Last checked by admin {daysAgo} days ago. Please enquire via WhatsApp to confirm stock before ordering.
                          </p>
                        </div>
                      )}

                      <div className="flex flex-col flex-wrap gap-3">
                        {isUnverified ? (
                          hasStoreWhatsApp ? (
                            <a
                              href={`https://wa.me/${storeWhatsApp}?text=${encodeURIComponent(`Hi, I would like to enquire if the ${product.name} (Price: ₹${product.price}${selectedSize ? `, Size: ${selectedSize}` : ""}) is still available?`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full rounded-2xl bg-emerald-600 px-5 py-3.5 text-center text-sm font-semibold text-white shadow-lg shadow-emerald-200 transition hover:bg-emerald-700 flex items-center justify-center gap-2"
                            >
                              💬 Enquire Availability on WhatsApp
                            </a>
                          ) : (
                            <div className="w-full rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-center text-sm font-semibold text-amber-800">
                              Stock needs re-verification. Please contact the store
                              before ordering.
                            </div>
                          )
                        ) : outOfStock ? (
                          <div className="w-full rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-center text-sm font-semibold text-rose-700">
                            This jersey is currently out of stock.
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn-primary btn-primary-md w-full flex justify-center items-center gap-2.5"
                              onClick={() => handleCart(product)}
                            >
                              <LucideShoppingCart size={20} /> <span>Add to Cart</span>
                            </button>

                            <div className="flex gap-2">
                              <button
                                type="button"
                                className="btn-secondary btn-primary-md w-full"
                                onClick={() => handleBuyNow(product)}
                              >
                                <span>Buy Now</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
                {product.description && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-light text-slate-600">
                    {product.description}
                  </div>
                )}
                {product.categories?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {product.categories.map((cat) => (
                      <span
                        key={cat}
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
};

export default ProductDetails;
