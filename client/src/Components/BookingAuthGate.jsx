import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { loadBookingDraft, saveBookingDraft } from "../utils/bookingDraft";
import { normalizeAuthUser } from "../utils/authSession";

export default function BookingAuthGate({ children }) {
  const auth = useSelector((state) => state.auth);
  const { token, status } = auth;
  const userInfo = normalizeAuthUser(auth.userInfo);
  const { tripData, selectedCar, estimate } = useSelector(
    (state) => state.bookings,
  );
  const location = useLocation();
  const navigate = useNavigate();
  const [draftError, setDraftError] = useState("");

  useEffect(() => {
    if (token) return;

    const bookingState = location.state || {};
    const draftTrip = bookingState.rideInfo || tripData;
    if (draftTrip) {
      try {
        const selectedCarId =
          bookingState.selectedCar?._id || selectedCar?._id || null;
        const existingDraft = loadBookingDraft();
        saveBookingDraft({
          tripData: draftTrip,
          step:
            location.pathname === "/final-details"
              ? "final-details"
              : location.pathname === "/select-car"
                ? "select-car"
                : "reserve",
          selectedCarId,
          bookingId:
            existingDraft?.selectedCarId === selectedCarId
              ? existingDraft.bookingId
              : null,
          estimate: bookingState.estimate || estimate,
        });
        setDraftError("");
      } catch {
        setDraftError(
          "Your booking details could not be saved. Keep this page open and try again.",
        );
      }
    } else if (!loadBookingDraft()) {
      setDraftError(
        "Start a reservation before continuing to vehicle selection or payment.",
      );
    } else {
      setDraftError("");
    }
  }, [
    estimate,
    location.pathname,
    location.state,
    selectedCar,
    token,
    tripData,
  ]);

  if (token && userInfo?.role === "customer") return children;
  if (token && !userInfo && status !== "failed") {
    return <p className="p-6 text-center text-[#D4AF37]">Checking your account…</p>;
  }
  if (token && userInfo && userInfo.role !== "customer") {
    return (
      <div className="min-h-[50vh] p-8 text-center text-white">
        <p role="alert">Customer account required. Sign out of the staff account to continue as a guest.</p>
        <button
          className="mt-4 text-[#D4AF37] underline"
          onClick={() => navigate("/")}
        >
          Return home
        </button>
      </div>
    );
  }
  if (draftError) {
    return (
      <div className="min-h-[50vh] p-8 text-center text-white">
        <p role="alert">{draftError}</p>
        <button
          className="mt-4 text-[#D4AF37] underline"
          onClick={() => navigate("/reserve")}
        >
          Return to reservation
        </button>
      </div>
    );
  }
  return children;
}
