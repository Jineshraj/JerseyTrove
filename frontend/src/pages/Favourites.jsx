import { Link } from "react-router-dom";
import { Heart, ArrowRight } from "lucide-react";
import { useWishlist } from "../context/wishlist";
import ProductCard from "../features/product/ProductCard";

const Favourites = () => {
  const { wishlistItems } = useWishlist();

  return (
    <div className="bg-white min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1400px]">
        {/* Header */}
        <div className="border-b border-slate-200 pb-6 mb-8">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight sm:text-4xl">
            My Favourites
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kits and retro reissues saved in your wishlist.
          </p>
        </div>

        {wishlistItems.length === 0 ? (
          <div className="rounded-3xl border border-slate-200/80 bg-slate-50 p-12 text-center shadow-sm max-w-lg mx-auto my-12">
            <div className="mx-auto h-16 w-16 rounded-full bg-rose-50 flex items-center justify-center text-rose-500 mb-4">
              <Heart size={28} />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Your wishlist is empty</h3>
            <p className="mt-2 text-sm text-slate-500">
              Click the heart icon on any jersey to save your favourite kits for later.
            </p>
            <div className="mt-6">
              <Link
                to="/all"
                className="inline-flex items-center gap-2 rounded-none bg-black px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-slate-800"
              >
                <span>Browse All Kits</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:gap-x-8">
            {wishlistItems.map((jersey) => (
              <ProductCard
                key={jersey._id || jersey.id}
                product={{
                  id: jersey._id || jersey.id,
                  name: jersey.name,
                  price: jersey.price,
                  stock: jersey.stock,
                  image: jersey.images?.[0] || jersey.imageUrl || jersey.image,
                  hoverImage: jersey.hoverImage,
                  collarType: jersey.collarType,
                  quality: jersey.quality,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Favourites;
