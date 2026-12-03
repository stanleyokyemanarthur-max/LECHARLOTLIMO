import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import FleetAvailabilityLock from "../models/FleetAvailabilityLock.js";
import { updateCar } from "../controllers/carController.js";

process.env.RESEND_API_KEY = "re_test_local_only";

const { createBooking } = await import("../controllers/bookingController.js");

const carId = "507f1f77bcf86cd799439011";
const customerId = "507f1f77bcf86cd799439012";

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

const makeBookingRequest = () => ({
  user: { _id: customerId, role: "customer" },
  body: {
    car: carId,
    pickupLocation: "Local pickup",
    dropoffLocation: "Local dropoff",
    pickupDate: "2027-01-01T10:00:00.000Z",
    dropoffDate: "2027-01-01T11:00:00.000Z",
    tripType: "oneWay",
  },
});

const makeCar = () => ({
  _id: carId,
  name: "Local test vehicle",
  type: "Luxury",
  perMileRate: 3,
  rateMultiplier: 1.5,
  totalUnits: 1,
  fleetKey: "test-fleet",
  status: "available",
  image: "local-test-vehicle.jpg",
});

function createHarness(t, { readCar } = {}) {
  const state = { car: makeCar(), bookings: [] };
  const hooks = {
    beforeCarSave: null,
    beforeBookingCreate: null,
    failBookingCreate: false,
  };
  const lockState = { tails: new Map(), owners: new Map(), acquired: [] };
  const sessions = [];
  let carLookupIndex = 0;

  const coordinator = {
    async acquire(fleetKey, session) {
      const previous = lockState.tails.get(fleetKey) || Promise.resolve();
      let releaseGate;
      const gate = new Promise((resolve) => {
        releaseGate = resolve;
      });
      lockState.tails.set(fleetKey, previous.then(() => gate));
      await previous;
      lockState.owners.set(fleetKey, session);
      lockState.acquired.push(fleetKey);
      session.releases.push(() => {
        if (lockState.owners.get(fleetKey) === session) {
          lockState.owners.delete(fleetKey);
        }
        releaseGate();
      });
    },
  };

  t.mock.method(axios, "get", async () => ({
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
  }));
  t.mock.method(mongoose, "startSession", async () => {
    const session = {
      releases: [],
      async acquire(fleetKey) {
        await coordinator.acquire(fleetKey, this);
      },
      async withTransaction(operation) {
        let succeeded = false;
        try {
          const result = await operation();
          succeeded = true;
          if (this.pendingCar) state.car = { ...this.pendingCar };
          if (this.pendingBookings) state.bookings.push(...this.pendingBookings);
          return result;
        } finally {
          if (!succeeded) {
            this.pendingCar = null;
            this.pendingBookings = null;
          }
          this.releases.reverse().forEach((release) => release());
        }
      },
      async endSession() {
        this.ended = true;
      },
    };
    sessions.push(session);
    return session;
  });
  t.mock.method(FleetAvailabilityLock, "findOneAndUpdate", async (filter, update, options) => {
    assert.equal(update.$inc.lockVersion, 1);
    await options.session.acquire(filter.fleetKey);
    return { fleetKey: filter.fleetKey };
  });
  t.mock.method(Car, "findById", () => {
    const lookupIndex = carLookupIndex++;
    const read = (session) => {
      const source = readCar
        ? readCar({ session, lookupIndex, state })
        : state.car;
      if (!source) return null;

      const document = { ...source };
      document.save = async ({ session: saveSession } = {}) => {
        if (hooks.beforeCarSave) await hooks.beforeCarSave(saveSession);
        saveSession.pendingCar = { ...document };
        return { ...document };
      };
      return document;
    };

    const query = Promise.resolve(read());
    query.session = (session) => Promise.resolve(read(session));
    return query;
  });
  t.mock.method(Booking, "findOne", async () => null);
  t.mock.method(Booking, "countDocuments", () => ({
    session: async () => state.bookings.length,
  }));
  t.mock.method(Booking, "create", async ([booking], { session } = {}) => {
    if (hooks.beforeBookingCreate) await hooks.beforeBookingCreate(session);
    if (hooks.failBookingCreate) throw new Error("local mocked booking failure");
    const saved = { _id: `local-booking-${state.bookings.length + 1}`, ...booking };
    session.pendingBookings = [...(session.pendingBookings || []), saved];
    return [saved];
  });

  return { hooks, lockState, sessions, state };
}

test("admin unavailability wins before a new booking acquires the shared lock", async (t) => {
  const harness = createHarness(t);
  let allowAdminSave;
  let signalAdminSave;
  const adminSaveReached = new Promise((resolve) => {
    signalAdminSave = resolve;
  });
  const adminSaveRelease = new Promise((resolve) => {
    allowAdminSave = resolve;
  });
  harness.hooks.beforeCarSave = async () => {
    signalAdminSave();
    await adminSaveRelease;
  };

  const adminResponse = makeResponse();
  const adminOperation = updateCar(
    { params: { id: carId }, body: { status: "unavailable" } },
    adminResponse,
  );
  await adminSaveReached;

  const bookingResponse = makeResponse();
  let bookingFinished = false;
  const bookingOperation = createBooking(makeBookingRequest(), bookingResponse).then(() => {
    bookingFinished = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(bookingFinished, false);
  assert.equal(harness.state.bookings.length, 0);

  allowAdminSave();
  await Promise.all([adminOperation, bookingOperation]);

  assert.equal(adminResponse.statusCode, 200);
  assert.equal(harness.state.car.status, "unavailable");
  assert.equal(bookingResponse.statusCode, 409);
  assert.match(bookingResponse.body.error, /currently unavailable/i);
  assert.equal(harness.state.bookings.length, 0);
  assert.ok(harness.sessions.every((session) => session.ended));
  assert.equal(harness.lockState.owners.size, 0);
});

test("a booking holding the shared lock completes before the admin availability update", async (t) => {
  const harness = createHarness(t);
  let allowBookingCreate;
  let signalBookingCreate;
  const bookingCreateReached = new Promise((resolve) => {
    signalBookingCreate = resolve;
  });
  const bookingCreateRelease = new Promise((resolve) => {
    allowBookingCreate = resolve;
  });
  harness.hooks.beforeBookingCreate = async () => {
    signalBookingCreate();
    await bookingCreateRelease;
  };

  const bookingResponse = makeResponse();
  const bookingOperation = createBooking(makeBookingRequest(), bookingResponse);
  await bookingCreateReached;

  const adminResponse = makeResponse();
  let adminFinished = false;
  const adminOperation = updateCar(
    { params: { id: carId }, body: { status: "unavailable" } },
    adminResponse,
  ).then(() => {
    adminFinished = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(adminFinished, false);
  assert.equal(harness.state.car.status, "available");

  allowBookingCreate();
  await Promise.all([bookingOperation, adminOperation]);

  assert.equal(bookingResponse.statusCode, 201);
  assert.equal(adminResponse.statusCode, 200);
  assert.equal(harness.state.car.status, "unavailable");
  assert.equal(harness.state.bookings.length, 1);
  assert.equal(harness.state.bookings[0].status, "pending");
  assert.equal(harness.state.bookings[0].paymentStatus, "awaiting_payment");
  assert.equal(harness.state.bookings[0].isPaid, false);
  assert.ok(harness.sessions.every((session) => session.ended));
  assert.equal(harness.lockState.owners.size, 0);
});

test("available vehicles remain bookable through the protected transaction", async (t) => {
  const harness = createHarness(t);
  const response = makeResponse();

  await createBooking(makeBookingRequest(), response);

  assert.equal(response.statusCode, 201);
  assert.equal(harness.state.bookings.length, 1);
  assert.equal(harness.state.bookings[0].carSnapshot.fleetKey, "test-fleet");
  assert.deepEqual(harness.lockState.acquired, ["test-fleet"]);
  assert.ok(harness.sessions[0].ended);
  assert.equal(harness.lockState.owners.size, 0);
});

test("booking capacity is checked against the vehicle record read under the fleet lock", async (t) => {
  const harness = createHarness(t, {
    readCar: ({ session, state }) => ({
      ...state.car,
      totalUnits: session ? 2 : 1,
    }),
  });
  const existingBooking = {
    _id: "existing-local-booking",
    status: "pending",
    paymentStatus: "awaiting_payment",
    isPaid: false,
  };
  harness.state.bookings.push(existingBooking);
  const response = makeResponse();

  await createBooking(makeBookingRequest(), response);

  assert.equal(response.statusCode, 201);
  assert.equal(harness.state.bookings.length, 2);
  assert.equal(harness.state.bookings[1].carSnapshot.totalUnits, 2);
  assert.deepEqual(harness.state.bookings[0], existingBooking);
});

test("fleet-key changes lock both keys in stable order and stale booking reads are rejected", async (t) => {
  const harness = createHarness(t);
  harness.state.car.fleetKey = "old-fleet";
  const updateResponse = makeResponse();

  await updateCar(
    {
      params: { id: carId },
      body: { fleetKey: "new-fleet" },
    },
    updateResponse,
  );

  assert.equal(updateResponse.statusCode, 200);
  assert.equal(harness.state.car.fleetKey, "new-fleet");
  assert.deepEqual(harness.lockState.acquired, ["new-fleet", "old-fleet"]);

  const staleHarness = createHarness(t, {
    readCar: ({ session, state }) =>
      session ? state.car : { ...state.car, fleetKey: "stale-fleet" },
  });
  staleHarness.state.car.fleetKey = "current-fleet";
  const bookingResponse = makeResponse();

  await createBooking(makeBookingRequest(), bookingResponse);

  assert.equal(bookingResponse.statusCode, 409);
  assert.match(bookingResponse.body.error, /fleet changed/i);
  assert.equal(staleHarness.state.bookings.length, 0);
  assert.deepEqual(staleHarness.lockState.acquired, ["stale-fleet"]);
  assert.equal(staleHarness.lockState.owners.size, 0);
});

test("failed booking transactions end the session and release the fleet lock", async (t) => {
  const harness = createHarness(t);
  t.mock.method(console, "error", () => {});
  harness.hooks.failBookingCreate = true;
  const failedResponse = makeResponse();

  await createBooking(makeBookingRequest(), failedResponse);

  assert.equal(failedResponse.statusCode, 500);
  assert.ok(harness.sessions[0].ended);
  assert.equal(harness.lockState.owners.size, 0);

  harness.hooks.failBookingCreate = false;
  const retryResponse = makeResponse();
  await createBooking(makeBookingRequest(), retryResponse);

  assert.equal(retryResponse.statusCode, 201);
  assert.equal(harness.state.bookings.length, 1);
  assert.equal(harness.lockState.owners.size, 0);
  assert.ok(harness.sessions.every((session) => session.ended));
});

test("failed admin availability updates end the session and release the fleet lock", async (t) => {
  const harness = createHarness(t);
  t.mock.method(console, "error", () => {});
  harness.hooks.beforeCarSave = async () => {
    throw new Error("local mocked admin update failure");
  };
  const failedResponse = makeResponse();

  await updateCar(
    { params: { id: carId }, body: { status: "unavailable" } },
    failedResponse,
  );

  assert.equal(failedResponse.statusCode, 500);
  assert.equal(harness.state.car.status, "available");
  assert.ok(harness.sessions[0].ended);
  assert.equal(harness.lockState.owners.size, 0);

  harness.hooks.beforeCarSave = null;
  const bookingResponse = makeResponse();
  await createBooking(makeBookingRequest(), bookingResponse);

  assert.equal(bookingResponse.statusCode, 201);
  assert.equal(harness.state.bookings.length, 1);
  assert.equal(harness.lockState.owners.size, 0);
  assert.ok(harness.sessions.every((session) => session.ended));
});
