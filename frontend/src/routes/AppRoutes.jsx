// src/routes/AppRoutes.jsx
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import Layout from "../components/layout/Layout";
import Home from "../pages/Home";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import ForgotPassword from "../pages/ForgotPassword";
import ProtectedRoutes from "./ProtectedRoutes";
import AdminRoute from "./AdminRoute";
import All from "../pages/All";
import Admin from "../pages/Admin";
import Latest from "../pages/Latest";
import Retro from "../pages/Retro";
import NationalTeams from "../pages/NationalTeams";
import Clubs from "../pages/Clubs";
import ProductDetails from "../pages/ProductDetails";
import Cart from "../pages/Cart";
import Checkout from "../pages/Checkout";
import Orders from "../pages/Orders";
import Favourites from "../pages/Favourites";
import Profile from "../pages/Profile";
import NotFound from "../pages/NotFound";

import { useCatalogOnly } from "../context/store";

const AppRoutes = ({ mailSetup }) => {
  const catalogOnly = useCatalogOnly();
  const { pathname } = useLocation();
  if (/^\/(cart|checkout|orders|profile|favourite|login|signup|forgot-password|admin)\/?$/i.test(pathname)) {
    if (catalogOnly === null) return null;
    const setupPage = mailSetup && /^\/(signup|forgot-password)\/?$/i.test(pathname);
    if (catalogOnly && !setupPage) return <Navigate to="/" replace />;
  }
  return (
    <Routes>
      {/* Any route inside this block gets the Navbar and Footer automatically! */}
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/all" element={<All />} />
        <Route path="/latest" element={<Latest />} />
        <Route path="/retro" element={<Retro />} />
        <Route path="/national" element={<NationalTeams />} />
        <Route path="/clubs" element={<Clubs />} />
        <Route path="/product/:id" element={<ProductDetails />} />

        {/* PROTECTED ROUTES : Only enter if logged in */}
        <Route element={<ProtectedRoutes />}>
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/favourite" element={<Favourites />} />
          <Route path="/profile" element={<Profile />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>

      {/* Auth routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup mailSetup={mailSetup} />} />
      <Route path="/forgot-password" element={<ForgotPassword mailSetup={mailSetup} />} />

      {/* PROTECTED ADMIN ROUTE: Only accessible by authenticated Admins */}
      <Route element={<AdminRoute />}>
        <Route path="/admin" element={<Admin />} />
      </Route>
    </Routes>
  );
};

export default AppRoutes;
