import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";

import Notification from "../models/Notification.js";
import {
  createInAppNotification,
  notifyBookingCancelledInApp,
  notifyBookingCreatedInApp,
  notifyBookingDetailsChangedInApp,
  notifyBookingExpiredInApp,
  notifyBookingStatusChangedInApp,
  notifyDriverAssignmentInApp,
  notifyDriverUnassignedInApp,
  notifyPaymentFailedInApp,
  notifyPaymentReceivedInApp,
} from "../services/inAppNotifications.js";
import {
  sendExpiryNotification,
  sendPaymentNotifications,
} from "../services/paymentNotifications.js";
import {
  notifyBookingCancelled,
  notifyBookingCreated,
  notifyPaymentFailed,
} from "../services/bookingNotifications.js";
import {
  createBookingUpdatesHandler,
  createNotificationHandlers,
} from "../controllers/notificationController.js";

process.env.NODE_ENV = "test";

const ADMIN_ID = new mongoose.Types.ObjectId();
const CUSTOMER_ID = new mongoose.Types.ObjectId();
const OTHER_CUSTOMER_ID = new mongoose.Types.ObjectId();
const DRIVER_A_ID = new mongoose.Types.ObjectId();
const DRIVER_B_ID = new mongoose.Types.ObjectId();

const matchesFilter = (document, filter = {}) =>
  Object.entries(filter).every(([key, value]) => {
    const actual = document[key];
    if (value === null) return actual == null;
    if (value && typeof value === "object" && value.$ne !== undefined) {
      return String(actual) !== String(value.$ne);
    }
    return actual != null && String(actual) === String(value);
  });

const makeFindQuery = (getResults) => {
  const query = {
    select() {
      return query;
    },
    sort() {
      return query;
    },
    limit() {
      return query;
    },
    lean() {
      return Promise.resolve(getResults());
    },
    then(resolve, reject) {
      return Promise.resolve(getResults()).then(resolve, reject);
    },
  };
  return query;
};

const makeSingleQuery = (getResult) => {
  const query = {
    select() {
      return query;
    },
    lean() {
      return Promise.resolve(getResult());
    },
    then(resolve, reject) {
      return Promise.resolve(getResult()).then(resolve, reject);
    },
  };
  return query;
};

const createFakeNotificationModel = () => {
  const docs = [];

  return {
    docs,
    async updateOne(filter, update, options = {}) {
      const existing = docs.find((document) => matchesFilter(document, filter));
      if (existing) {
        if (update.$set) Object.assign(existing, update.$set);
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
      }
      if (!options.upsert) {
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
      }
      const inserted = {
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...(update.$setOnInsert || {}),
      };
      if (docs.some((document) => document.dedupeKey === inserted.dedupeKey)) {
        const error = new Error("duplicate dedupeKey");
        error.code = 11000;
        throw error;
      }
      docs.push(inserted);
      return {
        matchedCount: 0,
        modifiedCount: 0,
        upsertedCount: 1,
        upsertedId: inserted._id,
      };
    },
    find(filter) {
      return makeFindQuery(() =>
        docs
          .filter((document) => matchesFilter(document, filter))
          .map((document) => ({ ...document })),
      );
    },
    findOne(filter) {
      return makeSingleQuery(() => {
        const found = docs.find((document) => matchesFilter(document, filter));
        return found ? { ...found } : null;
      });
    },
    countDocuments(filter) {
      return Promise.resolve(
        docs.filter((document) => matchesFilter(document, filter)).length,
      );
    },
    async updateMany(filter, update) {
      let modifiedCount = 0;
      for (const document of docs) {
        if (matchesFilter(document, filter)) {
          Object.assign(document, update.$set || {});
          modifiedCount += 1;
        }
      }
      return { matchedCount: modifiedCount, modifiedCount };
    },
  };
};

const createFakeUserModel = (adminIds = [ADMIN_ID]) => ({
  find() {
    return {
      select() {
        return this;
      },
      lean() {
        return Promise.resolve(adminIds.map((id) => ({ _id: id })));
      },
      then(resolve, reject) {
        return Promise.resolve(adminIds.map((id) => ({ _id: id }))).then(
          resolve,
          reject,
        );
      },
    };
  },
});

let dedupeCounter = 0;
const makeDeps = (notificationModel, adminIds = [ADMIN_ID]) => ({
  notificationModel,
  userModel: createFakeUserModel(adminIds),
  allowDisconnected: true,
  __nextId: () => {
    dedupeCounter += 1;
    return dedupeCounter;
  },
});

const makeBooking = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  bookingNumber: "LCL-1001",
  user: CUSTOMER_ID,
  driver: null,
  status: "pending",
  paymentStatus: "awaiting_payment",
  isPaid: false,
  pickupLocation: "Midtown Atlanta",
  dropoffLocation: "ATL Airport",
  pickupDate: new Date("2027-05-01T15:00:00.000Z"),
  dropoffDate: new Date("2027-05-01T16:00:00.000Z"),
  specialRequests: "",
  serviceType: "general",
  totalPrice: 250,
  carSnapshot: { name: "Executive Sedan" },
  notificationFlags: {
    paymentReceivedNotifiedAdmin: true,
    paymentReceivedNotifiedUser: true,
  },
  ...overrides,
});

const rowsFor = (model, recipient, role) =>
  model.docs.filter(
    (document) =>
      document.recipientRole === role &&
      ((recipient == null && document.recipient == null) ||
        (recipient != null &&
          document.recipient != null &&
          String(document.recipient) === String(recipient))),
  );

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

const invoke = async (handler, req) => {
  const res = makeResponse();
  await handler(req, res);
  return res;
};

test("admin receives a payment-received notification that never confirms the booking", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    status: "pending",
    paymentStatus: "paid",
    isPaid: true,
  });
  const originalStatus = booking.status;

  await sendPaymentNotifications(booking, { requiresReview: false, inApp: deps });

  assert.equal(booking.status, originalStatus);
  assert.equal(booking.status, "pending");
  assert.equal(booking.isPaid, true);

  const adminRows = rowsFor(model, ADMIN_ID, "admin");
  assert.equal(adminRows.length, 1);
  assert.equal(adminRows[0].type, "payment_received");
  assert.match(adminRows[0].title, /Payment received/i);
  assert.match(adminRows[0].title, /confirmation required/i);
  assert.match(adminRows[0].message, /requires admin confirmation/i);
  assert.match(adminRows[0].message, /payment alone does not confirm/i);
  assert.equal(adminRows[0].metadata.requiresAdminConfirmation, true);
  assert.equal(adminRows[0].metadata.requiresReview, false);
  assert.equal(String(adminRows[0].booking), String(booking._id));

  const customerRows = rowsFor(model, CUSTOMER_ID, "customer");
  assert.equal(customerRows.length, 1);
  assert.equal(customerRows[0].type, "payment_received");
  assert.match(customerRows[0].message, /awaiting confirmation/i);
});

test("payment and review-required notifications explain admin action without confirming", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const latePayment = makeBooking({
    status: "expired",
    paymentStatus: "paid",
    isPaid: true,
    requiresPaymentReview: true,
    latePayment: true,
  });

  await notifyPaymentReceivedInApp(latePayment, {
    requiresReview: true,
    ...deps,
  });

  const adminRows = rowsFor(model, ADMIN_ID, "admin");
  assert.equal(adminRows.length, 1);
  assert.equal(adminRows[0].type, "payment_received_review");
  assert.match(adminRows[0].title, /manual review required/i);
  assert.match(adminRows[0].message, /manual admin review/i);
  assert.equal(latePayment.status, "expired");
});

test("booking creation, cancellation, payment failure and expiry notify the right roles", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    driver: DRIVER_A_ID,
    notificationFlags: {},
  });

  await notifyBookingCreated(booking, { inApp: deps });
  await notifyPaymentFailed(booking, {
    reason: "Card declined by issuer",
    inApp: deps,
  });
  await notifyBookingCancelled(booking, {
    cancelledBy: "admin",
    inApp: deps,
  });

  const adminRows = rowsFor(model, ADMIN_ID, "admin");
  const created = adminRows.find((row) => row.type === "booking_created");
  assert.ok(created);
  assert.match(created.message, /not confirmed/i);
  const failed = adminRows.find((row) => row.type === "payment_failed");
  assert.ok(failed);
  assert.match(failed.message, /Card declined by issuer/);
  assert.match(failed.message, /not confirmed/i);
  const cancelled = adminRows.find((row) => row.type === "booking_cancelled");
  assert.ok(cancelled);
  assert.match(cancelled.message, /cancelled by admin/);

  const customerRows = rowsFor(model, CUSTOMER_ID, "customer");
  assert.ok(customerRows.some((row) => row.type === "payment_failed"));
  assert.ok(customerRows.some((row) => row.type === "booking_cancelled"));

  const driverRows = rowsFor(model, DRIVER_A_ID, "driver");
  assert.ok(driverRows.some((row) => row.type === "driver_booking_cancelled"));
});

test("email/SMS unavailability and persistence failures never block in-app creation", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    user: CUSTOMER_ID,
    guestDetails: undefined,
    notificationFlags: {},
  });

  const emailResult = await sendExpiryNotification(booking, { inApp: deps });
  assert.equal(emailResult, false);
  assert.equal(rowsFor(model, ADMIN_ID, "admin").some((r) => r.type === "booking_expired"), true);
  assert.equal(
    rowsFor(model, CUSTOMER_ID, "customer").some((r) => r.type === "booking_expired"),
    true,
  );

  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const brokenModel = {
      async updateOne() {
        throw new Error("simulated notification persistence failure");
      },
    };
    await assert.doesNotReject(
      notifyPaymentReceivedInApp(booking, {
        notificationModel: brokenModel,
        userModel: createFakeUserModel(),
        allowDisconnected: true,
      }),
    );
    await assert.doesNotReject(
      notifyBookingStatusChangedInApp(booking, {
        newStatus: "confirmed",
        previousStatus: "pending",
        notificationModel: brokenModel,
        userModel: createFakeUserModel(),
        allowDisconnected: true,
      }),
    );
  } finally {
    console.error = originalConsoleError;
  }
});

test("customer receives confirmation, driver assignment and guest fallback notifications", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    status: "confirmed",
    paymentStatus: "paid",
    isPaid: true,
    driver: DRIVER_A_ID,
  });

  await notifyBookingStatusChangedInApp(booking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });

  const customerRows = rowsFor(model, CUSTOMER_ID, "customer");
  const confirmed = customerRows.find((row) => row.type === "booking_confirmed");
  assert.ok(confirmed);
  assert.match(confirmed.title, /Booking confirmed/i);
  assert.equal(confirmed.metadata.status, "confirmed");

  const driverRows = rowsFor(model, DRIVER_A_ID, "driver");
  assert.ok(driverRows.some((row) => row.type === "driver_booking_status"));

  const guestBooking = makeBooking({ user: null });
  await notifyBookingStatusChangedInApp(guestBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });
  const guestRows = rowsFor(model, null, "guest").filter(
    (row) => String(row.booking) === String(guestBooking._id),
  );
  assert.equal(guestRows.length, 1);
  assert.equal(guestRows[0].recipient, null);
  assert.equal(guestRows[0].type, "booking_confirmed");
});

test("driver receives assignment updates, special instructions, and no notifications after reassignment", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    status: "confirmed",
    paymentStatus: "paid",
    isPaid: true,
    driver: DRIVER_A_ID,
  });
  const firstAssignmentId = new mongoose.Types.ObjectId();

  await notifyDriverAssignmentInApp(booking, {
    driverId: DRIVER_A_ID,
    previousDriverId: null,
    assignmentId: firstAssignmentId,
    isNewAssignment: true,
    ...deps,
  });

  let driverARows = rowsFor(model, DRIVER_A_ID, "driver");
  assert.equal(driverARows.length, 1);
  assert.equal(driverARows[0].type, "driver_assigned");
  assert.equal(driverARows[0].metadata.canOpenBooking, true);

  let customerRows = rowsFor(model, CUSTOMER_ID, "customer");
  assert.equal(customerRows.filter((r) => r.type === "driver_assigned").length, 1);

  await notifyBookingDetailsChangedInApp(booking, {
    changes: {
      pickupLocation: "New pickup address",
      specialRequests: "Meet at valet desk",
    },
    updatedAt: new Date("2027-04-30T12:00:00.000Z"),
    eventKey: "details-event-1",
    ...deps,
  });

  driverARows = rowsFor(model, DRIVER_A_ID, "driver");
  const driverUpdate = driverARows.find((row) => row.type === "driver_booking_updated");
  assert.ok(driverUpdate);
  assert.match(driverUpdate.message, /special instructions/i);
  assert.deepEqual(driverUpdate.metadata.changedFields, [
    "pickupLocation",
    "specialRequests",
  ]);

  await notifyBookingStatusChangedInApp(booking, {
    newStatus: "enroute",
    previousStatus: "confirmed",
    actor: "admin",
    ...deps,
  });
  assert.equal(
    rowsFor(model, DRIVER_A_ID, "driver").filter(
      (row) => row.type === "driver_booking_status",
    ).length,
    1,
  );

  const secondAssignmentId = new mongoose.Types.ObjectId();
  await notifyDriverAssignmentInApp(booking, {
    driverId: DRIVER_B_ID,
    previousDriverId: DRIVER_A_ID,
    assignmentId: secondAssignmentId,
    isNewAssignment: true,
    ...deps,
  });

  driverARows = rowsFor(model, DRIVER_A_ID, "driver");
  const reassigned = driverARows.find((row) => row.type === "driver_reassigned");
  assert.ok(reassigned);
  assert.equal(reassigned.metadata.canOpenBooking, false);
  assert.match(reassigned.message, /no longer receive updates/i);

  const driverBRows = rowsFor(model, DRIVER_B_ID, "driver");
  assert.equal(driverBRows.length, 1);
  assert.equal(driverBRows[0].type, "driver_assigned");
  assert.match(driverBRows[0].title, /reassigned to you/i);

  const bookingForDriverB = { ...booking, driver: DRIVER_B_ID };
  await notifyBookingDetailsChangedInApp(bookingForDriverB, {
    changes: { dropoffLocation: "Updated destination" },
    updatedAt: new Date("2027-04-30T13:00:00.000Z"),
    eventKey: "details-event-2",
    ...deps,
  });
  await notifyBookingStatusChangedInApp(bookingForDriverB, {
    newStatus: "completed",
    previousStatus: "enroute",
    actor: "admin",
    ...deps,
  });

  const driverARowsAfter = rowsFor(model, DRIVER_A_ID, "driver");
  assert.equal(
    driverARowsAfter.filter((row) => row.type === "driver_booking_updated").length,
    1,
  );
  assert.equal(
    driverARowsAfter.filter((row) => row.type === "driver_booking_status").length,
    1,
  );

  const driverBRowsAfter = rowsFor(model, DRIVER_B_ID, "driver");
  assert.equal(
    driverBRowsAfter.filter((row) => row.type === "driver_booking_updated").length,
    1,
  );
  assert.equal(
    driverBRowsAfter.filter((row) => row.type === "driver_booking_status").length,
    1,
  );

  await notifyDriverUnassignedInApp(bookingForDriverB, {
    previousDriverId: DRIVER_B_ID,
    eventId: "unassign-event-1",
    ...deps,
  });
  assert.ok(
    rowsFor(model, DRIVER_B_ID, "driver").some(
      (row) => row.type === "driver_unassigned" && row.metadata.canOpenBooking === false,
    ),
  );
});

test("repeated payment, status and assignment requests do not create duplicate notifications", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    status: "pending",
    paymentStatus: "paid",
    isPaid: true,
    driver: DRIVER_A_ID,
  });
  const assignmentId = new mongoose.Types.ObjectId();

  await sendPaymentNotifications(booking, { inApp: deps });
  await sendPaymentNotifications(booking, { inApp: deps });
  await notifyPaymentReceivedInApp(booking, deps);

  assert.equal(rowsFor(model, ADMIN_ID, "admin").filter((r) => r.type === "payment_received").length, 1);
  assert.equal(rowsFor(model, CUSTOMER_ID, "customer").filter((r) => r.type === "payment_received").length, 1);

  const confirmedBooking = { ...booking, status: "confirmed" };
  await notifyBookingStatusChangedInApp(confirmedBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });
  await notifyBookingStatusChangedInApp(confirmedBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });
  await notifyBookingStatusChangedInApp(confirmedBooking, {
    newStatus: "confirmed",
    previousStatus: "confirmed",
    actor: "admin",
    ...deps,
  });

  assert.equal(
    rowsFor(model, CUSTOMER_ID, "customer").filter((r) => r.type === "booking_confirmed").length,
    1,
  );
  assert.equal(
    rowsFor(model, DRIVER_A_ID, "driver").filter((r) => r.type === "driver_booking_status").length,
    1,
  );

  await notifyDriverAssignmentInApp(confirmedBooking, {
    driverId: DRIVER_A_ID,
    previousDriverId: null,
    assignmentId,
    isNewAssignment: true,
    ...deps,
  });
  await notifyDriverAssignmentInApp(confirmedBooking, {
    driverId: DRIVER_A_ID,
    previousDriverId: null,
    assignmentId,
    isNewAssignment: true,
    ...deps,
  });
  await notifyDriverAssignmentInApp(confirmedBooking, {
    driverId: DRIVER_A_ID,
    previousDriverId: null,
    assignmentId,
    isNewAssignment: false,
    ...deps,
  });

  assert.equal(
    rowsFor(model, DRIVER_A_ID, "driver").filter((r) => r.type === "driver_assigned").length,
    1,
  );
  assert.equal(
    rowsFor(model, CUSTOMER_ID, "customer").filter((r) => r.type === "driver_assigned").length,
    1,
  );

  await notifyBookingCreatedInApp(makeBooking({ driver: null }), deps);
  const createdBooking = makeBooking({ driver: null });
  await notifyBookingCreatedInApp(createdBooking, deps);
  await notifyBookingCreatedInApp(createdBooking, deps);
  assert.equal(
    rowsFor(model, ADMIN_ID, "admin").filter((r) => r.type === "booking_created").length,
    2,
  );
});

test("notification list and unread counts are scoped to recipient and role", async () => {
  const model = createFakeNotificationModel();
  const handlers = createNotificationHandlers(model);
  await createInAppNotification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "booking_confirmed",
    title: "Booking confirmed",
    message: "Your booking is confirmed",
    dedupeKey: "list-customer-a-1",
    notificationModel: model,
    allowDisconnected: true,
  });
  await createInAppNotification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "payment_received",
    title: "Payment received",
    message: "Payment received",
    dedupeKey: "list-customer-a-2",
    notificationModel: model,
    allowDisconnected: true,
  });
  const aReadDoc = model.docs.find(
    (document) => document.title === "Payment received",
  );
  assert.ok(aReadDoc, "expected the second customer notification to be stored");
  aReadDoc.readAt = new Date();

  await createInAppNotification({
    recipient: OTHER_CUSTOMER_ID,
    recipientRole: "customer",
    type: "booking_confirmed",
    title: "Other booking",
    message: "Other customer",
    dedupeKey: "list-customer-b-1",
    notificationModel: model,
    allowDisconnected: true,
  });
  await createInAppNotification({
    recipient: ADMIN_ID,
    recipientRole: "admin",
    type: "booking_created",
    title: "New booking",
    message: "Admin only",
    dedupeKey: "list-admin-1",
    notificationModel: model,
    allowDisconnected: true,
  });

  const customerList = await invoke(handlers.list, {
    user: { _id: CUSTOMER_ID, role: "customer" },
  });
  assert.equal(customerList.statusCode, 200);
  assert.equal(customerList.body.notifications.length, 2);
  assert.equal(customerList.body.unreadCount, 1);
  assert.equal(
    customerList.body.notifications.every(
      (notification) => notification.role === "customer" && !("recipient" in notification),
    ),
    true,
  );

  const otherList = await invoke(handlers.list, {
    user: { _id: OTHER_CUSTOMER_ID, role: "customer" },
  });
  assert.equal(otherList.body.notifications.length, 1);
  assert.equal(otherList.body.unreadCount, 1);
  assert.equal(
    otherList.body.notifications.some((notification) =>
      customerList.body.notifications.some((mine) => mine.id === notification.id),
    ),
    false,
  );

  const adminList = await invoke(handlers.list, {
    user: { _id: ADMIN_ID, role: "admin" },
  });
  assert.equal(adminList.body.notifications.length, 1);
  assert.equal(adminList.body.unreadCount, 1);

  const adminCount = await invoke(handlers.unreadCount, {
    user: { _id: ADMIN_ID, role: "admin" },
  });
  assert.equal(adminCount.body.unreadCount, 1);

  const forbidden = await invoke(handlers.list, {
    user: { _id: new mongoose.Types.ObjectId(), role: "guest" },
  });
  assert.equal(forbidden.statusCode, 403);

  const anonymous = await invoke(handlers.unreadCount, {});
  assert.equal(anonymous.statusCode, 403);
});

test("mark-read and mark-all-read enforce ownership and keep unread counts accurate", async () => {
  const model = createFakeNotificationModel();
  const handlers = createNotificationHandlers(model);
  await createInAppNotification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "booking_confirmed",
    title: "First",
    message: "First message",
    dedupeKey: "mark-a-1",
    notificationModel: model,
    allowDisconnected: true,
  });
  await createInAppNotification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "driver_assigned",
    title: "Second",
    message: "Second message",
    dedupeKey: "mark-a-2",
    notificationModel: model,
    allowDisconnected: true,
  });
  await createInAppNotification({
    recipient: OTHER_CUSTOMER_ID,
    recipientRole: "customer",
    type: "booking_confirmed",
    title: "Other",
    message: "Other message",
    dedupeKey: "mark-b-1",
    notificationModel: model,
    allowDisconnected: true,
  });

  const firstDoc = model.docs.find((document) => document.title === "First");
  assert.ok(firstDoc, "expected the first customer notification to be stored");

  const crossUserMark = await invoke(handlers.markRead, {
    user: { _id: OTHER_CUSTOMER_ID, role: "customer" },
    params: { notificationId: String(firstDoc._id) },
  });
  assert.equal(crossUserMark.statusCode, 404);
  assert.equal(firstDoc.readAt, null);

  const invalidId = await invoke(handlers.markRead, {
    user: { _id: CUSTOMER_ID, role: "customer" },
    params: { notificationId: "not-an-id" },
  });
  assert.equal(invalidId.statusCode, 404);

  const ownMark = await invoke(handlers.markRead, {
    user: { _id: CUSTOMER_ID, role: "customer" },
    params: { notificationId: String(firstDoc._id) },
  });
  assert.equal(ownMark.statusCode, 200);
  assert.equal(ownMark.body.notification.isRead, true);
  assert.ok(ownMark.body.notification.readAt);
  const firstReadAt = firstDoc.readAt;

  const repeatMark = await invoke(handlers.markRead, {
    user: { _id: CUSTOMER_ID, role: "customer" },
    params: { notificationId: String(firstDoc._id) },
  });
  assert.equal(repeatMark.statusCode, 200);
  assert.equal(String(firstDoc.readAt), String(firstReadAt));

  const afterOne = await invoke(handlers.unreadCount, {
    user: { _id: CUSTOMER_ID, role: "customer" },
  });
  assert.equal(afterOne.body.unreadCount, 1);

  const markAll = await invoke(handlers.markAllRead, {
    user: { _id: CUSTOMER_ID, role: "customer" },
  });
  assert.equal(markAll.statusCode, 200);
  assert.equal(markAll.body.unreadCount, 0);
  assert.equal(markAll.body.modifiedCount, 1);

  const afterAll = await invoke(handlers.unreadCount, {
    user: { _id: CUSTOMER_ID, role: "customer" },
  });
  assert.equal(afterAll.body.unreadCount, 0);

  const otherCount = await invoke(handlers.unreadCount, {
    user: { _id: OTHER_CUSTOMER_ID, role: "customer" },
  });
  assert.equal(otherCount.body.unreadCount, 1);
});

test("booking updates endpoint returns only guest or owner scoped rows for one booking", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const guestBooking = makeBooking({ user: null });
  const customerBooking = makeBooking({ user: CUSTOMER_ID });
  const otherBooking = makeBooking({ user: OTHER_CUSTOMER_ID });

  await notifyBookingStatusChangedInApp(guestBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });
  await notifyBookingStatusChangedInApp(customerBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });
  await notifyBookingStatusChangedInApp(otherBooking, {
    newStatus: "confirmed",
    previousStatus: "pending",
    actor: "admin",
    ...deps,
  });

  const handler = createBookingUpdatesHandler(model);

  const guestResponse = await invoke(handler, {
    guestBooking: { _id: guestBooking._id },
    accessibleBooking: { _id: guestBooking._id },
  });
  assert.equal(guestResponse.statusCode, 200);
  assert.equal(guestResponse.body.notifications.length, 1);
  assert.equal(guestResponse.body.notifications[0].type, "booking_confirmed");
  assert.equal(guestResponse.body.unreadCount, 1);
  assert.equal(
    guestResponse.body.notifications.every(
      (notification) => notification.role === "guest",
    ),
    true,
  );

  const customerResponse = await invoke(handler, {
    user: { _id: CUSTOMER_ID, role: "customer" },
    accessibleBooking: { _id: customerBooking._id },
  });
  assert.equal(customerResponse.statusCode, 200);
  assert.equal(customerResponse.body.notifications.length, 1);
  assert.equal(customerResponse.body.notifications[0].role, "customer");

  const wrongOwner = await invoke(handler, {
    user: { _id: CUSTOMER_ID, role: "customer" },
    accessibleBooking: { _id: otherBooking._id },
  });
  assert.equal(wrongOwner.statusCode, 200);
  assert.equal(wrongOwner.body.notifications.length, 0);
  assert.equal(wrongOwner.body.unreadCount, 0);

  const unauthenticated = await invoke(handler, {
    accessibleBooking: { _id: guestBooking._id },
  });
  assert.equal(unauthenticated.statusCode, 401);
});

test("notification model persists required fields with a unique immutable dedupe key", async () => {
  const valid = new Notification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "booking_confirmed",
    title: "Booking confirmed",
    message: "Your booking is confirmed",
    booking: new mongoose.Types.ObjectId(),
    bookingNumber: "LCL-1001",
    metadata: { status: "confirmed" },
    dedupeKey: "model-test-1",
  });
  assert.equal(valid.validateSync(), undefined);
  assert.equal(valid.readAt, null);

  const invalidRole = new Notification({
    recipient: CUSTOMER_ID,
    recipientRole: "superuser",
    type: "x",
    title: "x",
    message: "x",
    dedupeKey: "model-test-2",
  });
  assert.ok(invalidRole.validateSync()?.errors?.recipientRole);

  const missingDedupe = new Notification({
    recipient: CUSTOMER_ID,
    recipientRole: "customer",
    type: "x",
    title: "x",
    message: "x",
  });
  assert.ok(missingDedupe.validateSync()?.errors?.dedupeKey);

  const guestRequiresBooking = await createInAppNotification({
    recipient: null,
    recipientRole: "guest",
    type: "x",
    title: "x",
    message: "x",
    dedupeKey: "model-test-3",
    notificationModel: createFakeNotificationModel(),
    allowDisconnected: true,
  });
  assert.equal(guestRequiresBooking, null);
});

test("expiry and cancellation in-app notifications are independent of email/SMS gates", async () => {
  const model = createFakeNotificationModel();
  const deps = makeDeps(model);
  const booking = makeBooking({
    status: "cancelled",
    notificationFlags: {},
    driver: DRIVER_A_ID,
  });

  await notifyBookingCancelled(booking, { cancelledBy: "customer", inApp: deps });
  assert.equal(
    rowsFor(model, ADMIN_ID, "admin").filter((row) => row.type === "booking_cancelled").length,
    1,
  );
  assert.equal(
    rowsFor(model, CUSTOMER_ID, "customer").filter((row) => row.type === "booking_cancelled").length,
    1,
  );
  assert.equal(
    rowsFor(model, DRIVER_A_ID, "driver").filter((row) => row.type === "driver_booking_cancelled").length,
    1,
  );

  const expiredBooking = makeBooking({ status: "expired", notificationFlags: {} });
  await notifyBookingExpiredInApp(expiredBooking, deps);
  assert.equal(
    rowsFor(model, ADMIN_ID, "admin").filter((row) => row.type === "booking_expired").length,
    1,
  );
  assert.equal(
    rowsFor(model, CUSTOMER_ID, "customer").filter((row) => row.type === "booking_expired").length,
    1,
  );
});
