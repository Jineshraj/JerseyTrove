import { Link } from "react-router-dom";

const NotFound = () => (
  <div className="flex min-h-[70vh] flex-col items-center justify-center bg-white px-4 py-16 text-center">
    <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
      404
    </p>
    <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">
      Page not found
    </h1>
    <p className="mt-3 max-w-md text-sm text-slate-500">
      The page you are looking for does not exist or has moved. Head back to the
      store and keep browsing the latest kits.
    </p>
    <Link
      to="/"
      className="mt-8 inline-flex items-center justify-center rounded-none bg-black px-8 py-3.5 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:bg-slate-800"
    >
      Back to home
    </Link>
  </div>
);

export default NotFound;
