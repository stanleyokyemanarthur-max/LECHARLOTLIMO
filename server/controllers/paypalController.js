import client from "../config/paypal.js";
import paypal from "@paypal/checkout-server-sdk";
import Booking from "../models/Booking.js";
import { randomUUID } from "node:crypto";
import { assertBookingAccess } from "../middleware/bookingOwnership.js";
import { serializeCustomerBooking } from "../utils/bookingSerializer.js";
import {
  CHECKOUT_PAYMENT_WINDOW_MS,
  isBookingPaymentExpired,
  paymentDeadlineFilter,
} from "../services/bookingDeadlines.js";
import { recordVerifiedPayment } from "../services/paymentFinalization.js";
import { sendPaymentNotifications } from "../services/paymentNotifications.js";
import { notifyPaymentFailed } from "../services/bookingNotifications.js";

const PAYPAL_CURRENCY = "USD";
const PAYPAL_CAPTURE_LOCK_TIMEOUT_MS = 5 * 60 * 1000;
const PROVIDER_CLAIM_STALE_MS = 2 * 60 * 1000;

const paymentError = (message, statusCode = 409) =>
  Object.assign(new Error(message), { statusCode });

const matchesPayPalAmount = (providerAmount, bookingAmount) =>
  Number.isFinite(bookingAmount) &&
  bookingAmount > 0 &&
  providerAmount?.currency_code === PAYPAL_CURRENCY &&
  providerAmount?.value === bookingAmount.toFixed(2);

const getOrderPurchaseUnit = (order, booking) => {
  const purchaseUnits = order?.purchase_units;

  if (
    order?.id !== booking.paypalOrderId ||
    purchaseUnits?.length !== 1 ||
    purchaseUnits[0].reference_id !== booking._id.toString() ||
    !matchesPayPalAmount(purchaseUnits[0].amount, booking.totalPrice)
  ) {
    throw paymentError("PayPal order does not match the booking");
  }

  return purchaseUnits[0];
};

const getCompletedCapture = (order, booking) => {
  if (order?.status !== "COMPLETED") {
    throw paymentError("PayPal payment is not completed");
  }

  const purchaseUnit = getOrderPurchaseUnit(order, booking);
  const captures = purchaseUnit.payments?.captures;

  if (
    captures?.length !== 1 ||
    !captures[0].id ||
    captures[0].status !== "COMPLETED" ||
    !matchesPayPalAmount(captures[0].amount, booking.totalPrice)
  ) {
    throw paymentError("PayPal capture does not match the booking");
  }

  return captures[0];
};

const captureEvidence = (capture, completedAt = new Date()) => ({
  paypalCaptureCompletedAt: completedAt,
  paypalCaptureId: capture.id,
  paypalCaptureAmount: Number(capture.amount.value),
  paypalCaptureCurrency: capture.amount.currency_code,
});

const persistCaptureEvidence = (booking, capture, attemptId = null) =>
  Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paypalOrderId: booking.paypalOrderId,
      paymentStatus: { $ne: "paid" },
      isPaid: { $ne: true },
      ...(attemptId ? { paypalCaptureAttemptId: attemptId } : {}),
    },
    { $set: captureEvidence(capture) },
    { new: true }
  );

const finalizePayPalPayment = async (booking, capture) => {
  const completedAt = booking.paypalCaptureCompletedAt || new Date();
  const result = await recordVerifiedPayment({
    bookingId: booking._id,
    provider: "paypal",
    providerTransactionId: capture.id,
    amount: Number(capture.amount.value),
    currency: capture.amount.currency_code,
    capturedAt: completedAt,
    providerEvidence: captureEvidence(capture, completedAt),
  });

  await sendPaymentNotifications(result.notificationBooking || result.booking, {
    requiresReview: result.booking.requiresPaymentReview,
  });

  return result;
};

const alreadyPaidResponse = (booking) => ({
  success: true,
  message: "PayPal payment was already recorded",
  booking: serializeCustomerBooking(booking),
});

export const createPayPalOrder = async (req, res) => {
  let providerAttemptId;

  try {
    const { bookingId } = req.body;
    if (!bookingId) {
      return res.status(400).json({ error: "BookingId required" });
    }

    let booking = req.accessibleBooking || await Booking.findById(bookingId)
      .populate("car");

    if (!booking) throw paymentError("Booking not found", 404);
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
    if (booking.paypalCaptureAttemptId || booking.paypalCaptureCompletedAt) {
      return res.status(409).json({ error: "PayPal capture is already in progress" });
    }
    if (
      (booking.paymentProvider && booking.paymentProvider !== "paypal") ||
      booking.stripeSessionId
    ) {
      return res.status(409).json({
        error: "This booking has already started another payment method",
      });
    }

    const amount = booking.totalPrice;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Invalid booking amount" });
    }

    const now = new Date();
    const staleBefore = new Date(now.getTime() - PROVIDER_CLAIM_STALE_MS);
    providerAttemptId = randomUUID();
    const preparedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        paypalOrderId: booking.paypalOrderId,
        stripeSessionId: null,
        paypalCaptureAttemptId: null,
        paypalCaptureCompletedAt: null,
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "expired", "completed"] },
        paypalOrderRequestId: booking.paypalOrderRequestId || null,
        paypalCaptureRequestId: booking.paypalCaptureRequestId || null,
        checkoutExpiresAt: booking.checkoutExpiresAt || null,
        $and: [paymentDeadlineFilter(now)],
        $or: [
          { paymentProvider: "paypal" },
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
          paymentProvider: "paypal",
          paymentProviderAttemptId: providerAttemptId,
          paymentProviderClaimedAt: now,
          paypalOrderRequestId: booking.paypalOrderRequestId || randomUUID(),
          paypalCaptureRequestId: booking.paypalCaptureRequestId || randomUUID(),
          checkoutStartedAt: booking.checkoutStartedAt || now,
          checkoutExpiresAt:
            booking.checkoutExpiresAt ||
            new Date(now.getTime() + CHECKOUT_PAYMENT_WINDOW_MS),
          paymentStatus: "awaiting_payment",
        },
      },
      { new: true }
    );

    if (!preparedBooking) {
      const currentBooking = await Booking.findById(booking._id);
      if (!currentBooking) throw paymentError("Booking not found", 404);
      assertBookingAccess(req, currentBooking);
      if (currentBooking.paymentStatus === "paid" || currentBooking.isPaid) {
        return res.status(409).json({ error: "Booking already paid" });
      }
      if (["cancelled", "expired", "completed"].includes(currentBooking.status)) {
        return res.status(409).json({ error: "Booking is not eligible for payment" });
      }
      if (currentBooking.paypalCaptureAttemptId || currentBooking.paypalCaptureCompletedAt) {
        return res.status(409).json({ error: "PayPal capture is already in progress" });
      }
      return res.status(409).json({
        error: "Booking payment changed while starting PayPal checkout",
      });
    }

    booking = preparedBooking;

    if (booking.paypalOrderId) {
      const orderRequest = new paypal.orders.OrdersGetRequest(booking.paypalOrderId);
      const orderResponse = await client.execute(orderRequest);
      const purchaseUnit = getOrderPurchaseUnit(orderResponse.result, booking);

      if (["CREATED", "APPROVED"].includes(orderResponse.result.status)) {
        const resumedBooking = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            paypalOrderId: booking.paypalOrderId,
            paymentProvider: "paypal",
            paypalCaptureAttemptId: null,
            paypalCaptureCompletedAt: null,
            paymentStatus: { $ne: "paid" },
            isPaid: { $ne: true },
            status: { $nin: ["cancelled", "expired", "completed"] },
            checkoutExpiresAt: booking.checkoutExpiresAt,
            $and: [paymentDeadlineFilter(new Date())],
          },
          {
            $set: {
              paymentStatus: "awaiting_payment",
            },
          },
          { new: true }
        );

        if (!resumedBooking) {
          return res.status(409).json({
            error: "Booking payment changed while resuming the PayPal order",
          });
        }

        return res.json({
          id: booking.paypalOrderId,
          resumed: true,
          booking: serializeCustomerBooking(resumedBooking),
        });
      }
      if (orderResponse.result.status === "COMPLETED") {
        const capture = getCompletedCapture(orderResponse.result, booking);
        const recordedBooking = await persistCaptureEvidence(booking, capture);

        if (!recordedBooking) {
          const currentBooking = await Booking.findById(booking._id);
          if (currentBooking?.paymentStatus === "paid" || currentBooking?.isPaid) {
            return res.status(409).json({ error: "Booking already paid" });
          }
          return res.status(409).json({
            error: "Booking payment changed while recording the completed PayPal order",
          });
        }

        return res.json({
          id: booking.paypalOrderId,
          captureRequired: true,
          booking: serializeCustomerBooking(recordedBooking),
        });
      }

      throw paymentError(
        `PayPal order is not eligible for payment (${purchaseUnit.reference_id})`
      );
    }

    const request = new paypal.orders.OrdersCreateRequest();
    request.prefer("return=representation");
    request.headers["PayPal-Request-Id"] = booking.paypalOrderRequestId;
    request.requestBody({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: booking._id.toString(),
          amount: {
            currency_code: PAYPAL_CURRENCY,
            value: amount.toFixed(2),
          },
          description: `Le Charlot Booking - ${
            booking.carSnapshot?.name || "Luxury Ride"
          }`,
        },
      ],
      application_context: {
        return_url: `${process.env.CLIENT_URL}/booking-success?source=paypal&bookingId=${encodeURIComponent(booking._id.toString())}`,
        cancel_url: `${process.env.CLIENT_URL}/booking-cancelled?source=paypal&bookingId=${encodeURIComponent(booking._id.toString())}`,
      },
    });

    const order = await client.execute(request);
    const purchaseUnits = order.result.purchase_units;

    if (
      order.result.status !== "CREATED" ||
      !order.result.id ||
      purchaseUnits?.length !== 1 ||
      purchaseUnits[0].reference_id !== booking._id.toString() ||
      !matchesPayPalAmount(purchaseUnits[0].amount, amount)
    ) {
      throw paymentError("PayPal order does not match the booking");
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        paypalOrderId: booking.paypalOrderId,
        paymentProvider: "paypal",
        paymentProviderAttemptId: providerAttemptId,
        paypalCaptureAttemptId: null,
        paypalCaptureCompletedAt: null,
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        status: { $nin: ["cancelled", "expired", "completed"] },
        checkoutExpiresAt: booking.checkoutExpiresAt,
        $and: [paymentDeadlineFilter(new Date())],
      },
      {
        $set: {
          paypalOrderId: order.result.id,
          paypalOrderRequestId: booking.paypalOrderRequestId,
          paypalCaptureRequestId: booking.paypalCaptureRequestId,
          paymentStatus: "awaiting_payment",
        },
      },
      { new: true }
    );

    if (!updatedBooking) {
      const currentBooking = await Booking.findById(booking._id);
      if (
        currentBooking?.paypalOrderId === order.result.id &&
        currentBooking.paymentStatus !== "paid" &&
        !currentBooking.isPaid &&
        !["cancelled", "expired", "completed"].includes(currentBooking.status) &&
        !currentBooking.paypalCaptureAttemptId &&
        !isBookingPaymentExpired(currentBooking)
      ) {
        return res.json({
          id: order.result.id,
          resumed: true,
          booking: serializeCustomerBooking(currentBooking),
        });
      }

      return res.status(409).json({
        error: "Booking payment changed while creating the PayPal order",
      });
    }

    return res.json({
      id: order.result.id,
      resumed: false,
      booking: serializeCustomerBooking(updatedBooking),
    });
  } catch (err) {
    if (providerAttemptId && req.body?.bookingId) {
      try {
        await Booking.updateOne(
          {
            _id: req.body.bookingId,
            paymentProvider: "paypal",
            paymentProviderAttemptId: providerAttemptId,
            paypalOrderId: null,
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
        console.error("PayPal provider claim release failed:", {
          message: releaseError.message,
        });
      }
    }

    console.error("PayPal create order error:", { message: err.message });
    return res.status(err.statusCode || 500).json({
      error: err.statusCode ? err.message : "Failed to create PayPal order",
    });
  }
};

export const capturePayPalOrder = async (req, res) => {
  const attemptId = randomUUID();
  let captureEvidenceValidated = false;
  let captureEvidenceRecorded = false;

  try {
    const { orderID, bookingId } = req.body;
    if (!orderID || !bookingId) {
      return res.status(400).json({ error: "Missing orderID or bookingId" });
    }

    const existingBooking = req.accessibleBooking || await Booking.findById(bookingId);
    if (!existingBooking) throw paymentError("Booking not found", 404);
    assertBookingAccess(req, existingBooking);
    if (existingBooking.paypalOrderId !== orderID) {
      throw paymentError("PayPal order does not belong to this booking");
    }
    if (existingBooking.paymentStatus === "paid" || existingBooking.isPaid) {
      return res.json(alreadyPaidResponse(existingBooking));
    }

    const staleBefore = new Date(Date.now() - PAYPAL_CAPTURE_LOCK_TIMEOUT_MS);
    const captureRequestId = existingBooking.paypalCaptureRequestId || randomUUID();
    const booking = await Booking.findOneAndUpdate(
      {
        _id: bookingId,
        paypalOrderId: orderID,
        stripeSessionId: null,
        paymentProvider: { $in: ["paypal", null] },
        paymentStatus: { $ne: "paid" },
        isPaid: { $ne: true },
        $or: [
          { paypalCaptureAttemptId: null },
          { paypalCaptureAttemptId: { $exists: false } },
          { paypalCaptureStartedAt: { $lte: staleBefore } },
        ],
      },
      {
        $set: {
          paypalCaptureAttemptId: attemptId,
          paypalCaptureStartedAt: new Date(),
          paypalCaptureRequestId: captureRequestId,
        },
      },
      { new: true }
    );

    if (!booking) {
      const currentBooking = await Booking.findById(bookingId);
      if (!currentBooking) throw paymentError("Booking not found", 404);
      if (currentBooking.paypalOrderId !== orderID) {
        throw paymentError("PayPal order does not belong to this booking");
      }
      if (currentBooking.paymentStatus === "paid" || currentBooking.isPaid) {
        return res.json(alreadyPaidResponse(currentBooking));
      }
      return res.status(409).json({ error: "PayPal capture is already in progress" });
    }

    const orderRequest = new paypal.orders.OrdersGetRequest(orderID);
    const orderResponse = await client.execute(orderRequest);
    let capture;

    if (orderResponse.result.status === "COMPLETED") {
      capture = getCompletedCapture(orderResponse.result, booking);
    } else {
      const purchaseUnit = getOrderPurchaseUnit(orderResponse.result, booking);
      if (!["CREATED", "APPROVED"].includes(orderResponse.result.status)) {
        throw paymentError("PayPal order is not eligible for capture");
      }

      const captureRequest = new paypal.orders.OrdersCaptureRequest(orderID);
      captureRequest.payPalRequestId(booking.paypalCaptureRequestId);
      captureRequest.requestBody({});
      const captureResponse = await client.execute(captureRequest);
      capture = getCompletedCapture(captureResponse.result, booking);

      if (
        captureResponse.result.purchase_units[0].reference_id !==
        purchaseUnit.reference_id
      ) {
        throw paymentError("PayPal booking reference changed during capture");
      }
    }

    captureEvidenceValidated = true;
    const recordedBooking = await persistCaptureEvidence(booking, capture, attemptId);

    if (!recordedBooking) {
      const currentBooking = await Booking.findById(bookingId);
      if (currentBooking?.paymentStatus === "paid" || currentBooking?.isPaid) {
        return res.json(alreadyPaidResponse(currentBooking));
      }
      throw paymentError("Captured PayPal payment could not be recorded for reconciliation");
    }

    captureEvidenceRecorded = true;
    const result = await finalizePayPalPayment(recordedBooking, capture);

    return res.json({
      success: true,
      message: result.alreadyPaid
        ? "PayPal payment was already recorded"
        : "PayPal payment captured successfully",
      booking: serializeCustomerBooking(result.booking),
    });
  } catch (err) {
    if (
      req.body?.bookingId &&
      (!captureEvidenceValidated || captureEvidenceRecorded)
    ) {
      try {
        await Booking.updateOne(
          { _id: req.body.bookingId, paypalCaptureAttemptId: attemptId },
          {
            $set: {
              paypalCaptureAttemptId: null,
              paypalCaptureStartedAt: null,
            },
          }
        );
      } catch (releaseError) {
        console.error("PayPal capture lock release failed:", {
          message: releaseError.message,
          bookingId: req.body.bookingId,
        });
      }
    }

    console.error("PayPal capture error:", {
      message: err.message,
      bookingId: req.body?.bookingId,
      orderID: req.body?.orderID,
    });

    if (req.body?.bookingId && process.env.NODE_ENV !== "test") {
      try {
        const failedBooking = await Booking.findById(req.body.bookingId)
          .populate("user", "name email phone");
        if (failedBooking) {
          await notifyPaymentFailed(failedBooking, {
            reason: "PayPal reported that the payment did not complete.",
          });
        }
      } catch (notifyError) {
        console.error("PayPal failure notification error:", notifyError.message);
      }
    }

    return res.status(err.statusCode || 500).json({
      error: err.statusCode ? err.message : "Failed to capture PayPal payment",
    });
  }
};

export const reconcilePayPalBookingForExpiry = async (booking) => {
  if (!booking.paypalOrderId) return { paid: false, resolved: true };

  const orderRequest = new paypal.orders.OrdersGetRequest(booking.paypalOrderId);
  const orderResponse = await client.execute(orderRequest);
  const order = orderResponse.result;
  getOrderPurchaseUnit(order, booking);

  if (order.status === "COMPLETED") {
    const capture = getCompletedCapture(order, booking);
    const recordedBooking = await persistCaptureEvidence(booking, capture);

    if (!recordedBooking) {
      const currentBooking = await Booking.findById(booking._id);
      if (currentBooking?.paymentStatus === "paid" || currentBooking?.isPaid) {
        return { paid: true, resolved: true };
      }
      throw paymentError("Captured PayPal payment could not be recorded for reconciliation");
    }

    await finalizePayPalPayment(recordedBooking, capture);
    return { paid: true, resolved: true };
  }

  if (booking.paypalCaptureAttemptId) {
    const staleBefore = new Date(Date.now() - PAYPAL_CAPTURE_LOCK_TIMEOUT_MS);
    if (!booking.paypalCaptureStartedAt || booking.paypalCaptureStartedAt > staleBefore) {
      return { paid: false, resolved: false };
    }
  }

  if (["CREATED", "SAVED", "APPROVED", "VOIDED"].includes(order.status)) {
    return { paid: false, resolved: true };
  }

  return { paid: false, resolved: false };
};
