import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import FleetAvailabilityLock from "../models/FleetAvailabilityLock.js";
import {
  buildTripIntervals,
  countFleetOverlaps,
  lockFleetAvailability,
} from "../services/bookingAvailability.js";

process.env.RESEND_API_KEY = "re_test_phase1";

const { createBooking, estimateBooking } = await import(
  "../controllers/bookingController.js"
);

function mockMapDistance() {
  const previousGet = axios.get;
  axios.get = async () => ({
    data: {
      rows: [
        {
          elements: [
            {
              status: "OK",
              distance: { text: "10 mi" },
              duration: { value: 1200, text: "20 mins" },
              duration_in_traffic: { value: 1200, text: "20 mins" },
            },
          ],
        },
      ],
    },
  });
  return () => {
    axios.get = previousGet;
  };
}

function mockCarLookup(overrides = {}) {
  const previousFindById = Car.findById;
  Car.findById = () => {
    const car = {
      _id: "507f1f77bcf86cd799439011",
      name: "Test Vehicle",
      type: "Luxury",
      perMileRate: 3,
      rateMultiplier: 1.5,
      totalUnits: 1,
      fleetKey: "test-fleet",
      ...overrides,
    };
    const query = Promise.resolve(car);
    query.session = () => Promise.resolve(car);
    return query;
  };
  return () => {
    Car.findById = previousFindById;
  };
}

function makeResponse() {
  return {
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
  };
}

test("booking creation persists a server quote, not submitted fare or distance", async () => {
  const restoreMap = mockMapDistance();
  const restoreCar = mockCarLookup({ status: "available" });
  const previousStartSession = mongoose.startSession;
  const previousFindOne = Booking.findOne;
  const previousCountDocuments = Booking.countDocuments;
  const previousCreate = Booking.create;
  const previousFleetLock = FleetAvailabilityLock.findOneAndUpdate;
  const bookingData = [];
  const fleetLocks = [];
  const session = {
    withTransaction: async (callback) => callback(),
    endSession() {},
  };

  mongoose.startSession = async () => session;
  FleetAvailabilityLock.findOneAndUpdate = async (filter, update, options) => {
    fleetLocks.push({ filter, update, options });
    return { fleetKey: filter.fleetKey };
  };
  Booking.findOne = async () => null;
  Booking.countDocuments = () => ({
    session: async () => 0,
  });
  Booking.create = async ([booking]) => {
    bookingData.push(booking);
    return [booking];
  };

  try {
    const response = makeResponse();
    await createBooking(
      {
        user: { _id: "507f1f77bcf86cd799439012" },
        body: {
          car: "507f1f77bcf86cd799439011",
          pickupLocation: "Pickup",
          dropoffLocation: "Dropoff",
          pickupDate: "2027-01-01T10:00:00.000Z",
          dropoffDate: "2027-01-01T11:00:00.000Z",
          tripType: "oneWay",
          pricing: {
            outboundFare: 0.01,
            returnFare: 0,
            outboundDistance: 0.01,
          },
          distance: 0.01,
        },
      },
      response
    );

    assert.equal(response.statusCode, 201);
    assert.equal(bookingData.length, 1);
    assert.equal(bookingData[0].pricing.outboundFare, 45);
    assert.equal(bookingData[0].pricing.outboundDistance, 10);
    assert.equal(bookingData[0].totalPrice, 45);
    assert.equal(bookingData[0].paymentStatus, "awaiting_payment");
    assert.equal(bookingData[0].isPaid, false);
    assert.ok(bookingData[0].holdExpiresAt.getTime() - Date.now() >= 15 * 60 * 1000 - 100);
    assert.ok(bookingData[0].holdExpiresAt.getTime() - Date.now() <= 15 * 60 * 1000);
    assert.equal(fleetLocks.length, 1);
    assert.equal(fleetLocks[0].filter.fleetKey, "test-fleet");
    assert.equal(fleetLocks[0].update.$inc.lockVersion, 1);
    assert.equal(fleetLocks[0].options.session, session);
  } finally {
    restoreMap();
    restoreCar();
    mongoose.startSession = previousStartSession;
    Booking.findOne = previousFindOne;
    Booking.countDocuments = previousCountDocuments;
    Booking.create = previousCreate;
    FleetAvailabilityLock.findOneAndUpdate = previousFleetLock;
  }
});

test("booking rechecks vehicle availability after acquiring the fleet lock", async (t) => {
  const restoreMap = mockMapDistance();
  const previousFindOne = Booking.findOne;
  let carLookups = 0;
  const availableCar = {
    _id: "507f1f77bcf86cd799439011",
    name: "Test Vehicle",
    type: "Luxury",
    perMileRate: 3,
    rateMultiplier: 1.5,
    totalUnits: 1,
    fleetKey: "test-fleet",
    status: "available",
  };
  const unavailableCar = { ...availableCar, status: "unavailable" };
  const session = { withTransaction: async (operation) => operation(), endSession() {} };
  t.mock.method(mongoose, "startSession", async () => session);
  t.mock.method(Car, "findById", () => {
    const car = carLookups++ === 0 ? availableCar : unavailableCar;
    const query = Promise.resolve(car);
    query.session = () => Promise.resolve(car);
    return query;
  });
  t.mock.method(FleetAvailabilityLock, "findOneAndUpdate", async () => ({}));
  Booking.findOne = async () => null;
  t.mock.method(Booking, "create", async () => {
    assert.fail("A vehicle unavailable under the lock must not be booked");
  });

  try {
    const response = makeResponse();
    await createBooking(
      {
        user: { _id: "507f1f77bcf86cd799439012" },
        body: {
          car: "507f1f77bcf86cd799439011",
          pickupLocation: "Pickup",
          dropoffLocation: "Dropoff",
          pickupDate: "2027-01-01T10:00:00.000Z",
          dropoffDate: "2027-01-01T11:00:00.000Z",
        },
      },
      response,
    );

    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /currently unavailable/i);
    assert.equal(carLookups, 2);
  } finally {
    restoreMap();
    Booking.findOne = previousFindOne;
  }
});

test("booking creation rejects an unavailable vehicle before creating a booking", async (t) => {
  const restoreCar = mockCarLookup({ status: "unavailable" });
  const previousStartSession = mongoose.startSession;
  const previousFindOne = Booking.findOne;
  let sessionEnded = false;
  const session = {
    endSession() {
      sessionEnded = true;
    },
  };
  mongoose.startSession = async () => session;
  Booking.findOne = async () => null;
  t.mock.method(Booking, "create", async () => {
    assert.fail("Unavailable vehicles must not create bookings");
  });

  try {
    const response = makeResponse();
    await createBooking(
      {
        user: { _id: "507f1f77bcf86cd799439012" },
        body: {
          car: "507f1f77bcf86cd799439011",
          pickupLocation: "Pickup",
          dropoffLocation: "Dropoff",
          pickupDate: "2027-01-01T10:00:00.000Z",
          dropoffDate: "2027-01-01T11:00:00.000Z",
        },
      },
      response,
    );

    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /currently unavailable/i);
    assert.equal(sessionEnded, true);
  } finally {
    restoreCar();
    mongoose.startSession = previousStartSession;
    Booking.findOne = previousFindOne;
  }
});

test("existing pending bookings remain resumable when their vehicle is unavailable", async (t) => {
  const previousStartSession = mongoose.startSession;
  const previousFindOne = Booking.findOne;
  const existingBooking = {
    _id: "existing-booking",
    user: "507f1f77bcf86cd799439012",
    car: "507f1f77bcf86cd799439011",
    pickupLocation: "Pickup",
    dropoffLocation: "Dropoff",
    pickupDate: new Date("2027-01-01T10:00:00.000Z"),
    totalPrice: 45,
    status: "pending",
    paymentStatus: "awaiting_payment",
  };
  const session = { endSession() {} };
  mongoose.startSession = async () => session;
  Booking.findOne = async () => existingBooking;
  t.mock.method(Car, "findById", async () => {
    assert.fail("Existing bookings should resume before vehicle availability is checked");
  });
  t.mock.method(Booking, "create", async () => {
    assert.fail("Resuming an existing booking must not create another booking");
  });

  try {
    const response = makeResponse();
    await createBooking(
      {
        user: { _id: "507f1f77bcf86cd799439012" },
        body: {
          car: "507f1f77bcf86cd799439011",
          pickupLocation: "Pickup",
          dropoffLocation: "Dropoff",
          pickupDate: "2027-01-01T10:00:00.000Z",
          dropoffDate: "2027-01-01T11:00:00.000Z",
          tripType: "oneWay",
        },
      },
      response,
    );

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.resumePayment, true);
    assert.equal(response.body.booking._id, existingBooking._id);
    assert.equal(response.body.booking.totalPrice, existingBooking.totalPrice);
    assert.equal(response.body.booking.paymentStatus, existingBooking.paymentStatus);
  } finally {
    mongoose.startSession = previousStartSession;
    Booking.findOne = previousFindOne;
  }
});

test("estimate endpoint ignores a client-supplied distance", async () => {
  const restoreMap = mockMapDistance();
  const restoreCar = mockCarLookup();

  try {
    const response = makeResponse();
    await estimateBooking(
      {
        body: {
          pickup: "Pickup",
          dropoff: "Dropoff",
          carId: "507f1f77bcf86cd799439011",
          distance: 0.01,
          tripType: "oneWay",
        },
      },
      response
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.outbound.distanceMiles, 10);
    assert.equal(response.body.totalPrice, 45);
  } finally {
    restoreMap();
    restoreCar();
  }
});

function getDocumentValue(document, path) {
  return path.split(".").reduce((value, key) => value?.[key], document);
}

function matchesAvailabilityFilter(document, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$and") {
      return condition.every((clause) => matchesAvailabilityFilter(document, clause));
    }
    if (key === "$or") {
      return condition.some((clause) => matchesAvailabilityFilter(document, clause));
    }

    const value = getDocumentValue(document, key);
    if (condition === null) return value == null;
    if (condition instanceof Date || typeof condition !== "object") {
      if (value instanceof Date && condition instanceof Date) {
        return value.getTime() === condition.getTime();
      }
      return value === condition;
    }
    if ("$exists" in condition) return (value !== undefined) === condition.$exists;
    if ("$ne" in condition && value === condition.$ne) return false;
    if ("$nin" in condition && condition.$nin.includes(value)) return false;
    if ("$in" in condition && !condition.$in.includes(value)) return false;
    if ("$gt" in condition && !(value > condition.$gt)) return false;
    if ("$gte" in condition && !(value >= condition.$gte)) return false;
    if ("$lt" in condition && !(value < condition.$lt)) return false;
    if ("$lte" in condition && !(value <= condition.$lte)) return false;
    return true;
  });
}

test("trip intervals include both legs and reject overlapping return journeys", () => {
  const intervals = buildTripIntervals({
    pickupDate: "2027-01-01T10:00:00.000Z",
    dropoffDate: "2027-01-01T11:00:00.000Z",
    tripType: "roundTrip",
    returnTrip: {
      pickupDate: "2027-01-01T15:00:00.000Z",
      dropoffDate: "2027-01-01T16:00:00.000Z",
    },
  });

  assert.equal(intervals.length, 2);
  assert.equal(intervals[1].start.toISOString(), "2027-01-01T15:00:00.000Z");
  assert.throws(
    () => buildTripIntervals({
      pickupDate: "2027-01-01T10:00:00.000Z",
      dropoffDate: "2027-01-01T11:00:00.000Z",
      tripType: "roundTrip",
      returnTrip: {
        pickupDate: "2027-01-01T10:30:00.000Z",
        dropoffDate: "2027-01-01T12:00:00.000Z",
      },
    }),
    { statusCode: 400, message: "Return pickup must be after the outbound dropoff" }
  );
});

test("fleet overlap counts outbound and return collisions once and ignores released holds", async (t) => {
  const now = new Date("2027-01-01T09:00:00.000Z");
  const futureHold = new Date("2027-01-01T09:30:00.000Z");
  const base = {
    fleetKey: "test-fleet",
    status: "pending",
    paymentStatus: "awaiting_payment",
    checkoutExpiresAt: null,
    holdExpiresAt: futureHold,
    returnTrip: null,
  };
  const bookings = [
    {
      ...base,
      pickupDate: new Date("2027-01-01T10:30:00.000Z"),
      dropoffDate: new Date("2027-01-01T11:30:00.000Z"),
    },
    {
      ...base,
      pickupDate: new Date("2027-01-01T08:00:00.000Z"),
      dropoffDate: new Date("2027-01-01T09:00:00.000Z"),
      returnTrip: {
        pickupDate: new Date("2027-01-01T15:30:00.000Z"),
        dropoffDate: new Date("2027-01-01T16:30:00.000Z"),
      },
    },
    {
      ...base,
      pickupDate: new Date("2027-01-01T10:15:00.000Z"),
      dropoffDate: new Date("2027-01-01T10:45:00.000Z"),
      returnTrip: {
        pickupDate: new Date("2027-01-01T15:15:00.000Z"),
        dropoffDate: new Date("2027-01-01T15:45:00.000Z"),
      },
    },
    {
      ...base,
      pickupDate: new Date("2027-01-01T12:00:00.000Z"),
      dropoffDate: new Date("2027-01-01T13:00:00.000Z"),
    },
    {
      ...base,
      pickupDate: new Date("2027-01-01T10:30:00.000Z"),
      dropoffDate: new Date("2027-01-01T11:30:00.000Z"),
      holdExpiresAt: new Date("2027-01-01T08:30:00.000Z"),
    },
    {
      ...base,
      pickupDate: new Date("2027-01-01T10:30:00.000Z"),
      dropoffDate: new Date("2027-01-01T11:30:00.000Z"),
      status: "cancelled",
    },
    {
      ...base,
      fleetKey: "other-fleet",
      pickupDate: new Date("2027-01-01T10:30:00.000Z"),
      dropoffDate: new Date("2027-01-01T11:30:00.000Z"),
    },
  ];
  t.mock.method(Booking, "countDocuments", (filter) => ({
    session: async () => bookings.filter((booking) => matchesAvailabilityFilter(booking, filter)).length,
  }));

  const count = await countFleetOverlaps({
    fleetKey: "test-fleet",
    intervals: [
      {
        start: new Date("2027-01-01T10:00:00.000Z"),
        end: new Date("2027-01-01T11:00:00.000Z"),
      },
      {
        start: new Date("2027-01-01T15:00:00.000Z"),
        end: new Date("2027-01-01T16:00:00.000Z"),
      },
    ],
    now,
  });

  assert.equal(count, 3);
});

test("fleet lock contention is translated into a retryable transaction error", async (t) => {
  const session = {};
  t.mock.method(FleetAvailabilityLock, "findOneAndUpdate", async (filter, update, options) => {
    assert.equal(filter.fleetKey, "test-fleet");
    assert.equal(update.$inc.lockVersion, 1);
    assert.equal(options.session, session);
    throw Object.assign(new Error("duplicate key"), { code: 11000 });
  });

  await assert.rejects(lockFleetAvailability("test-fleet", session), {
    code: 112,
    message: "Fleet availability lock contended",
  });
});

test("simultaneous bookings cannot reserve the same fleet slot", async () => {
  const restoreMap = mockMapDistance();
  const restoreCar = mockCarLookup();
  const previousStartSession = mongoose.startSession;
  const previousFindOne = Booking.findOne;
  const previousCountDocuments = Booking.countDocuments;
  const previousCreate = Booking.create;
  const previousFleetLock = FleetAvailabilityLock.findOneAndUpdate;
  const bookings = [];
  let transactionQueue = Promise.resolve();
  let lookupCount = 0;
  let releaseLookups;
  const lookupBarrier = new Promise((resolve) => {
    releaseLookups = resolve;
  });
  const session = {
    withTransaction(operation) {
      const result = transactionQueue.then(operation);
      transactionQueue = result.catch(() => {});
      return result;
    },
    endSession() {},
  };

  mongoose.startSession = async () => session;
  FleetAvailabilityLock.findOneAndUpdate = async () => ({ fleetKey: "test-fleet" });
  Booking.findOne = async () => {
    lookupCount += 1;
    if (lookupCount === 2) releaseLookups();
    await lookupBarrier;
    return null;
  };
  Booking.countDocuments = () => ({
    session: async () => bookings.length,
  });
  Booking.create = async ([booking]) => {
    const saved = { _id: `booking-${bookings.length + 1}`, ...booking };
    bookings.push(saved);
    return [saved];
  };

  try {
    const request = {
      user: { _id: "507f1f77bcf86cd799439012" },
      body: {
        car: "507f1f77bcf86cd799439011",
        pickupLocation: "Pickup",
        dropoffLocation: "Dropoff",
        pickupDate: "2027-01-01T10:00:00.000Z",
        dropoffDate: "2027-01-01T11:00:00.000Z",
        tripType: "oneWay",
      },
    };
    const firstResponse = makeResponse();
    const secondResponse = makeResponse();

    await Promise.all([
      createBooking(request, firstResponse),
      createBooking(request, secondResponse),
    ]);

    assert.deepEqual(
      [firstResponse.statusCode, secondResponse.statusCode].sort(),
      [201, 409]
    );
    assert.equal(bookings.length, 1);
  } finally {
    restoreMap();
    restoreCar();
    mongoose.startSession = previousStartSession;
    Booking.findOne = previousFindOne;
    Booking.countDocuments = previousCountDocuments;
    Booking.create = previousCreate;
    FleetAvailabilityLock.findOneAndUpdate = previousFleetLock;
  }
});
