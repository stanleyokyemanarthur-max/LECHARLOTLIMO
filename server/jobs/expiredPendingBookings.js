import Booking from "../models/Booking.js";
import { expireBooking } from "../services/bookingExpiry.js";
import { expiredPaymentDeadlineFilter } from "../services/bookingDeadlines.js";
import { sendExpiryNotification } from "../services/paymentNotifications.js";
import { reconcileStripeBookingForExpiry } from "../services/stripeCheckout.js";
import { reconcilePayPalBookingForExpiry } from "../controllers/paypalController.js";

const PROVIDER_CLAIM_STALE_MS = 2 * 60 * 1000;
const LATE_PAYMENT_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const PAYMENT_RECONCILIATION_INTERVAL_MS = 15 * 60 * 1000;

const reconcileProviderPayment = (booking) => {
  if (booking.paymentProvider === "paypal" || (!booking.stripeSessionId && booking.paypalOrderId)) {
    return reconcilePayPalBookingForExpiry(booking);
  }
  if (booking.stripeSessionId) {
    return reconcileStripeBookingForExpiry(booking);
  }
  return { paid: false, resolved: true };
};

const markPaymentReconciled = (booking, now) =>
  Booking.updateOne(
    {
      _id: booking._id,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      isPaid: { $ne: true },
    },
    { $set: { lastPaymentReconciledAt: now } }
  );

export const expirePendingBookings = async () => {
  const summary = { expired: 0, paid: 0, unresolved: 0, notifications: 0 };

  try {
    const now = new Date();
    const staleClaimBefore = new Date(now.getTime() - PROVIDER_CLAIM_STALE_MS);
    const candidates = await Booking.find({
      status: "pending",
      paymentStatus: { $in: ["awaiting_payment", "processing", "failed"] },
      isPaid: { $ne: true },
      ...expiredPaymentDeadlineFilter(now),
    }).limit(100);

    for (const booking of candidates) {
      try {
        const claimIsActive =
          booking.paymentProviderAttemptId &&
          booking.paymentProviderClaimedAt > staleClaimBefore;
        if (claimIsActive && !booking.stripeSessionId && !booking.paypalOrderId) {
          summary.unresolved += 1;
          continue;
        }
        if (
          booking.paymentStatus === "processing" &&
          !booking.stripeSessionId &&
          !booking.paypalOrderId
        ) {
          summary.unresolved += 1;
          continue;
        }

        const reconciliation = await reconcileProviderPayment(booking);
        if (reconciliation.paid) {
          summary.paid += 1;
          continue;
        }
        if (!reconciliation.resolved) {
          summary.unresolved += 1;
          continue;
        }

        const expiredBooking = await expireBooking(booking);
        if (expiredBooking) summary.expired += 1;
      } catch (error) {
        summary.unresolved += 1;
        console.error("Skipping booking expiry while payment is unresolved:", {
          bookingId: booking._id?.toString(),
          message: error.message,
        });
      }
    }

    const reconcileBefore = new Date(now.getTime() - PAYMENT_RECONCILIATION_INTERVAL_MS);
    const lateCandidates = await Booking.find({
      status: { $in: ["cancelled", "expired", "completed"] },
      paymentStatus: { $nin: ["paid", "refunded"] },
      isPaid: { $ne: true },
      updatedAt: { $gte: new Date(now.getTime() - LATE_PAYMENT_LOOKBACK_MS) },
      $and: [
        {
          $or: [
            { stripeSessionId: { $ne: null } },
            { paypalOrderId: { $ne: null } },
          ],
        },
      ],
      $or: [
        { lastPaymentReconciledAt: null },
        { lastPaymentReconciledAt: { $lte: reconcileBefore } },
      ],
    })
      .sort({ updatedAt: 1 })
      .limit(100);

    for (const booking of lateCandidates) {
      try {
        const reconciliation = await reconcileProviderPayment(booking);
        if (reconciliation.paid) {
          summary.paid += 1;
          continue;
        }
        if (reconciliation.resolved) {
          await markPaymentReconciled(booking, new Date());
        } else {
          summary.unresolved += 1;
        }
      } catch (error) {
        summary.unresolved += 1;
        console.error("Late payment reconciliation failed:", {
          bookingId: booking._id?.toString(),
          message: error.message,
        });
      }
    }

    const notificationCandidates = await Booking.find({
      status: "expired",
      paymentStatus: { $nin: ["paid", "refunded"] },
      isPaid: { $ne: true },
      "notificationFlags.expiredNotifiedUser": { $ne: true },
    }).limit(100);

    for (const booking of notificationCandidates) {
      if (await sendExpiryNotification(booking)) summary.notifications += 1;
    }

    return summary;
  } catch (error) {
    console.error("expirePendingBookings failed:", { message: error.message });
    return summary;
  }
};
