import Stripe from "stripe";
import { stripeSessionMatchesBooking } from "./paymentEvidence.js";
import { recordVerifiedPayment } from "./paymentFinalization.js";
import { sendPaymentNotifications } from "./paymentNotifications.js";

let stripeClient;

const getStripe = () => {
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
};

export const expireStripeSessionIfOpen = async (session) => {
  if (session?.status === "open") {
    await getStripe().checkout.sessions.expire(session.id);
  }
  return session?.status;
};

export const ensureStripeSessionClosedForCancellation = async (booking) => {
  if (!booking.stripeSessionId) return;

  const session = await getStripe().checkout.sessions.retrieve(
    booking.stripeSessionId,
  );

  if (!stripeSessionMatchesBooking(session, booking)) {
    throw Object.assign(
      new Error("Existing Stripe session does not match this booking"),
      { statusCode: 409 },
    );
  }

  if (session.status === "complete") {
    throw Object.assign(
      new Error("Payment is still being processed and cannot be cancelled"),
      { statusCode: 409 },
    );
  }

  if (session.status === "open") {
    await expireStripeSessionIfOpen(session);
    return;
  }

  if (session.status !== "expired") {
    throw Object.assign(
      new Error("Payment state could not be verified"),
      { statusCode: 409 },
    );
  }
};

export const reconcileStripeBookingForExpiry = async (booking) => {
  if (!booking.stripeSessionId) return { paid: false, resolved: true };

  const session = await getStripe().checkout.sessions.retrieve(
    booking.stripeSessionId,
  );

  if (!stripeSessionMatchesBooking(session, booking)) {
    throw Object.assign(new Error("Existing Stripe session does not match this booking"), {
      statusCode: 409,
    });
  }

  if (session.status === "complete") {
    if (session.payment_status !== "paid") {
      throw Object.assign(new Error("Stripe payment is still being processed"), {
        statusCode: 409,
      });
    }

    const result = await recordVerifiedPayment({
      bookingId: booking._id,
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
    return { paid: true, resolved: true };
  }

  if (session.status === "open") {
    await expireStripeSessionIfOpen(session);
    return { paid: false, resolved: true };
  }

  if (session.status === "expired") {
    return { paid: false, resolved: true };
  }

  throw Object.assign(new Error("Stripe payment state could not be verified"), {
    statusCode: 409,
  });
};
