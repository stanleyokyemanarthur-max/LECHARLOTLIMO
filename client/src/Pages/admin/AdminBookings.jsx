import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";

import { API_ORIGIN } from "../../config/api";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminPageHeader,
  AdminSelect,
  AdminTable,
} from "./ui";
import { clampPage, getPageCount } from "./bookingPagination";

const PAGE_SIZE = 15;
const FILTERS = [
  { key: "paid_pending", label: "Paid pending" },
  { key: "unpaid_pending", label: "Unpaid pending" },
  { key: "all", label: "All bookings" },
  { key: "pending", label: "Pending" },
  { key: "confirmed", label: "Confirmed" },
  { key: "enroute", label: "En route" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

const contactFor = (booking) => ({
  name: booking.user?.name || booking.guestDetails?.fullName || "Guest",
  email: booking.user?.email || booking.guestDetails?.email || "—",
  phone: booking.user?.phone || booking.guestDetails?.phone || "—",
});

const money = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value) || 0);

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

const paymentVariant = (status) => {
  if (status === "paid") return "success";
  if (["awaiting_payment", "processing", "failed", "quoted"].includes(status)) {
    return "warning";
  }
  if (["cancelled", "refunded", "expired"].includes(status)) return "danger";
  return "neutral";
};

const bookingVariant = (status) => {
  if (["confirmed", "completed"].includes(status)) return "success";
  if (["pending"].includes(status)) return "warning";
  if (["cancelled", "expired"].includes(status)) return "danger";
  if (status === "enroute") return "info";
  return "neutral";
};

const titleCase = (value) =>
  String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function AdminBookings() {
  const token = useSelector((state) => state.auth.token);
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedBookingId = searchParams.get("booking");
  const [bookings, setBookings] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [driversError, setDriversError] = useState("");
  const [actionError, setActionError] = useState("");
  const [filter, setFilter] = useState("paid_pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: "pickupDate", direction: "asc" });
  const [updating, setUpdating] = useState({});

  const fetchBookings = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setLoadError("Admin session unavailable. Sign in again to continue.");
      return;
    }

    setLoading(true);
    setLoadError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setBookings(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(
        error.response?.data?.error ||
          error.response?.data?.message ||
          "Bookings could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  const fetchDrivers = useCallback(async () => {
    if (!token) return;
    setDriversError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/users/drivers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setDrivers(Array.isArray(data) ? data : []);
    } catch (error) {
      setDriversError(
        error.response?.data?.message || "Driver list could not be loaded.",
      );
    }
  }, [token]);

  useEffect(() => {
    fetchBookings();
    fetchDrivers();
  }, [fetchBookings, fetchDrivers]);

  useEffect(() => {
    if (!focusedBookingId) return;
    setFilter("all");
    setSearch(focusedBookingId);
  }, [focusedBookingId]);

  const clearFocusedBooking = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("booking");
    setSearchParams(next, { replace: true });
    setFilter("all");
    setSearch("");
  };

  const filteredBookings = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matchesFilter = (booking) => {
      if (filter === "all") return true;
      if (filter === "paid_pending") {
        return booking.status === "pending" && booking.paymentStatus === "paid";
      }
      if (filter === "unpaid_pending") {
        return booking.status === "pending" && booking.paymentStatus !== "paid";
      }
      return booking.status === filter;
    };

    const matchesSearch = (booking) => {
      if (!query) return true;
      const contact = contactFor(booking);
      return [
        booking._id,
        booking.bookingNumber,
        booking.serviceLabel,
        booking.serviceType,
        booking.specialRequests,
        booking.car?.name,
        booking.carSnapshot?.name,
        booking.pickupLocation,
        booking.dropoffLocation,
        contact.name,
        contact.email,
        contact.phone,
        booking.driver?.name,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    };

    const result = bookings.filter(
      (booking) => matchesFilter(booking) && matchesSearch(booking),
    );
    result.sort((first, second) => {
      const firstValue =
        sort.key === "customer"
          ? contactFor(first).name
          : first[sort.key] || "";
      const secondValue =
        sort.key === "customer"
          ? contactFor(second).name
          : second[sort.key] || "";
      const comparison =
        sort.key === "pickupDate"
          ? new Date(firstValue).getTime() - new Date(secondValue).getTime()
          : String(firstValue).localeCompare(String(secondValue));
      return sort.direction === "asc" ? comparison : -comparison;
    });
    return result;
  }, [bookings, filter, search, sort]);

  const pageCount = getPageCount(filteredBookings.length, PAGE_SIZE);
  const currentPage = clampPage(page, pageCount);

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);

  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  const visibleBookings = filteredBookings.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const updateBooking = async (booking, action, request) => {
    setActionError("");
    setUpdating((current) => ({ ...current, [booking._id]: action }));
    try {
      const { data } = await request();
      const updated = data?._id ? data : data?.booking;
      if (updated?._id) {
        setBookings((current) =>
          current.map((item) => (item._id === booking._id ? updated : item)),
        );
      } else {
        await fetchBookings();
      }
    } catch (error) {
      setActionError(
        error.response?.data?.error ||
          error.response?.data?.message ||
          error.message ||
          "The booking could not be updated.",
      );
    } finally {
      setUpdating((current) => {
        const next = { ...current };
        delete next[booking._id];
        return next;
      });
    }
  };

  const changeStatus = (booking, status) =>
    updateBooking(booking, "status", () =>
      axios.put(
        `${API_ORIGIN}/api/bookings/${booking._id}/status`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } },
      ),
    );

  const changeDriver = (booking, driverId) =>
    updateBooking(booking, "driver", () =>
      axios.put(
        `${API_ORIGIN}/api/bookings/${booking._id}/assign-driver`,
        { driverId: driverId || null },
        { headers: { Authorization: `Bearer ${token}` } },
      ),
    );

  const toggleSort = (key) => {
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const columns = [
      {
        key: "car",
        label: "Vehicle / route",
        render: (booking) => (
          <div className="min-w-36">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--admin-text-subtle)]">
              {booking.serviceLabel || titleCase(booking.serviceType)}
            </p>
            <p className="mt-0.5 font-medium text-[var(--admin-text)]">
              {booking.car?.name || booking.carSnapshot?.name || "Vehicle"}
            </p>
            <p className="mt-1 max-w-56 truncate text-xs text-[var(--admin-text-subtle)]">
              {booking.pickupLocation || "Pickup"} → {booking.dropoffLocation || "Drop-off"}
            </p>
            {booking.specialRequests && (
              <p
                className="mt-1 max-w-56 truncate text-xs text-[var(--admin-text-muted)]"
                title={booking.specialRequests}
              >
                Notes: {booking.specialRequests}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "customer",
        label: "Customer",
        sortable: true,
        render: (booking) => {
          const contact = contactFor(booking);
          return (
            <div className="min-w-32">
              <p className="font-medium text-[var(--admin-text)]">{contact.name}</p>
              <p className="mt-1 max-w-44 truncate text-xs text-[var(--admin-text-subtle)]">
                {contact.email}
              </p>
            </div>
          );
        },
      },
      {
        key: "pickupDate",
        label: "Pickup",
        sortable: true,
        render: (booking) => (
          <span className="whitespace-nowrap">{formatDate(booking.pickupDate)}</span>
        ),
      },
      {
        key: "totalPrice",
        label: "Booking total",
        align: "right",
        render: (booking) => (
          <span className="whitespace-nowrap font-medium tabular-nums text-[var(--admin-text)]">
            {money(booking.totalPrice)}
          </span>
        ),
      },
      {
        key: "paymentStatus",
        label: "Payment",
        render: (booking) => (
          <div className="space-y-1">
            <AdminBadge variant={paymentVariant(booking.paymentStatus)} dot>
              {titleCase(booking.paymentStatus)}
            </AdminBadge>
            {booking.freeReason && (
              <p className="text-xs text-[var(--admin-text-subtle)]">
                Complimentary · {titleCase(booking.freeReason)}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "driver",
        label: "Driver",
        hideOnMobile: true,
        render: (booking) => {
          const controlId = `booking-driver-${booking._id}`;
          return (
            <div className="min-w-40">
              <label className="sr-only" htmlFor={controlId}>
                Assign driver for {contactFor(booking).name}
              </label>
              <AdminSelect
                id={controlId}
                value={booking.driver?._id || ""}
                disabled={Boolean(updating[booking._id]) || Boolean(driversError)}
                onChange={(event) => changeDriver(booking, event.target.value)}
              >
                <option value="">Unassigned</option>
                {drivers.map((driver) => (
                  <option key={driver._id} value={driver._id}>
                    {driver.name}
                  </option>
                ))}
              </AdminSelect>
            </div>
          );
        },
      },
      {
        key: "status",
        label: "Booking status",
        render: (booking) => {
          const controlId = `booking-status-${booking._id}`;
          const paymentIsVerified =
            booking.paymentStatus === "paid" || Boolean(booking.freeReason);
          return (
            <div className="min-w-36 space-y-2">
              <AdminBadge variant={bookingVariant(booking.status)} dot>
                {titleCase(booking.status)}
              </AdminBadge>
              <label className="sr-only" htmlFor={controlId}>
                Change booking status for {contactFor(booking).name}
              </label>
              <AdminSelect
                id={controlId}
                value={booking.status}
                disabled={Boolean(updating[booking._id])}
                onChange={(event) => changeStatus(booking, event.target.value)}
              >
                <option value="pending">Pending</option>
                <option
                  value="confirmed"
                  disabled={!paymentIsVerified || booking.status !== "pending"}
                >
                  Confirmed
                </option>
                <option
                  value="enroute"
                  disabled={!paymentIsVerified || booking.status !== "confirmed"}
                >
                  En route
                </option>
                <option value="completed" disabled={booking.status !== "enroute"}>
                  Completed
                </option>
                <option value="cancelled" disabled={booking.status !== "pending"}>
                  Cancelled
                </option>
              </AdminSelect>
            </div>
          );
        },
      },
    ];

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Operations"
        title="Bookings"
        description="Review payment and trip status, assign drivers, and move eligible reservations through their operational lifecycle."
        actions={
          <AdminButton
            variant="secondary"
            onClick={() => {
              fetchBookings();
              fetchDrivers();
            }}
            loading={loading}
          >
            Refresh
          </AdminButton>
        }
      />

      <AdminCard className="mb-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Booking status filter">
            {FILTERS.map(({ key, label }) => (
              <AdminButton
                key={key}
                variant={filter === key ? "primary" : "secondary"}
                size="sm"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </AdminButton>
            ))}
          </div>
          <AdminField label="Search bookings">
            <AdminInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Customer, email, route, vehicle…"
              leadingIcon={<Search size={16} />}
            />
          </AdminField>
        </div>
        {focusedBookingId && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--admin-gold-border)] bg-[var(--admin-gold-soft)] px-3 py-2 text-xs text-[var(--admin-gold-strong)]">
            <span className="break-all">
              Showing the booking linked from your notification: {focusedBookingId}
            </span>
            <AdminButton
              variant="ghost"
              size="sm"
              onClick={clearFocusedBooking}
            >
              Clear focus
            </AdminButton>
          </div>
        )}
        {driversError && (
          <p
            role="status"
            className="mt-4 rounded-lg border border-[var(--admin-warning)] bg-[var(--admin-warning-soft)] p-3 text-sm text-[var(--admin-warning)]"
          >
            {driversError} Driver assignment is temporarily unavailable.
          </p>
        )}
      </AdminCard>

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          {actionError}
        </p>
      )}

      <AdminCard
        title="Reservation queue"
        description={`${filteredBookings.length.toLocaleString()} matching booking${filteredBookings.length === 1 ? "" : "s"} · payment must be paid or complimentary before dispatch status can progress.`}
        flush
      >
        {loadError ? (
          <div className="p-5">
            <div role="alert" className="text-sm text-[var(--admin-danger)]">
              {loadError}
            </div>
            <AdminButton className="mt-4" variant="secondary" onClick={fetchBookings}>
              Retry
            </AdminButton>
          </div>
        ) : (
          <>
            <AdminTable
              caption="Admin booking queue"
              columns={columns}
              data={visibleBookings}
              rowKey="_id"
              loading={loading}
              emptyTitle="No bookings match"
              emptyDescription="Adjust the search or status filter to see other reservations."
              onSort={toggleSort}
              sortKey={sort.key}
              sortDirection={sort.direction}
            />
            {filteredBookings.length > 0 && (
              <div className="flex flex-col gap-3 border-t border-[var(--admin-border)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-xs text-[var(--admin-text-muted)]">
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, filteredBookings.length)} of{" "}
                  {filteredBookings.length}
                </p>
                <div className="flex gap-2">
                  <AdminButton
                    variant="secondary"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </AdminButton>
                  <span className="inline-flex min-h-9 items-center px-2 text-xs text-[var(--admin-text-muted)]">
                    Page {currentPage} of {pageCount}
                  </span>
                  <AdminButton
                    variant="secondary"
                    size="sm"
                    disabled={currentPage >= pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </AdminButton>
                </div>
              </div>
            )}
          </>
        )}
      </AdminCard>
    </div>
  );
}
