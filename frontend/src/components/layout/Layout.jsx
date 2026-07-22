import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";
import Footer from "./Footer";

const Layout = () => {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* The Navbar floats at the very top */}
      <Navbar />

      {/* Main page content area */}
      <main className="flex-1 pt-16">
        <Outlet />
      </main>

      {/* Global Black Footer rendered on all pages */}
      <Footer />
    </div>
  );
};

export default Layout;
