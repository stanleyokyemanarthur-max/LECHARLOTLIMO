import express from "express";
import Stripe from "stripe";
import Booking from "../models/Booking.js";
import dotenv from "dotenv";
import { stripeSessionMatchesBooking } from "../services/paymentEvidence.js";
import {
  claimStripeEvent,
  completeStripeEvent,
  failStripeEvent,
} from "../services/stripeEventIdempotency.js";
import { isBookingPaymentExpired } from "../services/bookingDeadlines.js";
import { expireBooking } from "../services/bookingExpiry.js";
import { recordVerifiedPayment } from "../services/paymentFinalization.js";
import { sendPaymentNotifications, sendExpiryNotification } from "../services/paymentNotifications.js";
import { notifyPaymentFailed } from "../services/bookingNotifications.js";
import { releaseRewardForBooking } from "../services/rewardLifecycle.js";

dotenv.config();

const router = express.Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const httpError = (statusCode, message) =>
  Object.assign(new Error(message), { statusCode });

const processCompletedSession = async (session) => {
  const bookingId = session.metadata?.bookingId;
  if (!bookingId) throw httpError(400, "Missing booking reference");

  const booking = await Booking.findById(bookingId)
    .populate("reward")
    .populate("user", "name email phone");

  if (!booking) throw httpError(400, "Booking not found");
  if (!stripeSessionMatchesBooking(session, booking, { requirePaid: true })) {
    throw httpError(400, "Stripe payment does not match the booking");
  }
  if (booking.paymentProvider && booking.paymentProvider !== "stripe") {
    throw httpError(409, "Booking is linked to another payment provider");
  }

  const result = await recordVerifiedPayment({
    bookingId,
    provider: "stripe",
    providerTransactionId:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || null,
    amount: session.amount_total / 100,
    currency: session.currency,
    capturedAt: new Date(),
  });

  await sendPaymentNotifications(result.notificationBooking || result.booking, {
    requiresReview: result.booking.requiresPaymentReview,
  });
};

const processExpiredSession = async (session) => {
  const bookingId = session.metadata?.bookingId;
  if (!bookingId) throw httpError(400, "Missing booking reference");

  const booking = await Booking.findById(bookingId).populate("reward");
  if (!booking) throw httpError(400, "Booking not found");
  if (!stripeSessionMatchesBooking(session, booking)) {
    throw httpError(400, "Stripe session does not match the booking");
  }
  if (booking.paymentProvider && booking.paymentProvider !== "stripe") {
    throw httpError(409, "Booking is linked to another payment provider");
  }
  if (booking.paymentStatus === "paid" || booking.isPaid || booking.status === "cancelled") {
    return;
  }
  if (booking.paymentStatus === "expired" || booking.status === "expired") {
    await releaseRewardForBooking(booking);
    await sendExpiryNotification(booking);
    return;
  }
  if (!isBookingPaymentExpired(booking)) return;

  await expireBooking(booking);
};

const processFailedSession = async (session) => {
  const bookingId = session.metadata?.bookingId;
  if (!bookingId) throw httpError(400, "Missing booking reference");

  const booking = await Booking.findById(bookingId).populate("user", "name email phone");
  if (!booking) throw httpError(400, "Booking not found");
  if (!stripeSessionMatchesBooking(session, booking)) {
    throw httpError(400, "Stripe session does not match the booking");
  }
  if (booking.paymentProvider && booking.paymentProvider !== "stripe") {
    throw httpError(409, "Booking is linked to another payment provider");
  }
  // A failure event must never mark a paid booking as failed or cancel a hold.
  if (booking.paymentStatus === "paid" || booking.isPaid) {
    return;
  }
  if (["cancelled", "expired"].includes(booking.status)) {
    return;
  }

  await notifyPaymentFailed(booking, {
    reason: "Stripe reported that the payment did not complete.",
  });
};

router.post("/", async (req, res) => {
  const sig = req.headers["stripe-signature"];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Signature failed:", err.message);
    return res.status(400).send("Webhook Error");
  }

  if (![
    "checkout.session.completed",
    "checkout.session.expired",
    "checkout.session.async_payment_failed",
  ].includes(event.type)) {
    return res.json({ received: true });
  }

  try {
    const claim = await claimStripeEvent(event);
    if (claim.duplicate) return res.json({ received: true });
    if (claim.inProgress) {
      return res.status(503).json({ error: "Webhook event is being processed" });
    }

    if (event.type === "checkout.session.completed") {
      await processCompletedSession(event.data.object);
    } else if (event.type === "checkout.session.async_payment_failed") {
      await processFailedSession(event.data.object);
    } else {
      await processExpiredSession(event.data.object);
    }

    await completeStripeEvent(event.id);
    return res.json({ received: true });
  } catch (err) {
    if (event.id) {
      try {
        await failStripeEvent(event.id, err);
      } catch (ledgerError) {
        console.error("Stripe event ledger update failed:", ledgerError.message);
      }
    }

    console.error("Webhook error:", err);
    return res.status(err.statusCode || 500).json({ error: "Webhook failed" });
  }
});

export default router;
