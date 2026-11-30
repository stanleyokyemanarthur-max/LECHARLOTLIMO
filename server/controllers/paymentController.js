import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import Booking from "../models/Booking.js";
import { assertBookingAccess } from "../middleware/bookingOwnership.js";
import { serializeCustomerBooking } from "../utils/bookingSerializer.js";
import {
  STRIPE_CURRENCY,
  stripeSessionMatchesBooking,
} from "../services/paymentEvidence.js";
import { expireStripeSessionIfOpen } from "../services/stripeCheckout.js";
import {
  CHECKOUT_PAYMENT_WINDOW_MS,
  isBookingPaymentExpired,
  paymentDeadlineFilter,
} from "../services/bookingDeadlines.js";

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error("STRIPE_SECRET_KEY is required");
}

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const PROVIDER_CLAIM_STALE_MS = 2 * 60 * 1000;

export const createCheckoutSession = async (req, res) => {
  let providerAttemptId;

  try {
    const { bookingId } = req.body;
    if (!bookingId) {
      return res.status(400).json({ error: "BookingId required" });
    }

    let booking = req.accessibleBooking || await Booking.findById(bookingId)
      .populate("car");

    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }
    assertBookingAccess(req, booking);

    if (booking.paymentStatus === "paid" || booking.isPaid) {
      return res.status(409).json({ error: "Booking already paid" });
    }
    if (["cancelled", "expired", "completed"].includes(booking.status)) {
      return res.status(409).json({ error: "Booking is not eligible for payment" });
    }
    if (isBookingPaymentExpired(booking)) {
      return res.status(409).json({ error: "Booking payment window has expired" });
    }
    if (
      (booking.paymentProvider && booking.paymentProvider !== "stripe") ||
      booking.paypalOrderId ||
      booking.paypalCaptureAttemptId ||
      booking.paypalCaptureCompletedAt
    ) {
      return res.status(409).json({
        error: "This booking has already started another payment method",
      });
    }

    const amount = booking.totalPrice;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Invalid booking amount" });
    }
    const amountInCents = Math.round(amount * 100);
    const now = new Date();
    const staleBefore = new Date(now.getTime() - PROVIDER_CLAIM_STALE_MS);
    providerAttemptId = randomUUID();

    const claimedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        stripeSessionId: booking.stripeSessionId,
        checkoutStartedAt: booking.checkoutStartedAt || null,
        checkoutExpiresAt: booking.checkoutExpiresAt || null,
        paypalOrderId: null,
        paypalCaptureAttemptId: null,
        paypalCaptureCompletedAt: null,
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "expired", "completed"] },
        $and: [paymentDeadlineFilter(now)],
        $or: [
          { paymentProvider: "stripe" },
          {
            paymentProvider: null,
            $or: [
              { paymentProviderAttemptId: null },
              { paymentProviderAttemptId: { $exists: false } },
              { paymentProviderClaimedAt: { $lte: staleBefore } },
            ],
          },
        ],
      },
      {
        $set: {
          paymentProvider: "stripe",
          paymentProviderAttemptId: providerAttemptId,
          paymentProviderClaimedAt: now,
          paymentStatus: "awaiting_payment",
          checkoutStartedAt: booking.checkoutStartedAt || now,
          checkoutExpiresAt:
            booking.checkoutExpiresAt ||
            new Date(now.getTime() + CHECKOUT_PAYMENT_WINDOW_MS),
        },
      },
      { new: true }
    );

    if (!claimedBooking) {
      const currentBooking = await Booking.findById(booking._id);
      if (currentBooking?.paymentStatus === "paid" || currentBooking?.isPaid) {
        return res.status(409).json({ error: "Booking already paid" });
      }
      if (["cancelled", "expired", "completed"].includes(currentBooking?.status)) {
        return res.status(409).json({ error: "Booking is not eligible for payment" });
      }
      return res.status(409).json({
        error: "Booking payment changed while starting Stripe checkout",
      });
    }

    booking = claimedBooking;

    if (booking.stripeSessionId) {
      const existing = await stripe.checkout.sessions.retrieve(
        booking.stripeSessionId
      );

      if (existing?.status === "open") {
        if (!stripeSessionMatchesBooking(existing, booking)) {
          return res.status(409).json({
            error: "Existing payment session does not match this booking",
          });
        }

        return res.json({
          url: existing.url,
          sessionId: existing.id,
          resumed: true,
          booking: serializeCustomerBooking(booking),
        });
      }

      if (existing?.status !== "expired") {
        return res.status(409).json({
          error: "Existing payment session is still being processed",
        });
      }
    }

    const stripeSession = await stripe.checkout.sessions.create(
      {
        payment_method_types: ["card"],
        mode: "payment",
        expires_at: Math.max(
          Math.floor(claimedBooking.checkoutExpiresAt.getTime() / 1000),
          Math.floor((Date.now() + CHECKOUT_PAYMENT_WINDOW_MS) / 1000)
        ),
        line_items: [
          {
            price_data: {
              currency: STRIPE_CURRENCY,
              product_data: {
                name: `Booking - ${booking.carSnapshot?.name || "Luxury Ride"}`,
                description: `${booking.pickupLocation} → ${booking.dropoffLocation}`,
              },
              unit_amount: amountInCents,
            },
            quantity: 1,
          },
        ],
        success_url: `${process.env.CLIENT_URL}/booking-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.CLIENT_URL}/booking-cancelled?session_id={CHECKOUT_SESSION_ID}`,
        metadata: {
          bookingId: booking._id.toString(),
        },
        client_reference_id: booking._id.toString(),
      },
      {
        idempotencyKey: `booking-${booking._id}-session-${booking.stripeSessionId || "initial"}`,
      }
    );

    if (!stripeSession?.id) {
      throw new Error("Stripe did not return a checkout session");
    }

    let updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        stripeSessionId: booking.stripeSessionId,
        checkoutStartedAt: booking.checkoutStartedAt,
        checkoutExpiresAt: booking.checkoutExpiresAt,
        paymentProvider: "stripe",
        paymentProviderAttemptId: providerAttemptId,
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "expired", "completed"] },
        $and: [paymentDeadlineFilter(new Date())],
      },
      {
        $set: {
          stripeSessionId: stripeSession.id,
          paymentStatus: "awaiting_payment",
        },
      },
      { new: true }
    );

    if (!updatedBooking) {
      try {
        await expireStripeSessionIfOpen(stripeSession);
      } catch (expireError) {
        console.error("Stripe orphan session expiry failed:", {
          message: expireError.message,
        });
      }

      const currentBooking = await Booking.findById(booking._id);
      if (
        currentBooking?.stripeSessionId === stripeSession.id &&
        currentBooking.paymentStatus !== "paid" &&
        !currentBooking.isPaid &&
        !["cancelled", "expired", "completed"].includes(currentBooking.status)
      ) {
        return res.json({
          url: stripeSession.url,
          sessionId: stripeSession.id,
          resumed: true,
          booking: serializeCustomerBooking(currentBooking),
        });
      }

      return res.status(409).json({
        error: "Booking payment changed while creating the Stripe session",
      });
    }

    return res.json({
      url: stripeSession.url,
      sessionId: stripeSession.id,
      resumed: false,
      booking: serializeCustomerBooking(updatedBooking),
    });
  } catch (err) {
    if (providerAttemptId && req.body?.bookingId) {
      try {
        await Booking.updateOne(
          {
            _id: req.body.bookingId,
            paymentProviderAttemptId: providerAttemptId,
            stripeSessionId: null,
            paymentStatus: { $ne: "paid" },
            status: { $nin: ["cancelled", "expired", "completed"] },
          },
          {
            $set: {
              paymentProvider: null,
              paymentProviderAttemptId: null,
              paymentProviderClaimedAt: null,
            },
          }
        );
      } catch (releaseError) {
        console.error("Stripe provider claim release failed:", {
          message: releaseError.message,
        });
      }
    }

    console.error("Stripe session error:", { message: err.message });
    return res.status(err.statusCode || 500).json({
      error: err.statusCode
        ? err.message
        : "Failed to create Stripe checkout session",
    });
  }
};

export const handleCancelledPayment = (_req, res) =>
  res.status(200).json({
    message: "Payment return received. Booking status follows verified payment events.",
  });

export const verifyPaymentStatus = async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) {
      return res.status(400).json({ message: "Missing session ID" });
    }

    const booking = await Booking.findOne({ stripeSessionId: session_id })
      .populate("user", "name email phone")
      .populate("car");

    if (!booking) {
      return res.status(404).json({
        success: false,
        paid: false,
        message: "Booking not found",
      });
    }

    assertBookingAccess(req, booking);

    const stripeSession = await stripe.checkout.sessions.retrieve(session_id);
    if (!stripeSessionMatchesBooking(stripeSession, booking)) {
      return res.status(400).json({
        success: false,
        paid: false,
        message: "Stripe session does not match this booking",
      });
    }

    const stripePaid = stripeSession.payment_status === "paid";
    const processing = stripePaid && booking.paymentStatus !== "paid";

    return res.status(200).json({
      success: stripePaid,
      paid: stripePaid,
      processing,
      bookingStatus: booking.status,
      paymentStatus: booking.paymentStatus,
      booking: serializeCustomerBooking(booking),
    });
  } catch (err) {
    console.error("Verify payment error:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      paid: false,
      message: err.message || "Server error verifying payment",
    });
  }
};
