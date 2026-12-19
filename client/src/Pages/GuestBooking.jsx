import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion as Motion } from "framer-motion";
import dayjs from "dayjs";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CreditCard,
  Home,
  Luggage,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  Users,
} from "lucide-react";
import { API_ORIGIN } from "../config/api";
import { getBookingServiceLabel } from "../data/bookingServices";
import PayPalButton from "../Components/PayPalButtons";
import {
  clearGuestBookingAccess,
  getGuestBookingHeaders,
  loadGuestBookingAccess,
} from "../utils/guestBookingSession";
import { formatRelativeTime } from "../utils/relativeTime";

const formatDateTime = (value) =>
  value ? dayjs(value).format("MMM D, YYYY h:mm A") : "—";

const formatStatus = (value) =>
  value ? value.replace(/_/g, " ") : "pending";

const pageClasses =
  "min-h-screen mt-20 bg-[#121212] px-4 py-10 text-white sm:px-8 sm:py-14";

const cardClasses =
  "mx-auto w-full max-w-4xl rounded-2xl border border-[#2a2a2a] bg-[#1a1a1a] p-6 shadow-xl sm:p-8";

function GuestBooking() {
  const navigate = useNavigate();
  const [access] = useState(loadGuestBookingAccess);
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const [updates, setUpdates] = useState([]);
  const [updatesLoading, setUpdatesLoading] = useState(true);
  const [updatesError, setUpdatesError] = useState("");
  const updatesInFlightRef = useRef(false);

  const handleAuthExpired = useCallback(() => {
    clearGuestBookingAccess();
    navigate("/reserve", {
      replace: true,
      state: {
        message:
          "Your guest booking access has expired or is no longer valid. Please start a new reservation or contact us for help.",
      },
    });
  }, [navigate]);

  const loadUpdates = useCallback(
    async ({ signal } = {}) => {
      if (!access || updatesInFlightRef.current) return;
      updatesInFlightRef.current = true;
      try {
        const res = await fetch(
          `${API_ORIGIN}/api/bookings/${encodeURIComponent(access.bookingId)}/updates`,
          {
            headers: getGuestBookingHeaders(access),
            ...(signal ? { signal } : {}),
          },
        );
        if (res.status === 401) {
          handleAuthExpired();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || "Unable to load booking updates.");
        }
        setUpdates(Array.isArray(data.notifications) ? data.notifications : []);
        setUpdatesError("");
      } catch (err) {
        if (err.name === "AbortError") return;
        setUpdatesError("Booking updates could not be loaded.");
      } finally {
        updatesInFlightRef.current = false;
        setUpdatesLoading(false);
      }
    },
    [access, handleAuthExpired],
  );

  useEffect(() => {
    if (!access) {
      setUpdatesLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setUpdatesLoading(true);
    loadUpdates({ signal: controller.signal });
    const interval = window.setInterval(() => loadUpdates(), 30000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [access, loadUpdates]);

  useEffect(() => {
    window.scrollTo(0, 0);

    if (!access) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");

    fetch(`${API_ORIGIN}/api/bookings/${encodeURIComponent(access.bookingId)}`, {
      headers: getGuestBookingHeaders(access),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 401) {
          handleAuthExpired();
          return null;
        }
        if (!res.ok) throw new Error("Unable to load this guest booking.");
        return res.json();
      })
      .then((data) => {
        if (cancelled || !data) return;
        if (!data.booking) {
          setLoadError("This guest booking could not be found.");
          return;
        }
        setBooking(data.booking);
      })
      .catch((err) => {
        if (cancelled || err.name === "AbortError") return;
        setLoadError("We could not load this guest booking. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [access, handleAuthExpired, loadAttempt]);

  const resumeStripePayment = async () => {
    if (!booking || pendingAction) return;

    setPendingAction("stripe");
    setActionError("");
    try {
      const res = await fetch(`${API_ORIGIN}/api/payments/create-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getGuestBookingHeaders(access),
        },
        body: JSON.stringify({ bookingId: booking._id }),
      });

      if (res.status === 401) {
        handleAuthExpired();
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Unable to resume payment.");
      }
      if (!data?.url) throw new Error("Payment checkout could not be started.");

      window.location.assign(data.url);
    } catch (err) {
      setActionError(err.message || "Unable to resume payment. Please try again.");
    } finally {
      setPendingAction(null);
    }
  };

  const cancelBooking = async () => {
    if (!booking || pendingAction) return;
    if (!window.confirm("Are you sure you want to cancel this unpaid booking?")) {
      return;
    }

    setPendingAction("cancel");
    setActionError("");
    try {
      const res = await fetch(
        `${API_ORIGIN}/api/bookings/${encodeURIComponent(booking._id)}/cancel`,
        {
          method: "POST",
          headers: getGuestBookingHeaders(access),
        },
      );

      if (res.status === 401) {
        handleAuthExpired();
        return;
      }

      const data = await res.json();
      if (res.status === 409) {
        setActionError(
          "This booking has already been paid and cannot be cancelled without a verified refund. Please contact our team for assistance.",
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data?.error || "Unable to cancel this booking.");
      }

      setBooking(
        data?.booking || {
          ...booking,
          status: "cancelled",
          paymentStatus: "cancelled",
        },
      );
    } catch (err) {
      setActionError(err.message || "Unable to cancel this booking. Please try again.");
    } finally {
      setPendingAction(null);
    }
  };

  if (loading) {
    return (
      <main className={`${pageClasses} flex items-center justify-center`}>
        <p className="text-gray-300" role="status">
          Loading your guest booking...
        </p>
      </main>
    );
  }

  if (!access || loadError) {
    return (
      <main className={pageClasses}>
        <Motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          className={`${cardClasses} max-w-2xl text-center`}
        >
          <ShieldAlert className="mx-auto mb-5 h-16 w-16 text-[#D4AF37]" />
          <h1 className="mb-3 text-2xl font-bold font-bricolage sm:text-3xl">
            {loadError ? "Guest Booking Unavailable" : "No Guest Booking Access"}
          </h1>
          <p className="mb-7 text-gray-400">
            {loadError ||
              "This browser session cannot access a guest booking. Access is limited to the browser that created the reservation."}
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            {loadError && access ? (
              <button
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 font-semibold text-black transition hover:bg-[#e2c56f]"
              >
                Try Again <ArrowRight className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate("/reserve")}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 font-semibold text-black transition hover:bg-[#e2c56f]"
              >
                Start a Reservation <ArrowRight className="h-5 w-5" />
              </button>
            )}
            <Link
              to="/"
              className="flex items-center justify-center gap-2 rounded-lg border border-gray-600 px-6 py-3 font-semibold text-white transition hover:bg-gray-800"
            >
              <Home className="h-5 w-5" /> Back to Home
            </Link>
          </div>
        </Motion.section>
      </main>
    );
  }

  const displayTotal = Number(booking.pricing?.totalFare ?? booking.totalPrice ?? 0);
  const isUnpaid = booking.paymentStatus !== "paid" && !booking.isPaid;
  const canResumePayment =
    booking.status === "pending" &&
    booking.paymentStatus === "awaiting_payment" &&
    isUnpaid;
  const canCancel = booking.status === "pending" && isUnpaid;
  const reference = booking.bookingNumber || booking._id;

  return (
    <main className={pageClasses}>
      <div className="mx-auto max-w-4xl">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 text-sm text-gray-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>

        <Motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          className={`${cardClasses} !mx-0`}
        >
          <div className="mb-7 flex flex-col gap-5 border-b border-[#2a2a2a] pb-7 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Guest Booking
              </p>
              <h1 className="text-2xl font-bold font-bricolage sm:text-3xl">
                Booking Reference
              </h1>
              <p className="mt-2 break-all font-mono text-sm text-gray-300">{reference}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1 text-xs font-semibold text-yellow-300 capitalize">
                {formatStatus(booking.status)}
              </span>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
                  booking.paymentStatus === "paid"
                    ? "border-green-500/30 bg-green-400/10 text-green-300"
                    : "border-yellow-500/30 bg-yellow-400/10 text-yellow-300"
                }`}
              >
                {formatStatus(booking.paymentStatus)}
              </span>
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h2 className="mb-4 text-lg font-semibold text-[#D4AF37]">Trip Summary</h2>
              <div className="space-y-4 text-sm text-gray-300">
                <div className="rounded-xl border border-[#2a2a2a] bg-[#111111] p-4">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Service</p>
                  <p className="font-semibold text-white">
                    {booking.serviceLabel || getBookingServiceLabel(booking.serviceType)}
                  </p>
                  <p className="mt-2 font-semibold text-white">
                    {booking.carSnapshot?.name || booking.car?.name || "Luxury Vehicle"}
                  </p>
                  <p className="mt-1 text-gray-400">
                    {booking.carSnapshot?.category || booking.car?.type || "Chauffeur Service"}
                  </p>
                </div>

                <div className="flex gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-gray-500">Pickup</p>
                    <p>{booking.pickupLocation}</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-gray-500">Dropoff</p>
                    <p>{booking.dropoffLocation}</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-gray-500">Pickup Date</p>
                    <p>{formatDateTime(booking.pickupDate)}</p>
                  </div>
                </div>

                {booking.tripType === "roundTrip" && booking.returnTrip && (
                  <div className="rounded-xl border border-[#2a2a2a] bg-[#111111] p-4">
                    <p className="mb-2 font-semibold text-white">Return Trip</p>
                    <p>{booking.returnTrip.pickupLocation}</p>
                    <p className="text-gray-400">to {booking.returnTrip.dropoffLocation}</p>
                    <p className="mt-2">{formatDateTime(booking.returnTrip.pickupDate)}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-5 pt-1">
                  <p className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-[#D4AF37]" />
                    {booking.passengers ?? 1} passengers
                  </p>
                  <p className="flex items-center gap-2">
                    <Luggage className="h-5 w-5 text-[#D4AF37]" />
                    {booking.luggage ?? 0} luggage
                  </p>
                </div>

                {booking.specialRequests && (
                  <div className="rounded-xl border border-[#2a2a2a] bg-[#111111] p-4">
                    <p className="text-xs uppercase tracking-wide text-gray-500">Additional requirements</p>
                    <p className="mt-1">{booking.specialRequests}</p>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[#2a2a2a] pt-4">
                  <span className="text-gray-400">Total</span>
                  <span className="text-2xl font-bold text-[#D4AF37]">
                    ${displayTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              {booking.guestDetails && (
                <div>
                  <h2 className="mb-3 text-lg font-semibold text-[#D4AF37]">Guest Contact</h2>
                  <div className="space-y-3 rounded-xl border border-[#2a2a2a] bg-[#111111] p-4 text-sm text-gray-300">
                    <p className="font-semibold text-white">{booking.guestDetails.fullName}</p>
                    {booking.guestDetails.email && (
                      <a
                        href={`mailto:${booking.guestDetails.email}`}
                        className="flex items-center gap-2 break-all transition hover:text-[#D4AF37]"
                      >
                        <Mail className="h-4 w-4 shrink-0" /> {booking.guestDetails.email}
                      </a>
                    )}
                    {booking.guestDetails.phone && (
                      <a
                        href={`tel:${booking.guestDetails.phone}`}
                        className="flex items-center gap-2 transition hover:text-[#D4AF37]"
                      >
                        <Phone className="h-4 w-4 shrink-0" /> {booking.guestDetails.phone}
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div>
                <h2 className="mb-3 text-lg font-semibold text-[#D4AF37]">Payment</h2>
                {canResumePayment ? (
                  <div className="space-y-4">
                    <p className="text-sm text-gray-400">
                      Your booking is awaiting payment. Choose a payment method to continue.
                    </p>
                    <button
                      type="button"
                      onClick={resumeStripePayment}
                      disabled={pendingAction === "stripe"}
                      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-5 py-3 font-semibold text-white transition hover:bg-[#5149e6] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <CreditCard className="h-5 w-5" />
                      {pendingAction === "stripe" ? "Starting Stripe Checkout..." : "Pay with Stripe"}
                    </button>
                    <PayPalButton
                      bookingId={booking._id}
                      token={access.guestAccessToken}
                      onAuthExpired={handleAuthExpired}
                      onError={setActionError}
                    />
                  </div>
                ) : (
                  <p className="rounded-xl border border-[#2a2a2a] bg-[#111111] p-4 text-sm text-gray-300">
                    {booking.paymentStatus === "paid"
                      ? "Payment received. No further payment is needed."
                      : booking.status === "cancelled"
                        ? "This booking was cancelled and cannot be paid online."
                        : booking.paymentStatus === "processing"
                          ? "Your payment is processing. Please check back shortly."
                          : "Online payment is not currently available for this booking. Please contact our team for assistance."}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 border-t border-[#2a2a2a] pt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#D4AF37]">Booking Updates</h2>
              {updatesLoading && (
                <span role="status" className="text-xs text-gray-400">
                  Loading updates...
                </span>
              )}
            </div>
            {updatesError && updates.length > 0 && (
              <p role="status" className="mb-3 text-xs text-yellow-300">
                {updatesError}
              </p>
            )}
            {updatesError && updates.length === 0 ? (
              <p
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
              >
                {updatesError}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setUpdatesLoading(true);
                    loadUpdates();
                  }}
                  className="font-semibold underline transition hover:text-white"
                >
                  Try again
                </button>
              </p>
            ) : updates.length === 0 ? (
              !updatesLoading && (
                <p className="rounded-xl border border-[#2a2a2a] bg-[#111111] p-4 text-sm text-gray-400">
                  Updates about payment, confirmation, driver assignment and schedule changes will appear here.
                </p>
              )
            ) : (
              <ul className="space-y-3">
                {updates.map((update) => (
                  <li
                    key={update.id}
                    className={`rounded-xl border p-4 ${
                      update.isRead
                        ? "border-[#2a2a2a] bg-[#111111]"
                        : "border-[#D4AF37]/40 bg-[#D4AF37]/10"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          update.isRead ? "bg-transparent" : "bg-[#D4AF37]"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-white">
                          {update.title}
                        </p>
                        <p className="mt-1 break-words text-sm text-gray-300">
                          {update.message}
                        </p>
                        <p className="mt-2 text-xs text-gray-500">
                          {formatRelativeTime(update.createdAt)}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {actionError && (
            <p role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
              {actionError}
            </p>
          )}

          {canCancel && (
            <div className="mt-8 border-t border-[#2a2a2a] pt-6">
              <button
                type="button"
                onClick={cancelBooking}
                disabled={pendingAction === "cancel"}
                className="w-full rounded-lg bg-red-600/80 px-5 py-3 font-semibold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              >
                {pendingAction === "cancel" ? "Cancelling..." : "Cancel Unpaid Booking"}
              </button>
              <p className="mt-3 text-xs text-gray-500">
                Paid bookings cannot be cancelled without a verified refund.
              </p>
            </div>
          )}

          {booking.paymentStatus === "paid" && booking.status === "pending" && (
            <p className="mt-6 rounded-xl border border-green-500/20 bg-green-500/10 p-4 text-sm text-green-300">
              Payment received. Your booking is awaiting dispatch confirmation.
            </p>
          )}
        </Motion.section>
      </div>
    </main>
  );
}

export default GuestBooking;
