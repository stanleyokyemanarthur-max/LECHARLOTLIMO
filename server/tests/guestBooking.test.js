import assert from "node:assert/strict";
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";
import { validationResult } from "express-validator";
import axios from "axios";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import FleetAvailabilityLock from "../models/FleetAvailabilityLock.js";
import Milestone from "../models/Milestone.js";
import Reward from "../models/Reward.js";
import User from "../models/User.js";
import { adminUpdateRewardStatus } from "../controllers/adminRewardController.js";
import { optionalCustomerAuth } from "../middleware/authMiddleware.js";
import { assertBookingAccess } from "../middleware/bookingOwnership.js";
import {
  generateGuestAccessToken,
  getGuestAccessExpiry,
  guestAccessTokenMatches,
  hashGuestAccessToken,
  isGuestAccessTokenFormat,
} from "../services/guestAccess.js";
import { escapeHtml, getBookingContact } from "../utils/bookingContact.js";
import {
  serializeCustomerBooking,
  serializeStaffBooking,
} from "../utils/bookingSerializer.js";
import { bookingValidationRules } from "../validators/bookingValidator.js";
import { createRewardForUser } from "../utils/createReward.js";
import { evaluateMilestonesForUser } from "../services/milestone.service.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "dummy-guest-booking-test-jwt-secret";
process.env.RESEND_API_KEY = "re_test_guest_booking";
process.env.GOOGLE_MAPS_API_KEY = "test-google-maps-key";
process.env.DOTENV_CONFIG_PATH = "tests/.guest-booking-test-no-env";
process.env.DOTENV_CONFIG_QUIET = "true";

const {
  createBooking,
  getBooking,
  finalizeBookingQuote,
  cancelBooking,
  updateBookingStatus,
} = await import("../controllers/bookingController.js");

const GUEST_TOKEN = "a".repeat(43);
const OTHER_GUEST_TOKEN = "b".repeat(43);
const GUEST_TOKEN_HASH = hashGuestAccessToken(GUEST_TOKEN);
const CUSTOMER_ID = "507f1f77bcf86cd799439012";
const BOOKING_ID = "507f1f77bcf86cd799439011";
const DAY_MS = 24 * 60 * 60 * 1000;

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const makeGuestBooking = (overrides = {}) => ({
  _id: BOOKING_ID,
  user: null,
  guestTokenHash: GUEST_TOKEN_HASH,
  guestAccessExpiresAt: new Date(Date.now() + DAY_MS),
  guestAccessRevokedAt: null,
  ...overrides,
});

const matchesGuestLookupFilter = (filter, booking) => {
  if (!booking) return null;
  if (filter.guestTokenHash !== booking.guestTokenHash) return null;
  if (filter.user === null && booking.user != null) return null;
  if (
    filter.guestAccessRevokedAt === null &&
    booking.guestAccessRevokedAt != null
  ) {
    return null;
  }
  const expiryThreshold = filter.guestAccessExpiresAt?.$gt;
  if (
    expiryThreshold &&
    (!(booking.guestAccessExpiresAt > expiryThreshold))
  ) {
    return null;
  }
  return booking;
};

async function withAuthLookups(options, callback) {
  const originalUserFindById = User.findById;
  const originalBookingFindOne = Booking.findOne;
  const calls = {
    userIds: [],
    userSelections: [],
    guestFilters: [],
    guestSelections: [],
  };

  User.findById = (id) => {
    calls.userIds.push(id);
    if (options.userError) throw options.userError;
    return {
      select(selection) {
        calls.userSelections.push(selection);
        return Promise.resolve(options.user || null);
      },
    };
  };
  Booking.findOne = (filter) => {
    calls.guestFilters.push(filter);
    if (options.bookingError) throw options.bookingError;
    const booking = options.applyGuestFilter === false
      ? options.booking || null
      : matchesGuestLookupFilter(filter, options.booking || null);
    return {
      select(selection) {
        calls.guestSelections.push(selection);
        return Promise.resolve(booking);
      },
    };
  };

  try {
    return await callback(calls);
  } finally {
    User.findById = originalUserFindById;
    Booking.findOne = originalBookingFindOne;
  }
}

const runOptionalCustomerAuth = async (authorization) => {
  const req = {
    headers: authorization === undefined ? {} : { authorization },
  };
  const response = makeResponse();
  let nextCalls = 0;
  await optionalCustomerAuth(req, response, () => {
    nextCalls += 1;
  });
  return { req, response, nextCalls };
};

test("guest access tokens are unique 256-bit base64url credentials", () => {
  const tokens = Array.from({ length: 128 }, () => generateGuestAccessToken());

  assert.equal(new Set(tokens).size, tokens.length);
  for (const token of tokens) {
    assert.equal(token.length, 43);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(Buffer.from(token, "base64url").byteLength, 32);
    assert.equal(token.includes("="), false);
  }
});

test("guest access hashing is deterministic SHA-256 and never returns the token", () => {
  const expected = crypto.createHash("sha256").update(GUEST_TOKEN, "utf8").digest("hex");

  assert.equal(hashGuestAccessToken(GUEST_TOKEN), expected);
  assert.equal(hashGuestAccessToken(GUEST_TOKEN), GUEST_TOKEN_HASH);
  assert.match(GUEST_TOKEN_HASH, /^[a-f0-9]{64}$/);
  assert.notEqual(GUEST_TOKEN_HASH, GUEST_TOKEN);
  assert.notEqual(hashGuestAccessToken(OTHER_GUEST_TOKEN), GUEST_TOKEN_HASH);
});

test("guest token matching uses constant-time comparison for equal-length hashes", () => {
  const originalTimingSafeEqual = crypto.timingSafeEqual;
  const comparisons = [];
  crypto.timingSafeEqual = (supplied, stored) => {
    comparisons.push([Buffer.from(supplied), Buffer.from(stored)]);
    return originalTimingSafeEqual(supplied, stored);
  };
  syncBuiltinESMExports();

  try {
    assert.equal(guestAccessTokenMatches(GUEST_TOKEN, GUEST_TOKEN_HASH), true);
    assert.equal(
      guestAccessTokenMatches(OTHER_GUEST_TOKEN, GUEST_TOKEN_HASH),
      false,
    );
    assert.equal(comparisons.length, 2);
    for (const [supplied, stored] of comparisons) {
      assert.equal(supplied.byteLength, 32);
      assert.equal(stored.byteLength, 32);
    }

    assert.equal(guestAccessTokenMatches("short", hashGuestAccessToken("short")), false);
    assert.equal(guestAccessTokenMatches(GUEST_TOKEN, "abcd"), false);
    assert.equal(guestAccessTokenMatches(GUEST_TOKEN, "g".repeat(64)), false);
    assert.equal(comparisons.length, 2, "malformed inputs must be rejected before comparison");
  } finally {
    crypto.timingSafeEqual = originalTimingSafeEqual;
    syncBuiltinESMExports();
  }
});

test("guest token format validation rejects malformed values", () => {
  const invalidTokens = [
    undefined,
    null,
    123,
    {},
    "",
    "a".repeat(42),
    "a".repeat(44),
    `${"a".repeat(42)}=`,
    `${"a".repeat(42)}+`,
    `${"a".repeat(42)}/`,
    `${"a".repeat(42)}.`,
    ` ${"a".repeat(42)}`,
    `${"a".repeat(42)}\n`,
  ];

  assert.equal(isGuestAccessTokenFormat(GUEST_TOKEN), true);
  for (const token of invalidTokens) {
    assert.equal(isGuestAccessTokenFormat(token), false);
    assert.equal(guestAccessTokenMatches(token, GUEST_TOKEN_HASH), false);
  }
});

test("guest access expiry is at least seven days and one day after trip end", () => {
  const now = Date.UTC(2026, 0, 1, 12);
  const originalNow = Date.now;
  Date.now = () => now;

  try {
    const minimum = new Date(now + 7 * DAY_MS);
    assert.deepEqual(getGuestAccessExpiry("not-a-date"), minimum);
    assert.deepEqual(getGuestAccessExpiry(undefined), minimum);
    assert.deepEqual(getGuestAccessExpiry(new Date(now - DAY_MS)), minimum);
    assert.deepEqual(getGuestAccessExpiry(new Date(now + 2 * DAY_MS)), minimum);

    const laterTripEnd = new Date(now + 10 * DAY_MS);
    assert.deepEqual(
      getGuestAccessExpiry(laterTripEnd),
      new Date(laterTripEnd.getTime() + DAY_MS),
    );
  } finally {
    Date.now = originalNow;
  }
});

test("optional customer auth allows a genuinely absent Authorization header", async () => {
  await withAuthLookups({}, async (calls) => {
    const { req, response, nextCalls } = await runOptionalCustomerAuth(undefined);

    assert.equal(nextCalls, 1);
    assert.equal(response.statusCode, 200);
    assert.equal(req.user, undefined);
    assert.equal(req.guestBooking, undefined);
    assert.equal(req.authType, undefined);
    assert.deepEqual(calls.userIds, []);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("optional customer auth rejects malformed Bearer headers without falling back to anonymous", async () => {
  const malformedHeaders = [
    "",
    "Basic dummy",
    "Bearer",
    "Bearer token with spaces",
    "bearer token",
    123,
  ];

  await withAuthLookups({}, async (calls) => {
    for (const authorization of malformedHeaders) {
      const { req, response, nextCalls } = await runOptionalCustomerAuth(authorization);
      assert.equal(response.statusCode, 401, String(authorization));
      assert.equal(nextCalls, 0, String(authorization));
      assert.equal(req.authType, undefined);
      assert.equal(req.guestBooking, undefined);
      assert.equal(req.user, undefined);
    }
    assert.deepEqual(calls.userIds, []);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("optional customer auth rejects invalid Bearer credentials without anonymous access or lookups", async () => {
  const invalidTokens = [
    "not-a-valid-token",
    "eyJhbGciOiJIUzI1NiJ9.invalid.signature",
  ];

  await withAuthLookups({}, async (calls) => {
    for (const token of invalidTokens) {
      const { req, response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${token}`);
      assert.equal(response.statusCode, 401);
      assert.equal(nextCalls, 0);
      assert.equal(req.authType, undefined);
      assert.equal(req.user, undefined);
      assert.equal(req.guestBooking, undefined);
    }
    assert.deepEqual(calls.userIds, []);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("optional customer auth rejects an expired registered Bearer token", async () => {
  const token = jwt.sign({ id: CUSTOMER_ID }, process.env.JWT_SECRET, {
    expiresIn: -1,
  });

  await withAuthLookups({}, async (calls) => {
    const { response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${token}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.deepEqual(calls.userIds, []);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("optional customer auth rejects a blocked registered user", async () => {
  const token = jwt.sign({ id: CUSTOMER_ID }, process.env.JWT_SECRET);
  const user = { _id: CUSTOMER_ID, role: "customer", status: "blocked" };

  await withAuthLookups({ user }, async (calls) => {
    const { response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${token}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.deepEqual(calls.userIds, [CUSTOMER_ID]);
    assert.deepEqual(calls.userSelections, ["-password"]);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("optional customer auth accepts a valid unexpired non-revoked guest capability", async () => {
  const booking = makeGuestBooking();

  await withAuthLookups({ booking }, async (calls) => {
    const { req, response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${GUEST_TOKEN}`);

    assert.equal(response.statusCode, 200);
    assert.equal(nextCalls, 1);
    assert.equal(req.authType, "guest");
    assert.equal(req.guestBooking, booking);
    assert.equal(req.user, undefined);
    assert.deepEqual(calls.userIds, []);
    assert.equal(calls.guestFilters.length, 1);
    assert.equal(calls.guestFilters[0].guestTokenHash, GUEST_TOKEN_HASH);
    assert.equal(calls.guestFilters[0].user, null);
    assert.equal(calls.guestFilters[0].guestAccessRevokedAt, null);
    assert.ok(calls.guestFilters[0].guestAccessExpiresAt.$gt instanceof Date);
    assert.deepEqual(calls.guestSelections, [
      "+guestTokenHash +guestAccessExpiresAt +guestAccessRevokedAt",
    ]);
  });
});

test("optional customer auth rejects an unknown guest-format token", async () => {
  await withAuthLookups({ booking: null }, async (calls) => {
    const { response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${GUEST_TOKEN}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.equal(calls.guestFilters.length, 1);
  });
});

test("optional customer auth rejects a booking whose stored hash does not match", async () => {
  const booking = makeGuestBooking({
    guestTokenHash: hashGuestAccessToken(OTHER_GUEST_TOKEN),
  });

  await withAuthLookups({ booking, applyGuestFilter: false }, async () => {
    const { req, response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${GUEST_TOKEN}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.equal(req.guestBooking, undefined);
    assert.equal(req.authType, undefined);
  });
});

test("optional customer auth rejects an expired guest capability", async () => {
  const booking = makeGuestBooking({
    guestAccessExpiresAt: new Date(Date.now() - 1000),
  });

  await withAuthLookups({ booking }, async (calls) => {
    const { response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${GUEST_TOKEN}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.equal(calls.guestFilters.length, 1);
    assert.ok(calls.guestFilters[0].guestAccessExpiresAt.$gt instanceof Date);
  });
});

test("optional customer auth rejects a revoked guest capability", async () => {
  const booking = makeGuestBooking({
    guestAccessRevokedAt: new Date(),
  });

  await withAuthLookups({ booking }, async (calls) => {
    const { response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${GUEST_TOKEN}`);
    assert.equal(response.statusCode, 401);
    assert.equal(nextCalls, 0);
    assert.equal(calls.guestFilters.length, 1);
    assert.equal(calls.guestFilters[0].guestAccessRevokedAt, null);
  });
});

test("optional customer auth still accepts a valid registered customer", async () => {
  const token = jwt.sign({ id: CUSTOMER_ID }, process.env.JWT_SECRET);
  const user = { _id: CUSTOMER_ID, role: "customer", status: "active" };

  await withAuthLookups({ user }, async (calls) => {
    const { req, response, nextCalls } = await runOptionalCustomerAuth(`Bearer ${token}`);
    assert.equal(response.statusCode, 200);
    assert.equal(nextCalls, 1);
    assert.equal(req.authType, "registered");
    assert.equal(req.user, user);
    assert.equal(req.guestBooking, undefined);
    assert.deepEqual(calls.userIds, [CUSTOMER_ID]);
    assert.deepEqual(calls.guestFilters, []);
  });
});

test("booking access permits the registered owner", () => {
  const ownerId = new mongoose.Types.ObjectId(CUSTOMER_ID);
  const booking = { _id: BOOKING_ID, user: ownerId };
  assert.doesNotThrow(() => assertBookingAccess({
    user: { _id: ownerId },
  }, booking));
});

test("booking access permits the registered owner with a populated user document", () => {
  const ownerId = new mongoose.Types.ObjectId(CUSTOMER_ID);
  const booking = {
    _id: BOOKING_ID,
    user: { _id: ownerId, email: "owner@example.test" },
  };
  assert.doesNotThrow(() => assertBookingAccess({
    user: { _id: ownerId },
  }, booking));
});

test("booking access rejects a registered user who does not own the booking", () => {
  const booking = { _id: BOOKING_ID, user: CUSTOMER_ID };
  assert.throws(
    () => assertBookingAccess({ user: { _id: "another-customer" } }, booking),
    { statusCode: 403 },
  );
});

test("booking access binds a guest capability to the exact guest booking ID", () => {
  const booking = { _id: BOOKING_ID, user: null };
  assert.doesNotThrow(() => assertBookingAccess({
    guestBooking: { _id: BOOKING_ID },
  }, booking));

  assert.throws(
    () => assertBookingAccess({
      guestBooking: { _id: "another-booking" },
    }, booking),
    { statusCode: 403 },
  );
});

test("booking access rejects guest capabilities for registered bookings", () => {
  assert.throws(
    () => assertBookingAccess({
      guestBooking: { _id: BOOKING_ID },
    }, { _id: BOOKING_ID, user: CUSTOMER_ID }),
    { statusCode: 403 },
  );
});

test("booking access rejects missing authentication even with booking ID and email", () => {
  assert.throws(
    () => assertBookingAccess({
      params: { id: BOOKING_ID },
      body: {
        bookingId: BOOKING_ID,
        email: "guest@example.test",
        guestDetails: { email: "guest@example.test" },
      },
    }, { _id: BOOKING_ID, user: null, guestDetails: { email: "guest@example.test" } }),
    { statusCode: 401 },
  );
});

test("booking access reports a missing booking as not found", () => {
  assert.throws(() => assertBookingAccess({}, null), {
    statusCode: 404,
    message: "Booking not found",
  });
});

const makeBookingData = (overrides = {}) => ({
  user: null,
  guestDetails: {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
  },
  guestTokenHash: GUEST_TOKEN_HASH,
  guestAccessExpiresAt: new Date("2027-01-08T12:00:00.000Z"),
  guestAccessRevokedAt: null,
  car: new mongoose.Types.ObjectId("507f1f77bcf86cd799439011"),
  carSnapshot: {
    pricePerMile: 3,
    fleetKey: "test-fleet",
  },
  pickupLocation: "Pickup",
  dropoffLocation: "Dropoff",
  pickupDate: new Date("2027-01-01T10:00:00.000Z"),
  dropoffDate: new Date("2027-01-01T11:00:00.000Z"),
  distance: 10,
  fleetKey: "test-fleet",
  ...overrides,
});

const registeredBookingData = (overrides = {}) => makeBookingData({
  user: new mongoose.Types.ObjectId(CUSTOMER_ID),
  guestDetails: { fullName: null, email: null, phone: null },
  guestTokenHash: null,
  guestAccessExpiresAt: null,
  ...overrides,
});

test("Booking validates registered and genuine guest records without a DB connection", async () => {
  assert.equal(mongoose.connection.readyState, 0);
  await new Booking(registeredBookingData()).validate();
  await new Booking(makeBookingData()).validate();
});

test("registered bookings reject guest contact details", async () => {
  await assert.rejects(
    new Booking(registeredBookingData({
      guestDetails: {
        fullName: "Guest Traveler",
        email: null,
        phone: null,
      },
    })).validate(),
    { message: "Registered bookings cannot contain guest access data" },
  );
});

test("registered bookings reject guest token hashes", async () => {
  await assert.rejects(
    new Booking(registeredBookingData({ guestTokenHash: GUEST_TOKEN_HASH })).validate(),
    { message: "Registered bookings cannot contain guest access data" },
  );
});

test("registered bookings reject guest access expiry internals", async () => {
  await assert.rejects(
    new Booking(registeredBookingData({
      guestAccessExpiresAt: new Date("2027-01-08T12:00:00.000Z"),
    })).validate(),
    { message: "Registered bookings cannot contain guest access data" },
  );
});

test("registered bookings reject guest access revocation internals", async () => {
  await assert.rejects(
    new Booking(registeredBookingData({
      guestAccessRevokedAt: new Date("2027-01-02T12:00:00.000Z"),
    })).validate(),
    { message: "Registered bookings cannot contain guest access data" },
  );
});

test("genuine guest bookings require valid contact, token hash, and expiry", async () => {
  const guestDetails = makeBookingData().guestDetails;
  const invalidCases = [
    ["missing full name", { guestDetails: { ...guestDetails, fullName: null } }, /Guest full name is required/],
    ["short full name", { guestDetails: { ...guestDetails, fullName: "A" } }, /Guest full name is required/],
    ["missing email", { guestDetails: { ...guestDetails, email: null } }, /Valid guest email is required/],
    ["invalid email", { guestDetails: { ...guestDetails, email: "invalid" } }, /Valid guest email is required/],
    ["missing phone", { guestDetails: { ...guestDetails, phone: null } }, /Valid guest phone is required/],
    ["short phone", { guestDetails: { ...guestDetails, phone: "123456" } }, /Valid guest phone is required/],
    ["missing token hash", { guestTokenHash: null }, /Guest access credential is required/],
    ["missing expiry", { guestAccessExpiresAt: null }, /Guest access credential is required/],
  ];

  for (const [name, overrides, message] of invalidCases) {
    await assert.rejects(
      new Booking(makeBookingData(overrides)).validate(),
      message,
      name,
    );
  }
});

test("guest bookings reject registered-user rewards", async () => {
  await assert.rejects(
    new Booking(makeBookingData({
      reward: new mongoose.Types.ObjectId("507f1f77bcf86cd799439013"),
    })).validate(),
    { message: "Guest bookings cannot use registered-user rewards" },
  );
});

test("guest token hash uniqueness applies only to string hashes, not registered nulls", async () => {
  const indexes = Booking.schema.indexes();
  const guestHashIndex = indexes.find(([keys]) =>
    Object.keys(keys).length === 1 && keys.guestTokenHash === 1
  );

  assert.ok(guestHashIndex, "guestTokenHash must have a dedicated index");
  assert.equal(guestHashIndex[1].unique, true);
  assert.deepEqual(guestHashIndex[1].partialFilterExpression, {
    guestTokenHash: { $type: "string" },
  });
  assert.equal(Booking.schema.path("guestTokenHash").instance, "String");
  assert.equal(Booking.schema.path("guestTokenHash").defaultValue, null);

  await new Booking(registeredBookingData()).validate();
  await new Booking(registeredBookingData({
    car: new mongoose.Types.ObjectId("507f1f77bcf86cd799439014"),
  })).validate();
});

const serializerPrivateFields = [
  "guestTokenHash",
  "guestAccessExpiresAt",
  "guestAccessRevokedAt",
  "password",
  "resetToken",
  "resetTokenExpiry",
  "mfaCode",
  "mfaCodeExpiry",
  "totpSecret",
  "backupCodes",
  "tempTOTPToken",
  "tempTOTPExpiry",
  "paypalOrderRequestId",
  "paypalCaptureAttemptId",
  "paypalCaptureStartedAt",
  "paypalCaptureRequestId",
  "paypalCaptureCompletedAt",
  "paymentProvider",
  "stripeSessionId",
  "paypalOrderId",
  "paymentProviderAttemptId",
  "paymentProviderClaimedAt",
  "fleetKey",
  "notificationFlags",
  "__v",
];

const makeSerializerBooking = () => ({
  _id: BOOKING_ID,
  user: null,
  guestDetails: {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
    privateNote: "do-not-expose",
  },
  guestTokenHash: GUEST_TOKEN_HASH,
  guestAccessExpiresAt: new Date("2027-01-08T12:00:00.000Z"),
  guestAccessRevokedAt: null,
  carSnapshot: {
    name: "Guest Car",
    category: "Luxury",
    type: "Sedan",
    image: "guest-car.png",
    pricePerMile: 999,
    rateMultiplier: 9,
    totalUnits: 4,
    fleetKey: "internal-fleet",
  },
  fleetKey: "internal-fleet",
  pickupLocation: "Pickup",
  dropoffLocation: "Dropoff",
  password: "password-hash",
  resetToken: "reset-secret",
  resetTokenExpiry: new Date(),
  mfaCode: "123456",
  mfaCodeExpiry: new Date(),
  totpSecret: "totp-secret",
  backupCodes: ["backup-secret"],
  tempTOTPToken: "temp-token",
  tempTOTPExpiry: new Date(),
  paypalOrderRequestId: "private-request-id",
  paypalCaptureAttemptId: "private-attempt-id",
  paypalCaptureStartedAt: new Date(),
  paypalCaptureRequestId: "private-capture-id",
  paypalCaptureCompletedAt: new Date(),
  paymentProvider: "stripe",
  stripeSessionId: "private-stripe-session",
  paypalOrderId: "private-paypal-order",
  paymentProviderAttemptId: "private-provider-attempt",
  paymentProviderClaimedAt: new Date(),
  notificationFlags: { internal: true },
  __v: 4,
});

const assertPrivateFieldsOmitted = (serialized) => {
  for (const field of serializerPrivateFields) {
    assert.equal(Object.hasOwn(serialized, field), false, `${field} must not be serialized`);
  }
};

test("customer serializer retains safe guest contact and omits private fields", () => {
  const serialized = serializeCustomerBooking(makeSerializerBooking());

  assert.equal(serialized._id, BOOKING_ID);
  assert.equal(serialized.pickupLocation, "Pickup");
  assert.deepEqual(serialized.guestDetails, {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
  });
  assertPrivateFieldsOmitted(serialized);
  assert.equal(Object.hasOwn(serialized.guestDetails, "privateNote"), false);
});

test("customer serializer allowlists populated car fields and omits provider internals", () => {
  const serialized = serializeCustomerBooking({
    ...makeSerializerBooking(),
    car: {
      _id: "507f1f77bcf86cd799439015",
      name: "Guest Car",
      type: "Luxury",
      image: "guest-car.png",
      privateCost: 999,
      providerId: "private-car-provider-id",
    },
  });

  assert.deepEqual(serialized.car, {
    _id: "507f1f77bcf86cd799439015",
    name: "Guest Car",
    type: "Luxury",
    image: "guest-car.png",
  });
  assertPrivateFieldsOmitted(serialized);
});

test("booking serializers allowlist vehicle snapshots and omit fleet internals", () => {
  for (const serialize of [serializeCustomerBooking, serializeStaffBooking]) {
    const serialized = serialize(makeSerializerBooking());

    assert.deepEqual(serialized.carSnapshot, {
      name: "Guest Car",
      category: "Luxury",
      type: "Sedan",
      image: "guest-car.png",
    });
    assert.equal(Object.hasOwn(serialized, "fleetKey"), false);
    assert.equal(Object.hasOwn(serialized.carSnapshot, "fleetKey"), false);
    assert.equal(Object.hasOwn(serialized.carSnapshot, "pricePerMile"), false);
    assert.equal(Object.hasOwn(serialized.carSnapshot, "rateMultiplier"), false);
    assert.equal(Object.hasOwn(serialized.carSnapshot, "totalUnits"), false);
  }
});

test("staff serializer retains safe guest contact and omits private fields", () => {
  const serialized = serializeStaffBooking(makeSerializerBooking());

  assert.equal(serialized._id, BOOKING_ID);
  assert.deepEqual(serialized.guestDetails, {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
  });
  assertPrivateFieldsOmitted(serialized);
  assert.equal(Object.hasOwn(serialized.guestDetails, "privateNote"), false);
});

test("staff serializer allowlists populated user, car, and driver fields", () => {
  const serialized = serializeStaffBooking({
    ...makeSerializerBooking(),
    user: {
      _id: CUSTOMER_ID,
      name: "Registered Customer",
      email: "customer@example.test",
      phone: "+1 202 555 0199",
      password: "password-hash",
      resetToken: "reset-secret",
      totpSecret: "totp-secret",
    },
    car: {
      _id: "car-id",
      name: "Test Car",
      type: "Luxury",
      image: "car.png",
      privateCost: 999,
    },
    driver: {
      _id: "driver-id",
      name: "Test Driver",
      email: "driver@example.test",
      phone: "+1 202 555 0177",
      password: "driver-password-hash",
      licenseNumber: "private-license",
    },
  });

  assert.deepEqual(serialized.user, {
    _id: CUSTOMER_ID,
    name: "Registered Customer",
    email: "customer@example.test",
    phone: "+1 202 555 0199",
  });
  assert.deepEqual(serialized.car, {
    _id: "car-id",
    name: "Test Car",
    type: "Luxury",
    image: "car.png",
  });
  assert.deepEqual(serialized.driver, {
    _id: "driver-id",
    name: "Test Driver",
    email: "driver@example.test",
    phone: "+1 202 555 0177",
  });
  assert.equal(serialized.guestDetails, undefined);
  assertPrivateFieldsOmitted(serialized);
});

test("booking contact resolves registered and guest identities", () => {
  assert.deepEqual(getBookingContact({
    user: {
      _id: CUSTOMER_ID,
      name: "Registered Customer",
      email: "customer@example.test",
      phone: "+1 202 555 0199",
    },
    guestDetails: null,
  }), {
    name: "Registered Customer",
    email: "customer@example.test",
    phone: "+1 202 555 0199",
    isGuest: false,
  });

  assert.deepEqual(getBookingContact({
    user: null,
    guestDetails: {
      fullName: "Guest Traveler",
      email: "guest@example.test",
      phone: "+1 202 555 0123",
    },
  }), {
    name: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
    isGuest: true,
  });
});

test("email HTML escaping neutralizes guest and trip content", () => {
  assert.equal(
    escapeHtml(`<script>alert("guest")</script> & 'trip'`),
    "&lt;script&gt;alert(&quot;guest&quot;)&lt;/script&gt; &amp; &#039;trip&#039;",
  );
  assert.equal(escapeHtml(null), "");
});

const validGuestPayload = () => ({
  car: "507f1f77bcf86cd799439011",
  pickupLocation: "Pickup",
  dropoffLocation: "Dropoff",
  pickupDate: "2027-01-01T10:00:00.000Z",
  dropoffDate: "2027-01-01T11:00:00.000Z",
  guestDetails: {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
  },
});

const getBookingValidationErrors = async (body, user = null) => {
  const req = { body, user };
  for (const rule of bookingValidationRules) {
    await rule.run(req);
  }
  return validationResult(req).array();
};

test("guest validator accepts valid unauthenticated guest details", async () => {
  assert.deepEqual(await getBookingValidationErrors(validGuestPayload()), []);
});

test("guest validator requires valid guest name, email, and phone", async () => {
  const invalidPayloads = [
    [{ guestDetails: {} }, ["guestDetails.fullName", "guestDetails.email", "guestDetails.phone"]],
    [{
      guestDetails: {
        fullName: "A",
        email: "invalid",
        phone: "123456",
      },
    }, ["guestDetails.fullName", "guestDetails.email", "guestDetails.phone"]],
  ];

  for (const [guestPayload, expectedPaths] of invalidPayloads) {
    const errors = await getBookingValidationErrors({
      ...validGuestPayload(),
      ...guestPayload,
    });
    assert.deepEqual(
      [...new Set(errors.map(({ path }) => path))].sort(),
      [...expectedPaths].sort(),
    );
  }
});

test("guest validator rejects rewardId for unauthenticated creation", async () => {
  const errors = await getBookingValidationErrors({
    ...validGuestPayload(),
    rewardId: "507f1f77bcf86cd799439013",
  });

  assert.ok(errors.some(({ path, msg }) =>
    path === "rewardId" && /cannot use rewards/.test(msg)
  ));
});

test("guest validator accepts a SHA-256 capability hash without accepting a plaintext token", async () => {
  const validHash = "a".repeat(64);
  assert.deepEqual(await getBookingValidationErrors({
    ...validGuestPayload(),
    guestAccessTokenHash: validHash,
  }), []);

  const errors = await getBookingValidationErrors({
    ...validGuestPayload(),
    guestAccessTokenHash: GUEST_TOKEN,
  });
  assert.ok(errors.some(({ path }) => path === "guestAccessTokenHash"));
});

test("guest details are conditional and registered customers may supply rewardId", async () => {
  const { guestDetails, ...registeredPayload } = validGuestPayload();
  const errors = await getBookingValidationErrors({
    ...registeredPayload,
    rewardId: "507f1f77bcf86cd799439013",
  }, { _id: CUSTOMER_ID, role: "customer" });

  assert.deepEqual(errors, []);
  assert.ok(guestDetails.fullName);
});

const countExactValues = (value, expected) => {
  if (value === expected) return 1;
  if (!value || typeof value !== "object") return 0;
  return Object.values(value).reduce(
    (count, child) => count + countExactValues(child, expected),
    0,
  );
};

test("guest creation returns one plaintext capability and persists only its hash and contact snapshot", async () => {
  const now = Date.UTC(2026, 9, 1, 12);
  const originalNow = Date.now;
  const originalAxiosGet = axios.get;
  const originalStartSession = mongoose.startSession;
  const originalCarFindById = Car.findById;
  const originalBookingFindOne = Booking.findOne;
  const originalCountDocuments = Booking.countDocuments;
  const originalCreate = Booking.create;
  const originalFleetLock = FleetAvailabilityLock.findOneAndUpdate;
  const calls = {
    carIds: [],
    duplicateFilters: [],
    mapRequests: [],
    overlapFilters: [],
    createCalls: [],
  };
  let transactionCalls = 0;
  let sessionEnded = false;
  const session = {
    async withTransaction(operation) {
      transactionCalls += 1;
      return operation();
    },
    endSession() {
      sessionEnded = true;
    },
  };
  const carData = {
    _id: validGuestPayload().car,
    name: "Guest Car",
    type: "Luxury",
    image: "guest-car.png",
    perMileRate: 3,
    rateMultiplier: 1.5,
    totalUnits: 1,
    fleetKey: "test-fleet",
  };

  Date.now = () => now;
  axios.get = async (url, config) => {
    calls.mapRequests.push({ url, config });
    return {
      data: {
        rows: [{
          elements: [{
            status: "OK",
            distance: { text: "10 mi" },
            duration: { value: 1200, text: "20 mins" },
            duration_in_traffic: { value: 1200, text: "20 mins" },
          }],
        }],
      },
    };
  };
  mongoose.startSession = async () => session;
  FleetAvailabilityLock.findOneAndUpdate = async () => ({ fleetKey: carData.fleetKey });
  Car.findById = (id) => {
    calls.carIds.push(id);
    const query = Promise.resolve(carData);
    query.session = () => Promise.resolve(carData);
    return query;
  };
  Booking.findOne = async (filter) => {
    calls.duplicateFilters.push(filter);
    return null;
  };
  Booking.countDocuments = (filter) => ({
    async session(receivedSession) {
      calls.overlapFilters.push({ filter, session: receivedSession });
      return 0;
    },
  });
  Booking.create = async (documents, options) => {
    calls.createCalls.push({ documents, options });
    return [{ ...documents[0], _id: BOOKING_ID }];
  };

  try {
    const payload = {
      ...validGuestPayload(),
      tripType: "roundTrip",
      returnTrip: {
        pickupLocation: "Return Pickup",
        dropoffLocation: "Return Dropoff",
        pickupDate: "2027-01-10T10:00:00.000Z",
        dropoffDate: "2027-01-10T11:00:00.000Z",
      },
      guestDetails: {
        fullName: "  Guest Traveler  ",
        email: "  GUEST@Example.Test  ",
        phone: "  +1 202 555 0123  ",
      },
    };
    const response = makeResponse();
    await createBooking({ body: payload }, response);

    assert.equal(response.statusCode, 201);
    const guestAccessToken = response.body.guestAccessToken;
    assert.equal(isGuestAccessTokenFormat(guestAccessToken), true);
    assert.equal(countExactValues(response.body, guestAccessToken), 1);
    assert.equal(countExactValues(response.body.booking, guestAccessToken), 0);
    assert.equal(calls.createCalls.length, 1);
    assert.equal(calls.createCalls[0].documents.length, 1);
    assert.equal(calls.createCalls[0].options.session, session);

    const persisted = calls.createCalls[0].documents[0];
    const expectedContact = {
      fullName: "Guest Traveler",
      email: "guest@example.test",
      phone: "+1 202 555 0123",
    };
    assert.equal(persisted.user, null);
    assert.equal(persisted.reward, null);
    assert.deepEqual(persisted.guestDetails, expectedContact);
    assert.equal(persisted.guestTokenHash, hashGuestAccessToken(guestAccessToken));
    assert.deepEqual(
      persisted.guestAccessExpiresAt,
      new Date("2027-01-11T11:00:00.000Z"),
    );
    assert.equal(persisted.guestAccessRevokedAt, null);
    assert.equal(Object.hasOwn(persisted, "guestAccessToken"), false);
    assert.equal(Object.hasOwn(persisted, "guestToken"), false);
    assert.equal(countExactValues(persisted, guestAccessToken), 0);

    assert.deepEqual(response.body.booking.guestDetails, expectedContact);
    assert.equal(response.body.booking.user, null);
    assert.equal(response.body.booking.reward, null);
    assert.equal(Object.hasOwn(response.body.booking, "guestTokenHash"), false);
    assert.equal(Object.hasOwn(response.body.booking, "guestAccessExpiresAt"), false);
    assert.equal(Object.hasOwn(response.body.booking, "guestAccessRevokedAt"), false);
    assert.deepEqual(calls.carIds, [payload.car, payload.car]);
    assert.equal(calls.duplicateFilters.length, 1);
    assert.equal(calls.duplicateFilters[0].user, null);
    assert.equal(calls.duplicateFilters[0]["guestDetails.email"], expectedContact.email);
    assert.equal(calls.mapRequests.length, 2);
    assert.equal(calls.overlapFilters.length, 1);
    assert.equal(calls.overlapFilters[0].session, session);
    assert.equal(transactionCalls, 1);
    assert.equal(sessionEnded, true);
  } finally {
    Date.now = originalNow;
    axios.get = originalAxiosGet;
    mongoose.startSession = originalStartSession;
    Car.findById = originalCarFindById;
    Booking.findOne = originalBookingFindOne;
    Booking.countDocuments = originalCountDocuments;
    Booking.create = originalCreate;
    FleetAvailabilityLock.findOneAndUpdate = originalFleetLock;
  }
});

test("guest creation retries resume only the booking matching the submitted capability hash", async () => {
  const originalStartSession = mongoose.startSession;
  const originalBookingFindOne = Booking.findOne;
  const originalCarFindById = Car.findById;
  const requestedHash = "c".repeat(64);
  const existingBooking = makeControllerBooking({
    guestTokenHash: requestedHash,
  });
  let sessionEnded = false;

  mongoose.startSession = async () => ({
    endSession() {
      sessionEnded = true;
    },
  });
  Car.findById = async () => {
    throw new Error("A resumed booking must not recalculate or create a new booking");
  };

  try {
    for (const storedHash of [requestedHash, "d".repeat(64)]) {
      existingBooking.guestTokenHash = storedHash;
      Booking.findOne = (filter) => {
        assert.equal(filter.user, null);
        assert.equal(filter["guestDetails.email"], "guest@example.test");
        return {
          select(selection) {
            assert.equal(selection, "+guestTokenHash");
            return Promise.resolve(existingBooking);
          },
        };
      };

      const response = makeResponse();
      await createBooking({
        body: {
          ...validGuestPayload(),
          guestAccessTokenHash: requestedHash,
        },
      }, response);

      assert.equal(response.statusCode, 409);
      assert.equal(Object.hasOwn(response.body, "guestAccessToken"), false);
      if (storedHash === requestedHash) {
        assert.equal(response.body.resumePayment, true);
        assert.equal(response.body.booking._id, BOOKING_ID);
      } else {
        assert.equal(Object.hasOwn(response.body, "resumePayment"), false);
        assert.match(response.body.error, /already awaiting payment/);
      }
    }
    assert.equal(sessionEnded, true);
  } finally {
    mongoose.startSession = originalStartSession;
    Booking.findOne = originalBookingFindOne;
    Car.findById = originalCarFindById;
  }
});

const OTHER_BOOKING_ID = "507f1f77bcf86cd799439016";
const OTHER_CUSTOMER_ID = "507f1f77bcf86cd799439017";

const makeControllerBooking = (overrides = {}) => ({
  _id: BOOKING_ID,
  user: null,
  guestDetails: {
    fullName: "Guest Traveler",
    email: "guest@example.test",
    phone: "+1 202 555 0123",
  },
  car: "507f1f77bcf86cd799439015",
  totalPrice: 45,
  totalDistance: 10,
  pricing: {
    outboundFare: 45,
    returnFare: 0,
    outboundDistance: 10,
    returnDistance: 0,
  },
  pricingLocked: true,
  paymentStatus: "awaiting_payment",
  isPaid: false,
  status: "pending",
  reward: null,
  stripeSessionId: null,
  paypalCaptureAttemptId: null,
  paypalCaptureCompletedAt: null,
  guestAccessRevokedAt: null,
  ...overrides,
});

const makeBookingAccessCases = () => {
  const registeredBooking = () => makeControllerBooking({
    user: CUSTOMER_ID,
    guestDetails: null,
  });
  return [
    {
      name: "exact guest capability",
      booking: makeControllerBooking(),
      auth: { guestBooking: { _id: BOOKING_ID } },
      statusCode: 200,
    },
    {
      name: "guest capability for another booking",
      booking: makeControllerBooking(),
      auth: { guestBooking: { _id: OTHER_BOOKING_ID } },
      statusCode: 403,
    },
    {
      name: "guest capability for a registered booking",
      booking: registeredBooking(),
      auth: { guestBooking: { _id: BOOKING_ID } },
      statusCode: 403,
    },
    {
      name: "registered owner",
      booking: registeredBooking(),
      auth: { user: { _id: CUSTOMER_ID } },
      statusCode: 200,
    },
    {
      name: "registered non-owner",
      booking: registeredBooking(),
      auth: { user: { _id: OTHER_CUSTOMER_ID } },
      statusCode: 403,
    },
  ];
};

async function withBookingControllerMocks(booking, callback, options = {}) {
  const originalFindById = Booking.findById;
  const originalFindOneAndUpdate = Booking.findOneAndUpdate;
  const calls = { lookupIds: [], updates: [] };

  Booking.findById = (id) => {
    calls.lookupIds.push(id);
    const result = options.currentBooking || booking;
    return {
      populate() {
        return this;
      },
      then(resolve, reject) {
        return Promise.resolve(result).then(resolve, reject);
      },
    };
  };
  Booking.findOneAndUpdate = async (filter, update, updateOptions) => {
    const call = { filter, update, options: updateOptions };
    calls.updates.push(call);
    if (options.atomicUpdate) {
      return options.atomicUpdate(call);
    }
    return { ...booking, ...update.$set };
  };

  try {
    return await callback(calls);
  } finally {
    Booking.findById = originalFindById;
    Booking.findOneAndUpdate = originalFindOneAndUpdate;
  }
}

test("getBooking enforces exact guest isolation and registered ownership", async () => {
  for (const testCase of makeBookingAccessCases()) {
    await withBookingControllerMocks(testCase.booking, async (calls) => {
      const response = makeResponse();
      await getBooking({
        params: { id: testCase.booking._id },
        ...testCase.auth,
      }, response);

      assert.equal(response.statusCode, testCase.statusCode, testCase.name);
      assert.deepEqual(calls.lookupIds, [testCase.booking._id]);
      assert.equal(calls.updates.length, 0);
      if (testCase.statusCode === 200) {
        assert.equal(response.body.booking._id, testCase.booking._id);
      }
    });
  }
});

test("finalizeBookingQuote enforces access before its atomic payment update", async () => {
  for (const testCase of makeBookingAccessCases()) {
    await withBookingControllerMocks(testCase.booking, async (calls) => {
      const response = makeResponse();
      await finalizeBookingQuote({
        body: { bookingId: testCase.booking._id },
        ...testCase.auth,
      }, response);

      assert.equal(response.statusCode, testCase.statusCode, testCase.name);
      assert.equal(calls.updates.length, testCase.statusCode === 200 ? 1 : 0);
      if (testCase.statusCode === 200) {
        assert.equal(response.body.message, "Quote finalized");
        assert.equal(calls.updates[0].filter._id, testCase.booking._id);
        assert.equal(calls.updates[0].filter.paymentStatus.$ne, "paid");
        assert.equal(calls.updates[0].filter.isPaid.$ne, true);
        assert.deepEqual(calls.updates[0].update.$set, {
          pricingLocked: true,
          paymentStatus: "awaiting_payment",
        });
      }
    });
  }
});

test("cancelBooking enforces access and revokes guest access only in a successful unpaid update", async () => {
  for (const testCase of makeBookingAccessCases()) {
    await withBookingControllerMocks(testCase.booking, async (calls) => {
      const response = makeResponse();
      await cancelBooking({
        params: { id: testCase.booking._id },
        ...testCase.auth,
      }, response);

      assert.equal(response.statusCode, testCase.statusCode, testCase.name);
      assert.equal(calls.updates.length, testCase.statusCode === 200 ? 1 : 0);
      if (testCase.statusCode === 200) {
        assert.equal(response.body.message, "Booking cancelled");
        assert.equal(calls.updates[0].filter._id, testCase.booking._id);
        assert.equal(calls.updates[0].filter.paymentStatus.$ne, "paid");
        assert.equal(calls.updates[0].filter.isPaid.$ne, true);
        assert.equal(calls.updates[0].filter.status, "pending");
        assert.equal(calls.updates[0].filter.paypalCaptureAttemptId, null);
        if (testCase.auth.guestBooking) {
          assert.ok(calls.updates[0].update.$set.guestAccessRevokedAt instanceof Date);
        } else {
          assert.equal(
            Object.hasOwn(calls.updates[0].update.$set, "guestAccessRevokedAt"),
            false,
          );
        }
      }
    });
  }

  const booking = makeControllerBooking();
  await withBookingControllerMocks(booking, async (calls) => {
    const response = makeResponse();
    await cancelBooking({
      params: { id: booking._id },
      guestBooking: { _id: booking._id },
    }, response);

    assert.equal(response.statusCode, 409);
    assert.equal(calls.updates.length, 1);
    assert.ok(calls.updates[0].update.$set.guestAccessRevokedAt instanceof Date);
    assert.equal(booking.guestAccessRevokedAt, null);
    assert.equal(booking.status, "pending");
    assert.equal(response.body.booking, undefined);
  }, { atomicUpdate: async () => null });
});

test("guest cancellation refuses paid bookings without revoking access", async () => {
  const paidCases = [
    { paymentStatus: "paid", isPaid: false },
    { paymentStatus: "awaiting_payment", isPaid: true },
  ];

  for (const paidState of paidCases) {
    const booking = makeControllerBooking(paidState);
    await withBookingControllerMocks(booking, async (calls) => {
      const response = makeResponse();
      await cancelBooking({
        params: { id: booking._id },
        guestBooking: { _id: booking._id },
      }, response);

      assert.equal(response.statusCode, 409);
      assert.match(response.body.error, /Paid bookings cannot be cancelled/);
      assert.equal(calls.updates.length, 0);
      assert.equal(booking.guestAccessRevokedAt, null);
      assert.equal(booking.status, "pending");
    });
  }
});

test("customer and admin cancellation refuse captured-but-unfinalized PayPal bookings", async () => {
  const originalStartSession = mongoose.startSession;
  mongoose.startSession = async () => ({ endSession() {} });

  try {
    for (const controller of ["customer", "admin"]) {
      const booking = makeControllerBooking({
        paypalOrderId: "paypal-captured-unfinalized",
        paypalCaptureCompletedAt: new Date(),
      });
      await withBookingControllerMocks(booking, async (calls) => {
        const response = makeResponse();
        if (controller === "customer") {
          await cancelBooking({
            params: { id: booking._id },
            guestBooking: { _id: booking._id },
          }, response);
        } else {
          await updateBookingStatus({
            params: { id: booking._id },
            body: { status: "cancelled" },
            user: { _id: OTHER_CUSTOMER_ID, role: "admin" },
          }, response);
        }

        assert.equal(response.statusCode, 409, controller);
        assert.match(response.body.error, /being processed/);
        assert.equal(calls.updates.length, 0);
        assert.equal(booking.status, "pending");
        assert.equal(booking.guestAccessRevokedAt, null);
      });
    }
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("admin cancellation uses the same paid guard and guest revocation as customer cancellation", async () => {
  const originalStartSession = mongoose.startSession;
  mongoose.startSession = async () => ({ endSession() {} });

  try {
    const paidBooking = makeControllerBooking({ paymentStatus: "paid", isPaid: true });
    await withBookingControllerMocks(paidBooking, async (calls) => {
      const response = makeResponse();
      await updateBookingStatus({
        params: { id: paidBooking._id },
        body: { status: "cancelled" },
        user: { _id: OTHER_CUSTOMER_ID, role: "admin" },
      }, response);

      assert.equal(response.statusCode, 409);
      assert.match(response.body.error, /Paid bookings cannot be cancelled/);
      assert.equal(calls.updates.length, 0);
    });

    const guestBooking = makeControllerBooking();
    await withBookingControllerMocks(guestBooking, async (calls) => {
      const response = makeResponse();
      await updateBookingStatus({
        params: { id: guestBooking._id },
        body: { status: "cancelled" },
        user: { _id: OTHER_CUSTOMER_ID, role: "admin" },
      }, response);

      assert.equal(response.statusCode, 200);
      assert.equal(calls.updates.length, 1);
      assert.equal(calls.updates[0].filter.paypalCaptureCompletedAt, null);
      assert.ok(calls.updates[0].update.$set.guestAccessRevokedAt instanceof Date);
      assert.equal(response.body.status, "cancelled");
    });
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("reward and milestone schemas accept only supported statuses and types", () => {
  const reward = new Reward({
    user: CUSTOMER_ID,
    type: "freeRide",
    source: "milestone",
    title: "Milestone ride",
    description: "A completed milestone reward",
    expiresAt: new Date(Date.now() + DAY_MS),
  });
  assert.equal(reward.validateSync(), undefined);

  reward.source = "MILESTONE";
  assert.match(reward.validateSync().errors.source.message, /milestone/i);
  reward.source = "milestone";
  reward.type = "voucher";
  assert.match(reward.validateSync().errors.type.message, /not a valid enum/i);
  reward.type = "discount";
  reward.status = "CANCELLED";
  assert.match(reward.validateSync().errors.status.message, /not a valid enum/i);
  reward.status = "EXPIRED";
  reward.usedAt = new Date();
  assert.equal(reward.validateSync(), undefined);
  assert.ok(reward.usedAt instanceof Date);

  const milestone = new Milestone({
    name: "Ten rides",
    triggerType: "RIDES",
    threshold: 10,
    rewardTemplate: {
      title: "Free ride",
      description: "Ten completed rides",
      type: "freeRide",
    },
  });
  assert.equal(milestone.validateSync(), undefined);
  milestone.rewardTemplate.type = "voucher";
  assert.match(
    milestone.validateSync().errors["rewardTemplate.type"].message,
    /not a valid enum/i
  );
});

test("milestone reward creation supplies required fields and normalizes legacy templates", async (t) => {
  let created;
  t.mock.method(Reward, "create", async (document) => {
    created = document;
    return document;
  });
  const milestone = {
    _id: "milestone-1",
    rewardTemplate: {
      title: "Legacy voucher",
      description: "",
      type: "voucher",
      value: 10,
    },
  };

  await createRewardForUser({ userId: CUSTOMER_ID, milestone });

  assert.equal(created.user, CUSTOMER_ID);
  assert.equal(created.source, "milestone");
  assert.equal(created.reference, "milestone:milestone-1");
  assert.equal(created.type, "discount");
  assert.equal(created.description, "Legacy voucher");
  assert.equal(created.status, "AVAILABLE");
  assert.ok(created.expiresAt > new Date());
});

test("admin reward updates reject invalid statuses and clear expired locks", async (t) => {
  const invalidResponse = makeResponse();
  await adminUpdateRewardStatus(
    { params: { id: BOOKING_ID }, body: { status: "CANCELLED" } },
    invalidResponse,
  );
  assert.equal(invalidResponse.statusCode, 400);
  assert.match(invalidResponse.body.message, /Invalid reward status/);

  const reward = {
    status: "LOCKED",
    lockedAt: new Date(),
    booking: BOOKING_ID,
    isSlotFull: true,
    save: async function save() {
      return this;
    },
  };
  t.mock.method(Reward, "findById", async () => reward);
  const response = makeResponse();

  await adminUpdateRewardStatus(
    { params: { id: BOOKING_ID }, body: { status: "EXPIRED" } },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(reward.status, "EXPIRED");
  assert.equal(reward.lockedAt, null);
  assert.equal(reward.booking, null);
  assert.equal(reward.isSlotFull, false);
});

test("milestone accrual uses completed booking totals and skips birthday milestones", async (t) => {
  const milestones = [
    {
      _id: "milestone-rides",
      name: "Two rides",
      triggerType: "RIDES",
      threshold: 2,
      rewardTemplate: { title: "Ride reward", type: "freeRide" },
    },
    {
      _id: "milestone-spend",
      name: "Fifty dollars",
      triggerType: "SPEND",
      threshold: 50,
      rewardTemplate: { title: "Spend reward", type: "discount", value: 10 },
    },
    {
      _id: "milestone-birthday",
      name: "Birthday",
      triggerType: "BIRTHDAY",
      threshold: 0,
      rewardTemplate: { title: "Birthday milestone", type: "freeRide" },
    },
  ];
  const created = [];

  t.mock.method(Booking, "exists", () => ({
    session: async () => null,
  }));
  t.mock.method(Booking, "countDocuments", (filter) => {
    assert.equal(filter.user, CUSTOMER_ID);
    assert.equal(filter.status, "completed");
    assert.equal(filter.isPaid, true);
    return { session: async () => 2 };
  });
  t.mock.method(Booking, "aggregate", (pipeline) => {
    assert.deepEqual(pipeline[0].$match, {
      user: CUSTOMER_ID,
      status: "completed",
      isPaid: true,
    });
    return { session: async () => [{ total: 75 }] };
  });
  t.mock.method(Milestone, "find", () => ({
    session: async () => milestones,
  }));
  t.mock.method(Reward, "updateMany", async () => ({ acknowledged: true }));
  t.mock.method(Reward, "findOne", () => ({
    session: async () => null,
  }));
  t.mock.method(Reward, "create", async (document) => {
    created.push(document);
    return document;
  });

  await evaluateMilestonesForUser({ _id: CUSTOMER_ID });

  assert.deepEqual(
    created.map((reward) => reward.reference),
    ["milestone:milestone-rides", "milestone:milestone-spend"]
  );
  assert.ok(created.every((reward) => reward.status === "AVAILABLE"));
});
