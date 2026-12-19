import { lazy, Suspense, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchUserFromToken } from "./slices/authSlice.js";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  useLocation,
  Navigate,
} from "react-router-dom";
import "./App.css";
import Nav from "./Components/Nav";
import Footer from "./Components/Footer";
import ProtectedRoute from "./Components/ProtectedRoute";
import BookingAuthGate from "./Components/BookingAuthGate";
import AdminRoute from "./Components/AdminRoute";
import ScrollToTop from "./Components/ScrollTop.jsx";
import RouteScrollToTop from "./Components/RouteScrollToTop.jsx";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { PayPalScriptProvider } from "@paypal/react-paypal-js";
import RouteMetadata from "./seo/RouteMetadata.jsx";

const Index = lazy(() => import("./Pages/Index.jsx"));
const About = lazy(() => import("./Pages/About.jsx"));
const CarsDetails = lazy(() => import("./Pages/CarsDetails.jsx"));
const BookingCancelled = lazy(() => import("./Pages/BookingCancelled.jsx"));
const Contact = lazy(() => import("./Pages/Contact.jsx"));
const Signup = lazy(() => import("./Pages/Signup.jsx"));
const Login = lazy(() => import("./Pages/Login.jsx"));
const Dashboard = lazy(() => import("./Pages/Dashboard.jsx"));
const MyBookings = lazy(() => import("./Pages/MyBookings.jsx"));
const AdminDashboard = lazy(() => import("./Pages/admin/AdminDashboard.jsx"));
const DriverDashboard = lazy(() => import("./Pages/driver/DriverDashboard.jsx"));
const AdminLayout = lazy(() => import("./Pages/admin/AdminLayout.jsx"));
const AdminDesignSystem = lazy(() => import("./Pages/admin/AdminDesignSystem.jsx"));
const DriverLayout = lazy(() => import("./Pages/driver/DriverLayout.jsx"));
const AdminBookings = lazy(() => import("./Pages/admin/AdminBookings.jsx"));
const AdminUsers = lazy(() => import("./Pages/admin/AdminUsers.jsx"));
const AdminCars = lazy(() => import("./Pages/admin/AdminCars.jsx"));
const BookingSuccess = lazy(() => import("./Pages/BookingSuccess.jsx"));
const GuestBooking = lazy(() => import("./Pages/GuestBooking.jsx"));
const ReservationForm = lazy(() => import("./Pages/ReservationForm.jsx"));
const ReservationPage = lazy(() => import("./Pages/ReservationPage.jsx"));
const SelectCar = lazy(() => import("./Pages/SelectCar.jsx"));
const FleetPage = lazy(() => import("./Pages/FleetPage.jsx"));
const QuotePage = lazy(() => import("./Pages/QuotePage.jsx"));
const Policies = lazy(() => import("./Pages/Policies.jsx"));
const FleetDetails = lazy(() => import("./Pages/FleetDetails.jsx"));
const Services = lazy(() => import("./Pages/Services.jsx"));
const ServiceDetails = lazy(() => import("./Pages/ServiceDetails.jsx"));
const AllServices = lazy(() => import("./Pages/AllServices.jsx"));
const FinalDetails = lazy(() => import("./Pages/FinalDetails.jsx"));
const VerifyOtp = lazy(() => import("./Pages/VerifyOtp.jsx"));
const EnableAuthenticator = lazy(() => import("./Pages/EnableAuthenticator.jsx"));
const VerifyTOTPLogin = lazy(() => import("./Pages/VerifyTOTPLogin.jsx"));
const ResetTOTP = lazy(() => import("./Pages/ResetTOTP.jsx"));
const LostAuthenticator = lazy(() => import("./Pages/LostAuthenticator.jsx"));
const AdminBroadcast = lazy(() => import("./Pages/admin/AdminBroadcast.jsx"));
const AdminRewardsPage = lazy(() => import("./Pages/admin/adminRewardsPage.jsx"));
const AdminMilestonesPage = lazy(() => import("./Pages/admin/AdminMilestonesPage.jsx"));
const AdminQuotes = lazy(() => import("./Pages/admin/AdminQuotes.jsx"));
const ForgotPassword = lazy(() => import("./Pages/ForgotPassword.jsx"));
const ResetPassword = lazy(() => import("./Pages/ResetPassword.jsx"));


function App() {
  const dispatch = useDispatch();
  const token = useSelector((state) => state.auth.token);
  const userInfo = useSelector((state) => state.auth.userInfo);


  useEffect(() => {
    if (token && !userInfo) {
      dispatch(fetchUserFromToken(token));
    }
  }, [token, userInfo, dispatch]);

  return (
    <>
      <PayPalScriptProvider
        options={{
          "client-id": import.meta.env.VITE_PAYPAL_CLIENT_ID,
          currency: "USD",
          disableFunding: "paylater,card",
        }}

      >
        <Router>
          <RouteScrollToTop />
          <ScrollToTop />
          <AppRoutes />
        </Router>
      </PayPalScriptProvider>
    </>
  );
}

function AppRoutes() {
  const { pathname } = useLocation();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <>
      {!isAdminRoute && <Nav />}
      <RouteMetadata />
      <ToastContainer position="top-right" autoClose={5000} />
      <Suspense fallback={<p role="status">Loading page…</p>}>
      <Routes>
            {/* Public routes */}


            <Route path="/" element={<Index />} />
            <Route path="/car/:id" element={<CarsDetails />} />
            <Route path="/about" element={<About />} />
            <Route path="/services" element={<AllServices />} />
            <Route path="/services/:slug" element={<Services />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/login" element={<Login />} />
            <Route path="/reservation-form" element={<ReservationForm />} />
            <Route path="/reserve" element={<ReservationPage />} />
            <Route
              path="/select-car"
              element={
                <BookingAuthGate>
                  <SelectCar />
                </BookingAuthGate>
              }
            />
            <Route path="/service/:slug" element={<ServiceDetails />} />
            <Route
              path="/final-details"
              element={
                <BookingAuthGate>
                  <FinalDetails />
                </BookingAuthGate>
              }
            />
            <Route path="/fleet" element={<FleetPage />} />
            <Route path="/fleet/:slug" element={<FleetDetails />} />
            <Route path="/quote" element={<QuotePage />} />
            <Route path="/policies" element={<Policies />} />
            <Route path="/verify-otp" element={<VerifyOtp />} />
            <Route path="/enableauthenticator" element={<EnableAuthenticator />} />
            <Route path="/verify-totp-login" element={<VerifyTOTPLogin />} />
            <Route path="/lost-authenticator" element={<LostAuthenticator />} />
            <Route path="/reset-totp/:token" element={<ResetTOTP />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />









            {/* Protected routes */}

            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/mybookings" element={<ProtectedRoute allowedRoles={["customer"]}>
              <MyBookings />
            </ProtectedRoute>} />


            {/* Booking success route */}
            <Route path="/booking-success" element={<BookingSuccess />} />

            <Route path="/booking-cancelled" element={<BookingCancelled />} />

            <Route path="/guest-booking" element={<GuestBooking />} />

            {/* Admin routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
              <Route path="design-system" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDesignSystem /></ProtectedRoute>} />
              <Route path="bookings" element={<ProtectedRoute allowedRoles={["admin"]}><AdminBookings /></ProtectedRoute>} />
              <Route path="quotes" element={<ProtectedRoute allowedRoles={["admin"]}><AdminQuotes /></ProtectedRoute>} />
              <Route path="users" element={<ProtectedRoute allowedRoles={["admin"]}><AdminUsers /></ProtectedRoute>} />
              <Route path="cars" element={<ProtectedRoute allowedRoles={["admin"]}><AdminCars /></ProtectedRoute>} />
              <Route path="broadcast" element={<ProtectedRoute allowedRoles={["admin"]}><AdminBroadcast /></ProtectedRoute>} />
              <Route path="rewards" element={<ProtectedRoute allowedRoles={["admin"]}> <AdminRewardsPage /></ProtectedRoute>} />
              <Route path="milestones" element={<ProtectedRoute allowedRoles={["admin"]}> <AdminMilestonesPage /></ProtectedRoute>} />

            </Route>

            <Route
              path="/driver"
              element={
                <ProtectedRoute allowedRoles={["driver"]}>
                  <DriverLayout />
                </ProtectedRoute>
              }
            >
              <Route path="dashboard" element={<DriverDashboard />} />
            </Route>
            <Route
              path="*"
              element={
                <main className="min-h-screen bg-black px-6 py-24 text-center text-white">
                  <h1 className="text-3xl font-semibold">Page not found</h1>
                  <p className="mt-4 text-gray-300">The page you requested could not be found.</p>
                </main>
              }
            />
      </Routes>
      </Suspense>
      {!isAdminRoute && <Footer />}
    </>
  );
}

export default App;
