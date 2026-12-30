import { useCatalogOnly } from "../../context/store";
import React from "react";
import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { formatPrice } from "../../utils/formatPrice.js";
import { useWishlist } from "../../context/wishlist";
import ProductImage from "../../components/common/ProductImage";

const ProductCard = ({
  product,
  theme = "light",
  imageHeightClassName = "h-[220px] sm:h-[350px] lg:h-[450px]",
}) => {
  const isDark = theme === "dark";
  const catalogOnly = useCatalogOnly();
  const { toggleWishlist, isWishlisted } = useWishlist();
  const wishlisted = isWishlisted(product.id);

  const handleWishlistClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  return (
    <div className="relative group block overflow-hidden rounded-2xl">
      <Link to={`/product/${product.id}`} className="block">
        {/* Image Container */}
        <div className={`relative ${imageHeightClassName}`}>
          {/* Main Image */}
          <ProductImage
            src={product.image}
            alt={product.name}
            className="absolute inset-0 h-full w-full object-cover opacity-100 transition-opacity duration-300 group-hover:opacity-0"
            loading="lazy"
            decoding="async"
          />

          {/* Hover Image */}
          <ProductImage
            src={product.hoverImage || product.image}
            alt={`${product.name} alternate view`}
            className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            loading="lazy"
            decoding="async"
          />

          {product.stock === 0 && (
            <span className="absolute left-3 top-3 z-10 rounded-full bg-slate-900/90 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              Out of stock
            </span>
          )}
        </div>

        {/* Product Info Container */}
        <div className={`relative pt-3 ${isDark ? "bg-transparent" : "bg-white"}`}>
          <h3
            className={`text-base font-bold group-hover:underline group-hover:underline-offset-4 ${
              isDark ? "text-white" : "text-gray-700"
            }`}
          >
            {product.name}
          </h3>
          <div className="flex items-center justify-between">
            {product.collarType && (
              <p
                className={`mt-1 text-xs font-medium tracking-wide ${
                  isDark ? "text-white/70" : "text-gray-500"
                }`}
              >
                {product.collarType}
              </p>
            )}
            {product.quality && (
              <p
                className={`mt-1 text-xs font-medium tracking-wide ${
                  isDark ? "text-white/70" : "text-gray-500"
                }`}
              >
                {product.quality}
              </p>
            )}
          </div>

          <p
            className={`mt-1.5 font-bold tracking-wide ${
              isDark ? "text-white" : "text-gray-900"
            }`}
          >
            {typeof product.price === "number" && Number.isFinite(product.price)
              ? formatPrice(product.price)
              : "Price unavailable"}
          </p>
        </div>
      </Link>

      {catalogOnly === false && (
        <button
          onClick={handleWishlistClick}
          aria-label={
            wishlisted
              ? `Remove ${product.name} from favourites`
              : `Add ${product.name} to favourites`
          }
          className={`absolute top-3 right-3 z-10 p-2 rounded-full backdrop-blur-md transition-all duration-300 ${
            wishlisted
              ? "bg-rose-500 text-white shadow-md scale-110"
              : isDark
              ? "bg-black/50 text-white/80 hover:bg-black/80 hover:text-white"
              : "bg-white/80 text-slate-700 hover:bg-white hover:text-rose-500 shadow-sm"
          }`}
        >
          <Heart size={16} className={wishlisted ? "fill-current" : ""} />
        </button>
      )}
    </div>
  );
};

export default ProductCard;
