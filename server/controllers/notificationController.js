import mongoose from "mongoose";
import Notification from "../models/Notification.js";

const ALLOWED_ROLES = ["admin", "customer", "driver"];
const LIST_LIMIT = 50;

const notificationProjection =
  "recipientRole type title message booking bookingNumber metadata readAt createdAt";

const serializeNotification = (notification = {}) => ({
  id: String(notification._id),
  role: notification.recipientRole || null,
  type: notification.type || "general",
  title: notification.title || "Notification",
  message: notification.message || "",
  bookingId: notification.booking
    ? String(notification.booking._id || notification.booking)
    : null,
  bookingNumber: notification.bookingNumber || null,
  metadata: notification.metadata || {},
  createdAt: notification.createdAt || null,
  readAt: notification.readAt || null,
  isRead: Boolean(notification.readAt),
});

const requireNotificationUser = (req, res) => {
  if (!req.user?._id || !ALLOWED_ROLES.includes(req.user.role)) {
    res.status(403).json({
      message: "Not authorized to access notifications",
    });
    return null;
  }
  return {
    recipient: req.user._id,
    recipientRole: req.user.role,
  };
};

export const createNotificationHandlers = (
  notificationModel = Notification
) => ({
  list: async (req, res) => {
    const scope = requireNotificationUser(req, res);
    if (!scope) return;

    try {
      const [notifications, unreadCount] = await Promise.all([
        notificationModel
          .find(scope)
          .select(notificationProjection)
          .sort({ createdAt: -1 })
          .limit(LIST_LIMIT)
          .lean(),
        notificationModel.countDocuments({ ...scope, readAt: null }),
      ]);

      return res.json({
        notifications: (notifications || []).map(serializeNotification),
        unreadCount: Number(unreadCount) || 0,
      });
    } catch (error) {
      console.error("Notifications could not be loaded:", error.message);
      return res.status(500).json({
        message: "Notifications could not be loaded.",
      });
    }
  },

  unreadCount: async (req, res) => {
    const scope = requireNotificationUser(req, res);
    if (!scope) return;

    try {
      const unreadCount = await notificationModel.countDocuments({
        ...scope,
        readAt: null,
      });
      return res.json({ unreadCount: Number(unreadCount) || 0 });
    } catch (error) {
      console.error("Unread notification count failed:", error.message);
      return res.status(500).json({
        message: "Unread notification count could not be loaded.",
      });
    }
  },

  markRead: async (req, res) => {
    const scope = requireNotificationUser(req, res);
    if (!scope) return;

    if (!mongoose.Types.ObjectId.isValid(req.params.notificationId)) {
      return res.status(404).json({ message: "Notification not found." });
    }

    try {
      const target = {
        ...scope,
        _id: req.params.notificationId,
      };
      await notificationModel.updateOne(
        { ...target, readAt: null },
        { $set: { readAt: new Date() } }
      );
      const notification = await notificationModel
        .findOne(target)
        .select(notificationProjection)
        .lean();

      if (!notification) {
        return res.status(404).json({ message: "Notification not found." });
      }

      return res.json({ notification: serializeNotification(notification) });
    } catch (error) {
      console.error("Notification could not be marked read:", error.message);
      return res.status(500).json({
        message: "Notification could not be marked read.",
      });
    }
  },

  markAllRead: async (req, res) => {
    const scope = requireNotificationUser(req, res);
    if (!scope) return;

    try {
      const result = await notificationModel.updateMany(
        { ...scope, readAt: null },
        { $set: { readAt: new Date() } }
      );

      return res.json({
        message: "All notifications marked as read.",
        modifiedCount: Number(result?.modifiedCount) || 0,
        unreadCount: 0,
      });
    } catch (error) {
      console.error("Notifications could not be marked read:", error.message);
      return res.status(500).json({
        message: "Notifications could not be marked as read.",
      });
    }
  },
});

const handlers = createNotificationHandlers();

export const listNotifications = handlers.list;
export const getUnreadNotificationCount = handlers.unreadCount;
export const markNotificationRead = handlers.markRead;
export const markAllNotificationsRead = handlers.markAllRead;

/**
 * In-app updates for a single booking, reachable only through the existing
 * booking ownership/guest-capability middleware. Guests read updates scoped
 * to recipientRole "guest" with no recipient user; registered customers read
 * only their own customer-role rows for that booking.
 */
export const createBookingUpdatesHandler = (
  notificationModel = Notification
) => async (req, res) => {
  try {
    const booking = req.accessibleBooking;
    if (!booking?._id) {
      return res.status(404).json({ message: "Booking not found" });
    }

    let scope;
    if (req.guestBooking) {
      scope = {
        booking: booking._id,
        recipientRole: "guest",
        recipient: null,
      };
    } else if (req.user?._id) {
      scope = {
        booking: booking._id,
        recipientRole: "customer",
        recipient: req.user._id,
      };
    } else {
      return res.status(401).json({ message: "Not authorized" });
    }

    const [notifications, unreadCount] = await Promise.all([
      notificationModel
        .find(scope)
        .select(notificationProjection)
        .sort({ createdAt: -1 })
        .limit(LIST_LIMIT)
        .lean(),
      notificationModel.countDocuments({ ...scope, readAt: null }),
    ]);

    return res.json({
      notifications: (notifications || []).map(serializeNotification),
      unreadCount: Number(unreadCount) || 0,
    });
  } catch (error) {
    console.error("Booking updates could not be loaded:", error.message);
    return res.status(500).json({
      message: "Booking updates could not be loaded.",
    });
  }
};

export const getBookingUpdates = createBookingUpdatesHandler();
