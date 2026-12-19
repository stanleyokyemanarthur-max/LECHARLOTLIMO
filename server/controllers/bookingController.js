
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { sendEmail } from "../lib/sendEmail.js"; // ✅ adjust path if needed
import { calculateBookingPricing } from "../services/bookingPricing.js";
import { emailShell } from "../lib/emailShell.js";
import {
  generateGuestAccessToken,
  getGuestAccessExpiry,
  hashGuestAccessToken,
} from "../services/guestAccess.js";
import {
  serializeCustomerBooking,
  serializeStaffBooking,
} from "../utils/bookingSerializer.js";
import { assertBookingAccess } from "../middleware/bookingOwnership.js";
import { escapeHtml, getBookingContact } from "../utils/bookingContact.js";
import { ensureStripeSessionClosedForCancellation } from "../services/stripeCheckout.js";
import {
  buildTripIntervals,
  countFleetOverlaps,
  lockFleetAvailability,
  runWithTransactionRetry,
} from "../services/bookingAvailability.js";
import {
  INITIAL_BOOKING_HOLD_MS,
  isBookingPaymentExpired,
  paymentDeadlineFilter,
} from "../services/bookingDeadlines.js";
import {
  attachRewardToBooking,
  consumeRewardForBooking,
  isLockedFreeRideReward,
  lockRewardForBooking,
  releaseRewardForBooking,
} from "../services/rewardLifecycle.js";
import { resolveBookingFinancialState } from "../services/resolveBookingFinancialState.js";
import { persistDriverAssignment } from "../services/driverNotifications.js";
import {
  getBookingService,
  getBookingServiceLabel,
  normalizeBookingServiceKey,
} from "../config/bookingServices.js";
import {
  notifyBookingCancelled,
  notifyBookingCreated,
} from "../services/bookingNotifications.js";
import {
  notifyBookingDetailsChangedInApp,
  notifyBookingStatusChangedInApp,
  notifyDriverAssignmentInApp,
  notifyDriverUnassignedInApp,
} from "../services/inAppNotifications.js";
import { sendSms } from "../services/smsNotifications.js";
/* 
==============================
 🧾 CREATE BOOKING (customer or guest)
==============================
*/
export const createBooking = async (req, res) => {
  const session = await mongoose.startSession();
  let requestedGuestAccessHash = null;

  try {
    const {
      car,
      pickupLocation,
      dropoffLocation,
      pickupDate,
      dropoffDate,
      flightNumber,
      specialRequests,
      tripType,
      returnTrip,
      passengers,
      luggage,
      rewardId,
      guestDetails,
      guestAccessTokenHash,
      serviceType: requestedServiceType,
    } = req.body;

    const normalizedServiceType = normalizeBookingServiceKey(requestedServiceType);
    if (!normalizedServiceType) {
      return res.status(400).json({ error: "Unsupported service type." });
    }
    if (getBookingService(normalizedServiceType)?.quoteOnly) {
      return res.status(400).json({
        error: "This service requires a quote request and cannot be booked online.",
      });
    }

    if (req.guestBooking || (req.user?.role && req.user.role !== "customer")) {
      return res.status(403).json({ error: "Customer account or guest details required" });
    }

    const isGuest = !req.user;
    let guestContact = null;

    if (isGuest) {
      if (guestAccessTokenHash !== undefined) {
        if (
          typeof guestAccessTokenHash !== "string" ||
          !/^[a-f0-9]{64}$/i.test(guestAccessTokenHash)
        ) {
          return res.status(400).json({ error: "Invalid guest access hash" });
        }
        requestedGuestAccessHash = guestAccessTokenHash.toLowerCase();
      }
      const fullName = typeof guestDetails?.fullName === "string"
        ? guestDetails.fullName.trim()
        : "";
      const email = typeof guestDetails?.email === "string"
        ? guestDetails.email.trim().toLowerCase()
        : "";
      const phone = typeof guestDetails?.phone === "string"
        ? guestDetails.phone.trim()
        : "";

      if (fullName.length < 2) {
        return res.status(400).json({ error: "Guest full name is required" });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Valid guest email is required" });
      }
      if (phone.replace(/\D/g, "").length < 7) {
        return res.status(400).json({ error: "Valid guest phone is required" });
      }
      if (rewardId) {
        return res.status(400).json({ error: "Guest bookings cannot use rewards" });
      }

      guestContact = { fullName, email, phone };
    }

    if (!car || !pickupLocation || !dropoffLocation || !pickupDate) {
      return res.status(400).json({ error: "All booking fields are required." });
    }

    if (!mongoose.Types.ObjectId.isValid(car)) {
      return res.status(400).json({ error: "Invalid car ID." });
    }

    const intervals = buildTripIntervals({
      pickupDate,
      dropoffDate,
      tripType: tripType || "oneWay",
      returnTrip,
    });
    const start = intervals[0].start;
    const end = intervals[0].end;
    const now = new Date();

    // ✅ FIXED duplicate check
    let existingPendingQuery = Booking.findOne({
      ...(isGuest
        ? { user: null, "guestDetails.email": guestContact.email }
        : { user: req.user._id }),
      car,
      status: "pending",
      paymentStatus: "awaiting_payment",
      pickupDate: start,
      ...paymentDeadlineFilter(now),
    });
    if (isGuest && requestedGuestAccessHash) {
      existingPendingQuery = existingPendingQuery.select("+guestTokenHash");
    }
    const existingPending = await existingPendingQuery;

    if (existingPending) {
      if (isGuest) {
        if (
          requestedGuestAccessHash &&
          existingPending.guestTokenHash === requestedGuestAccessHash
        ) {
          return res.status(409).json({
            resumePayment: true,
            booking: serializeCustomerBooking(existingPending),
            message: "This guest booking is already awaiting payment.",
          });
        }

        return res.status(409).json({
          error: "A booking with these trip details is already awaiting payment.",
        });
      }

      return res.status(409).json({
        resumePayment: true,
        booking: serializeCustomerBooking(existingPending),
        message: "You already have a booking awaiting payment.",
      });
    }

    const carData = await Car.findById(car);
    if (!carData) return res.status(404).json({ error: "CAR_NOT_FOUND" });

    if (carData.status === "unavailable") {
      return res.status(409).json({
        error: "This vehicle is currently unavailable. Please choose another vehicle.",
      });
    }

    if (!carData.fleetKey) {
      return res.status(400).json({ error: "Missing fleetKey" });
    }

    const totalUnits = Number(carData.totalUnits);
    if (!Number.isInteger(totalUnits) || totalUnits < 1) {
      return res.status(400).json({ error: "Invalid fleet capacity" });
    }

    if (rewardId && !mongoose.Types.ObjectId.isValid(rewardId)) {
      return res.status(400).json({ error: "Invalid reward ID" });
    }

    const bookingPricing = await calculateBookingPricing({
      pickup: pickupLocation,
      dropoff: dropoffLocation,
      tripType: tripType || "oneWay",
      returnTrip,
      carData,
    });

    if (
      !Number.isFinite(bookingPricing.totalPrice) ||
      bookingPricing.totalPrice <= 0
    ) {
      throw new Error("INVALID_BOOKING_PRICE");
    }

    const returnEnd = intervals[1]?.end || end;
    const guestAccessEnd = returnEnd;

    let createdBooking;
    let guestAccessToken = null;
    let persistedGuestAccessHash = null;

    if (isGuest) {
      if (requestedGuestAccessHash) {
        persistedGuestAccessHash = requestedGuestAccessHash;
      } else {
        guestAccessToken = generateGuestAccessToken();
        persistedGuestAccessHash = hashGuestAccessToken(guestAccessToken);
      }
    }

    await runWithTransactionRetry(session, async () => {
      await lockFleetAvailability(carData.fleetKey, session);

      const lockedCar = await Car.findById(car).session(session);
      if (!lockedCar) {
        throw Object.assign(new Error("CAR_NOT_FOUND"), { statusCode: 404 });
      }
      if (lockedCar.fleetKey !== carData.fleetKey) {
        throw Object.assign(
          new Error("Vehicle fleet changed while booking. Please select the vehicle again."),
          { statusCode: 409 },
        );
      }
      if (lockedCar.status === "unavailable") {
        throw Object.assign(
          new Error("This vehicle is currently unavailable. Please choose another vehicle."),
          { statusCode: 409 },
        );
      }

      const lockedTotalUnits = Number(lockedCar.totalUnits);
      if (!Number.isInteger(lockedTotalUnits) || lockedTotalUnits < 1) {
        throw Object.assign(new Error("Invalid fleet capacity"), { statusCode: 400 });
      }

      const lockedReward = rewardId
        ? await lockRewardForBooking({
            rewardId,
            userId: req.user._id,
            now,
            session,
          })
        : null;

      const overlap = await countFleetOverlaps({
        fleetKey: carData.fleetKey,
        intervals,
        session,
        now,
      });

      if (overlap >= lockedTotalUnits) {
        throw new Error("CAR_UNAVAILABLE");
      }

      const rate = Number(carData.perMileRate);
      const multiplier = Number(carData.rateMultiplier || 1);

      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error("INVALID_CAR_PRICING");
      }

      const [booking] = await Booking.create(
        [
          {
            user: req.user?._id || null,
            guestDetails: guestContact,
            guestTokenHash: persistedGuestAccessHash,
            guestAccessExpiresAt: persistedGuestAccessHash
              ? getGuestAccessExpiry(guestAccessEnd)
              : null,
            guestAccessRevokedAt: null,
            car,
            fleetKey: carData.fleetKey,
            driver: null,
            serviceType: normalizedServiceType,

            carSnapshot: {
              name: carData.name,
              category: carData.type,
              type: carData.type,
              image: carData.image,
              pricePerMile: rate,
              rateMultiplier: multiplier,
              totalUnits: lockedTotalUnits,
              fleetKey: carData.fleetKey,
            },

            pickupLocation,
            dropoffLocation,
            pickupIsAirport: req.body.pickupIsAirport || false,
            dropoffIsAirport: req.body.dropoffIsAirport || false,
            flightNumber: flightNumber || null,
            specialRequests:
              typeof specialRequests === "string"
                ? specialRequests.trim().slice(0, 500)
                : "",
            passengers: Number(passengers || 1),
            luggage: Number(luggage || 0),
            pickupDate: start,
            dropoffDate: end,
            tripType: bookingPricing.tripType,
            returnTrip:
              bookingPricing.tripType === "roundTrip"
                ? returnTrip
                : null,

            distance: bookingPricing.outboundDistance,
            returnDistance: bookingPricing.returnDistance,
            totalDistance: bookingPricing.totalDistance,
            totalPrice: lockedReward ? 0 : bookingPricing.totalPrice,

            pricing: {
              outboundFare: bookingPricing.outboundFare,
              returnFare: bookingPricing.returnFare,
              outboundDistance: bookingPricing.outboundDistance,
              returnDistance: bookingPricing.returnDistance,
            },
            pricingLocked: true,

            isPaid: false,
            reward: lockedReward?._id || null,
            freeReason: lockedReward ? "reward" : null,

            holdExpiresAt: new Date(now.getTime() + INITIAL_BOOKING_HOLD_MS),
            checkoutStartedAt: null,
            checkoutExpiresAt: null,
            expiredAt: null,
            paymentReceivedAt: null,
            latePayment: false,
            requiresPaymentReview: false,

            status: "pending",
            paymentStatus: "awaiting_payment",
          },
        ],
        { session }
      );

      if (lockedReward) {
        const attached = await attachRewardToBooking({
          rewardId: lockedReward._id,
          bookingId: booking._id,
          session,
        });
        if (!attached?.matchedCount) {
          throw Object.assign(new Error("Reward could not be attached to this booking"), {
            statusCode: 409,
          });
        }
      }

      createdBooking = booking;
    });

    notifyBookingCreated(createdBooking).catch((notificationError) => {
      console.error("Booking created notification failed:", notificationError.message);
    });

    return res.status(201).json({
      message: "Booking created successfully",
      booking: serializeCustomerBooking(createdBooking),
      ...(guestAccessToken ? { guestAccessToken } : {}),
    });

  } catch (err) {
    if (!req.user && requestedGuestAccessHash && err.code === 11000) {
      try {
        const existingBooking = await Booking.findOne({
          user: null,
          guestTokenHash: requestedGuestAccessHash,
        }).select("+guestTokenHash");

        if (
          existingBooking?.guestTokenHash === requestedGuestAccessHash &&
          existingBooking.status === "pending" &&
          existingBooking.paymentStatus === "awaiting_payment"
        ) {
          return res.status(409).json({
            resumePayment: true,
            booking: serializeCustomerBooking(existingBooking),
            message: "This guest booking is already awaiting payment.",
          });
        }
      } catch (lookupError) {
        console.error("Guest booking recovery lookup failed:", {
          message: lookupError.message,
        });
      }
    }

    console.error(err);

    return res.status(
      err.statusCode ||
      (err.message === "CAR_UNAVAILABLE"
        ? 409
        : err.message === "CAR_NOT_FOUND"
          ? 404 :
          err.message === "INVALID_BOOKING_PRICE" ? 400 : 500)
    ).json({ error: err.message });

  } finally {
    session.endSession();
  }
};

export const estimateBooking = async (req, res) => {
  try {
    const {
      pickup,
      dropoff,
      carId,
      tripType,
      returnPickup,
      returnDropoff,
    } = req.body;

    if (!pickup || !dropoff || !carId) {
      return res.status(400).json({
        error: "pickup, dropoff, and carId are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(carId)) {
      return res.status(400).json({ error: "Invalid car ID" });
    }

    const carData = await Car.findById(carId);

    if (!carData) {
      return res.status(404).json({ error: "Car not found" });
    }

    const bookingPricing = await calculateBookingPricing({
      pickup,
      dropoff,
      tripType: tripType || "oneWay",
      returnTrip: {
        pickupLocation: returnPickup,
        dropoffLocation: returnDropoff,
      },
      carData,
    });

    return res.json({
      tripType: bookingPricing.tripType,
      outbound: bookingPricing.outboundEstimate,
      return: bookingPricing.returnEstimate,
      totalPrice: bookingPricing.totalPrice,
      perMileRate: carData.perMileRate,
    });
  } catch (err) {
    console.error("Estimate booking error:", err);
    return res.status(err.statusCode || 500).json({
      error: err.statusCode
        ? err.message
        : "Failed to calculate booking estimate",
    });
  }
};

export const getUserBookings = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    const bookings = await Booking.find({ user: req.user._id }).populate("car");
    res.json(bookings.map(serializeCustomerBooking));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const getBooking = async (req, res) => {
  try {
    const booking = req.accessibleBooking || await Booking.findById(req.params.id);
    assertBookingAccess(req, booking);
    return res.json({ booking: serializeCustomerBooking(booking) });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find()
      .populate("user", "name email phone")
      .populate("car")
      .populate("driver", "name email")
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(bookings.map(serializeStaffBooking));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};



export const assignDriver = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { driverId } = req.body;

    const booking = await Booking.findById(req.params.id)
      .populate("user")
      .populate("car")
      .select("+driverAssignmentId")
      .session(session);

    if (!booking) return res.status(404).json({ error: "Booking not found" });

    const previousDriverId = booking.driver || null;
    const previousAssignmentId = booking.driverAssignmentId || null;

    if (driverId === null || driverId === "null" || driverId === "") {
      await session.withTransaction(async () => {
        booking.driver = null;
        booking.driverStatus = "unassigned";
        booking.driverAssignmentId = null;
        await booking.save({ session });
      });

      const updated = await Booking.findById(booking._id)
        .populate("user")
        .populate("car")
        .populate("driver", "name email");

      try {
        if (previousDriverId) {
          await notifyDriverUnassignedInApp(updated, {
            previousDriverId,
            eventId: previousAssignmentId || booking._id,
          });
        }
      } catch (notificationError) {
        console.error(
          "Driver unassignment notification failed:",
          notificationError.message
        );
      }

      return res.json(serializeStaffBooking(updated));
    }


    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ error: "Invalid driverId" });
    }

    const driver = await User.findById(driverId).select("name email role status");
    if (!driver) return res.status(404).json({ error: "Driver not found" });
    if (driver.role !== "driver") return res.status(400).json({ error: "User is not a driver" });
    if (driver.status !== "active") return res.status(400).json({ error: "Driver is not active" });

    const sameDriver = booking.driver?.toString() === driver._id.toString();
    const hasAssignmentEvent = sameDriver && Boolean(booking.driverAssignmentId);
    const assignmentId = hasAssignmentEvent
      ? booking.driverAssignmentId
      : new mongoose.Types.ObjectId();

    await session.withTransaction(async () => {
      await persistDriverAssignment({
        booking,
        driver,
        assignmentId,
        isNewAssignment: !hasAssignmentEvent,
        session,
      });
    });

    const updated = await Booking.findById(booking._id)
      .populate("user", "name email phone")
      .populate("car", "name")
      .populate("driver", "name email");

    try {
      await notifyDriverAssignmentInApp(updated, {
        driverId: driver._id,
        previousDriverId: sameDriver ? null : previousDriverId,
        assignmentId,
        isNewAssignment: !hasAssignmentEvent,
      });
    } catch (notificationError) {
      console.error(
        "Driver assignment notification failed:",
        notificationError.message
      );
    }

    const contact = getBookingContact(updated);
    try {
      await sendEmail({
        to: driver.email,
        subject: "New Booking Assigned — Le Charlot Limousine",
        html: emailShell(`
  <div style="font-family:Arial,sans-serif;color: #ffffff;line-height:1.6;">

    <h2 style="color:#B8860B;margin-bottom:5px;">
      LE CHARLOT LIMOUSINE
    </h2>

    <h3 style="margin-top:0;">
      DRIVER TRIP SHEET
    </h3>

    <hr>

    <h3>Booking Information</h3>

    <table cellpadding="6" cellspacing="0">
      <tr>
        <td><strong>Booking ID:</strong></td>
        <td>${updated.bookingNumber || updated._id}</td>
      </tr>

      <tr>
        <td><strong>Status:</strong></td>
        <td>${updated.status}</td>
      </tr>

      <tr>
        <td><strong>Vehicle:</strong></td>
        <td>${escapeHtml(updated.car?.name || "N/A")}</td>
      </tr>
    </table>

    <hr>

    <h3>Passenger Information</h3>

    <table cellpadding="6" cellspacing="0">
      <tr>
        <td><strong>Name:</strong></td>
        <td>${escapeHtml(contact.name || "Guest")}</td>
      </tr>

      <tr>
        <td><strong>Phone:</strong></td>
        <td>${escapeHtml(contact.phone || "N/A")}</td>
      </tr>

      <tr>
        <td><strong>Passengers:</strong></td>
        <td>${updated.passengers || "N/A"}</td>
      </tr>

      <tr>
        <td><strong>Luggage:</strong></td>
        <td>${updated.luggage || "N/A"}</td>
      </tr>
    </table>

    <hr>

    <h3>Pickup Details</h3>

    <table cellpadding="6" cellspacing="0">

      <tr>
        <td><strong>Pickup Address:</strong></td>
        <td>${escapeHtml(updated.pickupLocation)}</td>
      </tr>

      <tr>
        <td><strong>Date & Time:</strong></td>
        <td>${new Date(updated.pickupDate).toLocaleString()}</td>
      </tr>

   ${updated.pickupIsAirport && updated.flightNumber
            ? `
<tr>
  <td><strong>Arrival Flight:</strong></td>
  <td>${escapeHtml(updated.flightNumber)}</td>
</tr>
`
            : ""
          }

    </table>

    <hr>

    <h3>Destination</h3>

    <table cellpadding="6" cellspacing="0">

      <tr>
        <td><strong>Dropoff:</strong></td>
        <td>${escapeHtml(updated.dropoffLocation)}</td>
      </tr>
      ${updated.dropoffIsAirport && updated.flightNumber
            ? `
<tr>
  <td><strong>Departure Flight:</strong></td>
  <td>${escapeHtml(updated.flightNumber)}</td>
</tr>
`
            : ""
          }

    </table>

    ${updated.tripType === "roundTrip" && updated.returnTrip
            ? `
      <hr>

     <hr>

<h3>Return Trip</h3>


<table cellpadding="6" cellspacing="0">

<tr>
<td><strong>Pickup:</strong></td>
<td>${escapeHtml(updated.returnTrip.pickupLocation)}</td>
</tr>

<tr>
<td><strong>Dropoff:</strong></td>
<td>${escapeHtml(updated.returnTrip.dropoffLocation)}</td>
</tr>

<tr>
<td><strong>Date & Time:</strong></td>
<td>${new Date(updated.returnTrip.pickupDate).toLocaleString()}</td>
</tr>

${updated.returnTrip?.pickupIsAirport &&
              updated.returnTrip?.flightNumber
              ? `
<tr>
  <td><strong>Arrival Flight:</strong></td>
  <td>${escapeHtml(updated.returnTrip.flightNumber)}</td>
</tr>
`
              : ""
            }

${updated.returnTrip?.dropoffIsAirport &&
              updated.returnTrip?.flightNumber
              ? `
<tr>
  <td><strong>Departure Flight:</strong></td>
  <td>${escapeHtml(updated.returnTrip.flightNumber)}</td>
</tr>
`
              : ""
            }

</table>
      `
            : ""
          }

    <hr>

    <p>
      Please arrive early, verify passenger identity, assist with luggage,
      and provide professional chauffeur service.
    </p>

    <p>
      This document serves as your official trip sheet for this assignment.
    </p>

  </div>
`),
      });
    } catch (emailErr) {
      console.error("Driver assignment email failed:", emailErr);
    }

    res.json(serializeStaffBooking(updated));
  } catch (err) {
    console.error("Assign driver error:", err);
    res.status(500).json({ error: err.message });
  } finally {
    session.endSession();
  }
};

export const getDriverBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ driver: req.user._id })
      .populate("user", "name email phone")
      .populate("car", "name type image")
      .populate("driver", "name email");

    res.json(bookings.map(serializeStaffBooking));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const cancellationConflict = (message) =>
  Object.assign(new Error(message), { statusCode: 409 });

const cancelPendingBooking = async (booking, { cancelledBy } = {}) => {
  if (!booking) {
    throw Object.assign(new Error("Booking not found"), { statusCode: 404 });
  }
  if (booking.paymentStatus === "paid" || booking.isPaid) {
    throw cancellationConflict("Paid bookings cannot be cancelled without a verified refund");
  }
  if (booking.status !== "pending") {
    throw cancellationConflict("Only pending bookings can be cancelled");
  }
  if (booking.paypalCaptureAttemptId || booking.paypalCaptureCompletedAt) {
    throw cancellationConflict("Payment is being processed and cannot be cancelled");
  }

  try {
    await ensureStripeSessionClosedForCancellation(booking);
  } catch (paymentError) {
    if (paymentError.statusCode) throw paymentError;
    throw cancellationConflict(paymentError.message);
  }

  const cancelledBooking = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paymentStatus: { $ne: "paid" },
      isPaid: { $ne: true },
      status: "pending",
      paypalCaptureAttemptId: null,
      paypalCaptureCompletedAt: null,
      ...(booking.stripeSessionId
        ? { stripeSessionId: booking.stripeSessionId }
        : {}),
    },
    {
      $set: {
        status: "cancelled",
        paymentStatus: "cancelled",
        ...(booking.user
          ? {}
          : { guestAccessRevokedAt: new Date() }),
      },
    },
    { new: true }
  );

  if (!cancelledBooking) {
    const currentBooking = await Booking.findById(booking._id);
    if (currentBooking?.paymentStatus === "paid" || currentBooking?.isPaid) {
      throw cancellationConflict("Paid bookings cannot be cancelled without a verified refund");
    }
    if (
      currentBooking?.paypalCaptureAttemptId ||
      currentBooking?.paypalCaptureCompletedAt
    ) {
      throw cancellationConflict("Payment is being processed and cannot be cancelled");
    }
    throw cancellationConflict("Booking changed while cancellation was being processed");
  }

  await releaseRewardForBooking(cancelledBooking);

  await notifyBookingCancelled(cancelledBooking, {
    cancelledBy: cancelledBy || (booking.user ? "customer" : "guest"),
  });

  return cancelledBooking;
};

export const updateBookingStatus = async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  const isAdmin = req.user.role === "admin";
  const isDriver = req.user.role === "driver";

  if (!isAdmin && !isDriver) {
    return res.status(403).json({ error: "Not allowed" });
  }

  const session = await mongoose.startSession();

  try {
    let booking;
    let statusTransition = null;

    if (isAdmin && req.body.status === "cancelled") {
      booking = await Booking.findById(req.params.id);
      if (!booking) {
        return res.status(404).json({ error: "Booking not found" });
      }

      const cancelledBooking = await cancelPendingBooking(booking, {
        cancelledBy: "admin",
      });
      return res.json(serializeStaffBooking(cancelledBooking));
    }

    await session.withTransaction(async () => {
      booking = await Booking.findById(req.params.id)
        .populate("user", "email name phone")
        .populate("reward")
        .populate("driver")
        .session(session);

      if (!booking) throw new Error("BOOKING_NOT_FOUND");

      const requestedStatus = req.body.status;
      const prevStatus = booking.status;
      const newStatus = requestedStatus || prevStatus;

      // =============================
      // 🚨 DRIVER RESTRICTIONS (IMPORTANT FIX)
      // =============================
      if (isDriver) {
        const allowed = ["enroute", "completed"];

        if (!allowed.includes(newStatus)) {
          return res.status(403).json({
            error: "Drivers can only update to enroute or completed",
          });
        }

        if (!booking.driver || booking.driver._id.toString() !== req.user._id.toString()) {
          return res.status(403).json({
            error: "You are not assigned to this booking",
          });
        }
      }

      // =============================
      // 💳 PAYMENT LOGIC
      // =============================
      const isPaid =
        booking.paymentStatus === "paid" || booking.isPaid === true;

      const financialState = resolveBookingFinancialState({
        reward: booking.reward,
        totalPrice: booking.totalPrice,
      });
      const isFree = booking.totalPrice === 0 || financialState.isFree;

      const paymentRequired =
        typeof booking.totalPrice === "number" &&
        booking.totalPrice > 0 &&
        !isPaid &&
        !isFree;

      // =============================
      // 🚨 STATUS FLOW VALIDATION
      // =============================
      if (newStatus === "confirmed" && paymentRequired) {
        throw new Error("PAYMENT_REQUIRED");
      }

      if (newStatus === "enroute" && prevStatus !== "confirmed") {
        throw new Error("MUST_BE_CONFIRMED_FIRST");
      }

      if (newStatus === "completed" && prevStatus !== "enroute") {
        throw new Error("MUST_BE_ENROUTE_FIRST");
      }

      // =============================
      // 🔄 UPDATE
      // =============================
      booking.status = newStatus;

      if (!booking.notificationFlags) {
        booking.notificationFlags = {};
      }

      statusTransition = {
        previousStatus: prevStatus,
        newStatus,
        changed: prevStatus !== newStatus,
      };

      await booking.save({ session });
    });

    // =============================
    // 📧 EMAILS (SAFE OUTSIDE TX)
    // =============================
    const freshBooking = await Booking.findById(booking._id)
      .populate("user", "name email phone")
      .populate("car")
      .populate("driver", "name email phone");

    try {
      await notifyBookingStatusChangedInApp(freshBooking, {
        newStatus: freshBooking.status,
        previousStatus: statusTransition?.previousStatus,
        actor: isDriver ? "driver" : "admin",
      });
    } catch (notificationError) {
      console.error(
        "Booking status in-app notification failed:",
        notificationError.message
      );
    }

    const contact = getBookingContact(freshBooking);
    const userEmail = contact.email;
    const bookingRef = freshBooking.bookingNumber || freshBooking._id?.toString() || "your reservation";
    const serviceLabel = getBookingServiceLabel(freshBooking.serviceType);
    const vehicleLabel =
      freshBooking.car?.name || freshBooking.carSnapshot?.name || "your vehicle";
    const pickupTime = freshBooking.pickupDate
      ? new Date(freshBooking.pickupDate).toLocaleString()
      : "N/A";
    const tripSummaryHtml = `
      <div style="background:#1b1812;border:1px solid rgba(255,215,120,0.15);border-radius:10px;padding:20px;margin-top:20px;">
        <p><strong>Booking:</strong> ${escapeHtml(bookingRef)}</p>
        <p><strong>Service:</strong> ${escapeHtml(serviceLabel)}</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(vehicleLabel)}</p>
        <p><strong>Pickup:</strong> ${escapeHtml(freshBooking.pickupLocation || "N/A")}</p>
        <p><strong>Dropoff:</strong> ${escapeHtml(freshBooking.dropoffLocation || "N/A")}</p>
        <p><strong>Pickup Time:</strong> ${escapeHtml(pickupTime)}</p>
      </div>
    `;

    const customerReachable = Boolean(userEmail || contact.phone);
    try {
      if (
        customerReachable &&
        freshBooking.status === "confirmed" &&
        !freshBooking.notificationFlags.bookingConfirmedNotifiedUser
      ) {
        const paymentSettled =
          freshBooking.paymentStatus === "paid" ||
          freshBooking.isPaid === true ||
          !(Number(freshBooking.totalPrice) > 0);

        if (paymentSettled) {
          if (userEmail) {
            try {
              await sendEmail({
                to: userEmail,
                subject: `Booking Confirmed — Le Charlot Limousine (${bookingRef})`,
                html: emailShell(`
                  <h2 style="color:#f2d27a;margin-top:0;">Booking Confirmed</h2>
                  <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
                  <p>Your ${escapeHtml(serviceLabel.toLowerCase())} reservation is confirmed. We look forward to chauffering you.</p>
                  ${tripSummaryHtml}
                `),
              });
            } catch (emailError) {
              console.error("Booking confirmed customer email failed:", emailError.message);
            }
          }

          freshBooking.notificationFlags.bookingConfirmedNotifiedUser = true;
          if (contact.phone) {
            await sendSms({
              to: contact.phone,
              body: `Le Charlot Limousine: reservation ${bookingRef} is confirmed. ${serviceLabel}, pickup ${pickupTime}.`,
            });
          }
        }
      }

      if (
        customerReachable &&
        freshBooking.status === "enroute" &&
        !freshBooking.notificationFlags.enrouteNotifiedUser
      ) {
        if (userEmail) {
          try {
            await sendEmail({
              to: userEmail,
              subject: `Your Chauffeur Is En Route — ${bookingRef}`,
              html: emailShell(`
                <h2 style="color:#f2d27a;margin-top:0;">Your Chauffeur Is En Route</h2>
                <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
                <p>Your chauffeur is on the way for your ${escapeHtml(serviceLabel.toLowerCase())} reservation.</p>
                ${tripSummaryHtml}
              `),
            });
          } catch (emailError) {
            console.error("En route customer email failed:", emailError.message);
          }
        }

        freshBooking.notificationFlags.enrouteNotifiedUser = true;
        if (contact.phone) {
          await sendSms({
            to: contact.phone,
            body: `Le Charlot Limousine: your chauffeur is en route for reservation ${bookingRef}.`,
          });
        }
      }

      if (
        userEmail &&
        freshBooking.status === "completed" &&
        !freshBooking.notificationFlags.completedNotifiedUser
      ) {
        try {
          await sendEmail({
            to: userEmail,
            subject: `Trip Completed — Thank You (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Trip Completed</h2>
              <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
              <p>Thank you for riding with Le Charlot Limousine. We hope you enjoyed your ${escapeHtml(serviceLabel.toLowerCase())} experience.</p>
              ${tripSummaryHtml}
            `),
          });
          freshBooking.notificationFlags.completedNotifiedUser = true;
        } catch (emailError) {
          console.error("Trip completed customer email failed:", emailError.message);
        }
      }

      await freshBooking.save();
    } catch (emailErr) {
      console.error("Email error:", emailErr);
    }

    return res.json(serializeStaffBooking(freshBooking));
  } catch (err) {
    console.error("Update booking status error:", err);

    const map = {
      BOOKING_NOT_FOUND: 404,
      PAYMENT_REQUIRED: 400,
      MUST_BE_CONFIRMED_FIRST: 400,
      MUST_BE_ENROUTE_FIRST: 400,
    };

    return res.status(err.statusCode || map[err.message] || 500).json({
      error: err.message,
    });
  } finally {
    session.endSession();
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const booking = req.accessibleBooking || await Booking.findById(req.params.id);
    assertBookingAccess(req, booking);

    const cancelledBooking = await cancelPendingBooking(booking, {
      cancelledBy: req.user ? "customer" : "guest",
    });
    return res.json({
      message: "Booking cancelled",
      booking: serializeCustomerBooking(cancelledBooking),
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

const DETAIL_TEXT_FIELDS = {
  pickupLocation: { max: 300, required: true },
  dropoffLocation: { max: 300, required: true },
  flightNumber: { max: 40 },
  specialRequests: { max: 500 },
};
const DETAIL_DATE_FIELDS = ["pickupDate", "dropoffDate"];
const DETAIL_BOOLEAN_FIELDS = ["pickupIsAirport", "dropoffIsAirport"];
const DETAIL_NUMBER_FIELDS = {
  passengers: { min: 1, max: 20 },
  luggage: { min: 0, max: 50 },
};
const RETURN_TRIP_TEXT_FIELDS = {
  pickupLocation: { max: 300, required: true },
  dropoffLocation: { max: 300, required: true },
  flightNumber: { max: 40 },
};
const RETURN_TRIP_DATE_FIELDS = ["pickupDate", "dropoffDate"];
const RETURN_TRIP_BOOLEAN_FIELDS = ["pickupIsAirport", "dropoffIsAirport"];

/**
 * Admin-only trip detail update. Only trip fields are mutable here; pricing,
 * payment state, status and driver assignment keep their dedicated flows.
 * Changed fields trigger customer/guest and assigned-driver in-app updates.
 */
export const updateBookingDetails = async (req, res) => {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ error: "Not authorized as admin" });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }
    if (["cancelled", "expired", "completed"].includes(booking.status)) {
      return res.status(409).json({
        error: "Completed, cancelled or expired bookings cannot be modified",
      });
    }

    const body = req.body || {};
    const allowedKeys = new Set([
      ...Object.keys(DETAIL_TEXT_FIELDS),
      ...DETAIL_DATE_FIELDS,
      ...DETAIL_BOOLEAN_FIELDS,
      ...Object.keys(DETAIL_NUMBER_FIELDS),
      "returnTrip",
    ]);
    const suppliedKeys = Object.keys(body).filter(
      (key) => body[key] !== undefined
    );
    if (!suppliedKeys.length) {
      return res.status(400).json({ error: "No booking detail fields provided" });
    }
    const unknownKey = suppliedKeys.find((key) => !allowedKeys.has(key));
    if (unknownKey) {
      return res
        .status(400)
        .json({ error: `Unsupported booking detail field: ${unknownKey}` });
    }

    const updates = {};
    const changes = {};

    for (const [field, rule] of Object.entries(DETAIL_TEXT_FIELDS)) {
      if (body[field] === undefined) continue;
      let nextValue;
      if (body[field] === null) {
        if (rule.required) {
          return res.status(400).json({ error: `${field} is required` });
        }
        nextValue = field === "specialRequests" ? "" : null;
      } else {
        if (typeof body[field] !== "string") {
          return res.status(400).json({ error: `Invalid ${field}` });
        }
        nextValue = body[field].trim();
        if (rule.required && !nextValue) {
          return res.status(400).json({ error: `${field} is required` });
        }
        if (field === "flightNumber" && !nextValue) nextValue = null;
        if (nextValue && nextValue.length > rule.max) {
          return res
            .status(400)
            .json({ error: `${field} must be ${rule.max} characters or fewer` });
        }
      }
      const current = field === "specialRequests"
        ? booking[field] || ""
        : booking[field] ?? null;
      if ((current ?? "") !== (nextValue ?? "")) {
        updates[field] = nextValue;
        changes[field] = nextValue;
      }
    }

    for (const field of DETAIL_DATE_FIELDS) {
      if (body[field] === undefined) continue;
      if (!body[field]) {
        return res.status(400).json({ error: `${field} is required` });
      }
      const parsed = new Date(body[field]);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: `Invalid ${field}` });
      }
      const currentMs = booking[field]
        ? new Date(booking[field]).getTime()
        : null;
      if (currentMs !== parsed.getTime()) {
        updates[field] = parsed;
        changes[field] = parsed.toISOString();
      }
    }

    const finalPickup = updates.pickupDate || booking.pickupDate;
    const finalDropoff = updates.dropoffDate || booking.dropoffDate;
    if (
      finalPickup &&
      finalDropoff &&
      new Date(finalDropoff).getTime() < new Date(finalPickup).getTime()
    ) {
      return res.status(400).json({
        error: "Drop-off date/time must be after pickup date/time",
      });
    }

    for (const field of DETAIL_BOOLEAN_FIELDS) {
      if (body[field] === undefined) continue;
      if (typeof body[field] !== "boolean") {
        return res.status(400).json({ error: `Invalid ${field}` });
      }
      if (Boolean(booking[field]) !== body[field]) {
        updates[field] = body[field];
        changes[field] = body[field];
      }
    }

    for (const [field, rule] of Object.entries(DETAIL_NUMBER_FIELDS)) {
      if (body[field] === undefined) continue;
      const nextNumber = Number(body[field]);
      if (
        !Number.isInteger(nextNumber) ||
        nextNumber < rule.min ||
        nextNumber > rule.max
      ) {
        return res.status(400).json({ error: `Invalid ${field}` });
      }
      if (Number(booking[field]) !== nextNumber) {
        updates[field] = nextNumber;
        changes[field] = nextNumber;
      }
    }

    if (body.returnTrip !== undefined) {
      if (booking.tripType !== "roundTrip") {
        return res.status(400).json({
          error: "Return trip details are only available for round-trip bookings",
        });
      }
      const returnBody = body.returnTrip;
      if (!returnBody || typeof returnBody !== "object" || Array.isArray(returnBody)) {
        return res.status(400).json({ error: "Invalid returnTrip" });
      }
      const allowedReturnKeys = new Set([
        ...Object.keys(RETURN_TRIP_TEXT_FIELDS),
        ...RETURN_TRIP_DATE_FIELDS,
        ...RETURN_TRIP_BOOLEAN_FIELDS,
      ]);
      const unknownReturnKey = Object.keys(returnBody).find(
        (key) => returnBody[key] !== undefined && !allowedReturnKeys.has(key)
      );
      if (unknownReturnKey) {
        return res.status(400).json({
          error: `Unsupported returnTrip field: ${unknownReturnKey}`,
        });
      }

      const nextReturn = {
        pickupLocation: booking.returnTrip?.pickupLocation ?? null,
        dropoffLocation: booking.returnTrip?.dropoffLocation ?? null,
        pickupDate: booking.returnTrip?.pickupDate ?? null,
        dropoffDate: booking.returnTrip?.dropoffDate ?? null,
        flightNumber: booking.returnTrip?.flightNumber ?? null,
        pickupIsAirport: Boolean(booking.returnTrip?.pickupIsAirport),
        dropoffIsAirport: Boolean(booking.returnTrip?.dropoffIsAirport),
      };
      let returnChanged = false;

      for (const [field, rule] of Object.entries(RETURN_TRIP_TEXT_FIELDS)) {
        if (returnBody[field] === undefined) continue;
        let nextValue;
        if (returnBody[field] === null) {
          if (rule.required) {
            return res
              .status(400)
              .json({ error: `returnTrip.${field} is required` });
          }
          nextValue = null;
        } else {
          if (typeof returnBody[field] !== "string") {
            return res
              .status(400)
              .json({ error: `Invalid returnTrip.${field}` });
          }
          nextValue = returnBody[field].trim();
          if (rule.required && !nextValue) {
            return res
              .status(400)
              .json({ error: `returnTrip.${field} is required` });
          }
          if (field === "flightNumber" && !nextValue) nextValue = null;
          if (nextValue && nextValue.length > rule.max) {
            return res.status(400).json({
              error: `returnTrip.${field} must be ${rule.max} characters or fewer`,
            });
          }
        }
        if ((nextReturn[field] ?? null) !== (nextValue ?? null)) {
          nextReturn[field] = nextValue;
          changes[`returnTrip.${field}`] = nextValue;
          returnChanged = true;
        }
      }

      for (const field of RETURN_TRIP_DATE_FIELDS) {
        if (returnBody[field] === undefined) continue;
        let nextDate = null;
        if (returnBody[field] !== null) {
          const parsed = new Date(returnBody[field]);
          if (Number.isNaN(parsed.getTime())) {
            return res
              .status(400)
              .json({ error: `Invalid returnTrip.${field}` });
          }
          nextDate = parsed;
        }
        const currentMs = nextReturn[field]
          ? new Date(nextReturn[field]).getTime()
          : null;
        const nextMs = nextDate ? nextDate.getTime() : null;
        if (currentMs !== nextMs) {
          nextReturn[field] = nextDate;
          changes[`returnTrip.${field}`] = nextDate
            ? nextDate.toISOString()
            : null;
          returnChanged = true;
        }
      }

      if (
        nextReturn.pickupDate &&
        nextReturn.dropoffDate &&
        new Date(nextReturn.dropoffDate).getTime() <
          new Date(nextReturn.pickupDate).getTime()
      ) {
        return res.status(400).json({
          error: "Return drop-off date/time must be after return pickup date/time",
        });
      }

      for (const field of RETURN_TRIP_BOOLEAN_FIELDS) {
        if (returnBody[field] === undefined) continue;
        if (typeof returnBody[field] !== "boolean") {
          return res
            .status(400)
            .json({ error: `Invalid returnTrip.${field}` });
        }
        if (Boolean(nextReturn[field]) !== returnBody[field]) {
          nextReturn[field] = returnBody[field];
          changes[`returnTrip.${field}`] = returnBody[field];
          returnChanged = true;
        }
      }

      if (returnChanged) updates.returnTrip = nextReturn;
    }

    if (!Object.keys(changes).length) {
      return res.json(serializeStaffBooking(booking));
    }

    for (const [field, value] of Object.entries(updates)) {
      booking[field] = value;
    }
    await booking.save();

    const updated = await Booking.findById(booking._id)
      .populate("user", "name email phone")
      .populate("car")
      .populate("driver", "name email phone");
    const notifiedBooking = updated || booking;

    try {
      const updatedAt = notifiedBooking.updatedAt || booking.updatedAt;
      await notifyBookingDetailsChangedInApp(notifiedBooking, {
        changes,
        updatedAt,
        eventKey: updatedAt ? new Date(updatedAt).getTime() : Date.now(),
      });
    } catch (notificationError) {
      console.error(
        "Booking details in-app notification failed:",
        notificationError.message
      );
    }

    return res.json(serializeStaffBooking(notifiedBooking));
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(400).json({ error: "Invalid booking ID" });
    }
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const confirmPayment = async (req, res) => {
  return res.status(410).json({
    error: "Payment confirmation requires verified payment-provider evidence",
  });
};


export const finalizeBookingQuote = async (req, res) => {
  let session;

  try {
    const { bookingId } = req.body;

    const booking = await Booking.findById(bookingId).populate("reward");

    if (!booking)
      return res.status(404).json({ error: "Booking not found" });

    assertBookingAccess(req, booking);

    if (booking.paymentStatus === "paid" || booking.isPaid) {
      return res.status(409).json({ error: "Cannot modify paid booking" });
    }
    if (["cancelled", "expired", "completed"].includes(booking.status)) {
      return res.status(409).json({ error: "Booking is not eligible for payment" });
    }
    if (isBookingPaymentExpired(booking)) {
      return res.status(409).json({ error: "Booking payment window has expired" });
    }

    if (booking.totalPrice === 0 && booking.freeReason === "reward") {
      if (!isLockedFreeRideReward(booking.reward, booking)) {
        return res.status(409).json({ error: "Reward is not valid for this booking" });
      }

      session = await mongoose.startSession();
      let finalizedBooking;
      await runWithTransactionRetry(session, async () => {
        const currentBooking = await Booking.findById(bookingId)
          .populate("reward")
          .session(session);

        if (
          !currentBooking ||
          isBookingPaymentExpired(currentBooking) ||
          !isLockedFreeRideReward(currentBooking.reward, currentBooking)
        ) {
          throw Object.assign(new Error("Reward is not valid for this booking"), {
            statusCode: 409,
          });
        }

        finalizedBooking = await Booking.findOneAndUpdate(
          {
            _id: bookingId,
            paymentStatus: { $ne: "paid" },
            isPaid: { $ne: true },
            status: "pending",
            ...paymentDeadlineFilter(new Date()),
          },
          {
            $set: {
              pricingLocked: true,
              paymentStatus: "paid",
              isPaid: true,
              paymentReceivedAt: new Date(),
              freeReason: "reward",
            },
          },
          { new: true, session }
        );

        if (!finalizedBooking) {
          throw Object.assign(new Error("Booking payment changed while finalizing the quote"), {
            statusCode: 409,
          });
        }

        const consumedReward = await consumeRewardForBooking(finalizedBooking, session);
        if (!consumedReward) {
          throw Object.assign(new Error("Reward could not be consumed for this booking"), {
            statusCode: 409,
          });
        }
      });

      return res.json({
        message: "Free ride reward applied",
        freeBooking: true,
        quote: {
          pricing: {
            outboundFare: finalizedBooking.pricing.outboundFare,
            returnFare: finalizedBooking.pricing.returnFare,
            totalFare: 0,
            outboundDistance: finalizedBooking.pricing.outboundDistance,
            returnDistance: finalizedBooking.pricing.returnDistance,
          },
          totalDistance: finalizedBooking.totalDistance,
        },
        booking: serializeCustomerBooking(finalizedBooking),
      });
    }

    if (!Number.isFinite(booking.totalPrice) || booking.totalPrice <= 0) {
      return res.status(400).json({
        error: "Booking has no valid price. Please create a new booking.",
      });
    }

    const now = new Date();
    const finalizedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "expired", "completed"] },
        ...paymentDeadlineFilter(now),
      },
      {
        $set: {
          pricingLocked: true,
          paymentStatus: "awaiting_payment",
        },
      },
      { new: true }
    );

    if (!finalizedBooking) {
      return res.status(409).json({
        error: "Booking payment changed while finalizing the quote",
      });
    }

    return res.json({
      message: "Quote finalized",
      quote: {
        pricing: {
          outboundFare: finalizedBooking.pricing.outboundFare,
          returnFare: finalizedBooking.pricing.returnFare,
          totalFare: finalizedBooking.totalPrice,
          outboundDistance: finalizedBooking.pricing.outboundDistance,
          returnDistance: finalizedBooking.pricing.returnDistance,
        },
        totalDistance: finalizedBooking.totalDistance,
      },
      booking: serializeCustomerBooking(finalizedBooking),
    });

  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: err.message,
    });
  } finally {
    session?.endSession();
  }
};
