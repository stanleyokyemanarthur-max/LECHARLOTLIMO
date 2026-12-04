import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import DriverNotification from "../models/DriverNotification.js";
import { createDriverNotificationHandlers } from "../controllers/driverNotificationController.js";
import { driverOnly } from "../middleware/authMiddleware.js";
import {
  createDriverAssignmentNotification,
  persistDriverAssignment,
} from "../services/driverNotifications.js";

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

test("driver assignment notification writes safe trip details once per assignment event", async () => {
  const records = new Map();
  const assignmentId = new mongoose.Types.ObjectId();
  const booking = {
    _id: new mongoose.Types.ObjectId(),
    bookingNumber: "LC-TEST-1",
    pickupLocation: "Pickup address",
    dropoffLocation: "Destination",
    pickupDate: new Date("2027-01-02T18:00:00.000Z"),
    user: { email: "private@example.test", phone: "555-0100" },
  };
  const notificationModel = {
    async updateOne(filter, update, options) {
      assert.equal(options.upsert, true);
      assert.equal(options.session, "assignment-transaction");
      const id = filter.assignmentId.toString();
      if (!records.has(id)) records.set(id, update.$setOnInsert);
    },
  };

  const input = {
    assignmentId,
    booking,
    driverId: new mongoose.Types.ObjectId(),
    session: "assignment-transaction",
    notificationModel,
  };
  await createDriverAssignmentNotification(input);
  await createDriverAssignmentNotification(input);

  assert.equal(records.size, 1);
  const [record] = records.values();
  assert.equal(record.bookingNumber, "LC-TEST-1");
  assert.equal(record.pickupLocation, "Pickup address");
  assert.equal(record.dropoffLocation, "Destination");
  assert.equal(record.user, undefined);
  assert.equal(record.email, undefined);
  assert.equal(record.phone, undefined);

  const hasUniqueAssignmentIndex = DriverNotification.schema
    .indexes()
    .some(([keys, options]) => keys.assignmentId === 1 && options.unique === true);
  assert.equal(hasUniqueAssignmentIndex, true);
});

test("the assignment persistence path saves the driver and notification in one transaction", async () => {
  const records = new Map();
  const driverId = new mongoose.Types.ObjectId();
  const assignmentId = new mongoose.Types.ObjectId();
  const session = { id: "assignment-session" };
  const saveCalls = [];
  const booking = {
    _id: new mongoose.Types.ObjectId(),
    bookingNumber: "LC-TEST-4",
    pickupLocation: "Pickup",
    dropoffLocation: "Dropoff",
    pickupDate: new Date("2027-01-05T18:00:00.000Z"),
    driver: null,
    driverStatus: "unassigned",
    async save(options) {
      saveCalls.push(options);
    },
  };
  const notificationModel = {
    async updateOne(filter, update, options) {
      assert.equal(options.session, session);
      const id = filter.assignmentId.toString();
      if (!records.has(id)) records.set(id, update.$setOnInsert);
    },
  };

  await persistDriverAssignment({
    booking,
    driver: { _id: driverId },
    assignmentId,
    isNewAssignment: true,
    session,
    notificationModel,
  });

  assert.equal(booking.driver, driverId);
  assert.equal(booking.driverStatus, "assigned");
  assert.equal(booking.driverAssignmentId, assignmentId);
  assert.deepEqual(saveCalls, [{ session }]);
  assert.equal(records.size, 1);
});

test("driver notifications are listed only for the authenticated driver", async () => {
  const driverId = new mongoose.Types.ObjectId();
  const calls = [];
  const notifications = [
    {
      _id: new mongoose.Types.ObjectId(),
      booking: new mongoose.Types.ObjectId(),
      bookingNumber: "LC-TEST-2",
      pickupLocation: "Pickup",
      dropoffLocation: "Dropoff",
      pickupDate: new Date("2027-01-03T18:00:00.000Z"),
      createdAt: new Date("2027-01-01T10:00:00.000Z"),
      readAt: null,
      customerEmail: "private@example.test",
    },
  ];
  const query = {
    select(fields) {
      calls.push(["select", fields]);
      return this;
    },
    sort(sort) {
      calls.push(["sort", sort]);
      return this;
    },
    limit(limit) {
      calls.push(["limit", limit]);
      return this;
    },
    lean() {
      return Promise.resolve(notifications);
    },
  };
  const notificationModel = {
    find(filter) {
      calls.push(["find", filter]);
      return query;
    },
    async countDocuments(filter) {
      calls.push(["count", filter]);
      return 1;
    },
  };
  const response = makeResponse();
  const handlers = createDriverNotificationHandlers(notificationModel);

  await handlers.list(
    { user: { _id: driverId, role: "driver" } },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.notifications[0], {
    id: notifications[0]._id.toString(),
    bookingId: notifications[0].booking.toString(),
    bookingNumber: "LC-TEST-2",
    pickupLocation: "Pickup",
    dropoffLocation: "Dropoff",
    pickupDate: notifications[0].pickupDate,
    createdAt: notifications[0].createdAt,
    readAt: null,
    isRead: false,
  });
  assert.equal(response.body.unreadCount, 1);
  assert.deepEqual(calls[0], ["find", { driver: driverId }]);
  assert.deepEqual(calls.find(([kind]) => kind === "count"), [
    "count",
    { driver: driverId, readAt: null },
  ]);
  assert.equal(JSON.stringify(response.body).includes("private@example.test"), false);
});

test("marking a notification read is idempotent and driver scoped", async () => {
  const driverId = new mongoose.Types.ObjectId();
  const notificationId = new mongoose.Types.ObjectId();
  const calls = [];
  const notification = {
    _id: notificationId,
    booking: new mongoose.Types.ObjectId(),
    bookingNumber: "LC-TEST-3",
    pickupLocation: "Pickup",
    dropoffLocation: "Dropoff",
    pickupDate: new Date("2027-01-04T18:00:00.000Z"),
    createdAt: new Date("2027-01-02T10:00:00.000Z"),
    readAt: new Date("2027-01-02T11:00:00.000Z"),
  };
  const notificationModel = {
    async updateOne(filter, update) {
      calls.push(["update", filter, update]);
    },
    findOne(filter) {
      calls.push(["findOne", filter]);
      return {
        select() {
          return this;
        },
        lean: async () => notification,
      };
    },
  };
  const response = makeResponse();
  const handlers = createDriverNotificationHandlers(notificationModel);

  await handlers.markRead(
    {
      user: { _id: driverId, role: "driver" },
      params: { notificationId: notificationId.toString() },
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.notification.isRead, true);
  assert.deepEqual(calls[0][1], {
    _id: notificationId.toString(),
    driver: driverId,
    readAt: null,
  });
  assert.equal(calls[0][2].$set.readAt instanceof Date, true);
  assert.deepEqual(calls[1], [
    "findOne",
    { _id: notificationId.toString(), driver: driverId },
  ]);
});

test("a driver cannot read another driver's notification", async () => {
  const driverId = new mongoose.Types.ObjectId();
  const notificationId = new mongoose.Types.ObjectId();
  const response = makeResponse();
  const notificationModel = {
    async updateOne() {},
    findOne(filter) {
      assert.deepEqual(filter, {
        _id: notificationId.toString(),
        driver: driverId,
      });
      return {
        select() {
          return this;
        },
        lean: async () => null,
      };
    },
  };
  const handlers = createDriverNotificationHandlers(notificationModel);

  await handlers.markRead(
    {
      user: { _id: driverId, role: "driver" },
      params: { notificationId: notificationId.toString() },
    },
    response,
  );

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, { message: "Notification not found." });
});

test("driver-only authorization rejects non-drivers", () => {
  const acceptedResponse = makeResponse();
  let nextCalled = false;
  driverOnly({ user: { role: "driver" } }, acceptedResponse, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  for (const user of [null, { role: "customer" }, { role: "admin" }]) {
    const response = makeResponse();
    driverOnly({ user }, response, () => assert.fail("next must not be called"));
    assert.equal(response.statusCode, 403);
    assert.match(response.body.message, /Driver account required/);
  }
});
