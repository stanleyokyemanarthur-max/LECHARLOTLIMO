import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion as Motion } from "framer-motion";
import { useSelector } from "react-redux";
import { ArrowLeft, ArrowRight, Home, XCircle } from "lucide-react";
import { loadGuestBookingAccess } from "../utils/guestBookingSession";

function BookingCancelled() {
  const navigate = useNavigate();
  const { token } = useSelector((state) => state.auth);
  const [hasGuestAccess] = useState(() => Boolean(loadGuestBookingAccess()));
  const guestFlow = !token && hasGuestAccess;
  const primaryPath = token
    ? "/mybookings"
    : hasGuestAccess
      ? "/guest-booking"
      : "/reserve";
  const primaryLabel = hasGuestAccess
    ? "Return to Guest Booking"
    : token
      ? "Back to My Bookings"
      : "Start a Reservation";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-gray-50 to-gray-100 px-6">
      <Motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="bg-white rounded-2xl shadow-xl p-10 text-center max-w-lg w-full"
      >
        <XCircle className="w-20 h-20 text-red-500 mx-auto mb-4" />
        <h1 className="text-3xl font-bold text-gray-800 mb-3">Payment Cancelled</h1>
        <p className="text-gray-600 mb-6">
          Your payment was not completed. Your booking remains awaiting payment and was not cancelled.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => navigate(primaryPath)}
            className="flex items-center justify-center gap-2 bg-black text-white px-6 py-3 rounded-lg font-semibold hover:bg-gray-800 transition"
          >
            {guestFlow ? <ArrowRight className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
            {primaryLabel}
          </button>
          <button
            onClick={() => navigate("/")}
            className="flex items-center justify-center gap-2 bg-white text-gray-800 border border-gray-300 px-6 py-3 rounded-lg font-semibold hover:bg-gray-100 transition"
          >
            <Home className="w-5 h-5" /> Back to Home
          </button>
        </div>
      </Motion.div>
    </div>
  );
}

export default BookingCancelled;
