import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";
import Footer from "./Footer";

import { useCatalogOnly } from "../../context/store";

const Layout = () => {
  const catalogOnly = useCatalogOnly();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* The Navbar floats at the very top */}
      <Navbar />

      {/* Main page content area */}
      <main className="flex-1 pt-16">
        {catalogOnly && (
          <p className="bg-slate-950 px-4 py-2 text-center text-xs font-medium text-white">
            Browse the collection · Online ordering is temporarily paused
          </p>
        )}
        <Outlet />
      </main>

      {/* Global Black Footer rendered on all pages */}
      <Footer />
    </div>
  );
};

export default Layout;
