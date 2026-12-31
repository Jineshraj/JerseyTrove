import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import ProductCard from "../features/product/ProductCard";
import ProductImage from "../components/common/ProductImage";
import placeholder from "../assets/placeholder.svg";
import { formatPrice } from "../utils/formatPrice";
import collarJersey from "../assets/collarJersey.jpeg";
import fullSleeve from "../assets/fullSleeve.jpeg";
import oversizeJersey from "../assets/oversizeJersey.jpeg";
import normalJersey from "../assets/normalJersey.jpeg";
import API_BASE_URL from "../utils/api";

// Keep video delivery on Cloudinary so the static Pages bundle stays small.
const bannerBase = "https://res.cloudinary.com/dt853ebq9/video/upload/";
const bannerId = "v1798689722/olxyn5psqoo4jiuramm9";
const bannerVideo = bannerBase + "w_1100,c_limit,q_auto:eco,ac_none,vc_h264/" + bannerId + ".mp4";
const bannerPoster = bannerBase + "so_1,w_1000,c_limit,q_auto/" + bannerId + ".jpg";

const HomeLoadError = ({ onRetry, dark = false }) => (
  <div
    className={`flex flex-col items-center justify-center gap-3 py-10 text-sm ${
      dark ? "text-white/70" : "text-slate-500"
    }`}
  >
    <p>We couldn&apos;t load the latest drops. Please try again.</p>
    <button
      type="button"
      onClick={onRetry}
      className={`inline-flex items-center gap-2 rounded-none border px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] transition ${
        dark
          ? "border-white/30 bg-white/5 text-white hover:border-white/60"
          : "border-slate-300 bg-white text-slate-700 hover:border-black hover:text-black"
      }`}
    >
      <RefreshCw size={14} /> Retry
    </button>
  </div>
);

const Home = () => {
  const [retroJerseys, setRetroJerseys] = useState([]);
  const [latestJerseys, setLatestJerseys] = useState([]);
  const [heroJerseys, setHeroJerseys] = useState([]);
  const [activeHeroIdx, setActiveHeroIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const fetchHomeProducts = async () => {
      try {
        setIsLoading(true);
        setLoadError("");
        const response = await fetch(`${API_BASE_URL}/api/products`);
        if (!response.ok) {
          throw new Error("Failed to fetch products");
        }

        const payload = await response.json();
        const items = payload.data || payload.products || payload;
        const products = Array.isArray(items) ? items : [];

        if (products.length > 0) {
          const sortedNewest = [...products].sort(
            (a, b) =>
              new Date(b.createdAt || b.lastVerifiedDate || 0) -
              new Date(a.createdAt || a.lastVerifiedDate || 0),
          );
          setHeroJerseys(sortedNewest.slice(0, 5));
          setLatestJerseys(sortedNewest.slice(0, 10));
        } else {
          setHeroJerseys([]);
          setLatestJerseys([]);
        }

        const retroItems = products.filter((product) =>
          Array.isArray(product.categories)
            ? product.categories.some(
                (category) =>
                  String(category).trim().toLowerCase() === "retro",
              )
            : false,
        );

        setRetroJerseys(retroItems.slice(0, 10));
      } catch (error) {
        console.error("Error fetching products:", error);
        setLoadError(
          error.name === "TimeoutError"
            ? "Request timed out. Please check your connection and try again."
            : "Unable to load products right now.",
        );
        setHeroJerseys([]);
        setRetroJerseys([]);
        setLatestJerseys([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchHomeProducts();
  }, [reloadKey]);

  // Auto-advance hero carousel every 4 seconds
  useEffect(() => {
    if (heroJerseys.length <= 1) return;
    const interval = setInterval(() => {
      setActiveHeroIdx((prev) => (prev + 1) % heroJerseys.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [heroJerseys.length]);

  const currentHeroItem = heroJerseys[activeHeroIdx];

  return (
    <div className="w-full bg-white">
      {/* HERO */}
      <section className="relative overflow-hidden bg-black text-white">
        <div className="absolute inset-0">
          <video
            className="h-full w-full object-cover opacity-40"
            poster={bannerPoster}
            autoPlay
            muted
            playsInline
            loop
          >
            <source src={bannerVideo} type="video/mp4" />
          </video>
          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/50 to-black/80" />
        </div>

        <div className="relative mx-auto flex max-w-[1200px] flex-col gap-12 px-4 pb-20 pt-24 sm:px-6 lg:flex-row lg:items-end lg:px-8">
          <div className="max-w-xl">
            <p className="text-xs uppercase tracking-[0.3em] text-white/70">
              JerseyTrove Studio
            </p>
            <h1 className="mt-4 text-4xl font-black leading-[0.9] sm:text-6xl lg:text-7xl">
              THE ART <br /> OF THE KIT.
            </h1>
            <p className="mt-6 text-base text-white/70">
              Crafted kits, curated drops, and heritage pieces that feel as good
              as they look.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/all"
                className="rounded-none border border-white px-8 py-3.5 text-xs font-bold uppercase tracking-[0.2em] bg-black text-white hover:bg-white hover:text-black transition"
              >
                Shop All
              </Link>
              <Link
                to="/retro"
                className="rounded-none bg-white px-8 py-3.5 text-xs font-bold uppercase tracking-[0.2em] text-black hover:bg-white/90 transition"
              >
                Retro
              </Link>
            </div>
          </div>

          {/* DYNAMIC HERO ROTATING SPOTLIGHT */}
          <div className="relative w-full max-w-sm self-end rounded-3xl border border-white/15 bg-white/5 p-4 backdrop-blur transition-all duration-500">
            {currentHeroItem ? (
              <div>
                <Link to={`/product/${currentHeroItem._id || currentHeroItem.id}`}>
                  <div className="relative h-80 w-full overflow-hidden rounded-2xl">
                    <ProductImage
                      src={
                        currentHeroItem.images?.[0] ||
                        currentHeroItem.imageUrl ||
                        currentHeroItem.image
                      }
                      alt={currentHeroItem.name}
                      className="h-full w-full object-cover transition-all duration-700 hover:scale-105"
                      loading="lazy"
                    />
                    {/* Subtle Top Counter */}
                    <div className="absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-mono tracking-widest text-white/80 backdrop-blur">
                      {String(activeHeroIdx + 1).padStart(2, "0")} / {String(heroJerseys.length).padStart(2, "0")}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs uppercase tracking-[0.2em] text-white font-semibold">
                    <span className="truncate max-w-[200px]">
                      {currentHeroItem.name}
                    </span>
                    <span>
                      {typeof currentHeroItem.price === "number"
                        ? formatPrice(currentHeroItem.price)
                        : "Price unavailable"}
                    </span>
                  </div>
                </Link>

                {/* Sleek Studio Progress Lines */}
                {heroJerseys.length > 1 && (
                  <div className="mt-3 flex items-center justify-between gap-1.5 pt-2">
                    {heroJerseys.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setActiveHeroIdx(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className="flex-1 h-1 rounded-full overflow-hidden bg-white/20 transition-all"
                      >
                        <div
                          className={`h-full bg-white transition-all duration-500 ${
                            idx === activeHeroIdx ? "w-full" : "w-0"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <img
                  src={placeholder}
                  alt="JerseyTrove fallback artwork"
                  className="h-80 w-full rounded-2xl object-cover"
                  loading="lazy"
                />
                <div className="mt-4 flex items-center justify-between text-xs uppercase tracking-[0.2em] text-white/70">
                  <span>Featured</span>
                  <span>Price unavailable</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FIT & DETAILS GRID */}
      <section className="bg-slate-100 py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <p className="text-3xl font-semibold text-slate-900 sm:text-4xl">
            Shop By Category
          </p>

          <div className="mt-6 grid gap-6 lg:h-[600px] lg:grid-cols-[1.05fr_0.95fr]">
            {/* LEFT COLUMN: OVERSIZED */}
            <Link
              to="/all?fitType=Oversize"
              className="group relative aspect-[4/5] cursor-pointer overflow-hidden rounded-3xl bg-slate-100 shadow-sm lg:aspect-auto lg:h-full lg:min-h-0 block"
            >
              <img
                src={oversizeJersey}
                alt="Oversized fit"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] group-hover:scale-105"
                loading="lazy"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
              <div className="absolute bottom-5 left-5 rounded-none bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-900 shadow-sm transition-transform duration-500 group-hover:-translate-y-1">
                Oversized
              </div>
            </Link>

            {/* RIGHT COLUMN */}
            <div className="flex flex-col gap-6 lg:h-full lg:min-h-0">
              {/* TOP RIGHT: COLLAR */}
              <Link
                to="/all?collarType=Collar"
                className="group relative aspect-[4/3] flex-1 cursor-pointer overflow-hidden rounded-3xl bg-slate-100 shadow-sm lg:aspect-auto lg:min-h-0 block"
              >
                <img
                  src={collarJersey}
                  alt="Collar detail"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] group-hover:scale-105"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                <div className="absolute bottom-5 left-5 rounded-none bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-900 shadow-sm transition-transform duration-500 group-hover:-translate-y-1">
                  Collar
                </div>
              </Link>

              {/* BOTTOM RIGHT SPLIT */}
              <div className="grid flex-1 gap-6 sm:grid-cols-2 lg:min-h-0">
                {/* NORMAL */}
                <Link
                  to="/all?fitType=Normal"
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-3xl bg-slate-100 shadow-sm lg:aspect-auto lg:h-full lg:min-h-0 block"
                >
                  <img
                    src={normalJersey}
                    alt="Normal fit"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                  <div className="absolute bottom-5 left-5 rounded-none bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-900 shadow-sm transition-transform duration-500 group-hover:-translate-y-1">
                    Normal
                  </div>
                </Link>

                {/* FULL SLEEVE */}
                <Link
                  to="/all?fitType=Full+Sleeve"
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-3xl bg-slate-100 shadow-sm lg:aspect-auto lg:h-full lg:min-h-0 block"
                >
                  <img
                    src={fullSleeve}
                    alt="Full sleeve"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                  <div className="absolute bottom-5 left-5 rounded-none bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-900 shadow-sm transition-transform duration-500 group-hover:-translate-y-1">
                    Full Sleeve
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STATEMENT + LATEST DROPS (ONE-LINE SCROLL) */}
      <section className="bg-white py-16 border-t border-slate-100">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="text-base uppercase tracking-[0.25em] text-slate-400 font-semibold">
                A Symphony of Heritage
              </p>
              <h1 className="mt-4 text-4xl font-bold text-slate-900 sm:text-6xl leading-tight">
                Heritage and performance,
                <br /> tailored for matchdays and the street.
              </h1>
            </div>
            <div className="flex flex-col justify-center space-y-4 text-base text-slate-600">
              <p>
                We collect limited drops, retro reissues, and everyday icons so
                your wardrobe feels like a highlight reel.
              </p>
              <p>
                Built for comfort, finished with detail, and verified regularly so
                you can shop with confidence.
              </p>
              <Link
                to="/latest"
                className="inline-flex items-center gap-2 text-lg underline underline-offset-2 font-semibold uppercase tracking-[0.2em] text-slate-900"
              >
                See latest drops <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          {/* LATEST DROPS ONE-LINE SCROLL */}
          <div className="no-scrollbar mt-12 -mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            {isLoading ? (
              <div className="flex h-44 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-slate-900"></div>
              </div>
            ) : loadError ? (
              <HomeLoadError onRetry={() => setReloadKey((key) => key + 1)} />
            ) : latestJerseys.length === 0 ? (
              <div className="py-8 text-sm text-slate-500">
                No jerseys available right now.
              </div>
            ) : (
              <div className="flex gap-5">
                {latestJerseys.map((jersey) => (
                  <div
                    key={jersey._id || jersey.id}
                    className="w-[76vw] min-w-[260px] max-w-[320px] shrink-0 sm:w-[320px]"
                  >
                    <ProductCard
                      theme="light"
                      imageHeightClassName="h-[300px] sm:h-[350px] lg:h-[450px]"
                      product={{
                        id: jersey._id || jersey.id,
                        name: jersey.name,
                        price: jersey.price,
                        stock: jersey.stock,
                        image:
                          jersey.images?.[0] ||
                          jersey.imageUrl ||
                          jersey.image,
                        hoverImage: jersey.images?.[1] || jersey.hoverImage,
                        collarType: jersey.collarType,
                        quality: jersey.quality,
                      }}
                    />
                  </div>
                ))}
                <Link
                  to="/latest"
                  className="flex w-[76vw] min-w-[260px] max-w-[320px] shrink-0 items-center justify-center rounded-2xl border border-slate-100 bg-white p-6 text-center shadow-sm transition hover:border-slate-300 hover:shadow-md sm:w-[320px]"
                >
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                      Fresh Inventory
                    </p>
                    <p className="text-lg font-bold text-slate-900">
                      Explore All Latest
                    </p>
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                      View Collection <ArrowRight size={14} />
                    </span>
                  </div>
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* RETRO SECTION */}
      <section className="bg-black py-16 text-white">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between border-b border-white/15 pb-4">
            <h2 className="text-2xl font-black uppercase tracking-[0.2em]">
              The Retro
            </h2>
            <Link
              to="/retro"
              className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60 transition hover:text-white"
            >
              Explore Retro
            </Link>
          </div>

          <div className="no-scrollbar mt-10 -mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            {isLoading ? (
              <div className="flex h-44 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-white/30 border-t-white"></div>
              </div>
            ) : loadError ? (
              <HomeLoadError
                dark
                onRetry={() => setReloadKey((key) => key + 1)}
              />
            ) : retroJerseys.length === 0 ? (
              <div className="py-8 text-sm text-white/70">
                No retro jerseys available right now.
              </div>
            ) : (
              <div className="flex gap-5">
                {retroJerseys.map((jersey) => (
                  <div
                    key={jersey._id || jersey.id}
                    className="w-[76vw] min-w-[260px] max-w-[320px] shrink-0 sm:w-[320px]"
                  >
                    <ProductCard
                      theme="dark"
                      imageHeightClassName="h-[300px] sm:h-[350px] lg:h-[450px]"
                      product={{
                        id: jersey._id || jersey.id,
                        name: jersey.name,
                        price: jersey.price,
                        stock: jersey.stock,
                        image:
                          jersey.images?.[0] ||
                          jersey.imageUrl ||
                          jersey.image,
                        hoverImage: jersey.images?.[1] || jersey.hoverImage,
                        collarType: jersey.collarType,
                        quality: jersey.quality,
                      }}
                    />
                  </div>
                ))}
                <Link
                  to="/retro"
                  className="flex w-[76vw] min-w-[260px] max-w-[320px] shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/5 p-6 text-center transition hover:border-white/50 hover:bg-white/10 sm:w-[320px]"
                >
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60">
                      Explore More
                    </p>
                    <p className="text-lg font-bold text-white">
                      See All Retro
                    </p>
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-white/90">
                      Open Retro Vault <ArrowRight size={14} />
                    </span>
                  </div>
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CLUB COLLECTIONS */}
      <section className="bg-white py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between border-b border-slate-200 pb-4">
            <h2 className="text-2xl font-semibold uppercase tracking-[0.2em] text-slate-900">
              Club Collections
            </h2>
            <Link
              to="/clubs"
              className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500 transition hover:text-slate-900"
            >
              View Clubs
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              "FC Barcelona",
              "AC Milan",
              "Real Madrid",
              "Manchester United",
              "Arsenal",
              "Liverpool",
            ].map((club) => (
              <Link
                key={club}
                to={`/clubs?team=${encodeURIComponent(club)}`}
                className="rounded-none border border-slate-300 bg-white px-4 py-3.5 text-center text-[11px] font-bold uppercase tracking-[0.15em] text-slate-900 transition hover:border-black hover:bg-black hover:text-white"
              >
                {club}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
