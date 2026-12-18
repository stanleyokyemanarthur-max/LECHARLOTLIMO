import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion as Motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Home, XCircle } from "lucide-react";
import { useSelector } from "react-redux";
import { API_ORIGIN } from "../config/api";
import { getBookingServiceLabel } from "../data/bookingServices";
import { clearBookingDraft } from "../utils/bookingDraft";
import {
  getGuestBookingHeaders,
  loadGuestBookingAccess,
} from "../utils/guestBookingSession";

const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

async function fetchWithBookingAccess(url, credentials, options = {}) {
  let response = null;

  for (const headers of credentials) {
    response = await fetch(url, {
      ...options,
      headers: { ...options.headers, ...headers },
    });
    if (response.ok || (response.status !== 401 && response.status !== 403)) {
      return response;
    }
  }

  return response;
}

function BookingSuccess() {
  const navigate = useNavigate();
  const location = useLocation();
  const [verified, setVerified] = useState(null);
  const [booking, setBooking] = useState(null);
  const [processing, setProcessing] = useState(false);
  const { token } = useSelector((state) => state.auth);
  const [guestAccess] = useState(loadGuestBookingAccess);
  const params = new URLSearchParams(location.search);
  const sessionId = params.get("session_id");
  const paymentSource = params.get("source");
  const bookingId = params.get("bookingId");
  const paypalOrderId = params.get("token");

  useEffect(() => {
    window.scrollTo(0, 0);

    let cancelled = false;
    const credentials = [
      ...(token ? [{ Authorization: `Bearer ${token}` }] : []),
      ...(guestAccess ? [getGuestBookingHeaders(guestAccess)] : []),
    ];

    const markFailed = () => {
      if (!cancelled) setVerified(false);
    };

    const verifyPaidBooking = async (source) => {
      if (source === "paypal" && paypalOrderId) {
        const captureResponse = await fetchWithBookingAccess(
          `${API_ORIGIN}/api/paypal/capture-order`,
          credentials,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderID: paypalOrderId, bookingId }),
          },
        );

        if (!captureResponse?.ok) throw new Error("Unable to capture PayPal payment");
        const captureData = await captureResponse.json();
        if (captureData?.success !== true) {
          throw new Error("PayPal payment has not completed yet.");
        }
      }

      const response = await fetchWithBookingAccess(
        `${API_ORIGIN}/api/bookings/${encodeURIComponent(bookingId)}`,
        credentials,
      );
      if (!response?.ok) throw new Error("Unable to verify booking");
      const data = await response.json();
      const paidBooking = data?.booking;
      const paymentConfirmed = source === "reward"
        ? paidBooking?.paymentStatus === "paid" &&
          paidBooking.freeReason === "reward" &&
          Number(paidBooking.totalPrice) === 0
        : paidBooking?.paymentStatus === "paid";

      if (!paymentConfirmed) {
        throw new Error("Booking payment has not been confirmed");
      }

      if (cancelled) return;
      clearBookingDraft();
      setBooking(paidBooking);
      setProcessing(false);
      setVerified(true);
    };

    if (
      bookingId &&
      (paymentSource === "paypal" || paymentSource === "reward")
    ) {
      if (!credentials.length) {
        markFailed();
        return () => {
          cancelled = true;
        };
      }

      verifyPaidBooking(paymentSource).catch(markFailed);

      return () => {
        cancelled = true;
      };
    }

    if (sessionId) {
      if (!credentials.length) {
        markFailed();
        return () => {
          cancelled = true;
        };
      }

      fetchWithBookingAccess(
        `${API_ORIGIN}/api/payments/verify?session_id=${encodeURIComponent(sessionId)}`,
        credentials,
      )
        .then(async (res) => {
          if (!res?.ok) throw new Error("Unable to verify Stripe payment");
          return res.json();
        })
        .then((data) => {
          if (cancelled) return;
          const returnedBooking = data?.booking;
          const paymentReceived =
            data?.paid === true &&
            Boolean(returnedBooking) &&
            (data.processing === true || returnedBooking.paymentStatus === "paid");

          if (!paymentReceived) {
            markFailed();
            return;
          }

          clearBookingDraft();
          setBooking(returnedBooking);
          setProcessing(data.processing === true);
          setVerified(true);
        })
        .catch(markFailed);
    } else {
      markFailed();
    }

    return () => {
      cancelled = true;
    };
  }, [bookingId, guestAccess, paymentSource, paypalOrderId, sessionId, token]);

  if (verified === null) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-600">
        {paymentSource === "reward" ? "Verifying your reward booking..." : "Verifying your payment..."}
      </div>
    );
  }

  const guestFlow = booking
    ? Boolean(booking.guestDetails && !booking.user)
    : Boolean(guestAccess);
  const primaryPath = guestFlow
    ? "/guest-booking"
    : token
      ? "/mybookings"
      : "/reserve";
  const primaryLabel = guestFlow
    ? "View Guest Booking"
    : token
      ? "View My Bookings"
      : "Make a Reservation";

  if (!verified) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-gray-50 to-gray-100 px-6">
        <Motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="bg-white rounded-2xl shadow-xl p-10 text-center max-w-lg w-full"
        >
          <XCircle className="w-20 h-20 text-red-500 mx-auto mb-4" />
          <h1 className="text-3xl font-bold text-gray-800 mb-3">
            {paymentSource === "reward" ? "Reward Booking Not Yet Confirmed" : "Payment Not Yet Confirmed"}
          </h1>
          <p className="text-gray-600 mb-6">
            {paymentSource === "reward"
              ? "We could not verify that your free ride reward was applied. Your booking may still be awaiting confirmation."
              : "We could not verify a completed payment. Your booking may still be awaiting payment and has not been cancelled."}
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={() => navigate(primaryPath)}
              className="flex items-center justify-center gap-2 bg-black text-white px-6 py-3 rounded-lg font-semibold hover:bg-gray-800 transition"
            >
              {primaryLabel} <ArrowRight className="w-5 h-5" />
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

  const isRewardBooking = paymentSource === "reward";
  const title = isRewardBooking
    ? booking.status === "confirmed"
      ? "Reward Booking Confirmed!"
      : "Reward Booking Submitted"
    : !processing && booking.status === "confirmed"
      ? "Booking Confirmed!"
      : "Payment Received";
  const desc = isRewardBooking
    ? booking.status === "confirmed"
      ? "Your free ride reward was applied and your booking has been confirmed by our dispatch team."
      : "Your free ride reward was applied. Your booking is now awaiting confirmation from our dispatch team."
    : processing
      ? "Your payment has been received. Dispatch confirmation is still processing; this is not a payment failure."
      : booking.status === "confirmed"
        ? "Your booking has been confirmed by our dispatch team."
        : "We have received your payment. Your booking is now awaiting confirmation from our dispatch team.";
  const displayTotal = Number(booking.pricing?.totalFare ?? booking.totalPrice ?? 0);
  const reference = booking.bookingNumber || booking._id;

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-100 flex flex-col items-center justify-center px-6 py-16 text-center">
      <Motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="bg-white shadow-2xl rounded-2xl p-8 sm:p-10 max-w-2xl w-full"
      >
        <Motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.3, type: "spring", stiffness: 150 }}
          className="flex justify-center"
        >
          <CheckCircle2 className="text-green-500 w-20 h-20 mb-4" />
        </Motion.div>

        <h1 className="text-3xl font-bold text-gray-800 mb-3">{title}</h1>

        <p className="text-gray-600 mb-6">
          Thank you for choosing{" "}
          <span className="font-semibold text-black">Le Charlot Limousine</span>.
          <br />
          {desc}
        </p>

        <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-left text-sm text-gray-700">
          <p className="mb-4 break-all">
            <span className="font-semibold text-gray-900">Booking reference: </span>
            <span className="font-mono">{reference}</span>
          </p>
          <div className="space-y-2">
            <p>
              <span className="font-semibold text-gray-900">Service: </span>
              {booking.serviceLabel || getBookingServiceLabel(booking.serviceType)}
            </p>
            <p>
              <span className="font-semibold text-gray-900">Vehicle: </span>
              {booking.carSnapshot?.name || booking.car?.name || "Luxury Vehicle"}
            </p>
            <p>
              <span className="font-semibold text-gray-900">Pickup: </span>
              {booking.pickupLocation}
            </p>
            <p>
              <span className="font-semibold text-gray-900">Dropoff: </span>
              {booking.dropoffLocation}
            </p>
            <p>
              <span className="font-semibold text-gray-900">Pickup date: </span>
              {formatDateTime(booking.pickupDate)}
            </p>
            {booking.tripType === "roundTrip" && booking.returnTrip && (
              <p>
                <span className="font-semibold text-gray-900">Return date: </span>
                {formatDateTime(booking.returnTrip.pickupDate)}
              </p>
            )}
            <p>
              <span className="font-semibold text-gray-900">Passengers / luggage: </span>
              {booking.passengers ?? 1} / {booking.luggage ?? 0}
            </p>
            <p>
              <span className="font-semibold text-gray-900">Total: </span>
              ${displayTotal.toFixed(2)}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => navigate(primaryPath)}
            className="flex items-center justify-center gap-2 bg-black text-white px-6 py-3 rounded-lg font-semibold hover:bg-gray-800 transition duration-200"
          >
            {primaryLabel} <ArrowRight className="w-5 h-5" />
          </button>

          <button
            onClick={() => navigate("/")}
            className="flex items-center justify-center gap-2 bg-white text-gray-800 border border-gray-300 px-6 py-3 rounded-lg font-semibold hover:bg-gray-100 transition duration-200"
          >
            <Home className="w-5 h-5" /> Back to Home
          </button>
        </div>
      </Motion.div>
    </div>
  );
}

export default BookingSuccess;
