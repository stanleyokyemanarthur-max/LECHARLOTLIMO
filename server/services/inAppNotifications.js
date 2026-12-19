import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import User from "../models/User.js";

const DEFAULT_ADMIN_ROLE = "admin";

const idString = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value._id && value._id !== value) return String(value._id);
  return String(value);
};

const toObjectId = (value) => {
  if (!value) return null;
  if (typeof value === "string") {
    return mongoose.Types.ObjectId.isValid(value)
      ? new mongoose.Types.ObjectId(value)
      : value;
  }
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (value._id && value._id !== value) return toObjectId(value._id);
  return value;
};

const resolveDeps = (options = {}) => ({
  notificationModel: options.notificationModel || Notification,
  userModel: options.userModel || User,
  allowDisconnected: Boolean(options.allowDisconnected),
});

const persistAllowed = (notificationModel, deps = {}) =>
  Boolean(deps.allowDisconnected) ||
  notificationModel !== Notification ||
  mongoose.connection?.readyState === 1;

const userLookupAllowed = (userModel, deps = {}) =>
  Boolean(deps.allowDisconnected) ||
  userModel !== User ||
  mongoose.connection?.readyState === 1;

const cleanMetadata = (metadata = {}) => {
  const result = {};
  for (const [key, value] of Object.entries(metadata || {})) {
    if (value === undefined) continue;
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) {
      result[key] = value;
    } else if (value instanceof Date) {
      result[key] = value.toISOString();
    } else if (Array.isArray(value)) {
      result[key] = value
        .filter((item) => ["string", "number", "boolean"].includes(typeof item))
        .slice(0, 20);
    }
  }
  return result;
};

const bookingRef = (booking) =>
  booking?.bookingNumber || idString(booking?._id) || "your reservation";

const routeText = (booking) =>
  `${booking?.pickupLocation || "Pickup"} → ${booking?.dropoffLocation || "Destination"}`;

const formatPickupTime = (booking) => {
  if (!booking?.pickupDate) return "time unavailable";
  const date = new Date(booking.pickupDate);
  if (Number.isNaN(date.getTime())) return "time unavailable";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const bookingMetadata = (booking, extra = {}) =>
  cleanMetadata({
    bookingId: idString(booking?._id),
    bookingNumber: booking?.bookingNumber || null,
    ...extra,
  });

export const createInAppNotification = async ({
  recipient = null,
  recipientRole,
  type,
  title,
  message,
  booking = null,
  bookingNumber = null,
  metadata = {},
  dedupeKey,
  notificationModel = Notification,
  allowDisconnected = false,
}) => {
  if (!recipientRole || !type || !title || !message || !dedupeKey) {
    return null;
  }
  if (recipientRole !== "guest" && !recipient) return null;
  if (recipientRole === "guest" && !booking) return null;

  const deps = { allowDisconnected };
  if (!persistAllowed(notificationModel, deps)) return null;

  const bookingId = toObjectId(booking);
  const recipientId = toObjectId(recipient);
  const storageKey = `${dedupeKey}:${recipientRole}:${
    recipientId ? String(recipientId) : idString(bookingId) || "none"
  }`;

  try {
    const result = await notificationModel.updateOne(
      { dedupeKey: storageKey },
      {
        $setOnInsert: {
          recipient: recipientId,
          recipientRole,
          type,
          title,
          message,
          booking: bookingId,
          bookingNumber: bookingNumber || null,
          metadata: cleanMetadata(metadata),
          dedupeKey: storageKey,
          readAt: null,
        },
      },
      { upsert: true }
    );
    return result || null;
  } catch (error) {
    if (error?.code === 11000) return null;
    console.error("In-app notification creation failed:", error.message);
    return null;
  }
};

export const resolveAdminRecipients = async ({
  userModel = User,
  allowDisconnected = false,
} = {}) => {
  const deps = { allowDisconnected };
  if (!userLookupAllowed(userModel, deps)) return [];
  try {
    const admins = await userModel
      .find({ role: DEFAULT_ADMIN_ROLE, status: { $ne: "blocked" } })
      .select("_id")
      .lean();
    if (!Array.isArray(admins)) return [];
    return admins.map((admin) => admin?._id).filter(Boolean);
  } catch (error) {
    console.error("Admin notification recipients could not be loaded:", error.message);
    return [];
  }
};

const notifyAdmins = async (payload, options = {}) => {
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const adminIds = await resolveAdminRecipients({
    userModel: deps.userModel,
    allowDisconnected: deps.allowDisconnected,
  });
  for (const adminId of adminIds) {
    await createInAppNotification({
      ...payload,
      recipient: adminId,
      recipientRole: "admin",
      notificationModel: deps.notificationModel,
      allowDisconnected: deps.allowDisconnected,
    });
  }
};

const notifyCustomerOrGuest = async (booking, payload, options = {}) => {
  const deps = resolveDeps(options);
  if (!booking) return;
  const customerId = idString(booking.user);
  if (customerId) {
    await createInAppNotification({
      ...payload,
      recipient: customerId,
      recipientRole: "customer",
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      notificationModel: deps.notificationModel,
      allowDisconnected: deps.allowDisconnected,
    });
    return;
  }
  if (booking.user == null) {
    await createInAppNotification({
      ...payload,
      recipient: null,
      recipientRole: "guest",
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      notificationModel: deps.notificationModel,
      allowDisconnected: deps.allowDisconnected,
    });
  }
};

const notifyDriver = async (booking, payload, driverId, options = {}) => {
  const deps = resolveDeps(options);
  const targetDriverId = idString(driverId || booking?.driver);
  if (!booking || !targetDriverId) return;
  await createInAppNotification({
    ...payload,
    recipient: targetDriverId,
    recipientRole: "driver",
    booking: booking._id,
    bookingNumber: booking.bookingNumber || null,
    notificationModel: deps.notificationModel,
    allowDisconnected: deps.allowDisconnected,
  });
};

/**
 * New booking created (pending payment). Admin needs visibility of the new
 * reservation, which is not confirmed until payment and admin confirmation.
 */
export const notifyBookingCreatedInApp = async (booking, options = {}) => {
  if (!booking) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  await notifyAdmins(
    {
      type: "booking_created",
      title: "New booking requires attention",
      message: `New booking ${ref} for ${routeText(booking)} was created and is awaiting payment. Pickup ${formatPickupTime(booking)}. The booking is not confirmed.`,
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      metadata: bookingMetadata(booking, {
        event: "booking_created",
        status: booking.status || "pending",
        paymentStatus: booking.paymentStatus || "awaiting_payment",
      }),
      dedupeKey: `booking_created:${idString(booking._id)}`,
    },
    options
  );
};

/**
 * Verified payment recorded. This never confirms the booking; the admin
 * notification explicitly states that admin confirmation is still required.
 */
export const notifyPaymentReceivedInApp = async (
  booking,
  { requiresReview = false, ...options } = {}
) => {
  if (!booking) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const bookingStatus = booking.status || "pending";
  const review = Boolean(requiresReview || booking.requiresPaymentReview);

  const adminTitle = review
    ? "Payment received — manual review required"
    : "Payment received — confirmation required";
  const adminMessage = review
    ? `Payment for booking ${ref} (${routeText(booking)}) was received, but the booking is ${bookingStatus} and requires manual admin review before any further action.`
    : `Payment for booking ${ref} (${routeText(booking)}) was received. The booking is still ${bookingStatus} and requires admin confirmation — payment alone does not confirm the booking.`;

  await notifyAdmins(
    {
      type: review ? "payment_received_review" : "payment_received",
      title: adminTitle,
      message: adminMessage,
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      metadata: bookingMetadata(booking, {
        event: "payment_received",
        status: bookingStatus,
        requiresReview: review,
        requiresAdminConfirmation: !review,
      }),
      dedupeKey: `payment_received:${idString(booking._id)}`,
    },
    options
  );

  const customerTitle = "Payment received";
  const customerMessage = review
    ? `Payment for booking ${ref} was received and is under review by our team.`
    : `Payment for booking ${ref} was received. Your booking is awaiting confirmation from our team.`;

  await notifyCustomerOrGuest(
    booking,
    {
      type: "payment_received",
      title: customerTitle,
      message: customerMessage,
      metadata: bookingMetadata(booking, {
        event: "payment_received",
        requiresReview: review,
      }),
      dedupeKey: `payment_received:${idString(booking._id)}`,
    },
    options
  );
};

const statusCopy = (newStatus, booking) => {
  const ref = bookingRef(booking);
  if (newStatus === "confirmed") {
    return {
      type: "booking_confirmed",
      title: "Booking confirmed",
      message: `Your booking ${ref} (${routeText(booking)}) has been confirmed. Pickup ${formatPickupTime(booking)}.`,
    };
  }
  if (newStatus === "enroute") {
    return {
      type: "booking_enroute",
      title: "Chauffeur en route",
      message: `Your chauffeur is en route for booking ${ref} (${routeText(booking)}).`,
    };
  }
  if (newStatus === "completed") {
    return {
      type: "booking_completed",
      title: "Trip completed",
      message: `Your trip for booking ${ref} has been completed. Thank you for choosing Le Charlot Limousine.`,
    };
  }
  if (newStatus === "pending") {
    return {
      type: "booking_status_changed",
      title: "Booking status updated",
      message: `Booking ${ref} is currently pending.`,
    };
  }
  return {
    type: "booking_status_changed",
    title: "Booking status updated",
    message: `Booking ${ref} is now ${newStatus || "updated"}.`,
  };
};

export const notifyBookingStatusChangedInApp = async (
  booking,
  { newStatus, previousStatus, actor = "admin", ...options } = {}
) => {
  if (!booking || !newStatus) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  if (previousStatus && previousStatus === newStatus) return;

  const ref = bookingRef(booking);
  const copy = statusCopy(newStatus, booking);
  const metadata = bookingMetadata(booking, {
    event: "booking_status_changed",
    status: newStatus,
    previousStatus: previousStatus || null,
    actor,
  });

  await notifyCustomerOrGuest(
    booking,
    {
      ...copy,
      metadata,
      dedupeKey: `booking_status:${idString(booking._id)}:${newStatus}`,
    },
    options
  );

  if (actor !== "driver") {
    await notifyDriver(
      booking,
      {
        type: "driver_booking_status",
        title: `Booking ${newStatus === "confirmed" ? "confirmed" : newStatus}`,
        message: `Booking ${ref} (${routeText(booking)}) is now ${newStatus}. Pickup ${formatPickupTime(booking)}.`,
        metadata,
        dedupeKey: `driver_booking_status:${idString(booking._id)}:${newStatus}`,
      },
      booking.driver,
      options
    );
  }

  if (actor === "driver") {
    await notifyAdmins(
      {
        type: "driver_status_update",
        title: "Driver updated a booking",
        message: `The assigned driver marked booking ${ref} (${routeText(booking)}) as ${newStatus}.`,
        booking: booking._id,
        bookingNumber: booking.bookingNumber || null,
        metadata,
        dedupeKey: `driver_status_update:${idString(booking._id)}:${newStatus}`,
      },
      options
    );
  }
};

export const notifyBookingCancelledInApp = async (
  booking,
  { cancelledBy = "customer", ...options } = {}
) => {
  if (!booking) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const metadata = bookingMetadata(booking, {
    event: "booking_cancelled",
    status: "cancelled",
    cancelledBy,
  });

  await notifyAdmins(
    {
      type: "booking_cancelled",
      title: "Booking cancelled",
      message: `Booking ${ref} (${routeText(booking)}) was cancelled by ${cancelledBy}. Pickup was ${formatPickupTime(booking)}.`,
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      metadata,
      dedupeKey: `booking_cancelled:${idString(booking._id)}`,
    },
    options
  );

  await notifyCustomerOrGuest(
    booking,
    {
      type: "booking_cancelled",
      title: "Booking cancelled",
      message: `Booking ${ref} (${routeText(booking)}) has been cancelled.`,
      metadata,
      dedupeKey: `booking_cancelled:${idString(booking._id)}`,
    },
    options
  );

  await notifyDriver(
    booking,
    {
      type: "driver_booking_cancelled",
      title: "Assigned booking cancelled",
      message: `Assigned booking ${ref} (${routeText(booking)}) scheduled for ${formatPickupTime(booking)} has been cancelled.`,
      metadata,
      dedupeKey: `driver_booking_cancelled:${idString(booking._id)}`,
    },
    booking.driver,
    options
  );
};

export const notifyPaymentFailedInApp = async (
  booking,
  { reason, ...options } = {}
) => {
  if (!booking) return;
  if (booking.paymentStatus === "paid" || booking.isPaid) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const safeReason =
    typeof reason === "string" && reason.trim()
      ? reason.trim()
      : "The payment provider reported that the payment did not complete.";
  const metadata = bookingMetadata(booking, {
    event: "payment_failed",
    paymentStatus: booking.paymentStatus || "failed",
  });

  await notifyAdmins(
    {
      type: "payment_failed",
      title: "Payment failed — booking requires attention",
      message: `Payment for booking ${ref} (${routeText(booking)}) did not complete. The booking is not confirmed. ${safeReason}`,
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      metadata,
      dedupeKey: `payment_failed:${idString(booking._id)}`,
    },
    options
  );

  await notifyCustomerOrGuest(
    booking,
    {
      type: "payment_failed",
      title: "Payment did not complete",
      message: `Payment for booking ${ref} did not complete. Your booking is not confirmed yet.`,
      metadata,
      dedupeKey: `payment_failed:${idString(booking._id)}`,
    },
    options
  );
};

export const notifyBookingExpiredInApp = async (booking, options = {}) => {
  if (!booking) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const metadata = bookingMetadata(booking, {
    event: "booking_expired",
    status: "expired",
  });

  await notifyAdmins(
    {
      type: "booking_expired",
      title: "Booking expired without payment",
      message: `Unpaid booking ${ref} (${routeText(booking)}) expired without payment and is not confirmed.`,
      booking: booking._id,
      bookingNumber: booking.bookingNumber || null,
      metadata,
      dedupeKey: `booking_expired:${idString(booking._id)}`,
    },
    options
  );

  await notifyCustomerOrGuest(
    booking,
    {
      type: "booking_expired",
      title: "Booking hold expired",
      message: `The payment hold for booking ${ref} has expired. The booking is not confirmed.`,
      metadata,
      dedupeKey: `booking_expired:${idString(booking._id)}`,
    },
    options
  );
};

export const notifyDriverAssignmentInApp = async (
  booking,
  {
    driverId,
    previousDriverId = null,
    assignmentId = null,
    isNewAssignment = true,
    ...options
  } = {}
) => {
  if (!booking || !driverId || !isNewAssignment) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const eventId = idString(assignmentId) || idString(booking._id);
  const previousId = idString(previousDriverId);
  const nextDriverId = idString(driverId);
  const isReassignment = Boolean(previousId && previousId !== nextDriverId);
  const baseMetadata = bookingMetadata(booking, {
    event: "driver_assigned",
    assignmentId: eventId,
    pickupLocation: booking.pickupLocation || null,
    dropoffLocation: booking.dropoffLocation || null,
    pickupDate: booking.pickupDate || null,
    status: booking.status || null,
  });

  await notifyDriver(
    booking,
    {
      type: "driver_assigned",
      title: isReassignment ? "Booking reassigned to you" : "New booking assigned",
      message: `${isReassignment ? "Booking" : "Booking"} ${ref} has been ${
        isReassignment ? "reassigned to you" : "assigned to you"
      }. ${routeText(booking)}. Pickup ${formatPickupTime(booking)}.`,
      metadata: { ...baseMetadata, canOpenBooking: true },
      dedupeKey: `driver_assigned:${idString(booking._id)}:${eventId}`,
    },
    nextDriverId,
    options
  );

  if (isReassignment) {
    await notifyDriver(
      booking,
      {
        type: "driver_reassigned",
        title: "Booking reassigned",
        message: `Booking ${ref} (${routeText(booking)}) has been reassigned to another driver. You will no longer receive updates for this booking.`,
        metadata: {
          ...bookingMetadata(booking, {
            event: "driver_reassigned",
            assignmentId: eventId,
          }),
          canOpenBooking: false,
        },
        dedupeKey: `driver_reassigned:${idString(booking._id)}:${eventId}`,
      },
      previousId,
      options
    );
  }

  await notifyCustomerOrGuest(
    booking,
    {
      type: "driver_assigned",
      title: isReassignment ? "Driver assignment updated" : "Driver assigned",
      message: isReassignment
        ? `A new driver has been assigned to booking ${ref} (${routeText(booking)}).`
        : `A driver has been assigned to booking ${ref} (${routeText(booking)}).`,
      metadata: baseMetadata,
      dedupeKey: `customer_driver_assigned:${idString(booking._id)}:${eventId}`,
    },
    options
  );
};

export const notifyDriverUnassignedInApp = async (
  booking,
  { previousDriverId, eventId = null, ...options } = {}
) => {
  if (!booking || !previousDriverId) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;
  const ref = bookingRef(booking);
  const eventKey = idString(eventId) || idString(booking._id);

  await notifyDriver(
    booking,
    {
      type: "driver_unassigned",
      title: "Booking unassigned",
      message: `Booking ${ref} (${routeText(booking)}) is no longer assigned to you.`,
      metadata: {
        ...bookingMetadata(booking, {
          event: "driver_unassigned",
          assignmentId: eventKey,
        }),
        canOpenBooking: false,
      },
      dedupeKey: `driver_unassigned:${idString(booking._id)}:${eventKey}`,
    },
    previousDriverId,
    options
  );

  await notifyCustomerOrGuest(
    booking,
    {
      type: "driver_unassigned",
      title: "Driver assignment updated",
      message: `The driver assignment for booking ${ref} (${routeText(booking)}) has been updated. Our team will assign a driver shortly.`,
      metadata: bookingMetadata(booking, {
        event: "driver_unassigned",
        assignmentId: eventKey,
      }),
      dedupeKey: `driver_unassigned:${idString(booking._id)}:${eventKey}`,
    },
    options
  );
};

const detailFieldLabels = {
  pickupLocation: "pickup location",
  dropoffLocation: "destination",
  pickupDate: "pickup date/time",
  dropoffDate: "drop-off date/time",
  flightNumber: "flight number",
  specialRequests: "special instructions",
  passengers: "passenger count",
  luggage: "luggage",
  pickupIsAirport: "pickup airport flag",
  dropoffIsAirport: "destination airport flag",
  "returnTrip.pickupLocation": "return pickup location",
  "returnTrip.dropoffLocation": "return destination",
  "returnTrip.pickupDate": "return pickup date/time",
  "returnTrip.dropoffDate": "return drop-off date/time",
  "returnTrip.flightNumber": "return flight number",
};

export const notifyBookingDetailsChangedInApp = async (
  booking,
  { changes = {}, updatedAt = null, eventKey = null, ...options } = {}
) => {
  if (!booking) return;
  const changedFields = Object.keys(changes || {});
  if (!changedFields.length) return;
  const deps = resolveDeps(options);
  if (!persistAllowed(deps.notificationModel, deps)) return;

  const ref = bookingRef(booking);
  const summary = changedFields
    .map((field) => detailFieldLabels[field] || field)
    .join(", ");
  const signature = changedFields
    .sort()
    .map((field) => `${field}=${String(changes[field] ?? "")}`)
    .join("|")
    .slice(0, 300);
  const updatedAtKey = idString(eventKey) ||
    (updatedAt instanceof Date
      ? String(updatedAt.getTime())
      : idString(updatedAt) || String(Date.now()));
  const dedupeKey = `booking_details:${idString(booking._id)}:${updatedAtKey}:${signature}`;
  const metadata = bookingMetadata(booking, {
    event: "booking_details_updated",
    changedFields,
    pickupLocation: booking.pickupLocation || null,
    dropoffLocation: booking.dropoffLocation || null,
    pickupDate: booking.pickupDate || null,
  });

  await notifyCustomerOrGuest(
    booking,
    {
      type: "booking_details_updated",
      title: "Booking details updated",
      message: `Booking ${ref} was updated (${summary}). Pickup ${booking.pickupLocation || "N/A"}, destination ${booking.dropoffLocation || "N/A"}, pickup time ${formatPickupTime(booking)}.`,
      metadata,
      dedupeKey,
    },
    options
  );

  await notifyDriver(
    booking,
    {
      type: "driver_booking_updated",
      title: "Booking details updated",
      message: `Booking ${ref} has updated trip details (${summary}). Pickup ${booking.pickupLocation || "N/A"}, destination ${booking.dropoffLocation || "N/A"}, pickup time ${formatPickupTime(booking)}.${changes.specialRequests !== undefined ? " Please review the updated special instructions." : ""}`,
      metadata,
      dedupeKey,
    },
    booking.driver,
    options
  );
};
