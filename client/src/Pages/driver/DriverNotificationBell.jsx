import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, RefreshCw } from "lucide-react";
import axios from "axios";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import { API_ORIGIN } from "../../config/api";

const formatRideTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Scheduled time unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

export default function DriverNotificationBell() {
  const token = useSelector((state) => state.auth.token);
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const markingRef = useRef(new Set());

  const refresh = useCallback(async () => {
    if (!token || requestRef.current) return;

    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const { data } = await axios.get(
        `${API_ORIGIN}/api/driver/notifications`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        },
      );
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount) || 0);
      setError("");
    } catch (requestError) {
      if (!axios.isCancel(requestError)) {
        setError(
          requestError.response?.data?.message ||
            "Notifications are temporarily unavailable.",
        );
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return undefined;
    }

    refresh();
    const interval = window.setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [refresh, token]);

  const markRead = async (notification) => {
    if (notification.isRead || markingRef.current.has(notification.id)) return;

    markingRef.current.add(notification.id);
    try {
      const { data } = await axios.patch(
        `${API_ORIGIN}/api/driver/notifications/${notification.id}/read`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id ? data.notification : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      setError("");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "This notification could not be marked as read.",
      );
    } finally {
      markingRef.current.delete(notification.id);
    }
  };

  const openBooking = async (notification) => {
    await markRead(notification);
    setOpen(false);
    navigate(`/driver/dashboard?booking=${encodeURIComponent(notification.bookingId)}`);
  };

  return (
    <div className="admin-dropdown relative">
      <button
        type="button"
        className="admin-shell__icon-button relative"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        aria-controls={open ? "driver-notifications-panel" : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Bell size={18} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[var(--admin-gold)] px-1 text-[0.625rem] font-bold text-[var(--admin-bg)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          id="driver-notifications-panel"
          role="dialog"
          aria-label="Driver notifications"
          className="absolute right-0 top-full z-[100] mt-3 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] shadow-xl"
        >
          <header className="flex items-center justify-between border-b border-[var(--admin-border)] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--admin-text)]">
                Notifications
              </h2>
              <p className="text-xs text-[var(--admin-text-muted)]">
                {unreadCount} unread assignment{unreadCount === 1 ? "" : "s"}
              </p>
            </div>
            <button
              type="button"
              className="admin-shell__icon-button"
              aria-label="Refresh notifications"
              onClick={refresh}
            >
              <RefreshCw size={15} aria-hidden="true" />
            </button>
          </header>

          {error && (
            <p role="status" className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-warning)]">
              {error}
            </p>
          )}

          {loading && notifications.length === 0 ? (
            <p role="status" className="p-5 text-sm text-[var(--admin-text-muted)]">
              Loading notifications…
            </p>
          ) : notifications.length === 0 ? (
            <p className="p-5 text-sm text-[var(--admin-text-muted)]">
              You’re all caught up. New ride assignments will appear here.
            </p>
          ) : (
            <ul className="max-h-[min(28rem,65vh)] divide-y divide-[var(--admin-border)] overflow-y-auto">
              {notifications.map((notification) => (
                <li key={notification.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                        notification.isRead
                          ? "bg-transparent"
                          : "bg-[var(--admin-gold)]"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--admin-text)]">
                        New ride assignment
                        {notification.bookingNumber
                          ? ` · ${notification.bookingNumber}`
                          : ""}
                      </p>
                      <p className="mt-1 break-words text-xs text-[var(--admin-text-muted)]">
                        {notification.pickupLocation} → {notification.dropoffLocation}
                      </p>
                      <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
                        {formatRideTime(notification.pickupDate)}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="admin-button admin-button--primary admin-button--sm"
                          onClick={() => openBooking(notification)}
                        >
                          Open booking
                        </button>
                        {!notification.isRead && (
                          <button
                            type="button"
                            className="admin-button admin-button--ghost admin-button--sm"
                            onClick={() => markRead(notification)}
                          >
                            <Check size={14} aria-hidden="true" />
                            <span>Mark read</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
