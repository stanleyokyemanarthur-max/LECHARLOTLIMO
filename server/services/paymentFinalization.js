import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import { runWithTransactionRetry } from "./bookingAvailability.js";
import { consumeRewardForBooking } from "./rewardLifecycle.js";

export const recordVerifiedPayment = async ({
  bookingId,
  provider,
  providerTransactionId = null,
  amount,
  currency,
  capturedAt = new Date(),
  providerEvidence = {},
}) => {
  const session = await mongoose.startSession();
  let result;

  try {
    await runWithTransactionRetry(session, async () => {
      const booking = await Booking.findById(bookingId)
        .populate("reward")
        .populate("user", "name email phone")
        .session(session);

      if (!booking) {
        throw Object.assign(new Error("Booking not found"), { statusCode: 404 });
      }
      if (booking.paymentStatus === "paid" || booking.isPaid) {
        result = { booking, notificationBooking: booking, alreadyPaid: true };
        return;
      }
      if (booking.paymentProvider && booking.paymentProvider !== provider) {
        throw Object.assign(new Error("Booking is linked to another payment provider"), {
          statusCode: 409,
        });
      }

      const expectedAmount = Number.isFinite(booking.totalPrice)
        ? Math.round(booking.totalPrice * 100)
        : NaN;
      const receivedAmount = Number.isFinite(amount)
        ? Math.round(amount * 100)
        : NaN;
      if (
        !Number.isFinite(expectedAmount) ||
        expectedAmount <= 0 ||
        receivedAmount !== expectedAmount ||
        String(currency).toLowerCase() !== "usd"
      ) {
        throw Object.assign(new Error("Verified payment does not match the booking"), {
          statusCode: 409,
        });
      }

      const requiresReview = ["cancelled", "expired", "completed"].includes(
        booking.status
      );
      const paidAt = capturedAt instanceof Date ? capturedAt : new Date(capturedAt);
      if (!Number.isFinite(paidAt.getTime())) {
        throw Object.assign(new Error("Invalid payment capture date"), {
          statusCode: 400,
        });
      }

      const paidBooking = await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          paymentStatus: { $ne: "paid" },
          isPaid: { $ne: true },
        },
        {
          $set: {
            ...providerEvidence,
            paymentStatus: "paid",
            isPaid: true,
            paymentProvider: provider,
            paymentProviderTransactionId: providerTransactionId,
            paymentReceivedAt: paidAt,
            latePayment: requiresReview,
            requiresPaymentReview: requiresReview,
            paymentProviderAttemptId: null,
            paymentProviderClaimedAt: null,
            paypalCaptureAttemptId: null,
            paypalCaptureStartedAt: null,
          },
        },
        { new: true, session }
      );

      if (!paidBooking) {
        const current = await Booking.findById(bookingId).session(session);
        if (current?.paymentStatus === "paid" || current?.isPaid) {
          result = { booking: current, notificationBooking: current, alreadyPaid: true };
          return;
        }
        throw Object.assign(new Error("Booking payment state changed"), {
          statusCode: 409,
        });
      }

      if (!requiresReview) {
        const consumedReward = await consumeRewardForBooking(paidBooking, session);
        if (paidBooking.reward && !consumedReward) {
          throw Object.assign(new Error("Reward could not be consumed for this booking"), {
            statusCode: 409,
          });
        }
      }

      result = {
        booking: paidBooking,
        notificationBooking: booking,
        alreadyPaid: false,
      };
    });

    return result;
  } finally {
    session.endSession();
  }
};
