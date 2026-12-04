import mongoose from "mongoose";
import DriverNotification from "../models/DriverNotification.js";

const notificationProjection =
  "booking bookingNumber pickupLocation dropoffLocation pickupDate readAt createdAt";

const serializeNotification = (notification) => ({
  id: String(notification._id),
  bookingId: String(notification.booking),
  bookingNumber: notification.bookingNumber || null,
  pickupLocation: notification.pickupLocation,
  dropoffLocation: notification.dropoffLocation,
  pickupDate: notification.pickupDate,
  createdAt: notification.createdAt,
  readAt: notification.readAt || null,
  isRead: Boolean(notification.readAt),
});

export const createDriverNotificationHandlers = (
  notificationModel = DriverNotification,
) => ({
  list: async (req, res) => {
    if (req.user?.role !== "driver" || !req.user._id) {
      return res.status(403).json({ message: "Driver account required" });
    }

    try {
      const driver = req.user._id;
      const [notifications, unreadCount] = await Promise.all([
        notificationModel
          .find({ driver })
          .select(notificationProjection)
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
        notificationModel.countDocuments({ driver, readAt: null }),
      ]);

      return res.json({
        notifications: notifications.map(serializeNotification),
        unreadCount,
      });
    } catch (error) {
      console.error("Driver notifications could not be loaded:", error);
      return res.status(500).json({
        message: "Driver notifications could not be loaded.",
      });
    }
  },

  markRead: async (req, res) => {
    if (req.user?.role !== "driver" || !req.user._id) {
      return res.status(403).json({ message: "Driver account required" });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.notificationId)) {
      return res.status(404).json({ message: "Notification not found." });
    }

    try {
      const scope = {
        _id: req.params.notificationId,
        driver: req.user._id,
      };
      await notificationModel.updateOne(
        { ...scope, readAt: null },
        { $set: { readAt: new Date() } },
      );
      const notification = await notificationModel
        .findOne(scope)
        .select(notificationProjection)
        .lean();

      if (!notification) {
        return res.status(404).json({ message: "Notification not found." });
      }

      return res.json({ notification: serializeNotification(notification) });
    } catch (error) {
      console.error("Driver notification could not be marked read:", error);
      return res.status(500).json({
        message: "Driver notification could not be marked read.",
      });
    }
  },
});

const handlers = createDriverNotificationHandlers();

export const listDriverNotifications = handlers.list;
export const markDriverNotificationRead = handlers.markRead;
