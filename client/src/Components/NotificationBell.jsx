import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck, RefreshCw } from "lucide-react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import { API_ORIGIN } from "../config/api";
import { formatRelativeTime } from "../utils/relativeTime";

const POLL_INTERVAL_MS = 30000;

const ROLE_CONFIG = {
  admin: {
    label: "Admin notifications",
    panelTitle: "Notifications",
    emptyTitle: "You’re all caught up",
    emptyDescription:
      "New bookings, payments and operational updates will appear here.",
    openLabel: "Open booking",
    bookingPath: (bookingId) =>
      `/admin/bookings?booking=${encodeURIComponent(bookingId)}`,
  },
  customer: {
    label: "Customer notifications",
    panelTitle: "Notifications",
    emptyTitle: "No updates yet",
    emptyDescription:
      "Payment, confirmation, driver and trip updates will appear here.",
    openLabel: "View booking",
    bookingPath: (bookingId) =>
      `/mybookings?booking=${encodeURIComponent(bookingId)}`,
  },
  driver: {
    label: "Driver notifications",
    panelTitle: "Notifications",
    emptyTitle: "You’re all caught up",
    emptyDescription:
      "New ride assignments and trip updates will appear here.",
    openLabel: "Open booking",
    bookingPath: (bookingId) =>
      `/driver/dashboard?booking=${encodeURIComponent(bookingId)}`,
  },
};

const canOpenBooking = (notification) =>
  Boolean(notification?.bookingId) &&
  notification?.metadata?.canOpenBooking !== false;

export default function NotificationBell({ role = "customer" }) {
  const config = ROLE_CONFIG[role] || ROLE_CONFIG.customer;
  const token = useSelector((state) => state.auth.token);
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const openRef = useRef(false);
  const containerRef = useRef(null);
  const listAbortRef = useRef(null);
  const markingRef = useRef(new Set());
  const notificationsRef = useRef([]);
  const panelId = `notifications-panel-${role}`;

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const setPanelOpen = useCallback((nextOpen) => {
    openRef.current = nextOpen;
    setOpen(nextOpen);
  }, []);

  const loadList = useCallback(
    async ({ showLoading = false } = {}) => {
      if (!token) return;
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      if (showLoading) setLoading(true);
      else setRefreshing(true);

      try {
        const response = await fetch(`${API_ORIGIN}/api/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            data?.message || "Notifications could not be loaded.",
          );
        }
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadCount(Number(data.unreadCount) || 0);
        setListError("");
      } catch (requestError) {
        if (requestError.name === "AbortError") return;
        setListError(
          requestError.message || "Notifications are temporarily unavailable.",
        );
      } finally {
        if (listAbortRef.current === controller) {
          listAbortRef.current = null;
        }
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  const loadUnreadCount = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${API_ORIGIN}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const data = await response.json().catch(() => ({}));
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch {
      // Background polling errors stay silent; the panel shows action errors.
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      setLoading(false);
      return undefined;
    }

    loadList({ showLoading: true });

    const interval = window.setInterval(() => {
      if (openRef.current) loadList();
      else loadUnreadCount();
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      if (openRef.current) loadList();
      else loadUnreadCount();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") handleFocus();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      listAbortRef.current?.abort();
      listAbortRef.current = null;
    };
  }, [loadList, loadUnreadCount, token]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setPanelOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, setPanelOpen]);

  const togglePanel = () => {
    const nextOpen = !openRef.current;
    setPanelOpen(nextOpen);
    if (nextOpen) {
      setActionError("");
      loadList();
    }
  };

  const markRead = async (notification) => {
    if (!notification || notification.isRead || markingRef.current.has(notification.id)) {
      return true;
    }

    markingRef.current.add(notification.id);
    try {
      const response = await fetch(
        `${API_ORIGIN}/api/notifications/${encodeURIComponent(notification.id)}/read`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data?.message || "This notification could not be marked as read.",
        );
      }
      const updated =
        data.notification || {
          ...notification,
          isRead: true,
          readAt: new Date().toISOString(),
        };
      const current = notificationsRef.current.find(
        (item) => item.id === notification.id,
      );
      setNotifications((items) =>
        items.map((item) =>
          item.id === notification.id ? { ...item, ...updated } : item,
        ),
      );
      if (current && !current.isRead) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      setActionError("");
      return true;
    } catch (requestError) {
      setActionError(
        requestError.message || "This notification could not be marked as read.",
      );
      return false;
    } finally {
      markingRef.current.delete(notification.id);
    }
  };

  const markAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setActionError("");
    try {
      const response = await fetch(`${API_ORIGIN}/api/notifications/read-all`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data?.message || "Notifications could not be marked as read.",
        );
      }
      const readAt = new Date().toISOString();
      setNotifications((items) =>
        items.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt },
        ),
      );
      setUnreadCount(0);
    } catch (requestError) {
      setActionError(
        requestError.message || "Notifications could not be marked as read.",
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (notification) => {
    if (!notification.isRead) {
      await markRead(notification);
    }
    setPanelOpen(false);
    if (canOpenBooking(notification)) {
      navigate(config.bookingPath(notification.bookingId));
    }
  };

  return (
    <div ref={containerRef} className="admin-dropdown relative">
      <button
        type="button"
        className="admin-shell__icon-button relative"
        aria-label={`${config.label}, ${unreadCount} unread`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={togglePanel}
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
          id={panelId}
          role="dialog"
          aria-label={config.panelTitle}
          className="fixed left-3 right-3 top-20 z-[100] overflow-hidden rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[min(24rem,calc(100vw-2rem))]"
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--admin-text)]">
                {config.panelTitle}
              </h2>
              <p className="text-xs text-[var(--admin-text-muted)]">
                {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="admin-button admin-button--ghost admin-button--sm"
                disabled={unreadCount === 0 || markingAll}
                onClick={markAllRead}
              >
                <CheckCheck size={14} aria-hidden="true" />
                <span>{markingAll ? "Marking…" : "Mark all read"}</span>
              </button>
              <button
                type="button"
                className="admin-shell__icon-button"
                aria-label="Refresh notifications"
                onClick={() => loadList()}
                disabled={refreshing}
              >
                <RefreshCw
                  size={15}
                  aria-hidden="true"
                  className={refreshing ? "animate-spin" : undefined}
                />
              </button>
            </div>
          </header>

          {actionError && (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-warning)]"
            >
              {actionError}
            </p>
          )}
          {listError && notifications.length > 0 && (
            <p
              role="status"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-warning)]"
            >
              {listError}
            </p>
          )}

          {loading && notifications.length === 0 ? (
            <div role="status" className="space-y-3 p-4" aria-label="Loading notifications">
              <p className="text-sm text-[var(--admin-text-muted)]">
                Loading notifications…
              </p>
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-16 animate-pulse rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]"
                />
              ))}
            </div>
          ) : listError && notifications.length === 0 ? (
            <div role="alert" className="p-5">
              <p className="text-sm text-[var(--admin-danger)]">{listError}</p>
              <button
                type="button"
                className="admin-button admin-button--secondary admin-button--sm mt-3"
                onClick={() => loadList({ showLoading: true })}
              >
                Retry
              </button>
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-6 text-center">
              <Bell
                size={22}
                aria-hidden="true"
                className="mx-auto text-[var(--admin-text-subtle)]"
              />
              <p className="mt-2 text-sm font-medium text-[var(--admin-text)]">
                {config.emptyTitle}
              </p>
              <p className="mt-1 text-xs text-[var(--admin-text-muted)]">
                {config.emptyDescription}
              </p>
            </div>
          ) : (
            <ul className="max-h-[min(28rem,60vh)] divide-y divide-[var(--admin-border)] overflow-y-auto">
              {notifications.map((notification) => {
                const openable = canOpenBooking(notification);
                return (
                  <li
                    key={notification.id}
                    className={`p-4 transition ${
                      notification.isRead
                        ? ""
                        : "bg-[var(--admin-gold-soft)]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          notification.isRead
                            ? "bg-transparent"
                            : "bg-[var(--admin-gold)]"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openNotification(notification)}
                          className="block w-full text-left"
                        >
                          <p
                            className={`break-words text-sm ${
                              notification.isRead
                                ? "font-medium text-[var(--admin-text)]"
                                : "font-semibold text-[var(--admin-text)]"
                            }`}
                          >
                            {notification.title}
                          </p>
                          <p className="mt-1 break-words text-xs leading-relaxed text-[var(--admin-text-muted)]">
                            {notification.message}
                          </p>
                        </button>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-[var(--admin-text-subtle)]">
                          <span>{formatRelativeTime(notification.createdAt)}</span>
                          {notification.bookingNumber && (
                            <span>· {notification.bookingNumber}</span>
                          )}
                          {!notification.isRead && (
                            <span className="font-semibold text-[var(--admin-gold-strong)]">
                              · Unread
                            </span>
                          )}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {openable && (
                            <button
                              type="button"
                              className="admin-button admin-button--primary admin-button--sm"
                              onClick={() => openNotification(notification)}
                            >
                              {config.openLabel}
                            </button>
                          )}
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
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
