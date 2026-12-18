import React, { useCallback, useEffect, useRef, useState } from "react";
import { API_ORIGIN } from "../config/api";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import axios from "axios";
import { toast } from "react-toastify";
import PayPalButton from "../Components/PayPalButtons";
import RewardsIcon from "../Components/RewardsIcon";
import { getBookingServiceLabel } from "../data/bookingServices";
import { logout } from "../slices/authSlice";
import { fetchRewards } from "../slices/rewardsSlice";
import {
  loadBookingDraft,
  saveBookingDraft,
} from "../utils/bookingDraft";
import { normalizeAuthUser } from "../utils/authSession";
import {
  clearGuestBookingAccess,
  clearPendingGuestBookingToken,
  createGuestAccessCredential,
  loadGuestBookingAccess,
  saveGuestBookingAccess,
} from "../utils/guestBookingSession";

const bookingMatchesTrip = (booking, rideInfo, selectedCar) => {
  const bookingCarId = booking?.car?._id || booking?.car;
  return Boolean(
    booking &&
      String(bookingCarId) === String(selectedCar?._id) &&
      booking.pickupLocation === rideInfo?.pickupLocation &&
      booking.dropoffLocation === rideInfo?.dropoffLocation &&
      new Date(booking.pickupDate).getTime() ===
        new Date(rideInfo?.pickupDate).getTime()
  );
};

function FinalDetails() {
  const [bookingId, setBookingId] = useState(
    () => loadBookingDraft()?.bookingId || null,
  );
  const [bookingReady, setBookingReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [startingPayment, setStartingPayment] = useState(false);
  const [restoringGuestBooking, setRestoringGuestBooking] = useState(false);
  const [bookingLoadError, setBookingLoadError] = useState(false);
  const [finalQuote, setFinalQuote] = useState(null);
  const [selectedRewardId, setSelectedRewardId] = useState(null);
  const [guestAccess, setGuestAccess] = useState(() => loadGuestBookingAccess());
  const [guestDetails, setGuestDetails] = useState({ fullName: "", email: "", phone: "" });
  const [contactErrors, setContactErrors] = useState({});
  const guestRestoreAttempted = useRef(false);
  const registeredRestoreAttempted = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const bookingFlow = useSelector((state) => state.bookings);
  const rewards = useSelector((state) => state.rewards.items) || [];
  const rideInfo = location.state?.rideInfo || bookingFlow.tripData;
  const selectedCar = location.state?.selectedCar || bookingFlow.selectedCar;
  const estimate = location.state?.estimate || bookingFlow.estimate;
  const serviceLabel = getBookingServiceLabel(rideInfo?.serviceType);

  const outboundEstimate = estimate?.outbound || {};
  const returnEstimate = estimate?.return || {};
  const outboundFare = Number(outboundEstimate.estimatedPrice || 0);
  const returnFare = Number(returnEstimate.estimatedPrice || 0);

  const { userInfo, token: authToken } = useSelector((state) => state.auth);
  const user = normalizeAuthUser(userInfo);
  const isRegisteredCustomer = Boolean(authToken && user?.role === "customer");
  const isGuest = !isRegisteredCustomer;
  const totalDistance =
    Number(outboundEstimate.distanceMiles || 0) +
    Number(returnEstimate.distanceMiles || 0);

  const totalDuration =
    Number(outboundEstimate.durationMinutes || 0) +
    Number(returnEstimate.durationMinutes || 0);

  const isRoundTrip =
    estimate?.tripType === "roundTrip" ||
    rideInfo?.tripType === "roundTrip";
  const hasAvailableRewards = rewards.some(
    (reward) => reward.status === "AVAILABLE" && !reward.isSlotFull,
  );
  const selectedReward = rewards.find((reward) => reward._id === selectedRewardId);

  const handleAuthExpired = useCallback(() => {
    try {
      saveBookingDraft({
        tripData: rideInfo,
        step: "final-details",
        selectedCarId: selectedCar?._id,
        estimate,
        bookingId,
      });
    } catch (draftError) {
      toast.error(draftError.message || "Booking details could not be saved.");
    }

    setStartingPayment(false);

    if (isGuest) {
      clearGuestBookingAccess();
      clearPendingGuestBookingToken();
      setGuestAccess(null);
      toast.error("Guest booking access has expired or was revoked. Open guest booking status for help.");
      navigate("/guest-booking", { replace: true });
      return;
    }

    dispatch(logout());
    toast.info("Your session expired. Sign in again to resume this reservation.");
    navigate("/login", {
      replace: true,
      state: { message: "Sign in to resume your existing reservation." },
    });
  }, [bookingId, dispatch, estimate, isGuest, navigate, rideInfo, selectedCar]);

  const completeFreeBooking = useCallback((completedBookingId) => {
    dispatch(fetchRewards());
    toast.success("Your free ride reward was applied.");
    navigate(
      `/booking-success?source=reward&bookingId=${encodeURIComponent(completedBookingId)}`,
      { replace: true },
    );
  }, [dispatch, navigate]);

  useEffect(() => {
    if (rideInfo && selectedCar) return;
    navigate(
      bookingFlow.tripData || loadBookingDraft()
        ? "/select-car"
        : "/reserve",
      {
      replace: true,
      },
    );
  }, [bookingFlow.tripData, navigate, rideInfo, selectedCar]);

  useEffect(() => {
    if (
      !isGuest ||
      !guestAccess ||
      !rideInfo ||
      !selectedCar ||
      guestRestoreAttempted.current
    ) {
      return;
    }

    guestRestoreAttempted.current = true;
    let cancelled = false;
    setRestoringGuestBooking(true);

    const restoreBooking = async () => {
      const headers = {
        Authorization: `Bearer ${guestAccess.guestAccessToken}`,
      };

      try {
        const bookingRes = await axios.get(
          `${API_ORIGIN}/api/bookings/${guestAccess.bookingId}`,
          { headers },
        );
        const booking = bookingRes.data.booking || bookingRes.data;
        if (cancelled) return;

        if (!bookingMatchesTrip(booking, rideInfo, selectedCar)) {
          setBookingLoadError(true);
          toast.error("The saved booking does not match this trip. Open booking status or start a new reservation.");
          return;
        }

        if (
          booking.paymentStatus === "paid" ||
          !["pending", "confirmed", "enroute"].includes(booking.status)
        ) {
          navigate("/guest-booking", { replace: true });
          return;
        }

        const quoteRes = await axios.post(
          `${API_ORIGIN}/api/bookings/finalize-quote`,
          { bookingId: guestAccess.bookingId },
          { headers },
        );
        if (cancelled) return;

        setFinalQuote(quoteRes.data.quote);
        setBookingId(guestAccess.bookingId);
        setBookingReady(true);
        if (quoteRes.data.freeBooking) {
          completeFreeBooking(guestAccess.bookingId);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        if ([401, 403, 404].includes(err.response?.status)) {
          clearGuestBookingAccess();
          setGuestAccess(null);
          toast.error("This guest booking link is no longer valid. Start a new reservation.");
          navigate("/reserve", { replace: true });
          return;
        }

        setBookingLoadError(true);
        toast.error(
          err.response?.data?.error ||
          err.response?.data?.message ||
          "Unable to restore the saved guest booking.",
        );
      } finally {
        if (!cancelled) setRestoringGuestBooking(false);
      }
    };

    restoreBooking();
    return () => {
      cancelled = true;
      guestRestoreAttempted.current = false;
    };
  }, [completeFreeBooking, guestAccess, isGuest, navigate, rideInfo, selectedCar]);

  useEffect(() => {
    if (
      !isRegisteredCustomer ||
      !bookingId ||
      bookingReady ||
      registeredRestoreAttempted.current ||
      !rideInfo ||
      !selectedCar
    ) {
      return;
    }

    registeredRestoreAttempted.current = true;
    let cancelled = false;
    setRestoringGuestBooking(true);

    const restoreRegisteredBooking = async () => {
      const headers = { Authorization: `Bearer ${authToken}` };

      try {
        const bookingRes = await axios.get(
          `${API_ORIGIN}/api/bookings/${encodeURIComponent(bookingId)}`,
          { headers },
        );
        const booking = bookingRes.data.booking || bookingRes.data;
        if (cancelled) return;

        if (!bookingMatchesTrip(booking, rideInfo, selectedCar)) {
          setBookingLoadError(true);
          toast.error("The saved booking does not match this trip. Open My Bookings or start a new reservation.");
          return;
        }

        if (
          booking.paymentStatus === "paid" ||
          !["pending", "confirmed", "enroute"].includes(booking.status)
        ) {
          navigate("/mybookings", { replace: true });
          return;
        }

        const quoteRes = await axios.post(
          `${API_ORIGIN}/api/bookings/finalize-quote`,
          { bookingId },
          { headers },
        );
        if (cancelled) return;

        setFinalQuote(quoteRes.data.quote);
        setBookingReady(true);
        if (quoteRes.data.freeBooking) {
          completeFreeBooking(bookingId);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          handleAuthExpired();
          return;
        }

        setBookingLoadError(true);
        toast.error(
          err.response?.data?.error ||
          err.response?.data?.message ||
          "Unable to restore the saved booking.",
        );
      } finally {
        if (!cancelled) setRestoringGuestBooking(false);
      }
    };

    restoreRegisteredBooking();
    return () => {
      cancelled = true;
      registeredRestoreAttempted.current = false;
    };
  }, [
    authToken,
    bookingId,
    bookingReady,
    completeFreeBooking,
    handleAuthExpired,
    isRegisteredCustomer,
    navigate,
    rideInfo,
    selectedCar,
  ]);

  if (!rideInfo || !selectedCar) {
    return (
      <div className="text-white flex items-center justify-center h-screen bg-black text-center p-4">
        <p>Restoring your reservation details…</p>
      </div>
    );
  }
  const estimatedTotal = Number(
    estimate?.totalPrice ??
    outboundFare + returnFare
  );

  const displayTotal =
    finalQuote?.pricing?.totalFare != null
      ? Number(finalQuote.pricing.totalFare)
      : estimatedTotal;
  const displayOutboundFare = Number(
    finalQuote?.pricing?.outboundFare ?? outboundFare
  );
  const displayReturnFare = Number(
    finalQuote?.pricing?.returnFare ?? returnFare
  );
  const displayOutboundDistance = Number(
    finalQuote?.pricing?.outboundDistance ?? outboundEstimate.distanceMiles ?? 0
  );
  const displayReturnDistance = Number(
    finalQuote?.pricing?.returnDistance ?? returnEstimate.distanceMiles ?? 0
  );
  const displayDistance = Number(finalQuote?.totalDistance ?? totalDistance);

  const validateGuestDetails = () => {
    if (!isGuest) return true;

    const fullName = guestDetails.fullName.trim();
    const email = guestDetails.email.trim().toLowerCase();
    const phone = guestDetails.phone.trim();
    const errors = {};

    if (fullName.length < 2 || fullName.length > 120) {
      errors.fullName = "Enter your full name (2–120 characters).";
    }
    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      errors.email = "Enter a valid email address.";
    }
    if (phone.length > 32 || phone.replace(/\D/g, "").length < 7) {
      errors.phone = "Enter a valid phone number with at least 7 digits.";
    }

    setContactErrors(errors);
    if (Object.keys(errors).length > 0) {
      toast.error("Check the guest contact details before confirming.");
      return false;
    }

    setGuestDetails({ fullName, email, phone });
    return true;
  };

  const getRegisteredHeaders = () => ({
    Authorization: `Bearer ${authToken}`,
  });

  const getBookingHeaders = () => {
    if (isRegisteredCustomer) return getRegisteredHeaders();
    return guestAccess
      ? { Authorization: `Bearer ${guestAccess.guestAccessToken}` }
      : {};
  };

  const handleBookingConfirm = async () => {
    setLoading(true);
    setBookingLoadError(false);
    let createdBookingId = null;

    try {
      if (
        !rideInfo.pickupLocation ||
        !rideInfo.dropoffLocation ||
        Number(outboundEstimate.distanceMiles || 0) <= 0
      ) {
        toast.error("Incomplete ride information.");
        return;
      }

      if (!selectedCar?._id) {
        toast.error("No vehicle selected.");
        return;
      }

      if (!validateGuestDetails()) return;

      const bookingPayload = {
        car: selectedCar._id,
        rewardId: isRegisteredCustomer ? selectedRewardId : undefined,
        serviceType: rideInfo.serviceType || "general",
        specialRequests: rideInfo.specialRequests || "",

        pickupIsAirport: rideInfo.pickupIsAirport || false,
        dropoffIsAirport: rideInfo.dropoffIsAirport || false,

        pickupLocation: rideInfo.pickupLocation,
        dropoffLocation: rideInfo.dropoffLocation,
        flightNumber: rideInfo.flightNumber || null,


        pickupDate: rideInfo.pickupDate
          ? new Date(rideInfo.pickupDate).toISOString()
          : null,

        dropoffDate: rideInfo.dropoffDate
          ? new Date(rideInfo.dropoffDate).toISOString()
          : null,

        passengers: rideInfo.passengers || 1,
        luggage: rideInfo.luggage || 0,

        tripType: rideInfo.tripType || "oneWay",
        returnTrip: isRoundTrip
          ? {
            pickupLocation: rideInfo.returnPickupLocation,
            dropoffLocation: rideInfo.returnDropoffLocation,
            pickupIsAirport: rideInfo.returnPickupIsAirport || false,
            dropoffIsAirport: rideInfo.returnDropoffIsAirport || false,
            pickupDate: rideInfo.returnDate
              ? new Date(rideInfo.returnDate).toISOString()
              : null,

            dropoffDate: rideInfo.returnDate
              ? new Date(
                new Date(rideInfo.returnDate).getTime() +
                (returnEstimate.durationMinutes || 0) * 60000
              ).toISOString()
              : null,

            flightNumber: rideInfo.returnFlightNumber || null,
          }
          : null,
      };

      let booking;
      let issuedGuestToken = null;
      let guestCredential = null;
      const creationHeaders = isRegisteredCustomer
        ? getRegisteredHeaders()
        : {};

      if (isGuest) {
        guestCredential = await createGuestAccessCredential(JSON.stringify(bookingPayload));
        bookingPayload.guestAccessTokenHash = guestCredential.guestAccessTokenHash;
        bookingPayload.guestDetails = {
          fullName: guestDetails.fullName.trim(),
          email: guestDetails.email.trim().toLowerCase(),
          phone: guestDetails.phone.trim(),
        };
      }

      try {
        const bookingRes = await axios.post(
          `${API_ORIGIN}/api/bookings`,
          bookingPayload,
          { headers: creationHeaders },
        );
        booking = bookingRes.data.booking;
        issuedGuestToken = bookingRes.data.guestAccessToken || guestCredential?.guestAccessToken || null;
      } catch (err) {
        if (err.response?.status === 401) {
          handleAuthExpired();
          return;
        }
        if (err.response?.data?.resumePayment) {
          booking = err.response.data.booking;
          issuedGuestToken =
            err.response.data.guestAccessToken ||
            guestCredential?.guestAccessToken ||
            null;
        } else {
          throw err;
        }
      }

      if (!booking?._id) {
        throw new Error("The booking response was incomplete. Please try again.");
      }
      if (!bookingMatchesTrip(booking, rideInfo, selectedCar)) {
        throw new Error("The returned booking does not match this trip. Please try again.");
      }
      createdBookingId = booking._id;

      if (isRegisteredCustomer) {
        registeredRestoreAttempted.current = true;
      }

      let bookingHeaders = creationHeaders;
      if (isGuest) {
        if (!issuedGuestToken) {
          throw new Error("Secure guest booking access was not issued. Please try again.");
        }

        const access = {
          bookingId: booking._id,
          guestAccessToken: issuedGuestToken,
        };
        guestRestoreAttempted.current = true;
        setGuestAccess(access);
        setBookingId(booking._id);
        bookingHeaders = { Authorization: `Bearer ${access.guestAccessToken}` };

        try {
          saveGuestBookingAccess(access);
        } catch {
          toast.warn("Keep this tab open to finish payment. This browser could not save guest access for a reload.");
        }
        clearPendingGuestBookingToken();
      } else {
        setBookingId(booking._id);
      }

      const quoteRes = await axios.post(
        `${API_ORIGIN}/api/bookings/finalize-quote`,
        { bookingId: booking._id },
        { headers: bookingHeaders },
      );

      setFinalQuote(quoteRes.data.quote);
      setBookingReady(true);
      if (quoteRes.data.freeBooking) {
        completeFreeBooking(booking._id);
        return;
      }
      toast.success("Booking created. Choose your payment method below.");


    } catch (err) {
      if (err.response?.status === 401) {
        handleAuthExpired();
        return;
      }
      if (createdBookingId) {
        setBookingId(createdBookingId);
        setBookingReady(false);
        setBookingLoadError(true);
      }

      const errorMessage =
        err.response?.data?.error ||
        err.response?.data?.message ||
        err.message;

      toast.error(
        errorMessage === "CAR_UNAVAILABLE"
          ? "Sorry, all vehicles of this model are reserved for the selected time."
          : errorMessage || "Booking failed.",
      );


    } finally {

      setLoading(false);

    }
  };
  const retryBookingSetup = async () => {
    if (!bookingId || loading) return;

    setLoading(true);
    setBookingLoadError(false);
    try {
      let headers;
      if (isRegisteredCustomer) {
        headers = getRegisteredHeaders();
      } else if (guestAccess) {
        headers = { Authorization: `Bearer ${guestAccess.guestAccessToken}` };
        try {
          saveGuestBookingAccess({
            bookingId: guestAccess.bookingId,
            guestAccessToken: guestAccess.guestAccessToken,
          });
        } catch {
          toast.warn("Keep this tab open to finish payment. Guest access could not be saved for a reload.");
        }
      } else {
        throw new Error("Guest booking access is unavailable. Start a new reservation.");
      }

      const quoteRes = await axios.post(
        `${API_ORIGIN}/api/bookings/finalize-quote`,
        { bookingId },
        { headers },
      );
      setFinalQuote(quoteRes.data.quote);
      setBookingReady(true);
      if (quoteRes.data.freeBooking) {
        completeFreeBooking(bookingId);
        return;
      }
      toast.success("Booking ready. Choose your payment method below.");
    } catch (err) {
      if (err.response?.status === 401) {
        handleAuthExpired();
        return;
      }
      setBookingLoadError(true);
      toast.error(
        err.response?.data?.error ||
        err.response?.data?.message ||
        "Unable to finish setting up this booking.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStripePayment = async () => {
    if (!bookingId || (!isRegisteredCustomer && !guestAccess)) {
      toast.error("Confirm the booking before starting payment.");
      return;
    }

    setStartingPayment(true);
    try {
      const stripeRes = await axios.post(
        `${API_ORIGIN}/api/payments/create-checkout-session`,
        { bookingId },
        { headers: getBookingHeaders() },
      );

      if (!stripeRes.data.url) throw new Error("Stripe checkout URL was not returned.");
      window.location.href = stripeRes.data.url;
    } catch (err) {
      if (err.response?.status === 401) {
        handleAuthExpired();
        return;
      }
      toast.error(
        err.response?.data?.error ||
        err.response?.data?.message ||
        "Unable to start Stripe checkout.",
      );
    } finally {
      setStartingPayment(false);
    }
  };

  return (
    <main className="lc-booking-page min-h-screen text-white">
      <div className="mx-auto max-w-7xl">
      <p className="lc-kicker">Final step · Secure checkout</p>
      <h1 className="lc-booking-intro !w-auto mb-2 text-3xl font-semibold">
        Final Details
      </h1>

      <p className="mb-6 text-gray-400">
        {serviceLabel} · {isRoundTrip
          ? "Round Trip Reservation"
          : "One Way Reservation"}
      </p>

      <div className="grid lg:grid-cols-2 gap-10">
        {/* Ride Summary */}
        <div className="overflow-hidden border border-white/10 border-t-2 border-t-[#c8a86a] bg-[#121211]">

          {/* CAR IMAGE HERO */}
          <div className="relative h-[420px] w-full">
            <img
              src={selectedCar.image}
              alt={`${selectedCar.name} selected for your reservation`}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover scale-105"
            />

            {/* DARK GRADIENT OVERLAY */}
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />

            {/* CAR INFO OVERLAY */}
            <div className="absolute bottom-0 p-6 w-full">
              <h2 className="text-3xl font-bold text-white">
                {selectedCar.name}
              </h2>

              <p className="text-gray-300 text-sm mt-1">
                {selectedCar.type} • {selectedCar.transmission} • {selectedCar.seats} Seats
              </p>

              <div className="flex gap-3 mt-3">
                <span className="px-3 py-1 bg-[#D4AF37]/20 text-[#D4AF37] rounded-full text-xs">
                  Luxury Chauffeur
                </span>

                <span className="px-3 py-1 bg-white/10 text-white rounded-full text-xs">
                  Premium Comfort
                </span>
              </div>
            </div>
          </div>

          {/* PRICING STRIP */}
          <div className="p-6 flex items-end justify-between">
            <div>
              <p className="text-gray-400 text-sm">
                {finalQuote ? "Final Total" : "Estimated Total"}
              </p>

              <p className="text-4xl font-bold text-[#D4AF37]">
                ${Number(displayTotal).toFixed(2)}
              </p>

              {isRoundTrip && (
                <div className="mt-4 text-sm space-y-1 text-gray-400">
                  <div className="flex justify-between gap-10">
                    <span>Outbound</span>
                    <span className="text-white">
                      ${displayOutboundFare.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex justify-between gap-10">
                    <span>Return</span>
                    <span className="text-white">
                      ${displayReturnFare.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="text-right text-xs text-gray-400 space-y-2">

              <div>
                <p className="text-[#D4AF37] font-semibold">Outbound</p>

                <p>
                  Distance: {displayOutboundDistance.toFixed(2)} mi
                </p>

                <p>
                  Base: $
                  {Number(outboundEstimate.basePrice || 0).toFixed(2)}
                </p>

                <p>
                  Duration: {outboundEstimate.durationText || "--"}
                </p>

                <p>
                  With Traffic: {outboundEstimate.trafficDurationText || "--"}
                </p>

                <p className="text-white font-semibold">
                  Total: $
                  {displayOutboundFare.toFixed(2)}
                </p>
              </div>

              {isRoundTrip && (
                <div className="pt-3 border-t border-[#333]">

                  <p className="text-[#D4AF37] font-semibold">
                    Return
                  </p>

                  <p>
                    <strong>Return Distance:</strong>{" "}
                    {displayReturnDistance.toFixed(2)} mi
                  </p>

                  <hr className="border-[#2a2a2a] my-3" />
                  <p>
                    <strong>Total Distance:</strong>{" "}
                    {displayDistance.toFixed(2)} mi
                  </p>

                  <p>
                    <strong>Total Duration:</strong>{" "}
                    {Math.floor(totalDuration / 60)} hr{" "}
                    {totalDuration % 60} min
                  </p>

                  <p>
                    Base: $
                    {Number(returnEstimate.basePrice || 0).toFixed(2)}
                  </p>

                  <p>
                    Duration: {returnEstimate.durationText || "--"}
                  </p>

                  <p>
                    With Traffic: {returnEstimate.trafficDurationText || "--"}
                  </p>

                  <p className="text-white font-semibold">
                    Total: $
                    {displayReturnFare.toFixed(2)}
                  </p>

                </div>
              )}

            </div>
          </div>
        </div>
        {/* LEFT SIDE - HERO CAR */}
        <div className="space-y-6">

          {/* RIDE INFO */}
          {/* RIDE INFO */}
          <div className="bg-[#141414] p-6 rounded-2xl border border-[#2a2a2a]">
            <h3 className="text-lg font-semibold mb-4 text-[#D4AF37]">
              Trip Summary
            </h3>

            <div className="space-y-2 text-sm text-gray-300">

              <p>
                <strong>Service:</strong> {serviceLabel}
              </p>

              <p>
                <strong>Pickup:</strong> {rideInfo.pickupLocation}
              </p>

              <p>
                <strong>Drop-off:</strong> {rideInfo.dropoffLocation}
              </p>

              <p>
                <strong>Pickup Date:</strong>{" "}
                {new Date(rideInfo.pickupDate).toLocaleString()}
              </p>

              {isRoundTrip && (
                <>
                  <p>
                    <strong>Return Pickup:</strong>{" "}
                    {rideInfo.returnPickupLocation}
                  </p>

                  <p>
                    <strong>Return Drop-off:</strong>{" "}
                    {rideInfo.returnDropoffLocation}
                  </p>

                  <p>
                    <strong>Return Date:</strong>{" "}
                    {new Date(rideInfo.returnDate).toLocaleString()}
                  </p>

                  <p>
                    <strong>Return Distance:</strong>{" "}
                    {displayReturnDistance.toFixed(2)} mi
                  </p>
                </>
              )}

              <hr className="border-[#2a2a2a] my-3" />

              <p>
                <strong>Passengers:</strong> {rideInfo.passengers || 1}
              </p>

              <p>
                <strong>Luggage:</strong> {rideInfo.luggage || 0}
              </p>
              <p>
                <strong>
                  {isRoundTrip ? "Outbound Distance" : "Trip Distance"}:
                </strong>{" "}
                {displayOutboundDistance.toFixed(2)} mi
              </p>

              {rideInfo.specialRequests ? (
                <p>
                  <strong>Additional requirements:</strong>{" "}
                  {rideInfo.specialRequests}
                </p>
              ) : null}

            </div>
          </div>

          {/* BOOKING & PAYMENT INFORMATION */}
          <div className="bg-[#141414] p-6 rounded-2xl border border-[#2a2a2a]">
            <h3 className="text-lg font-semibold mb-4 text-[#D4AF37]">
              Booking &amp; Payment Information
            </h3>
            <ul className="list-disc space-y-2 pl-5 text-sm text-gray-300">
              <li>
                Full payment is required before a reservation is confirmed.
              </li>
              <li>
                After you confirm, the vehicle is held for 15 minutes to start checkout. Once checkout starts, you have 30 minutes to complete payment.
              </li>
              <li>
                Unpaid bookings expire automatically and release the vehicle.
              </li>
              <li>
                Your total is calculated and validated by our server from the route distance and selected vehicle before payment; the amount shown here is the amount sent to Stripe or PayPal.
              </li>
              <li>
                Unpaid pending bookings can be cancelled online from My Bookings or the guest booking page. Paid bookings cannot be cancelled online; contact our team for assistance.
              </li>
            </ul>
            <p className="mt-4 text-sm text-gray-400">
              Review our{" "}
              <Link to="/policies" className="text-[#D4AF37] underline">
                booking &amp; payment policy
              </Link>{" "}
              or call{" "}
              <a href="tel:+14044053738" className="text-[#D4AF37] underline">
                (404) 405-3738
              </a>{" "}
              with any questions.
            </p>
          </div>

          {/* PASSENGER INFO */}
          <div className="bg-[#141414] p-6 rounded-2xl border border-[#2a2a2a]">
            <h3 className="text-lg font-semibold mb-4 text-[#D4AF37]">
              {isGuest ? "Guest Contact Details" : "Passenger Details"}
            </h3>

            {isRegisteredCustomer ? (
              <div className="space-y-2 text-sm text-gray-300">
                <p>
                  {user?.name ||
                    [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
                    "Customer"}
                </p>
                <p>{user?.email}</p>
                <p>{user?.phone}</p>
              </div>
            ) : bookingReady ? (
              <p className="text-gray-300 text-sm">
                Your contact details are saved with this guest booking. No account is required.
              </p>
            ) : (
              <div className="space-y-4">
                <p className="text-gray-400 text-sm">
                  Book as a guest without creating an account. We’ll send your confirmation and trip updates to these details.
                </p>
                <div>
                  <label htmlFor="guest-full-name" className="mb-1 block text-sm text-gray-300">
                    Full name
                  </label>
                  <input
                    id="guest-full-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={120}
                    value={guestDetails.fullName}
                    onChange={(event) => {
                      setGuestDetails((prev) => ({ ...prev, fullName: event.target.value }));
                      setContactErrors((prev) => ({ ...prev, fullName: "" }));
                    }}
                    aria-invalid={Boolean(contactErrors.fullName)}
                    aria-describedby={contactErrors.fullName ? "guest-full-name-error" : undefined}
                    className="w-full rounded-lg border border-[#2a2a2a] bg-[#0f0f0f] p-3 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                  {contactErrors.fullName && (
                    <p id="guest-full-name-error" role="alert" className="mt-1 text-xs text-red-300">
                      {contactErrors.fullName}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="guest-email" className="mb-1 block text-sm text-gray-300">
                    Email
                  </label>
                  <input
                    id="guest-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={guestDetails.email}
                    onChange={(event) => {
                      setGuestDetails((prev) => ({ ...prev, email: event.target.value }));
                      setContactErrors((prev) => ({ ...prev, email: "" }));
                    }}
                    aria-invalid={Boolean(contactErrors.email)}
                    aria-describedby={contactErrors.email ? "guest-email-error" : undefined}
                    className="w-full rounded-lg border border-[#2a2a2a] bg-[#0f0f0f] p-3 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                  {contactErrors.email && (
                    <p id="guest-email-error" role="alert" className="mt-1 text-xs text-red-300">
                      {contactErrors.email}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="guest-phone" className="mb-1 block text-sm text-gray-300">
                    Phone
                  </label>
                  <input
                    id="guest-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    required
                    maxLength={32}
                    value={guestDetails.phone}
                    onChange={(event) => {
                      setGuestDetails((prev) => ({ ...prev, phone: event.target.value }));
                      setContactErrors((prev) => ({ ...prev, phone: "" }));
                    }}
                    aria-invalid={Boolean(contactErrors.phone)}
                    aria-describedby={contactErrors.phone ? "guest-phone-error" : undefined}
                    className="w-full rounded-lg border border-[#2a2a2a] bg-[#0f0f0f] p-3 text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                  {contactErrors.phone && (
                    <p id="guest-phone-error" role="alert" className="mt-1 text-xs text-red-300">
                      {contactErrors.phone}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {isRegisteredCustomer && !bookingId && hasAvailableRewards && (
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#2a2a2a] bg-[#141414] p-4">
              <div>
                <h3 className="text-lg font-semibold text-[#D4AF37]">Rewards</h3>
                <p className="text-sm text-gray-400">
                  {selectedReward
                    ? `Selected: ${selectedReward.title}`
                    : "Apply an available free ride before confirming."}
                </p>
                {selectedReward && (
                  <button
                    type="button"
                    onClick={() => setSelectedRewardId(null)}
                    className="mt-2 text-sm text-gray-300 underline"
                  >
                    Remove reward
                  </button>
                )}
              </div>
              <RewardsIcon
                onSelectReward={(reward) => {
                  setSelectedRewardId(reward._id);
                  toast.success(`${reward.title} selected.`);
                }}
                selectedRewardId={selectedRewardId}
              />
            </div>
          )}

          {/* Confirm Booking Button */}
          {!bookingReady && (
            <>
              <button
                type="button"
                onClick={() => handleBookingConfirm()}
                disabled={loading || restoringGuestBooking || bookingLoadError}
                aria-busy={loading || restoringGuestBooking}
                className="lc-button min-h-14 w-full rounded-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                {restoringGuestBooking
                  ? "Restoring booking..."
                  : loading
                    ? "Creating booking..."
                    : bookingLoadError
                      ? "Booking needs attention"
                      : "Confirm Booking"}
              </button>
              {restoringGuestBooking && (
                <p role="status" className="text-center text-sm text-gray-400">
                  Restoring secure access to your saved booking…
                </p>
              )}
              {bookingLoadError && (
                <div className="text-center text-sm text-gray-300">
                  <p>
                    {bookingId
                      ? "Your booking was created, but checkout could not be prepared. Retry setup or open booking status."
                      : "Your saved booking could not be restored into this checkout."}
                  </p>
                  {bookingId && (
                    <button
                      type="button"
                      onClick={retryBookingSetup}
                      disabled={loading}
                      className="mt-2 block w-full text-[#D4AF37] underline disabled:opacity-60"
                    >
                      {loading ? "Retrying booking setup..." : "Retry booking setup"}
                    </button>
                  )}
                  {isGuest && (
                    <button
                      type="button"
                      onClick={() => navigate("/guest-booking")}
                      className="mt-2 block w-full text-[#D4AF37] underline"
                    >
                      Open guest booking status
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate("/reserve")}
                    className="mt-2 block w-full text-gray-300 underline"
                  >
                    Start a new reservation
                  </button>
                </div>
              )}
            </>
          )}

          {/* Payment Options */}
          {bookingReady && Number(finalQuote?.pricing?.totalFare) > 0 && (
            <div className="mt-6 space-y-4">
              <h3 className="text-lg font-semibold text-[#D4AF37]">
                Choose Payment Method
              </h3>

              <button
                type="button"
                onClick={handleStripePayment}
                disabled={startingPayment}
                aria-busy={startingPayment}
                className="min-h-14 w-full rounded-sm border border-[#635BFF] bg-[#635BFF] px-5 py-4 font-semibold text-white transition hover:bg-[#5149e6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {startingPayment ? "Starting Stripe checkout..." : "Pay with Stripe"}
              </button>
              <div className="mt-8">
                <PayPalButton
                  bookingId={bookingId}
                  token={isRegisteredCustomer ? authToken : guestAccess?.guestAccessToken}
                  onAuthExpired={handleAuthExpired}
                  onError={(message) => toast.error(message)}
                />
              </div>
            </div>
          )}

        </div>



      </div>
      </div>
    </main>
  );
}

export default FinalDetails;
