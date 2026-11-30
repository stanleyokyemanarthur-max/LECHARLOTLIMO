import Booking from "../models/Booking.js";

const unauthorized = (res, message = "Not authorized") =>
  res.status(401).json({ message });

const forbidden = (res, message = "Not authorized to access this booking") =>
  res.status(403).json({ message });

export const assertBookingAccess = (req, booking) => {
  if (!booking) {
    throw Object.assign(new Error("Booking not found"), { statusCode: 404 });
  }

  if (req.user) {
    const ownerId = booking.user?._id ?? booking.user;
    if (ownerId?.toString?.() !== req.user._id?.toString?.()) {
      throw Object.assign(
        new Error("Not authorized to access this booking"),
        { statusCode: 403 }
      );
    }
    return;
  }

  if (req.guestBooking) {
    const requestedId = booking._id?.toString?.();
    const credentialId = req.guestBooking._id?.toString?.();
    if (!requestedId || requestedId !== credentialId || booking.user) {
      throw Object.assign(
        new Error("Not authorized to access this booking"),
        { statusCode: 403 }
      );
    }
    return;
  }

  throw Object.assign(new Error("Not authorized"), { statusCode: 401 });
};

export const loadAccessibleBooking = (source = "params") => async (req, res, next) => {
  try {
    const bookingId = source === "body"
      ? req.body?.bookingId
      : req.params?.id;

    if (!bookingId) {
      return res.status(400).json({ message: "Booking ID required" });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    assertBookingAccess(req, booking);
    req.accessibleBooking = booking;
    return next();
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ message: "Invalid booking ID" });
    }
    return res.status(err.statusCode || 500).json({ message: err.message });
  }
};

export { unauthorized, forbidden };
