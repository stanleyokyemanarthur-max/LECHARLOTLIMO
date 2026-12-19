import React, { useEffect, useRef } from "react";
import {
  BrowserRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useDispatch } from "react-redux";
import { fetchUserFromToken } from "./slices/authSlice.js";
import "./App.css";
import Nav from "./Components/Nav.jsx";
import Footer from "./Components/Footer.jsx";
import ScrollToTop from "./Components/ScrollTop.jsx";
import RouteScrollToTop from "./Components/RouteScrollToTop.jsx";
import RouteMetadata from "./seo/RouteMetadata.jsx";
import Index from "./Pages/Index.jsx";
import About from "./Pages/About.jsx";
import Contact from "./Pages/Contact.jsx";
import AllServices from "./Pages/AllServices.jsx";
import Services from "./Pages/Services.jsx";
import ServiceDetails from "./Pages/ServiceDetails.jsx";
import FleetPage from "./Pages/FleetPage.jsx";
import FleetDetails from "./Pages/FleetDetails.jsx";
import QuotePage from "./Pages/QuotePage.jsx";
import Policies from "./Pages/Policies.jsx";

function RestorePublicSession() {
  const dispatch = useDispatch();
  const restorationStarted = useRef(false);

  useEffect(() => {
    if (restorationStarted.current) return;
    restorationStarted.current = true;

    const token = window.localStorage.getItem("token");
    if (token) dispatch(fetchUserFromToken(token));
  }, [dispatch]);

  return null;
}

function SpaHandoff() {
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    window.location.assign(`${pathname}${search}${hash}`);
  }, [pathname, search, hash]);

  return <p role="status">Opening the application…</p>;
}

export function PublicAppRoutes({ renderYear }) {
  if (!Number.isInteger(renderYear)) {
    throw new Error("Public pages require a deterministic render year.");
  }

  return (
    <>
      <RestorePublicSession />
      <RouteMetadata />
      <RouteScrollToTop />
      <ScrollToTop />
      <Nav />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/services" element={<AllServices />} />
        <Route path="/services/:slug" element={<Services />} />
        <Route path="/service/:slug" element={<ServiceDetails />} />
        <Route path="/fleet" element={<FleetPage />} />
        <Route path="/fleet/:slug" element={<FleetDetails />} />
        <Route path="/quote" element={<QuotePage />} />
        <Route path="/policies" element={<Policies />} />
        <Route path="*" element={<SpaHandoff />} />
      </Routes>
      <Footer year={renderYear} />
    </>
  );
}

export default function PublicApp({ renderYear }) {
  return (
    <BrowserRouter>
      <PublicAppRoutes renderYear={renderYear} />
    </BrowserRouter>
  );
}
