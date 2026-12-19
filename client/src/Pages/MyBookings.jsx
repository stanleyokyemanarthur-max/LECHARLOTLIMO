import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { motion as Motion } from "framer-motion";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { CalendarDays, CarFront, MapPin, RefreshCw } from "lucide-react";

import { API_ORIGIN } from "../config/api";
import { getBookingServiceLabel } from "../data/bookingServices";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminErrorState,
  AdminPageHeader,
} from "./admin/ui";
import AdminThemeSwitcher from "./admin/theme/AdminThemeSwitcher";
import { AdminThemeProvider } from "./admin/theme/AdminThemeProvider";
import NotificationBell from "../Components/NotificationBell";
import {
  CUSTOMER_THEME_STORAGE_KEY,
  getUserThemeStorageKey,
} from "./admin/theme/adminTheme";
import "./admin/admin-design-system.css";

const API_BASE = API_ORIGIN;

const formatDate = (value) =>
  dayjs(value).isValid() ? dayjs(value).format("MMM DD, YYYY h:mm A") : "Date unavailable";

const statusVariant = (status) => {
  if (["confirmed", "completed"].includes(status)) return "success";
  if (["pending", "awaiting_payment", "processing"].includes(status)) return "warning";
  if (status === "enroute") return "info";
  if (["cancelled", "expired"].includes(status)) return "danger";
  return "neutral";
};

const paymentVariant = (paymentStatus) => {
  if (paymentStatus === "paid") return "success";
  if (["pending", "awaiting_payment", "processing"].includes(paymentStatus)) return "warning";
  if (["cancelled", "failed"].includes(paymentStatus)) return "danger";
  if (paymentStatus === "refunded") return "info";
  return "neutral";
};

const bookingGroup = (booking) => {
  if (booking.status === "completed") return "completed";
  if (["cancelled", "expired"].includes(booking.status)) return "cancelled";
  return "upcoming";
};

function MyBookingsContent() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelingId, setCancelingId] = useState(null);
  const [activeGroup, setActiveGroup] = useState("upcoming");
  const [searchParams, setSearchParams] = useSearchParams();
  const [highlightedId, setHighlightedId] = useState(null);
  const lastFocusedRef = useRef(null);
  const navigate = useNavigate();
  const { token } = useSelector((state) => state.auth);
  const focusedBookingId = searchParams.get("booking");

  const fetchBookings = useCallback(
    async ({ showLoading = false } = {}) => {
      if (!token) {
        setLoading(false);
        setError("Your customer session is unavailable. Sign in again to continue.");
        return;
      }

      if (showLoading) setLoading(true);
      try {
        const response = await fetch(`${API_BASE}/api/bookings/my-bookings`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.message || data?.error || "Bookings could not be loaded.");
        }
        if (!Array.isArray(data)) throw new Error("Unexpected bookings response.");
        setBookings(data);
        setError("");
      } catch (requestError) {
        setError(requestError.message || "Bookings could not be loaded.");
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return undefined;
    }

    fetchBookings({ showLoading: true });
    const interval = window.setInterval(() => fetchBookings(), 30000);
    return () => window.clearInterval(interval);
  }, [fetchBookings, token, navigate]);

  useEffect(() => {
    if (!focusedBookingId) {
      lastFocusedRef.current = null;
      setHighlightedId(null);
      return undefined;
    }
    const target = bookings.find(
      (booking) =>
        String(booking._id) === focusedBookingId ||
        String(booking.bookingNumber) === focusedBookingId,
    );
    if (!target || lastFocusedRef.current === focusedBookingId) return undefined;

    lastFocusedRef.current = focusedBookingId;
    setActiveGroup(bookingGroup(target));
    setHighlightedId(target._id);
    const scrollTimer = window.setTimeout(() => {
      document
        .getElementById(`booking-${target._id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => window.clearTimeout(scrollTimer);
  }, [bookings, focusedBookingId]);

  const clearFocusedBooking = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("booking");
    setSearchParams(next, { replace: true });
    setHighlightedId(null);
    lastFocusedRef.current = null;
  };

  const cancelBooking = async (id) => {
    if (!window.confirm("Are you sure you want to cancel this booking?")) return;

    setCancelingId(id);
    try {
      const response = await fetch(`${API_BASE}/api/bookings/${id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (response.ok) {
        alert("Booking cancelled successfully!");
        setBookings((current) =>
          current.map((booking) =>
            booking._id === id ? { ...booking, status: "cancelled" } : booking,
          ),
        );
      } else {
        alert(data?.error || data?.message || "Failed to cancel booking");
      }
    } catch (requestError) {
      alert(requestError.message || "An error occurred while cancelling booking.");
    } finally {
      setCancelingId(null);
    }
  };

  const completePayment = async (bookingId) => {
    try {
      const response = await fetch(`${API_BASE}/api/payments/create-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bookingId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to start payment.");
      window.location.href = data.url;
    } catch (requestError) {
      alert(requestError.message || "Unable to start payment.");
    }
  };

  const stateLine = (booking) => {
    const paymentStatus = booking.paymentStatus || "pending";
    if (booking.status !== "pending") return null;
    if (booking.freeReason === "reward") return "Free (Reward) — awaiting confirmation";
    if (booking.freeReason === "admin") return "Free (Admin) — awaiting confirmation";
    if (booking.freeReason) return "Free booking — awaiting confirmation";
    if (paymentStatus === "paid") return "Paid — awaiting confirmation";
    if (paymentStatus === "awaiting_payment") return "Awaiting payment — booking not confirmed";
    if (paymentStatus === "processing") return "Payment processing — booking not confirmed";
    if (paymentStatus === "failed") return "Payment failed — booking not confirmed";
    if (paymentStatus === "pending") return "Payment pending — booking not confirmed";
    return "Pending — booking not confirmed";
  };

  const canCancel = (booking) => {
    const paymentStatus = booking.paymentStatus || "pending";
    return booking.status === "pending" && paymentStatus !== "paid" && booking.isPaid !== true;
  };

  const groupCounts = useMemo(
    () => ({
      upcoming: bookings.filter((booking) => bookingGroup(booking) === "upcoming").length,
      completed: bookings.filter((booking) => bookingGroup(booking) === "completed").length,
      cancelled: bookings.filter((booking) => bookingGroup(booking) === "cancelled").length,
    }),
    [bookings],
  );
  const visibleBookings = useMemo(
    () =>
      bookings
        .filter((booking) => bookingGroup(booking) === activeGroup)
        .sort(
          (a, b) =>
            new Date(a.pickupDate).getTime() - new Date(b.pickupDate).getTime(),
        ),
    [activeGroup, bookings],
  );

  if (loading) {
    return (
      <div className="admin-app mt-20 px-4 py-10 sm:px-8" role="status">
        <div className="mx-auto max-w-7xl">
          <p className="mb-6 text-[var(--admin-text-muted)]">Loading your bookings…</p>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-72 animate-pulse rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-app mt-20 min-h-screen px-4 py-8 sm:px-8 sm:py-12 lg:px-[8%]">
      <div className="mx-auto max-w-7xl">
        <AdminPageHeader
          eyebrow="Your journeys"
          title="My bookings"
          description="Review upcoming rides, trip details, and the status of your reservations."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <AdminButton
                variant="secondary"
                leftIcon={<RefreshCw size={15} />}
                onClick={() => fetchBookings({ showLoading: true })}
              >
                Refresh
              </AdminButton>
              <AdminThemeSwitcher label="Customer theme" />
              <NotificationBell role="customer" />
            </div>
          }
        />

        {error && bookings.length > 0 && (
          <AdminErrorState
            title="Bookings may be out of date"
            description={error}
            onRetry={() => fetchBookings({ showLoading: true })}
            className="mb-6"
          />
        )}
        {error && bookings.length === 0 && (
          <AdminErrorState
            title="Bookings could not be loaded"
            description={error}
            onRetry={() => fetchBookings({ showLoading: true })}
            className="mb-6"
          />
        )}

        {bookings.length === 0 ? (
          !error && (
            <AdminCard>
              <AdminEmptyState
                title="You have no bookings yet"
                description="Explore the fleet and plan your next journey with Le Charlot."
                icon={CarFront}
                action={
                  <AdminButton onClick={() => navigate("/fleet")}>
                    Browse vehicles
                  </AdminButton>
                }
              />
            </AdminCard>
          )
        ) : (
          <>
            <nav
              aria-label="Booking status filters"
              className="mb-6 flex flex-wrap gap-2"
            >
              {[
                { id: "upcoming", label: "Upcoming" },
                { id: "completed", label: "Completed" },
                { id: "cancelled", label: "Cancelled / expired" },
              ].map((group) => (
                <button
                  type="button"
                  key={group.id}
                  aria-pressed={activeGroup === group.id}
                  onClick={() => setActiveGroup(group.id)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition ${
                    activeGroup === group.id
                      ? "border-[var(--admin-gold-border)] bg-[var(--admin-gold-soft)] text-[var(--admin-gold-strong)]"
                      : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-hover)]"
                  }`}
                >
                  {group.label}
                  <span className="text-xs opacity-75">{groupCounts[group.id]}</span>
                </button>
              ))}
            </nav>

            {focusedBookingId && highlightedId && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--admin-gold-border)] bg-[var(--admin-gold-soft)] px-4 py-2 text-xs text-[var(--admin-gold-strong)]">
                <span>Showing the booking linked from your notification.</span>
                <AdminButton
                  variant="ghost"
                  size="sm"
                  onClick={clearFocusedBooking}
                >
                  Clear focus
                </AdminButton>
              </div>
            )}

            {visibleBookings.length === 0 ? (
              <AdminCard>
                <AdminEmptyState
                  title={`No ${activeGroup === "cancelled" ? "cancelled or expired" : activeGroup} bookings`}
                  description="Bookings in this category will appear here."
                  icon={CalendarDays}
                />
              </AdminCard>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {visibleBookings.map((booking, index) => {
                  const paymentStatus = booking.paymentStatus || "pending";
                  const message = stateLine(booking);
                  const vehicleName =
                    booking.carSnapshot?.name || booking.car?.name || "Vehicle";
                  const image = booking.carSnapshot?.image || booking.car?.image;
                  return (
                    <Motion.div
                      key={booking._id || index}
                      id={`booking-${booking._id}`}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.2) }}
                    >
                      <AdminCard
                        flush
                        className={`h-full overflow-hidden ${
                          highlightedId === booking._id
                            ? "ring-2 ring-[var(--admin-gold)]"
                            : ""
                        }`}
                      >
                        {image && (
                          <img
                            src={image}
                            alt={vehicleName}
                            className="h-44 w-full object-cover"
                            loading="lazy"
                          />
                        )}
                        <div className="admin-card__body space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs uppercase tracking-[0.12em] text-[var(--admin-text-subtle)]">
                                {booking.bookingNumber || "Reservation"}
                              </p>
                              <h2 className="mt-1 break-words text-lg font-semibold text-[var(--admin-text)]">
                                {vehicleName}
                              </h2>
                              {(booking.carSnapshot?.type || booking.car?.type) && (
                                <p className="mt-1 text-sm text-[var(--admin-text-muted)]">
                                  {booking.carSnapshot?.type || booking.car?.type}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-2">
                              <AdminBadge variant={statusVariant(booking.status)} dot>
                                {(booking.status || "pending").replace(/_/g, " ")}
                              </AdminBadge>
                              <AdminBadge variant={paymentVariant(paymentStatus)}>
                                {paymentStatus.replace(/_/g, " ")}
                              </AdminBadge>
                            </div>
                          </div>

                          {message && (
                            <p className="rounded-lg border border-[var(--admin-gold-border)] bg-[var(--admin-gold-soft)] px-3 py-2 text-sm text-[var(--admin-gold-strong)]">
                              {message}
                            </p>
                          )}

                          <div className="space-y-3 text-sm">
                            <p className="text-[var(--admin-text-muted)]">
                              <span className="text-[var(--admin-text-subtle)]">Service · </span>
                              {booking.serviceLabel || getBookingServiceLabel(booking.serviceType)}
                            </p>
                            <div className="flex items-start gap-2">
                              <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                              <p className="break-words text-[var(--admin-text-muted)]">
                                <span className="text-[var(--admin-text-subtle)]">Pickup · </span>
                                {booking.pickupLocation}
                              </p>
                            </div>
                            <div className="flex items-start gap-2">
                              <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                              <p className="break-words text-[var(--admin-text-muted)]">
                                <span className="text-[var(--admin-text-subtle)]">Destination · </span>
                                {booking.dropoffLocation}
                              </p>
                            </div>
                            <div className="flex items-start gap-2">
                              <CalendarDays className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                              <p className="text-[var(--admin-text-muted)]">
                                {formatDate(booking.pickupDate)}
                              </p>
                            </div>
                            <p className="text-[var(--admin-text-muted)]">
                              {booking.tripType === "roundTrip" ? "Round trip" : "One way"}
                              {booking.passengers ? ` · ${booking.passengers} passengers` : ""}
                            </p>
                          </div>

                          {booking.tripType === "roundTrip" && booking.returnTrip && (
                            <div className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3 text-sm">
                              <p className="font-medium text-[var(--admin-text)]">Return trip</p>
                              <p className="mt-1 break-words text-[var(--admin-text-muted)]">
                                {booking.returnTrip.pickupLocation} → {booking.returnTrip.dropoffLocation}
                              </p>
                              <p className="mt-1 text-[var(--admin-text-muted)]">
                                {formatDate(booking.returnTrip.pickupDate)}
                              </p>
                            </div>
                          )}

                          <p className="border-t border-[var(--admin-border)] pt-4 text-lg font-semibold text-[var(--admin-text)]">
                            Total{" "}
                            <span className="text-[var(--admin-gold)]">
                              ${Number(booking.pricing?.totalFare ?? booking.totalPrice ?? 0).toFixed(2)}
                            </span>
                          </p>

                          <div className="space-y-2">
                            {booking.status === "pending" &&
                              booking.paymentStatus === "awaiting_payment" &&
                              booking.isPaid !== true && (
                                <AdminButton
                                  variant="primary"
                                  className="admin-button--block"
                                  onClick={() => completePayment(booking._id)}
                                >
                                  Complete payment
                                </AdminButton>
                              )}
                            {canCancel(booking) && (
                              <AdminButton
                                variant="danger"
                                className="admin-button--block"
                                loading={cancelingId === booking._id}
                                disabled={cancelingId === booking._id}
                                onClick={() => cancelBooking(booking._id)}
                              >
                                Cancel booking
                              </AdminButton>
                            )}
                          </div>
                        </div>
                      </AdminCard>
                    </Motion.div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function MyBookings() {
  const userId = useSelector((state) => state.auth.userInfo?._id);
  const storageKey = getUserThemeStorageKey(CUSTOMER_THEME_STORAGE_KEY, userId);

  return (
    <AdminThemeProvider key={storageKey} storageKey={storageKey}>
      <MyBookingsContent />
    </AdminThemeProvider>
  );
}
