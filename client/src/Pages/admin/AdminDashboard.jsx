import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CarFront,
  CircleDollarSign,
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
  AdminSkeleton,
  AdminTable,
} from "./ui";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const formatStatus = (value) =>
  String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const statusVariant = (status) => {
  if (["paid", "confirmed", "completed"].includes(status)) return "success";
  if (["awaiting_payment", "processing", "pending", "failed"].includes(status)) {
    return "warning";
  }
  if (["cancelled", "expired", "refunded"].includes(status)) return "danger";
  if (["enroute"].includes(status)) return "info";
  return "neutral";
};

function getLastFourteenDays(records) {
  const counts = new Map(
    records.map((record) => [record._id, Number(record.count) || 0]),
  );
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - (13 - index));
    const key = date.toISOString().slice(0, 10);
    return {
      date: key,
      count: counts.get(key) || 0,
      label: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(date),
    };
  });
}

function BookingTrendChart({ records }) {
  const points = useMemo(() => getLastFourteenDays(records), [records]);
  const width = 720;
  const height = 220;
  const inset = { top: 16, right: 12, bottom: 28, left: 12 };
  const chartWidth = width - inset.left - inset.right;
  const chartHeight = height - inset.top - inset.bottom;
  const maxCount = Math.max(...points.map((point) => point.count), 1);
  const coordinates = points.map((point, index) => ({
    ...point,
    x: inset.left + (index / (points.length - 1)) * chartWidth,
    y: inset.top + chartHeight - (point.count / maxCount) * chartHeight,
  }));
  const line = coordinates
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const area = `${line} L ${coordinates.at(-1).x} ${height - inset.bottom} L ${coordinates[0].x} ${height - inset.bottom} Z`;
  const total = points.reduce((sum, point) => sum + point.count, 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="admin-kpi-value">{total}</p>
          <p className="mt-1 text-xs text-[var(--admin-text-muted)]">
            Bookings created in the last 14 days
          </p>
        </div>
        <AdminBadge variant="gold">Daily booking volume</AdminBadge>
      </div>
      {total === 0 ? (
        <AdminEmptyState
          title="No recent booking activity"
          description="There are no bookings in this 14-day period."
        />
      ) : (
        <>
          <svg
            className="admin-dashboard__chart"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Bookings created per day over the last 14 days, ${total} bookings total`}
          >
            <g className="admin-chart-grid">
              {[0, 1, 2, 3].map((step) => {
                const y = inset.top + (step / 3) * chartHeight;
                return (
                  <line
                    key={step}
                    x1={inset.left}
                    x2={width - inset.right}
                    y1={y}
                    y2={y}
                  />
                );
              })}
            </g>
            <path className="admin-chart-area" d={area} />
            <path className="admin-chart-line" d={line} />
            {coordinates.map((point) => (
              <circle
                key={point.date}
                className="admin-chart-point"
                cx={point.x}
                cy={point.y}
                r="3.5"
              >
                <title>{`${point.label}: ${point.count} bookings`}</title>
              </circle>
            ))}
            <text
              x={inset.left}
              y={height - 5}
              className="admin-chart-label"
              textAnchor="start"
            >
              {points[0].label}
            </text>
            <text
              x={width - inset.right}
              y={height - 5}
              className="admin-chart-label"
              textAnchor="end"
            >
              {points.at(-1).label}
            </text>
          </svg>
          <div className="mt-3 flex flex-wrap gap-2" aria-label="Recent booking counts">
            {points
              .filter((point, index) => index % 3 === 0 || index === points.length - 1)
              .map((point) => (
                <span
                  key={point.date}
                  className="rounded-md bg-[var(--admin-surface-muted)] px-2 py-1 text-[0.6875rem] text-[var(--admin-text-muted)]"
                >
                  {point.label}: {point.count}
                </span>
              ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const token = useSelector((state) => state.auth.token);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchStats = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError("Your admin session is not available. Sign in again to continue.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setStats(data);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Dashboard information could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const bookingColumns = useMemo(
    () => [
      {
        key: "booking",
        label: "Booking",
        render: (booking) => (
          <div className="min-w-32">
            <p className="font-medium text-[var(--admin-text)]">
              {booking.car?.name || "Vehicle"}
            </p>
            <p className="mt-1 max-w-52 truncate text-xs text-[var(--admin-text-subtle)]">
              {booking.pickupLocation || "Pickup not provided"}
            </p>
          </div>
        ),
      },
      {
        key: "customer",
        label: "Customer",
        render: (booking) => (
          <span className="text-[var(--admin-text)]">
            {booking.user?.name || booking.guestDetails?.fullName || "Guest"}
          </span>
        ),
      },
      {
        key: "status",
        label: "Booking status",
        render: (booking) => (
          <AdminBadge variant={statusVariant(booking.status)} dot>
            {formatStatus(booking.status)}
          </AdminBadge>
        ),
      },
      {
        key: "payment",
        label: "Payment",
        render: (booking) => (
          <AdminBadge variant={statusVariant(booking.paymentStatus)} dot>
            {formatStatus(booking.paymentStatus)}
          </AdminBadge>
        ),
      },
      {
        key: "amount",
        label: "Booking total",
        align: "right",
        render: (booking) => (
          <span className="font-medium tabular-nums text-[var(--admin-text)]">
            {currency.format(Number(booking.totalPrice) || 0)}
          </span>
        ),
      },
    ],
    [],
  );

  const cards = stats
    ? [
        {
          title: "Bookings",
          value: Number(stats.totalBookings || 0).toLocaleString(),
          detail: "All booking records",
          icon: CalendarDays,
          variant: "gold",
        },
        {
          title: "Collected revenue",
          value: currency.format(Number(stats.collectedRevenue ?? stats.totalRevenue) || 0),
          detail: `${Number(stats.collectedPaymentCount || 0)} paid, non-cancelled bookings`,
          icon: CircleDollarSign,
          variant: "success",
        },
        {
          title: "Outstanding payments",
          value: currency.format(Number(stats.outstandingRevenue) || 0),
          detail: `${Number(stats.outstandingPaymentCount || 0)} open or failed payments`,
          icon: ArrowDownRight,
          variant: "warning",
        },
        {
          title: "Customers & drivers",
          value: Number(stats.totalUsers || 0).toLocaleString(),
          detail: "Registered user accounts",
          icon: Users,
          variant: "info",
        },
        {
          title: "Fleet vehicles",
          value: Number(stats.totalCars || 0).toLocaleString(),
          detail: "Vehicles in the fleet",
          icon: CarFront,
          variant: "neutral",
        },
      ]
    : [];

  const bookingStatusRows = (stats?.bookingStatuses || []).map((item) => ({
    ...item,
    label: formatStatus(item._id),
    variant: statusVariant(item._id),
  }));

  if (error && !stats) {
    return (
      <div className="mx-auto w-full max-w-[1500px]">
        <AdminPageHeader
          eyebrow="Le Charlot · Admin workspace"
          title="Operations overview"
          description="A clear view of reservations, payments, and fleet activity."
        />
        <AdminErrorState
          title="Dashboard unavailable"
          description={error}
          onRetry={fetchStats}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Le Charlot · Admin workspace"
        title="Operations overview"
        description="A grounded view of reservations, payments, people, and fleet activity."
        actions={
          <AdminButton
            variant="secondary"
            leftIcon={<RefreshCw size={15} aria-hidden="true" />}
            onClick={fetchStats}
            loading={loading}
          >
            Refresh
          </AdminButton>
        }
      />

      <section
        aria-label="Business overview"
        aria-busy={loading}
        className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-5"
      >
        {loading && !stats
          ? Array.from({ length: 5 }, (_, index) => (
              <AdminCard key={index} className="min-h-36">
                <AdminSkeleton width="48%" />
                <AdminSkeleton width="72%" height="1.75rem" className="mt-4" />
                <AdminSkeleton width="64%" className="mt-3" />
              </AdminCard>
            ))
          : cards.map((card) => {
              const Icon = card.icon;
              return (
                <AdminCard className="min-h-36" key={card.title}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--admin-text-muted)]">
                        {card.title}
                      </p>
                      <p className="admin-kpi-value mt-3">{card.value}</p>
                    </div>
                    <span
                      className={`admin-dashboard__metric-icon admin-dashboard__metric-icon--${card.variant}`}
                    >
                      <Icon size={19} aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-[var(--admin-text-subtle)]">
                    {card.detail}
                  </p>
                </AdminCard>
              );
            })}
      </section>

      {error && stats && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          Refresh failed: {error}
        </p>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
        <AdminCard
          title="Booking activity"
          description="Daily bookings created, based on the server’s booking records."
        >
          {loading && !stats ? (
            <AdminSkeleton height="14rem" radius="0.75rem" />
          ) : (
            <BookingTrendChart records={stats?.bookingTrend || []} />
          )}
        </AdminCard>

        <AdminCard
          title="Booking status"
          description="Current counts by booking status across all records."
          action={<AdminBadge variant="gold">Live totals</AdminBadge>}
        >
          {loading && !stats ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }, (_, index) => (
                <AdminSkeleton key={index} height="1.25rem" />
              ))}
            </div>
          ) : bookingStatusRows.length ? (
            <ul className="space-y-4">
              {bookingStatusRows.map((row) => {
                const total = Number(stats?.totalBookings) || 0;
                const percentage = total
                  ? Math.round((Number(row.count) / total) * 100)
                  : 0;
                return (
                  <li key={row._id || "unknown"}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <AdminBadge variant={row.variant} dot>
                        {row.label}
                      </AdminBadge>
                      <span className="text-sm font-medium tabular-nums text-[var(--admin-text)]">
                        {Number(row.count).toLocaleString()}
                      </span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-[var(--admin-surface-muted)]"
                      role="img"
                      aria-label={`${row.label}: ${percentage}% of bookings`}
                    >
                      <span
                        className="block h-full rounded-full bg-[var(--admin-gold)]"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <AdminEmptyState
              title="No booking statuses"
              description="Booking status counts will appear when booking records are available."
            />
          )}
          <div className="mt-5 border-t border-[var(--admin-border)] pt-4">
            <Link
              to="/admin/bookings"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--admin-gold-strong)] hover:underline focus-visible:outline"
            >
              View bookings <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </AdminCard>
      </div>

      <AdminCard
        className="mt-5"
        title="Recent bookings"
        description="Booking totals are shown for operational context; only verified paid, non-cancelled bookings count as collected revenue."
        action={
          <AdminButton as={Link} to="/admin/bookings" variant="secondary" size="sm">
            Manage bookings
          </AdminButton>
        }
        flush
      >
        <AdminTable
          caption="Five most recently created bookings"
          columns={bookingColumns}
          data={stats?.recentBookings || []}
          rowKey="_id"
          loading={loading && !stats}
          emptyTitle="No recent bookings"
          emptyDescription="New reservations will appear here after they are created."
        />
      </AdminCard>

      <AdminCard
        className="mt-5"
        title="Payment states"
        description="Counts from paymentStatus records, kept separate from booking status."
      >
        <div className="flex flex-wrap gap-2">
          {(stats?.paymentStatuses || []).length ? (
            stats.paymentStatuses.map((item) => (
              <AdminBadge
                key={item._id || "unknown"}
                variant={statusVariant(item._id)}
                dot
              >
                {formatStatus(item._id)} · {Number(item.count).toLocaleString()}
              </AdminBadge>
            ))
          ) : (
            <AdminEmptyState
              title="No payment states"
              description="Payment status totals will be shown when bookings exist."
            />
          )}
        </div>
      </AdminCard>
    </div>
  );
}
