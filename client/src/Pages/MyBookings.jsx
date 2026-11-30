import React, { useCallback, useEffect, useState } from "react";
import { API_ORIGIN } from "../config/api";
import dayjs from "dayjs";
import { motion as Motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";

const API_BASE = API_ORIGIN;

function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelingId, setCancelingId] = useState(null);
  const navigate = useNavigate();

  const { token } = useSelector((state) => state.auth);

  const fetchBookings = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bookings/my-bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (res.ok) setBookings(data || []);
      else console.error("Error fetching bookings:", data?.message || data);
    } catch (err) {
      console.error("Error:", err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }

    fetchBookings();
    const interval = setInterval(fetchBookings, 30000);
    return () => clearInterval(interval);
  }, [fetchBookings, token, navigate]);

  const cancelBooking = async (id) => {
    if (!window.confirm("Are you sure you want to cancel this booking?")) return;

    setCancelingId(id);
    try {
      const res = await fetch(`${API_BASE}/api/bookings/${id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();

      if (res.ok) {
        alert("Booking cancelled successfully!");
        setBookings((prev) =>
          prev.map((b) => (b._id === id ? { ...b, status: "cancelled" } : b))
        );
      } else {
        alert(data?.error || data?.message || "Failed to cancel booking");
      }
    } catch (err) {
      console.error("Cancel error:", err);
      alert("An error occurred while cancelling booking.");
    } finally {
      setCancelingId(null);
    }
  };

  const completePayment = async (bookingId) => {
    try {
      const res = await fetch(
        `${API_BASE}/api/payments/create-checkout-session`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ bookingId }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Unable to start payment.");
      }

      window.location.href = data.url;
    } catch (err) {
      console.error(err);
      alert(err.message);
    }
  };

  const statusPill = (status) => {
    switch (status) {
      case "awaiting_payment":
        return "text-yellow-300 bg-yellow-400/10 border border-yellow-500/30";
      case "pending":
        return "text-yellow-400 bg-yellow-400/10";
      case "confirmed":
        return "text-green-400 bg-green-400/10";
      case "enroute":
        return "text-blue-400 bg-blue-400/10";
      case "completed":
        return "text-gray-300 bg-gray-400/10";
      case "cancelled":
        return "text-red-400 bg-red-400/10";
      default:
        return "text-gray-300 bg-gray-400/10";
    }
  };

  const paymentPill = (paymentStatus) => {
    switch (paymentStatus) {
      case "paid":
        return "text-green-300 bg-green-400/10 border border-green-500/30";
      case "pending":
        return "text-yellow-300 bg-yellow-400/10 border border-yellow-500/30";
      case "refunded":
        return "text-purple-300 bg-purple-400/10 border border-purple-500/30";
      case "cancelled":
        return "text-red-300 bg-red-400/10 border border-red-500/30";
      default:
        return "text-gray-300 bg-gray-400/10 border border-gray-500/30";
    }
  };

  const stateLine = (b) => {
    const pay = b.paymentStatus || "pending";

    if (b.status !== "pending") return null;

    if (b.freeReason === "reward") return "Free (Reward) — awaiting confirmation";
    if (b.freeReason === "admin") return "Free (Admin) — awaiting confirmation";
    if (b.freeReason) return "Free booking — awaiting confirmation";

    if (pay === "paid") return "Paid — awaiting confirmation";
    if (pay === "awaiting_payment") return "Awaiting payment — booking not confirmed";
    if (pay === "processing") return "Payment processing — booking not confirmed";
    if (pay === "failed") return "Payment failed — booking not confirmed";
    if (pay === "pending") return "Payment pending — booking not confirmed";

    return "Pending — booking not confirmed";
  };

  const canCancel = (b) => {
    const pay = b.paymentStatus || "pending";
    return b.status === "pending" && pay !== "paid" && b.isPaid !== true;
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-[70vh] text-white">
        Loading your bookings...
      </div>
    );
  }

  if (!bookings.length) {
    return (
      <div className="flex flex-col justify-center items-center h-[70vh] text-gray-300 px-4 text-center">
        <p className="text-lg">You have no bookings yet.</p>
        <button
          onClick={() => navigate("/fleet")}
          className="mt-4 bg-[#D4AF37] text-white px-5 py-2 rounded-xl hover:bg-[#1f1c01c5] transition w-full sm:w-auto"
        >
          Browse Cars
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen mt-20 bg-[#121212] text-white font-sans px-4 sm:px-8 lg:px-[10%] py-10 sm:py-14">
      <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold pb-8 sm:pb-10 font-bricolage text-center">
        My Bookings
      </h1>

      <div className="grid gap-6 sm:gap-8 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        {bookings.map((booking, index) => {
          const pay = booking.paymentStatus || "pending";
          const line = stateLine(booking);

          return (
            <Motion.div
              key={booking._id || index}
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: index * 0.08 }}
              className="bg-[#1a1a1a] rounded-2xl shadow-lg overflow-hidden border border-[#2a2a2a] hover:border-[#d8c305c5]/40 transition-all duration-300"
            >
              {/* IMAGE */}
              <div className="relative">
                <img
                  src={booking.carSnapshot?.image || booking.car?.image}
                  className="w-full h-44 sm:h-52 object-cover"
                />

                <div className="absolute top-3 right-3 flex flex-col gap-2 items-end">
                  <span className={`px-2 sm:px-3 py-1 text-xs sm:text-sm rounded-full capitalize ${statusPill(booking.status)}`}>
                    {(booking.status || "pending").replace(/_/g, " ")}
                  </span>

                  <span className={`px-2 sm:px-3 py-1 text-[10px] sm:text-xs rounded-full capitalize ${paymentPill(pay)}`}>
                    {pay.replace(/_/g, " ")}
                  </span>
                </div>
              </div>

              {/* CONTENT */}
              <div className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:justify-between gap-2">
                  <h2 className="text-lg sm:text-2xl font-bold">
                    {booking.carSnapshot?.name || booking.car?.name}
                  </h2>
                  <p className="text-sm text-gray-400">
                    {booking.carSnapshot?.type || booking.car?.type}
                  </p>
                </div>

                {line && (
                  <div className="text-xs sm:text-sm px-3 py-2 rounded-xl bg-[#0f0f0f] border border-[#2a2a2a] text-[#D4AF37]">
                    {line}
                  </div>
                )}

                <div className="text-gray-300 text-sm space-y-2 break-words">
                   <p>
                    <span className="text-gray-500">Trip:</span>{" "}
                    {booking.tripType === "roundTrip"
                      ? "Round Trip"
                      : "One Way"}
                  </p>
                  <p><span className="text-gray-500">Pickup:</span> {booking.pickupLocation}</p>
                 
                  <p><span className="text-gray-500">Dropoff:</span> {booking.dropoffLocation}</p>
                  <p>
                    <span className="text-gray-500">Pickup:</span>{" "}
                    {dayjs(booking.pickupDate).format("MMM DD, YYYY h:mm A")}
                  </p>
                  {booking.tripType === "roundTrip" &&
                    booking.returnTrip && (
                      <>
                        <hr className="border-[#2a2a2a] my-3" />

                        <p>
                          <span className="text-gray-500">
                            Return Pickup:
                          </span>{" "}
                          {booking.returnTrip.pickupLocation}
                        </p>

                        <p>
                          <span className="text-gray-500">
                            Return Dropoff:
                          </span>{" "}
                          {booking.returnTrip.dropoffLocation}
                        </p>

                        <p>
                          <span className="text-gray-500">
                            Return Date:
                          </span>{" "}
                          {dayjs(
                            booking.returnTrip.pickupDate
                          ).format("MMM DD, YYYY h:mm A")}
                        </p>
                      </>
                    )}

                  <p className="font-semibold text-base sm:text-lg">
                    Total:{" "}
                    <span className="text-[#D4AF37]">
                      ${Number(
                        booking.pricing?.totalFare ??
                        booking.totalPrice ??
                        0
                      ).toFixed(2)}
                    </span>
                  </p>
                </div>

                {/* BUTTONS */}
                {booking.status === "pending" &&
                  booking.paymentStatus === "awaiting_payment" &&
                  booking.isPaid !== true && (
                    <button
                      onClick={() => completePayment(booking._id)}
                      className="w-full py-2 rounded-xl bg-[#D4AF37] text-black font-bold"
                    >
                      Complete Payment
                    </button>
                  )}

                {canCancel(booking) && (
                  <button
                    onClick={() => cancelBooking(booking._id)}
                    disabled={cancelingId === booking._id}
                    className="w-full py-2 bg-red-600/80 rounded-xl font-semibold"
                  >
                    {cancelingId === booking._id ? "Cancelling..." : "Cancel Booking"}
                  </button>
                )}
              </div>
            </Motion.div>
          );
        })}
      </div>
    </div>
  );
}

export default MyBookings;