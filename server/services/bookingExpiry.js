import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import { runWithTransactionRetry } from "./bookingAvailability.js";
import { expiredPaymentDeadlineFilter } from "./bookingDeadlines.js";
import { releaseRewardForBooking } from "./rewardLifecycle.js";
import { sendExpiryNotification } from "./paymentNotifications.js";

export const expireBooking = async (bookingOrId) => {
  const bookingId = bookingOrId?._id || bookingOrId;
  const now = new Date();
  const session = await mongoose.startSession();
  let expiredBooking;

  try {
    await runWithTransactionRetry(session, async () => {
      expiredBooking = await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          status: "pending",
          paymentStatus: { $nin: ["paid", "expired", "cancelled", "refunded"] },
          isPaid: { $ne: true },
          paypalCaptureAttemptId: null,
          paypalCaptureCompletedAt: null,
          ...expiredPaymentDeadlineFilter(now),
        },
        {
          $set: {
            status: "expired",
            paymentStatus: "expired",
            expiredAt: now,
          },
        },
        { new: true, session }
      );

      if (expiredBooking?.reward) {
        await releaseRewardForBooking(expiredBooking, session);
      }
    });
  } finally {
    session.endSession();
  }

  if (!expiredBooking) return null;

  await sendExpiryNotification(expiredBooking);
  return expiredBooking;
};
