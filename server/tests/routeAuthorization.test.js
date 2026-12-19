import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import express from "express";
import mongoose from "mongoose";
import Stripe from "stripe";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "dummy-route-test-jwt-secret";
process.env.RESEND_API_KEY = "re_test_dummy_route_authorization";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy_route_authorization";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy_route_authorization";
process.env.PAYPAL_ENV = "sandbox";
process.env.PAYPAL_CLIENT_ID = "dummy_paypal_client";
process.env.PAYPAL_CLIENT_SECRET = "dummy_paypal_secret";

const [
  { default: bookingRoutes },
  { default: paymentRoutes },
  { default: driverNotificationRoutes },
  { default: notificationRoutes },
  { default: paypalRoutes },
  { default: Booking },
  { default: Car },
  { default: User },
  { default: Notification },
  { default: paypalClient },
] = await Promise.all([
  import("../routes/bookingRoutes.js"),
  import("../routes/paymentRoutes.js"),
  import("../routes/driverNotificationRoutes.js"),
  import("../routes/notificationRoutes.js"),
  import("../routes/paypalRoutes.js"),
  import("../models/Booking.js"),
  import("../models/Car.js"),
  import("../models/User.js"),
  import("../models/Notification.js"),
  import("../config/paypal.js"),
]);

let server;
let baseUrl;
let databaseOperations = 0;
let paypalOperations = 0;
let stripeOperations = 0;

const originalStartSession = mongoose.startSession;
const originalBookingFindOne = Booking.findOne;
const originalBookingFindById = Booking.findById;
const originalBookingCreate = Booking.create;
const originalBookingCountDocuments = Booking.countDocuments;
const originalUserFindById = User.findById;
const originalNotificationFind = Notification.find;
const originalNotificationFindOne = Notification.findOne;
const originalNotificationCountDocuments = Notification.countDocuments;
const originalNotificationUpdateOne = Notification.updateOne;
const originalNotificationUpdateMany = Notification.updateMany;
const originalPayPalExecute = paypalClient.execute;
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const stripeSessionsPrototype = Object.getPrototypeOf(stripe.checkout.sessions);
const originalStripeCreate = stripeSessionsPrototype.create;

mongoose.startSession = async () => {
  databaseOperations += 1;
  throw new Error("Database operation must not run for unauthenticated requests");
};
Booking.findOne = () => {
  databaseOperations += 1;
  throw new Error("Booking lookup must not run for a public cancellation return");
};
Booking.findById = () => {
  databaseOperations += 1;
  throw new Error("Booking lookup must not run before authentication or validation");
};
Booking.create = () => {
  databaseOperations += 1;
  throw new Error("Booking creation must not run before authentication or validation");
};
Booking.countDocuments = () => {
  databaseOperations += 1;
  throw new Error("Booking lookup must not run before authentication or validation");
};
User.findById = () => {
  databaseOperations += 1;
  throw new Error("Database operation must not run for unauthenticated requests");
};
for (const method of [
  "find",
  "findOne",
  "countDocuments",
  "updateOne",
  "updateMany",
]) {
  Notification[method] = () => {
    databaseOperations += 1;
    throw new Error("Notification lookup must not run before authentication");
  };
}
paypalClient.execute = async () => {
  paypalOperations += 1;
  throw new Error("PayPal operation must not run for unauthenticated requests");
};
stripeSessionsPrototype.create = async () => {
  stripeOperations += 1;
  throw new Error("Stripe operation must not run for unauthenticated requests");
};

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/bookings", bookingRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/driver/notifications", driverNotificationRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/paypal", paypalRoutes);

  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  mongoose.startSession = originalStartSession;
  Booking.findOne = originalBookingFindOne;
  Booking.findById = originalBookingFindById;
  Booking.create = originalBookingCreate;
  Booking.countDocuments = originalBookingCountDocuments;
  User.findById = originalUserFindById;
  Notification.find = originalNotificationFind;
  Notification.findOne = originalNotificationFindOne;
  Notification.countDocuments = originalNotificationCountDocuments;
  Notification.updateOne = originalNotificationUpdateOne;
  Notification.updateMany = originalNotificationUpdateMany;
  paypalClient.execute = originalPayPalExecute;
  stripeSessionsPrototype.create = originalStripeCreate;
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

const assertUnauthenticatedRequestIsRejected = async (
  path,
  { method = "POST", headers = {} } = {},
) => {
  const databaseCallsBefore = databaseOperations;
  const paypalCallsBefore = paypalOperations;
  const stripeCallsBefore = stripeOperations;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    ...(method === "GET" ? {} : { body: "{}" }),
  });

  assert.equal(response.status, 401, `${path} should require authentication`);
  assert.equal(databaseOperations, databaseCallsBefore);
  assert.equal(paypalOperations, paypalCallsBefore);
  assert.equal(stripeOperations, stripeCallsBefore);
};

test("unauthenticated booking creation reaches validation without DB or provider access", async () => {
  const databaseCallsBefore = databaseOperations;
  const paypalCallsBefore = paypalOperations;
  const stripeCallsBefore = stripeOperations;
  const response = await fetch(`${baseUrl}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.ok(Array.isArray(data.errors));
  const errorPaths = new Set(data.errors.map(({ path }) => path));
  for (const path of [
    "car",
    "pickupLocation",
    "dropoffLocation",
    "pickupDate",
    "dropoffDate",
    "guestDetails.fullName",
    "guestDetails.email",
    "guestDetails.phone",
  ]) {
    assert.equal(errorPaths.has(path), true, `missing validation error for ${path}`);
  }
  assert.equal(databaseOperations, databaseCallsBefore);
  assert.equal(paypalOperations, paypalCallsBefore);
  assert.equal(stripeOperations, stripeCallsBefore);
});

test("booking API rejects a direct guest booking for an unavailable vehicle", async (t) => {
  let bookingCreateCalls = 0;
  t.mock.method(mongoose, "startSession", async () => ({ endSession() {} }));
  t.mock.method(Booking, "findOne", async () => null);
  t.mock.method(Car, "findById", async () => ({ status: "unavailable" }));
  t.mock.method(Booking, "create", async () => {
    bookingCreateCalls += 1;
    throw new Error("Unavailable vehicles must not create bookings");
  });

  const response = await fetch(`${baseUrl}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      car: "507f1f77bcf86cd799439011",
      pickupLocation: "Pickup",
      dropoffLocation: "Dropoff",
      pickupDate: "2027-01-01T10:00:00.000Z",
      dropoffDate: "2027-01-01T11:00:00.000Z",
      guestDetails: {
        fullName: "Local Test Guest",
        email: "guest@example.test",
        phone: "+1 202 555 0123",
      },
    }),
  });
  const data = await response.json();

  assert.equal(response.status, 409);
  assert.match(data.error, /currently unavailable/i);
  assert.equal(bookingCreateCalls, 0);
});

test("malformed and invalid Bearer booking creation is rejected before DB access", async () => {
  const authorizationHeaders = [
    "Basic dummy",
    "Bearer",
    "Bearer token with spaces",
    "bearer invalid-token",
    "Bearer not-a-valid-token",
    "Bearer eyJhbGciOiJIUzI1NiJ9.invalid.signature",
  ];

  for (const authorization of authorizationHeaders) {
    await assertUnauthenticatedRequestIsRejected("/api/bookings", {
      headers: { Authorization: authorization },
    });
  }
});

test("unauthenticated quote finalization is rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected("/api/bookings/finalize-quote");
});

test("unauthenticated Stripe checkout is rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected(
    "/api/payments/create-checkout-session",
  );
});

test("unauthenticated PayPal order creation is rejected before provider access", async () => {
  await assertUnauthenticatedRequestIsRejected("/api/paypal/create-order");
});

test("unauthenticated PayPal capture is rejected before provider access", async () => {
  await assertUnauthenticatedRequestIsRejected("/api/paypal/capture-order");
});

test("unauthenticated driver notification access is rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected("/api/driver/notifications", {
    method: "GET",
  });
});

test("unauthenticated in-app notification routes are rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected("/api/notifications", {
    method: "GET",
  });
  await assertUnauthenticatedRequestIsRejected("/api/notifications/unread-count", {
    method: "GET",
  });
  await assertUnauthenticatedRequestIsRejected("/api/notifications/read-all", {
    method: "PATCH",
  });
  await assertUnauthenticatedRequestIsRejected(
    "/api/notifications/507f1f77bcf86cd799439011/read",
    { method: "PATCH" },
  );
});

test("unauthenticated booking updates lookup is rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected(
    "/api/bookings/507f1f77bcf86cd799439011/updates",
    { method: "GET" },
  );
});

test("unauthenticated payment verification is rejected before database access", async () => {
  await assertUnauthenticatedRequestIsRejected(
    "/api/payments/verify?session_id=cs_dummy_visitor_value",
    { method: "GET" },
  );
});

test("public Stripe cancellation returns do not mutate bookings for missing or arbitrary session IDs", async () => {
  const sessionIds = [null, "not-a-stripe-session", "cs_arbitrary_visitor_value"];

  for (const sessionId of sessionIds) {
    const databaseCallsBefore = databaseOperations;
    const paypalCallsBefore = paypalOperations;
    const stripeCallsBefore = stripeOperations;
    const path = sessionId
      ? `/api/payments/cancel?session_id=${encodeURIComponent(sessionId)}`
      : "/api/payments/cancel";
    const response = await fetch(`${baseUrl}${path}`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.match(data.message, /verified payment events/);
    assert.equal(databaseOperations, databaseCallsBefore);
    assert.equal(paypalOperations, paypalCallsBefore);
    assert.equal(stripeOperations, stripeCallsBefore);
  }
});
