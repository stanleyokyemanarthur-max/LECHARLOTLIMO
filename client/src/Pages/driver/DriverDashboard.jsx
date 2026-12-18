import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  CalendarDays,
  CarFront,
  CheckCircle2,
  Clock3,
  MapPin,
  RefreshCw,
  Users,
} from "lucide-react";

import { API_ORIGIN } from "../../config/api";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminErrorState,
  AdminPageHeader,
} from "../admin/ui";

const formatDateTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Scheduled time unavailable"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
};

const formatStatus = (value) =>
  String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const statusVariant = (status) => {
  if (["confirmed", "completed"].includes(status)) return "success";
  if (status === "enroute") return "info";
  if (status === "pending") return "warning";
  if (["cancelled", "expired"].includes(status)) return "danger";
  return "neutral";
};

const getCustomerContact = (booking) => ({
  name: booking.user?.name || booking.guestDetails?.fullName || "Guest",
  email: booking.user?.email || booking.guestDetails?.email || "Not provided",
  phone: booking.user?.phone || booking.guestDetails?.phone || "Not provided",
});

const getStatusOptions = (status) => {
  if (status === "confirmed") {
    return [
      { value: "confirmed", label: "Confirmed" },
      { value: "enroute", label: "En route" },
    ];
  }
  if (status === "enroute") {
    return [
      { value: "enroute", label: "En route" },
      { value: "completed", label: "Completed" },
    ];
  }
  return [];
};

function MetricCard({ label, value, icon: Icon, variant = "gold" }) {
  const MetricIcon = Icon;
  return (
    <AdminCard className="min-w-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-[var(--admin-text-muted)]">{label}</p>
          <p className="admin-kpi-value mt-2">{value}</p>
        </div>
        <span className={`admin-dashboard__metric-icon admin-dashboard__metric-icon--${variant}`}>
          <MetricIcon size={20} aria-hidden="true" />
        </span>
      </div>
    </AdminCard>
  );
}

function BookingStatusAction({ booking, updating, onStatusChange }) {
  const options = getStatusOptions(booking.status);
  if (!options.length) {
    return (
      <p className="text-xs text-[var(--admin-text-muted)]">
        {booking.status === "pending"
          ? "Awaiting admin confirmation"
          : "No further status actions"}
      </p>
    );
  }

  return (
    <label className="block">
      <span className="sr-only">Update status for booking {booking.bookingNumber || booking._id}</span>
      <select
        value={booking.status}
        disabled={updating}
        onChange={(event) => onStatusChange(booking._id, event.target.value)}
        className="min-h-10 w-full rounded-lg border border-[var(--admin-border-strong)] bg-[var(--admin-surface-elevated)] px-3 py-2 text-sm text-[var(--admin-text)] focus:border-[var(--admin-gold)]"
      >
        {options.map((option) => (
          <option value={option.value} key={option.value}>
            {updating ? "Updating…" : option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function RideDetails({ booking, onClose, updating, onStatusChange }) {
  const contact = getCustomerContact(booking);
  return (
    <AdminCard
      title={`Ride details${booking.bookingNumber ? ` · ${booking.bookingNumber}` : ""}`}
      action={
        <AdminButton variant="ghost" size="sm" onClick={onClose}>
          Close details
        </AdminButton>
      }
      className="mb-6"
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={18} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Pickup</p>
              <p className="mt-1 break-words text-[var(--admin-text)]">{booking.pickupLocation || "Not provided"}</p>
              {booking.flightNumber && (
                <p className="mt-1 text-sm text-[var(--admin-text-muted)]">Flight {booking.flightNumber}</p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={18} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Destination</p>
              <p className="mt-1 break-words text-[var(--admin-text)]">{booking.dropoffLocation || "Not provided"}</p>
            </div>
          </div>
          {booking.tripType === "roundTrip" && booking.returnTrip && (
            <div className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-4">
              <p className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Return trip</p>
              <p className="mt-2 break-words text-sm text-[var(--admin-text)]">
                {booking.returnTrip.pickupLocation} → {booking.returnTrip.dropoffLocation}
              </p>
              <p className="mt-1 text-sm text-[var(--admin-text-muted)]">
                {formatDateTime(booking.returnTrip.pickupDate)}
              </p>
            </div>
          )}
        </div>

        <dl className="grid content-start gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Passenger</dt>
            <dd className="mt-1 font-medium text-[var(--admin-text)]">{contact.name}</dd>
            <dd className="mt-1 break-all text-sm text-[var(--admin-text-muted)]">{contact.email}</dd>
            <dd className="text-sm text-[var(--admin-text-muted)]">{contact.phone}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Service</dt>
            <dd className="mt-1 font-medium text-[var(--admin-text)]">
              {booking.serviceLabel || formatStatus(booking.serviceType || "general")}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Vehicle</dt>
            <dd className="mt-1 font-medium text-[var(--admin-text)]">
              {booking.car?.name || booking.carSnapshot?.name || "Vehicle"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Pickup time</dt>
            <dd className="mt-1 text-[var(--admin-text)]">{formatDateTime(booking.pickupDate)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Passengers & luggage</dt>
            <dd className="mt-1 text-[var(--admin-text)]">
              {booking.passengers ?? 1} passengers · {booking.luggage ?? 0} bags
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Trip type</dt>
            <dd className="mt-1 text-[var(--admin-text)]">
              {booking.tripType === "roundTrip" ? "Round trip" : "One way"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Fare</dt>
            <dd className="mt-1 font-semibold text-[var(--admin-gold)]">
              ${Number(booking.pricing?.totalFare ?? booking.totalPrice ?? 0).toFixed(2)}
            </dd>
          </div>
        </dl>
      </div>
      {booking.specialRequests && (
        <div className="mt-6 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--admin-text-subtle)]">Special requests</p>
          <p className="mt-2 whitespace-pre-line text-sm text-[var(--admin-text)]">
            {booking.specialRequests}
          </p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--admin-border)] pt-4">
        <AdminBadge variant={statusVariant(booking.status)} dot>
          {formatStatus(booking.status)}
        </AdminBadge>
        <div className="w-full sm:w-56">
          <BookingStatusAction
            booking={booking}
            updating={updating}
            onStatusChange={onStatusChange}
          />
        </div>
      </div>
    </AdminCard>
  );
}

export default function DriverDashboard() {
  const { token, userInfo } = useSelector((state) => state.auth);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const fetchBookings = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError("Your driver session is unavailable. Sign in again to continue.");
      return;
    }

    setError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/bookings/driver`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!Array.isArray(data)) throw new Error("Unexpected booking response.");
      setBookings(data);
    } catch (requestError) {
      setError(
        requestError.response?.data?.error ||
          requestError.message ||
          "Ride assignments could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const handleStatusChange = async (id, newStatus) => {
    setUpdatingId(id);
    setActionError("");
    try {
      const { data } = await axios.put(
        `${API_ORIGIN}/api/bookings/${id}/status`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setBookings((current) =>
        current.map((booking) => (booking._id === id ? data : booking)),
      );
    } catch (requestError) {
      setActionError(
        requestError.response?.data?.error ||
          requestError.response?.data?.message ||
          "The ride status could not be updated. Please retry.",
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const sortedBookings = useMemo(
    () =>
      [...bookings].sort(
        (a, b) => new Date(a.pickupDate).getTime() - new Date(b.pickupDate).getTime(),
      ),
    [bookings],
  );
  const selectedBookingId = searchParams.get("booking");
  const selectedBooking = bookings.find(
    (booking) => booking._id === selectedBookingId,
  );

  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const upcomingCount = bookings.filter((booking) => {
    if (!["pending", "confirmed", "enroute"].includes(booking.status)) return false;
    if (booking.status === "enroute") return true;
    const pickupTime = new Date(booking.pickupDate).getTime();
    return Number.isFinite(pickupTime) && pickupTime >= now.getTime();
  }).length;
  const completedTodayCount = bookings.filter((booking) => {
    const pickupTime = new Date(booking.pickupDate).getTime();
    return (
      booking.status === "completed" &&
      Number.isFinite(pickupTime) &&
      pickupTime >= todayStart.getTime() &&
      pickupTime < tomorrowStart.getTime()
    );
  }).length;
  const pendingCount = bookings.filter((booking) => booking.status === "pending").length;

  const closeDetails = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("booking");
    setSearchParams(nextParams);
  };

  const openDetails = (id) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("booking", id);
    setSearchParams(nextParams);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl" role="status">
        <p className="mb-6 text-sm text-[var(--admin-text-muted)]">Loading your ride assignments…</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-28 animate-pulse rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)]" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl">
      <AdminPageHeader
        eyebrow="Daily operations"
        title={`Welcome${userInfo?.name ? `, ${userInfo.name}` : ""}`}
        description="Review your assigned rides, passenger details, and next operational actions."
        actions={
          <AdminButton
            variant="secondary"
            leftIcon={<RefreshCw size={15} />}
            onClick={fetchBookings}
          >
            Refresh
          </AdminButton>
        }
      />

      {error && bookings.length > 0 && (
        <AdminErrorState
          title="Assignments may be out of date"
          description={error}
          onRetry={fetchBookings}
          className="mb-6"
        />
      )}
      {error && bookings.length === 0 && (
        <AdminErrorState
          title="Ride assignments could not be loaded"
          description={error}
          onRetry={fetchBookings}
        />
      )}

      {!error && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Assigned bookings" value={bookings.length} icon={CarFront} />
          <MetricCard label="Upcoming & active rides" value={upcomingCount} icon={CalendarDays} variant="info" />
          <MetricCard label="Completed rides scheduled today" value={completedTodayCount} icon={CheckCircle2} variant="success" />
          <MetricCard label="Awaiting confirmation" value={pendingCount} icon={Clock3} variant="warning" />
        </div>
      )}

      {actionError && (
        <div className="mb-6">
          <AdminErrorState title="Ride status was not updated" description={actionError} />
        </div>
      )}

      {selectedBooking && (
        <RideDetails
          booking={selectedBooking}
          onClose={closeDetails}
          updating={updatingId === selectedBooking._id}
          onStatusChange={handleStatusChange}
        />
      )}
      {selectedBookingId && !selectedBooking && !loading && (
        <div className="mb-6">
          <AdminErrorState
            title="This booking is not in your current assignments"
            description="It may have been reassigned or removed. Only rides assigned to your driver account are available here."
            onRetry={fetchBookings}
          />
        </div>
      )}

      <AdminCard
        title="Your ride assignments"
        description="Upcoming rides appear first. Open a booking for the complete trip sheet and available actions."
      >
        {sortedBookings.length === 0 ? (
          <AdminEmptyState
            title="No rides assigned yet"
            description="New assignments from your operations team will appear here and in your notifications."
            icon={CarFront}
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {sortedBookings.map((booking) => {
              const contact = getCustomerContact(booking);
              const vehicle = booking.car?.name || booking.carSnapshot?.name || "Vehicle";
              const image = booking.car?.image || booking.carSnapshot?.image;
              return (
                <article
                  key={booking._id}
                  className="overflow-hidden rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface-elevated)] transition hover:border-[var(--admin-gold-border)]"
                >
                  {image && (
                    <img
                      src={image}
                      alt={vehicle}
                      className="h-40 w-full object-cover"
                      loading="lazy"
                    />
                  )}
                  <div className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs uppercase tracking-[0.14em] text-[var(--admin-text-subtle)]">
                          {booking.bookingNumber || "Assigned ride"}
                        </p>
                        <h2 className="mt-1 text-lg font-semibold text-[var(--admin-text)]">
                          {vehicle}
                        </h2>
                      </div>
                      <AdminBadge variant={statusVariant(booking.status)} dot>
                        {formatStatus(booking.status)}
                      </AdminBadge>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs text-[var(--admin-text-subtle)]">Pickup</p>
                          <p className="break-words text-sm text-[var(--admin-text)]">{booking.pickupLocation || "Not provided"}</p>
                        </div>
                      </div>
                      <div className="flex min-w-0 items-start gap-2">
                        <MapPin className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs text-[var(--admin-text-subtle)]">Destination</p>
                          <p className="break-words text-sm text-[var(--admin-text)]">{booking.dropoffLocation || "Not provided"}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <CalendarDays className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                        <div>
                          <p className="text-xs text-[var(--admin-text-subtle)]">Pickup time</p>
                          <p className="text-sm text-[var(--admin-text)]">{formatDateTime(booking.pickupDate)}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Users className="mt-0.5 shrink-0 text-[var(--admin-gold)]" size={16} aria-hidden="true" />
                        <div>
                          <p className="text-xs text-[var(--admin-text-subtle)]">Passenger</p>
                          <p className="text-sm text-[var(--admin-text)]">{contact.name} · {booking.passengers ?? 1} passengers</p>
                          <p className="text-xs text-[var(--admin-text-muted)]">{contact.phone}</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--admin-border)] pt-4">
                      <div className="min-w-40 flex-1 sm:max-w-56">
                        <BookingStatusAction
                          booking={booking}
                          updating={updatingId === booking._id}
                          onStatusChange={handleStatusChange}
                        />
                      </div>
                      <div className="flex items-center gap-4">
                        <p className="text-sm font-semibold text-[var(--admin-gold)]">
                          ${Number(booking.pricing?.totalFare ?? booking.totalPrice ?? 0).toFixed(2)}
                        </p>
                        <AdminButton
                          variant="secondary"
                          size="sm"
                          onClick={() => openDetails(booking._id)}
                        >
                          View details
                        </AdminButton>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
