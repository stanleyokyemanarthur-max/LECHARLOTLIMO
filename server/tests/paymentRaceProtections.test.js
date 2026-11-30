import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Reward from "../models/Reward.js";
import ProcessedStripeEvent from "../models/ProcessedStripeEvent.js";
import { stripeSessionMatchesBooking } from "../services/paymentEvidence.js";
import { expireBooking } from "../services/bookingExpiry.js";
import {
  CHECKOUT_PAYMENT_WINDOW_MS,
  INITIAL_BOOKING_HOLD_MS,
  expiredPaymentDeadlineFilter,
  getBookingPaymentDeadline,
  isBookingPaymentExpired,
  paymentDeadlineFilter,
} from "../services/bookingDeadlines.js";
import { sendExpiryNotification } from "../services/paymentNotifications.js";

Object.assign(process.env, {
  NODE_ENV: "test",
  RESEND_API_KEY: "re_payment_race_tests_only",
  STRIPE_SECRET_KEY: "sk_test_payment_race_tests_only",
  STRIPE_WEBHOOK_SECRET: "whsec_payment_race_tests_only",
  PAYPAL_ENV: "sandbox",
  PAYPAL_CLIENT_ID: "paypal_payment_race_test_client",
  PAYPAL_CLIENT_SECRET: "paypal_payment_race_test_secret",
  ADMIN_EMAIL: "",
  CLIENT_URL: "http://localhost:5173",
  DOTENV_CONFIG_QUIET: "true",
});

const originalCwd = process.cwd();
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const [
  { createCheckoutSession },
  { createPayPalOrder },
  { cancelBooking },
  { expirePendingBookings },
  { default: stripeWebhook },
  { default: paypalClient },
  { claimStripeEvent },
] = await Promise.all([
  import("../controllers/paymentController.js"),
  import("../controllers/paypalController.js"),
  import("../controllers/bookingController.js"),
  import("../jobs/expiredPendingBookings.js"),
  import("../routes/paymentWebhook.js"),
  import("../config/paypal.js"),
  import("../services/stripeEventIdempotency.js"),
]).finally(() => process.chdir(originalCwd));

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const webhookHandler = stripeWebhook.stack.find(
  (layer) => layer.route?.path === "/" && layer.route.methods.post,
).route.stack[0].handle;

function makeBooking(overrides = {}) {
  return {
    _id: "booking-payment-race",
    user: "customer-payment-race",
    car: null,
    carSnapshot: { name: "Test Car" },
    pickupLocation: "Test pickup",
    dropoffLocation: "Test dropoff",
    pickupDate: new Date("2026-11-01T10:00:00.000Z"),
    totalPrice: 125,
    status: "pending",
    paymentStatus: "awaiting_payment",
    isPaid: false,
    paymentProvider: null,
    paymentProviderAttemptId: null,
    paymentProviderClaimedAt: null,
    stripeSessionId: null,
    paypalOrderId: null,
    paypalOrderRequestId: null,
    paypalCaptureRequestId: null,
    paypalCaptureAttemptId: null,
    paypalCaptureStartedAt: null,
    paypalCaptureCompletedAt: null,
    holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    checkoutExpiresAt: null,
    createdAt: new Date(),
    lastPaymentReconciledAt: null,
    notificationFlags: {},
    reward: null,
    save: async function save() {},
    ...overrides,
  };
}

function makeResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

function authenticatedRequest(booking, body) {
  return { body, user: { _id: booking.user } };
}

function queryResult(value) {
  return {
    populate() {
      return this;
    },
    session() {
      return this;
    },
    limit() {
      return this;
    },
    sort() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

function matchesCondition(value, condition) {
  if (condition === null) return value == null;
  if (condition instanceof Date || typeof condition !== "object") {
    return value === condition;
  }

  if ("$exists" in condition) {
    return (value !== undefined) === condition.$exists;
  }
  if ("$ne" in condition && value === condition.$ne) return false;
  if ("$nin" in condition && condition.$nin.includes(value)) return false;
  if ("$in" in condition && !condition.$in.includes(value)) return false;
  if ("$gt" in condition && !(value > condition.$gt)) return false;
  if ("$gte" in condition && !(value >= condition.$gte)) return false;
  if ("$lte" in condition && !(value <= condition.$lte)) return false;
  if ("$lt" in condition && !(value < condition.$lt)) return false;
  return true;
}

function matchesBookingFilter(booking, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") {
      return condition.some((clause) => matchesBookingFilter(booking, clause));
    }
    if (key === "$and") {
      return condition.every((clause) => matchesBookingFilter(booking, clause));
    }
    return matchesCondition(booking[key], condition);
  });
}

function mockBookingFindById(t, resolver) {
  t.mock.method(Booking, "findById", (id) =>
    queryResult(typeof resolver === "function" ? resolver(id) : resolver),
  );
}

function mockBookingFindOneAndUpdate(t, booking, calls = []) {
  t.mock.method(Booking, "findOneAndUpdate", (filter, update) => {
    calls.push({ filter, update });
    if (!matchesBookingFilter(booking, filter)) return queryResult(null);
    Object.assign(booking, update.$set);
    return queryResult(booking);
  });
  return calls;
}

function mockTransactionSession(t, booking) {
  t.mock.method(mongoose, "startSession", async () => ({
    async withTransaction(operation) {
      const snapshot = {
        ...booking,
        notificationFlags: { ...booking.notificationFlags },
      };
      try {
        return await operation();
      } catch (error) {
        Object.assign(booking, snapshot);
        throw error;
      }
    },
    endSession() {},
  }));
}

function mockStripeSessions(t, handlers = {}) {
  const sessionsPrototype = Object.getPrototypeOf(stripe.checkout.sessions);
  const calls = { retrieve: [], create: [], expire: [] };

  for (const method of Object.keys(calls)) {
    t.mock.method(sessionsPrototype, method, async (...args) => {
      calls[method].push(args);
      if (!handlers[method]) {
        throw new Error(`Unexpected Stripe checkout.sessions.${method} call`);
      }
      return handlers[method](...args);
    });
  }

  return calls;
}

function mockPayPal(t, execute) {
  const calls = [];
  t.mock.method(paypalClient, "execute", async (request) => {
    calls.push(request);
    return execute(request);
  });
  return calls;
}

function assertNoStripeAccess(calls) {
  for (const [method, invocations] of Object.entries(calls)) {
    assert.equal(invocations.length, 0, `Stripe ${method} must not be called`);
  }
}

function makeStripeSession(booking, overrides = {}) {
  return {
    id: booking.stripeSessionId,
    object: "checkout.session",
    metadata: { bookingId: booking._id.toString() },
    client_reference_id: booking._id.toString(),
    mode: "payment",
    payment_status: "unpaid",
    status: "open",
    currency: "usd",
    amount_total: Math.round(booking.totalPrice * 100),
    livemode: false,
    ...overrides,
  };
}

function makeStripeEvent(type, eventId, booking, overrides = {}) {
  return {
    id: eventId,
    object: "event",
    type,
    data: {
      object: makeStripeSession(booking, overrides),
    },
  };
}

async function deliverStripeEvent(event) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: process.env.STRIPE_WEBHOOK_SECRET,
  });
  const request = {
    body: Buffer.from(payload),
    headers: { "stripe-signature": signature },
  };
  const response = makeResponse();
  await webhookHandler(request, response);
  return response;
}

function matchesLedgerClause(record, clause) {
  if (clause.status?.$nin?.includes(record.status)) return false;
  if (typeof clause.status === "string" && record.status !== clause.status) {
    return false;
  }
  if (
    clause.status?.$exists !== undefined &&
    (record.status !== undefined) !== clause.status.$exists
  ) {
    return false;
  }
  if (
    clause.updatedAt?.$lte &&
    !(record.updatedAt <= clause.updatedAt.$lte)
  ) {
    return false;
  }
  return true;
}

function mockStripeLedger(t, events = new Map()) {
  const claimFilters = [];
  t.mock.method(
    ProcessedStripeEvent,
    "findOneAndUpdate",
    async (filter, update, options) => {
      claimFilters.push(filter);
      const existing = events.get(filter.eventId);
      const canReclaim =
        existing &&
        filter.$or.some((clause) => matchesLedgerClause(existing, clause));

      if (existing && !canReclaim) return null;
      if (!existing && !options?.upsert) return null;

      const now = new Date();
      const record = existing || {
        ...update.$setOnInsert,
        eventId: filter.eventId,
        createdAt: now,
      };
      Object.assign(record, update.$set);
      record.attempts = (record.attempts || 0) + (update.$inc?.attempts || 0);
      record.updatedAt = now;
      events.set(filter.eventId, record);
      return record;
    },
  );
  t.mock.method(ProcessedStripeEvent, "findOne", async ({ eventId }) =>
    events.get(eventId) || null,
  );
  t.mock.method(ProcessedStripeEvent, "updateOne", async ({ eventId }, update) => {
    const existing = events.get(eventId);
    if (existing) {
      Object.assign(existing, update.$set);
      existing.updatedAt = new Date();
    }
    return { acknowledged: true, modifiedCount: existing ? 1 : 0 };
  });
  return { events, claimFilters };
}

function makePayPalCompletedOrder(booking) {
  return {
    result: {
      id: booking.paypalOrderId,
      status: "COMPLETED",
      purchase_units: [
        {
          reference_id: booking._id,
          amount: { currency_code: "USD", value: booking.totalPrice.toFixed(2) },
          payments: {
            captures: [
              {
                id: `capture-${booking._id}`,
                status: "COMPLETED",
                amount: {
                  currency_code: "USD",
                  value: booking.totalPrice.toFixed(2),
                },
              },
            ],
          },
        },
      ],
    },
  };
}

test("Stripe and PayPal reject bookings already claimed by the other provider", async (t) => {
  await t.test("Stripe refuses a PayPal-claimed booking before provider access", async (t) => {
    const booking = makeBooking({
      paymentProvider: "paypal",
      paypalOrderId: "paypal-already-claimed",
    });
    mockBookingFindById(t, booking);
    const claimCalls = [];
    t.mock.method(Booking, "findOneAndUpdate", async (...args) => {
      claimCalls.push(args);
      return queryResult(null);
    });
    const stripeCalls = mockStripeSessions(t);

    const response = makeResponse();
    await createCheckoutSession(
      authenticatedRequest(booking, { bookingId: booking._id }),
      response,
    );

    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /another payment method/);
    assert.equal(claimCalls.length, 0);
    assertNoStripeAccess(stripeCalls);
  });

  await t.test("PayPal refuses a Stripe-claimed booking before provider access", async (t) => {
    const booking = makeBooking({
      paymentProvider: "stripe",
      stripeSessionId: "cs-already-claimed",
    });
    mockBookingFindById(t, booking);
    const claimCalls = [];
    t.mock.method(Booking, "findOneAndUpdate", async (...args) => {
      claimCalls.push(args);
      return queryResult(null);
    });
    const paypalCalls = mockPayPal(t, async () => {
      throw new Error("PayPal must not be called for a Stripe-claimed booking");
    });

    const response = makeResponse();
    await createPayPalOrder(
      authenticatedRequest(booking, { bookingId: booking._id }),
      response,
    );

    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /another payment method/);
    assert.equal(claimCalls.length, 0);
    assert.equal(paypalCalls.length, 0);
  });
});

test("atomic provider claims reject a booking won by the other provider", async (t) => {
  const cases = [
    {
      name: "Stripe loses an atomic claim to PayPal",
      controller: createCheckoutSession,
      currentOverrides: {
        paymentProvider: "paypal",
        paypalOrderId: "paypal-atomic-race-winner",
      },
      stripeClaim: true,
    },
    {
      name: "PayPal loses an atomic claim to Stripe",
      controller: createPayPalOrder,
      currentOverrides: {
        paymentProvider: "stripe",
        stripeSessionId: "cs-atomic-race-winner",
      },
      stripeClaim: false,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const initialBooking = makeBooking();
      const currentBooking = makeBooking(scenario.currentOverrides);
      let reads = 0;
      mockBookingFindById(t, () => {
        reads += 1;
        return reads === 1 ? initialBooking : currentBooking;
      });
      const claimCalls = [];
      t.mock.method(Booking, "findOneAndUpdate", async (filter) => {
        claimCalls.push(filter);
        return queryResult(null);
      });
      const stripeCalls = scenario.stripeClaim ? mockStripeSessions(t) : null;
      const paypalCalls = scenario.stripeClaim
        ? []
        : mockPayPal(t, async () => {
            throw new Error("PayPal must not be called after losing the claim");
          });

      const response = makeResponse();
      await scenario.controller(
        authenticatedRequest(initialBooking, { bookingId: initialBooking._id }),
        response,
      );

      assert.equal(response.statusCode, 409);
      assert.match(response.body.error, /payment changed/);
      assert.equal(reads, 2);
      assert.equal(claimCalls.length, 1);
      if (scenario.stripeClaim) {
        assert.equal(claimCalls[0].paypalOrderId, null);
        assert.equal(claimCalls[0].paypalCaptureAttemptId, null);
        assert.equal(claimCalls[0].$or[0].paymentProvider, "stripe");
        assertNoStripeAccess(stripeCalls);
      } else {
        assert.equal(claimCalls[0].stripeSessionId, null);
        assert.equal(claimCalls[0].$or[0].paymentProvider, "paypal");
        assert.equal(paypalCalls.length, 0);
      }
    });
  }
});

test("completed unpaid bookings cannot start Stripe or PayPal payment", async (t) => {
  const cases = [
    { name: "Stripe", controller: createCheckoutSession, stripeClaim: true },
    { name: "PayPal", controller: createPayPalOrder, stripeClaim: false },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const booking = makeBooking({ status: "completed" });
      mockBookingFindById(t, booking);
      const claimCalls = [];
      t.mock.method(Booking, "findOneAndUpdate", async (...args) => {
        claimCalls.push(args);
        return queryResult(null);
      });
      const stripeCalls = scenario.stripeClaim ? mockStripeSessions(t) : null;
      const paypalCalls = scenario.stripeClaim
        ? []
        : mockPayPal(t, async () => {
            throw new Error("PayPal must not be called for a completed booking");
          });

      const response = makeResponse();
      await scenario.controller(
        authenticatedRequest(booking, { bookingId: booking._id }),
        response,
      );

      assert.equal(response.statusCode, 409);
      assert.match(response.body.error, /not eligible for payment/);
      assert.equal(claimCalls.length, 0);
      if (scenario.stripeClaim) assertNoStripeAccess(stripeCalls);
      else assert.equal(paypalCalls.length, 0);
      assert.equal(booking.status, "completed");
      assert.equal(booking.paymentStatus, "awaiting_payment");
    });
  }
});

test("cancellation expires an open matching Stripe session before marking cancelled", async (t) => {
  const booking = makeBooking({ stripeSessionId: "cs-cancel-open" });
  const order = [];
  mockBookingFindById(t, booking);
  const stripeCalls = mockStripeSessions(t, {
    retrieve: async (sessionId) => {
      assert.equal(sessionId, booking.stripeSessionId);
      order.push("retrieve");
      return makeStripeSession(booking);
    },
    expire: async (sessionId) => {
      assert.equal(sessionId, booking.stripeSessionId);
      order.push("expire");
      return { id: sessionId, status: "expired" };
    },
  });
  const updates = [];
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    updates.push({ filter, update });
    if (!matchesBookingFilter(booking, filter)) return queryResult(null);
    order.push("cancel");
    Object.assign(booking, update.$set);
    return queryResult(booking);
  });

  const response = makeResponse();
  await cancelBooking({ params: { id: booking._id }, user: { _id: booking.user } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(order, ["retrieve", "expire", "cancel"]);
  assert.equal(stripeCalls.expire.length, 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].filter.stripeSessionId, booking.stripeSessionId);
  assert.equal(updates[0].filter.paypalCaptureAttemptId, null);
  assert.equal(booking.status, "cancelled");
  assert.equal(booking.paymentStatus, "cancelled");
});

test("cancellation refuses a complete Stripe session without expiring or mutating the booking", async (t) => {
  const booking = makeBooking({ stripeSessionId: "cs-cancel-complete" });
  mockBookingFindById(t, booking);
  const stripeCalls = mockStripeSessions(t, {
    retrieve: async () =>
      makeStripeSession(booking, { status: "complete", payment_status: "paid" }),
  });
  let cancellationUpdates = 0;
  t.mock.method(Booking, "findOneAndUpdate", async () => {
    cancellationUpdates += 1;
    return queryResult(null);
  });

  const response = makeResponse();
  await cancelBooking({ params: { id: booking._id }, user: { _id: booking.user } }, response);

  assert.equal(response.statusCode, 409);
  assert.match(response.body.error, /still being processed/);
  assert.equal(stripeCalls.retrieve.length, 1);
  assert.equal(stripeCalls.expire.length, 0);
  assert.equal(cancellationUpdates, 0);
  assert.equal(booking.status, "pending");
  assert.equal(booking.paymentStatus, "awaiting_payment");
});

test("cancellation refuses an active PayPal capture lease before Stripe access", async (t) => {
  const booking = makeBooking({
    stripeSessionId: "cs-must-not-be-retrieved",
    paypalOrderId: "paypal-capture-active",
    paypalCaptureAttemptId: "capture-lease-active",
    paypalCaptureStartedAt: new Date(),
  });
  mockBookingFindById(t, booking);
  const stripeCalls = mockStripeSessions(t);
  let cancellationUpdates = 0;
  t.mock.method(Booking, "findOneAndUpdate", async () => {
    cancellationUpdates += 1;
    return queryResult(null);
  });

  const response = makeResponse();
  await cancelBooking({ params: { id: booking._id }, user: { _id: booking.user } }, response);

  assert.equal(response.statusCode, 409);
  assert.match(response.body.error, /being processed/);
  assertNoStripeAccess(stripeCalls);
  assert.equal(cancellationUpdates, 0);
  assert.equal(booking.status, "pending");
});

test("expiry reconciles providers, skips active capture, and releases rewards atomically", async (t) => {
  const expiredAt = new Date(Date.now() - 60 * 1000);
  const paypalBooking = makeBooking({
    _id: "booking-paypal-active",
    paymentProvider: "paypal",
    paypalOrderId: "paypal-active-order",
    paypalCaptureAttemptId: "active-capture",
    paypalCaptureStartedAt: new Date(),
    checkoutExpiresAt: expiredAt,
    reward: { _id: "reward-active-capture", status: "LOCKED" },
  });
  const stripeBooking = makeBooking({
    _id: "booking-stripe-expiry",
    paymentProvider: "stripe",
    stripeSessionId: "cs-expiry-open",
    checkoutExpiresAt: expiredAt,
    reward: { _id: "reward-locked-expiry", status: "LOCKED", booking: "booking-stripe-expiry" },
  });
  const capturedBooking = makeBooking({
    _id: "booking-paypal-captured-unfinalized",
    paymentProvider: "paypal",
    paypalOrderId: "paypal-captured-unfinalized-order",
    paypalCaptureCompletedAt: new Date(),
    checkoutExpiresAt: expiredAt,
  });
  const candidates = [paypalBooking, stripeBooking, capturedBooking];
  mockBookingFindById(t, (id) =>
    candidates.find((candidate) => candidate._id === id),
  );
  const findFilters = [];
  const findResults = [candidates, [], []];
  t.mock.method(Booking, "find", (filter) => {
    findFilters.push(filter);
    return queryResult(findResults.shift() || []);
  });
  const order = [];
  const stripeCalls = mockStripeSessions(t, {
    retrieve: async (sessionId) => {
      assert.equal(sessionId, stripeBooking.stripeSessionId);
      order.push("retrieve");
      return makeStripeSession(stripeBooking);
    },
    expire: async (sessionId) => {
      assert.equal(sessionId, stripeBooking.stripeSessionId);
      order.push("expire-session");
      return { id: sessionId, status: "expired" };
    },
  });
  const paypalCalls = mockPayPal(t, async (request) => {
    if (request.path.includes("paypal-active-order")) {
      order.push("paypal-active");
      return {
        result: {
          id: paypalBooking.paypalOrderId,
          status: "APPROVED",
          purchase_units: [{
            reference_id: paypalBooking._id,
            amount: { currency_code: "USD", value: "125.00" },
          }],
        },
      };
    }
    order.push("paypal-completed");
    return makePayPalCompletedOrder(capturedBooking);
  });
  const bookingUpdates = [];
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    bookingUpdates.push({ filter, update });
    const booking = candidates.find((candidate) => candidate._id === filter._id);
    if (!booking || !matchesBookingFilter(booking, filter)) return queryResult(null);
    if (update.$set?.status === "expired") order.push("expire-booking");
    if (update.$set?.paymentStatus === "paid") order.push("record-payment");
    Object.assign(booking, update.$set);
    return queryResult(booking);
  });
  const rewardUpdates = [];
  t.mock.method(Reward, "findOneAndUpdate", async (filter, update) => {
    rewardUpdates.push({ filter, update });
    order.push("release-reward");
    return { acknowledged: true };
  });
  t.mock.method(mongoose, "startSession", async () => ({
    async withTransaction(operation) {
      const snapshots = candidates.map((booking) => ({
        booking,
        snapshot: { ...booking, notificationFlags: { ...booking.notificationFlags } },
      }));
      try {
        return await operation();
      } catch (error) {
        for (const { booking, snapshot } of snapshots) Object.assign(booking, snapshot);
        throw error;
      }
    },
    endSession() {},
  }));

  const summary = await expirePendingBookings();

  assert.deepEqual(summary, { expired: 1, paid: 1, unresolved: 1, notifications: 0 });
  assert.equal(findFilters.length, 3);
  assert.equal(findFilters[0].status, "pending");
  assert.deepEqual(findFilters[0].paymentStatus.$in, ["awaiting_payment", "processing", "failed"]);
  assert.ok(findFilters[0].$or.some((clause) => clause.checkoutExpiresAt?.$lte));
  assert.equal(paypalBooking.status, "pending");
  assert.equal(paypalBooking.paymentStatus, "awaiting_payment");
  assert.equal(paypalBooking.paypalCaptureAttemptId, "active-capture");
  assert.equal(capturedBooking.status, "pending");
  assert.equal(capturedBooking.paymentStatus, "paid");
  assert.equal(capturedBooking.isPaid, true);
  assert.equal(stripeBooking.status, "expired");
  assert.equal(stripeBooking.paymentStatus, "expired");
  assert.deepEqual(order, [
    "paypal-active",
    "retrieve",
    "expire-session",
    "expire-booking",
    "release-reward",
    "paypal-completed",
    "record-payment",
  ]);
  assert.equal(stripeCalls.retrieve.length, 1);
  assert.equal(stripeCalls.expire.length, 1);
  assert.equal(paypalCalls.length, 2);
  assert.equal(bookingUpdates.length, 3);
  assert.equal(rewardUpdates.length, 1);
  assert.equal(rewardUpdates[0].filter._id, "reward-locked-expiry");
  assert.equal(rewardUpdates[0].filter.status, "LOCKED");
  assert.equal(rewardUpdates[0].filter.booking, stripeBooking._id);
  assert.deepEqual(rewardUpdates[0].update.$set, {
    status: "AVAILABLE",
    lockedAt: null,
    booking: null,
    isSlotFull: false,
  });
});

test("Stripe completion preserves confirmed and completed booking status", async (t) => {
  for (const status of ["confirmed", "completed"]) {
    await t.test(status, async (t) => {
      const eventId = `evt-completion-${status}`;
      const booking = makeBooking({
        status,
        paymentProvider: "stripe",
        stripeSessionId: `cs-${eventId}`,
      });
      mockBookingFindById(t, booking);
      mockTransactionSession(t, booking);
      const updates = mockBookingFindOneAndUpdate(t, booking);
      mockStripeLedger(t);
      const stripeCalls = mockStripeSessions(t);

      const response = await deliverStripeEvent(
        makeStripeEvent("checkout.session.completed", eventId, booking, {
          status: "complete",
          payment_status: "paid",
        }),
      );

      assert.equal(response.statusCode, 200);
      assert.equal(booking.status, status);
      assert.equal(booking.paymentStatus, "paid");
      assert.equal(booking.isPaid, true);
      assert.equal(updates.length, 1);
      assert.equal("status" in updates[0].update.$set, false);
      assertNoStripeAccess(stripeCalls);
    });
  }
});

test("verified late Stripe payments do not revive cancelled or expired bookings", async (t) => {
  for (const status of ["cancelled", "expired"]) {
    await t.test(status, async (t) => {
      const eventId = `evt-late-completion-${status}`;
      const booking = makeBooking({
        status,
        paymentStatus: status,
        paymentProvider: "stripe",
        stripeSessionId: `cs-${eventId}`,
        reward: { _id: `reward-${status}`, status: "LOCKED" },
      });
      mockBookingFindById(t, booking);
      mockTransactionSession(t, booking);
      const updates = mockBookingFindOneAndUpdate(t, booking);
      mockStripeLedger(t);
      const rewardCalls = [];
      t.mock.method(Reward, "findOneAndUpdate", async (...args) => {
        rewardCalls.push(args);
        return { acknowledged: true };
      });
      const stripeCalls = mockStripeSessions(t);

      const response = await deliverStripeEvent(
        makeStripeEvent("checkout.session.completed", eventId, booking, {
          status: "complete",
          payment_status: "paid",
        }),
      );

      assert.equal(response.statusCode, 200);
      assert.equal(booking.status, status);
      assert.equal(booking.paymentStatus, "paid");
      assert.equal(booking.isPaid, true);
      assert.equal(updates.length, 1);
      assert.equal("status" in updates[0].update.$set, false);
      assert.equal(rewardCalls.length, 0, "late payment must not consume the reward");
      assertNoStripeAccess(stripeCalls);
    });
  }
});

test("an already-expired Stripe event retry releases the locked reward", async (t) => {
  const eventId = "evt-expired-reward-retry";
  const booking = makeBooking({
    paymentProvider: "stripe",
    stripeSessionId: `cs-${eventId}`,
    checkoutExpiresAt: new Date(Date.now() - 60 * 1000),
    reward: { _id: "reward-retry", status: "LOCKED" },
  });
  mockBookingFindById(t, booking);
  mockTransactionSession(t, booking);
  const bookingUpdates = mockBookingFindOneAndUpdate(t, booking);
  const ledger = mockStripeLedger(t);
  mockStripeSessions(t);
  t.mock.method(console, "error", () => {});
  const rewardUpdates = [];
  t.mock.method(Reward, "findOneAndUpdate", async (filter, update) => {
    rewardUpdates.push({ filter, update });
    if (rewardUpdates.length === 1) {
      throw new Error("simulated reward release failure");
    }
    return { acknowledged: true };
  });
  const event = makeStripeEvent("checkout.session.expired", eventId, booking, {
    status: "expired",
  });

  const firstResponse = await deliverStripeEvent(event);
  assert.equal(firstResponse.statusCode, 500);
  assert.equal(booking.status, "pending");
  assert.equal(booking.paymentStatus, "awaiting_payment");
  assert.equal(bookingUpdates.length, 1);

  const retryResponse = await deliverStripeEvent(event);
  assert.equal(retryResponse.statusCode, 200);
  assert.equal(booking.status, "expired");
  assert.equal(bookingUpdates.length, 2, "retry should repeat the rolled-back expiry");
  assert.equal(rewardUpdates.length, 2);
  for (const { filter, update } of rewardUpdates) {
    assert.equal(filter._id, "reward-retry");
    assert.equal(filter.status, "LOCKED");
    assert.equal(filter.booking, booking._id);
    assert.deepEqual(update.$set, {
      status: "AVAILABLE",
      lockedAt: null,
      booking: null,
      isSlotFull: false,
    });
  }
  assert.equal(ledger.events.get(eventId).status, "completed");
  assert.equal(ledger.events.get(eventId).attempts, 2);
});

test("PayPal create-order returns captureRequired for a completed provider order", async (t) => {
  const booking = makeBooking({
    paymentProvider: "paypal",
    paypalOrderId: "paypal-completed-existing-order",
    paypalOrderRequestId: "paypal-existing-request-id",
    paypalCaptureRequestId: "paypal-existing-capture-request-id",
  });
  mockBookingFindById(t, booking);
  const updates = mockBookingFindOneAndUpdate(t, booking);
  const paypalCalls = mockPayPal(t, async () => makePayPalCompletedOrder(booking));

  const response = makeResponse();
  await createPayPalOrder(
    authenticatedRequest(booking, { bookingId: booking._id }),
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.id, booking.paypalOrderId);
  assert.equal(response.body.captureRequired, true);
  assert.equal(booking.paymentStatus, "awaiting_payment");
  assert.equal(booking.isPaid, false);
  assert.ok(booking.paypalCaptureCompletedAt instanceof Date);
  assert.equal(updates.length, 2);
  assert.equal(paypalCalls.length, 1);
  assert.match(paypalCalls[0].path, /paypal-completed-existing-order/);
  assert.doesNotMatch(paypalCalls[0].path, /capture/);
});

test("Stripe evidence treats restricted live keys as live-mode credentials", () => {
  const booking = makeBooking({
    stripeSessionId: "cs_restricted_live_key",
    totalPrice: 125,
  });
  const session = makeStripeSession(booking, { livemode: true });

  assert.equal(stripeSessionMatchesBooking(session, booking, {
    secretKey: "rk_live_test_only",
  }), true);
  assert.equal(stripeSessionMatchesBooking(session, booking, {
    secretKey: "sk_live_test_only",
  }), true);
  assert.equal(stripeSessionMatchesBooking(session, booking, {
    secretKey: "rk_test_test_only",
  }), false);
});

test("Stripe event ledger refuses fresh processing claims but reclaims stale claims", async (t) => {
  await t.test("fresh processing event remains in progress", async (t) => {
    const eventId = "evt-fresh-processing";
    const existing = {
      eventId,
      type: "checkout.session.completed",
      status: "processing",
      attempts: 1,
      updatedAt: new Date(),
      processedAt: null,
      lastError: null,
    };
    const ledger = mockStripeLedger(t, new Map([[eventId, existing]]));

    const claim = await claimStripeEvent({ id: eventId, type: existing.type });

    assert.deepEqual(claim, { inProgress: true });
    assert.equal(existing.attempts, 1);
    assert.equal(existing.status, "processing");
    assert.equal(ledger.claimFilters.length, 1);
  });

  await t.test("stale processing event is reclaimed", async (t) => {
    const eventId = "evt-stale-processing";
    const staleAt = new Date(Date.now() - 6 * 60 * 1000);
    const existing = {
      eventId,
      type: "checkout.session.completed",
      status: "processing",
      attempts: 1,
      updatedAt: staleAt,
      processedAt: null,
      lastError: "previous failure",
    };
    const ledger = mockStripeLedger(t, new Map([[eventId, existing]]));

    const claim = await claimStripeEvent({ id: eventId, type: existing.type });

    assert.equal(claim.claimed, true);
    assert.equal(claim.inProgress, undefined);
    assert.equal(claim.duplicate, undefined);
    assert.equal(existing.attempts, 2);
    assert.equal(existing.status, "processing");
    assert.equal(existing.lastError, null);
    assert.equal(existing.processedAt, null);
    assert.ok(existing.updatedAt > staleAt);
    const processingClause = ledger.claimFilters[0].$or.find(
      (clause) => clause.status === "processing",
    );
    assert.ok(processingClause.updatedAt.$lte instanceof Date);
  });
});

test("payment windows enforce the initial hold and checkout deadline", () => {
  const now = new Date("2026-11-29T12:00:00.000Z");
  const initialBooking = {
    createdAt: new Date("2026-11-29T11:46:00.000Z"),
    holdExpiresAt: new Date("2026-11-29T12:01:00.000Z"),
    checkoutExpiresAt: null,
  };
  const checkoutBooking = {
    ...initialBooking,
    checkoutExpiresAt: new Date("2026-11-29T12:29:00.000Z"),
  };
  const expiredLegacyBooking = {
    createdAt: new Date("2026-11-29T11:44:00.000Z"),
    holdExpiresAt: null,
    checkoutExpiresAt: null,
  };

  assert.equal(INITIAL_BOOKING_HOLD_MS, 15 * 60 * 1000);
  assert.equal(CHECKOUT_PAYMENT_WINDOW_MS, 30 * 60 * 1000);
  assert.equal(getBookingPaymentDeadline(initialBooking), initialBooking.holdExpiresAt);
  assert.equal(getBookingPaymentDeadline(checkoutBooking), checkoutBooking.checkoutExpiresAt);
  assert.equal(isBookingPaymentExpired(initialBooking, now), false);
  assert.equal(isBookingPaymentExpired(checkoutBooking, now), false);
  assert.equal(isBookingPaymentExpired(checkoutBooking, new Date("2026-11-29T12:29:00.000Z")), true);
  assert.equal(isBookingPaymentExpired(expiredLegacyBooking, now), true);
  assert.equal(matchesBookingFilter(expiredLegacyBooking, paymentDeadlineFilter(now)), false);
  assert.equal(matchesBookingFilter(expiredLegacyBooking, expiredPaymentDeadlineFilter(now)), true);
});

test("expiry cannot overwrite a payment that won the race", async (t) => {
  const booking = makeBooking({
    status: "pending",
    paymentStatus: "paid",
    isPaid: true,
    checkoutExpiresAt: new Date(Date.now() - 60 * 1000),
  });
  mockTransactionSession(t, booking);
  mockBookingFindOneAndUpdate(t, booking);

  const expired = await expireBooking(booking);

  assert.equal(expired, null);
  assert.equal(booking.status, "pending");
  assert.equal(booking.paymentStatus, "paid");
  assert.equal(booking.isPaid, true);
});

test("expiry notification is claimed and sent only once", async (t) => {
  const originalFetch = globalThis.fetch;
  let emailRequests = 0;
  globalThis.fetch = async () => {
    emailRequests += 1;
    return new Response(JSON.stringify({ id: `expiry-email-${emailRequests}` }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const booking = makeBooking({
    user: null,
    status: "expired",
    paymentStatus: "expired",
    guestDetails: {
      fullName: "Guest Test",
      email: "guest@example.com",
      phone: "+15555550123",
    },
  });
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    if (booking.notificationFlags.expiredNotifiedUser) return null;
    const claimedAt = booking.notificationFlags.expiryNotificationClaimedAt;
    if (claimedAt && claimedAt > new Date(Date.now() - 2 * 60 * 1000)) return null;
    booking.notificationFlags.expiryNotificationClaimedAt =
      update.$set["notificationFlags.expiryNotificationClaimedAt"];
    return booking;
  });
  t.mock.method(Booking, "updateOne", async (filter, update) => {
    if ("notificationFlags.expiredNotifiedUser" in update.$set) {
      booking.notificationFlags.expiredNotifiedUser = true;
      booking.notificationFlags.expiryNotificationClaimedAt = null;
    }
    return { acknowledged: true };
  });

  assert.equal(await sendExpiryNotification(booking), true);
  assert.equal(await sendExpiryNotification(booking), false);
  assert.equal(emailRequests, 1);
  assert.equal(booking.notificationFlags.expiredNotifiedUser, true);
});
