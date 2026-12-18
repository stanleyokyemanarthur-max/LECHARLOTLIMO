import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import QuoteRequest from "../models/QuoteRequest.js";

process.env.NODE_ENV = "test";
process.env.RESEND_API_KEY = "re_test_services_quotes";
process.env.ADMIN_EMAIL = "";
process.env.CLIENT_URL = "http://localhost:5173";

const [
  {
    BOOKING_SERVICES,
    BOOKING_SERVICE_KEYS,
    QUOTE_ONLY_SERVICE_KEYS,
    getBookingService,
    getBookingServiceLabel,
    isBookableServiceKey,
    normalizeBookingServiceKey,
  },
  { serializeCustomerBooking, serializeStaffBooking },
  { createQuoteRequest, listQuoteRequests, updateQuoteStatus, serializeQuoteRequest },
  { createBooking },
  { normalizeSmsNumber, sendSms, isSmsEnabled },
] = await Promise.all([
  import("../config/bookingServices.js"),
  import("../utils/bookingSerializer.js"),
  import("../controllers/quoteController.js"),
  import("../controllers/bookingController.js"),
  import("../services/smsNotifications.js"),
]);

const makeResponse = () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return response;
};

const futureDate = (days = 14) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

test("service catalog normalizes aliases and marks hourly service as quote-only", () => {
  assert.equal(normalizeBookingServiceKey(undefined), "general");
  assert.equal(normalizeBookingServiceKey(""), "general");
  assert.equal(normalizeBookingServiceKey("wedding-limousine-service"), "weddings");
  assert.equal(normalizeBookingServiceKey("Prom Limousine Service"), "proms");
  assert.equal(normalizeBookingServiceKey("hourly"), "hourly-chauffeur");
  assert.equal(normalizeBookingServiceKey("not-a-service"), null);

  assert.deepEqual(QUOTE_ONLY_SERVICE_KEYS, ["hourly-chauffeur"]);
  assert.equal(isBookableServiceKey("airport-services"), true);
  assert.equal(isBookableServiceKey("hourly-chauffeur"), false);
  assert.equal(getBookingServiceLabel("weddings"), "Wedding Transportation");
  assert.equal(getBookingServiceLabel(undefined), "Chauffeur Service");
  assert.equal(getBookingService("weddings").quoteOnly, false);
  assert.ok(BOOKING_SERVICE_KEYS.includes("airport-services"));
  assert.ok(BOOKING_SERVICES.every((service) => service.key && service.label));
});

test("Booking schema stores validated serviceType and lifecycle notification flags", () => {
  const servicePath = Booking.schema.path("serviceType");
  assert.equal(servicePath.options.default, "general");
  assert.deepEqual(servicePath.options.enum, BOOKING_SERVICE_KEYS);

  for (const flag of [
    "bookingCreatedNotifiedAdmin",
    "bookingCreatedNotifiedUser",
    "cancellationNotifiedUser",
    "paymentFailedNotifiedUser",
    "paymentFailedNotifiedAdmin",
  ]) {
    assert.ok(Booking.schema.path(`notificationFlags.${flag}`), `${flag} missing`);
  }
});

test("booking serializers expose normalized service context", () => {
  const base = {
    _id: "local-booking",
    pickupLocation: "A",
    dropoffLocation: "B",
    serviceType: "wedding-limousine-service",
  };
  const customer = serializeCustomerBooking(base);
  assert.equal(customer.serviceType, "weddings");
  assert.equal(customer.serviceLabel, "Wedding Transportation");

  const staff = serializeStaffBooking({ ...base, serviceType: undefined });
  assert.equal(staff.serviceType, "general");
  assert.equal(staff.serviceLabel, "Chauffeur Service");
});

test("createBooking rejects unknown and quote-only service types", async () => {
  const originalStartSession = mongoose.startSession;
  mongoose.startSession = async () => ({ endSession() {} });

  try {
    const unknownRes = makeResponse();
    await createBooking(
      {
        body: { serviceType: "teleportation" },
        user: { _id: "507f1f77bcf86cd799439011", role: "customer" },
      },
      unknownRes
    );
    assert.equal(unknownRes.statusCode, 400);
    assert.match(unknownRes.body.error, /Unsupported service type/);

    const hourlyRes = makeResponse();
    await createBooking(
      {
        body: { serviceType: "hourly-chauffeur" },
        user: { _id: "507f1f77bcf86cd799439011", role: "customer" },
      },
      hourlyRes
    );
    assert.equal(hourlyRes.statusCode, 400);
    assert.match(hourlyRes.body.error, /quote request/i);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("quote request validation rejects incomplete or invalid submissions", async () => {
  const cases = [
    [{}, /Full name/],
    [{ fullName: "Alex", email: "bad", phone: "123", serviceType: "weddings", eventDate: futureDate() }, /email/i],
    [{ fullName: "Alex", email: "alex@example.com", phone: "123", serviceType: "weddings", eventDate: futureDate() }, /phone/i],
    [{ fullName: "Alex", email: "alex@example.com", phone: "4045551234", serviceType: "nope", eventDate: futureDate() }, /service/i],
    [{ fullName: "Alex", email: "alex@example.com", phone: "4045551234", serviceType: "weddings", eventDate: "2020-01-01" }, /past/i],
    [{ fullName: "Alex", email: "alex@example.com", phone: "4045551234", serviceType: "weddings", eventDate: futureDate(), passengers: 0 }, /Passengers/],
  ];

  const originalCreate = QuoteRequest.create;
  let createCalls = 0;
  QuoteRequest.create = async () => {
    createCalls += 1;
    throw new Error("should not create invalid quote");
  };

  try {
    for (const [body, pattern] of cases) {
      const res = makeResponse();
      await createQuoteRequest({ body }, res);
      assert.equal(res.statusCode, 400);
      assert.match(res.body.error, pattern);
    }
    assert.equal(createCalls, 0);
  } finally {
    QuoteRequest.create = originalCreate;
  }
});

test("valid quote request is stored with service context and explicit non-confirmation", async () => {
  const originalCreate = QuoteRequest.create;
  let createdPayload = null;
  QuoteRequest.create = async (payload) => {
    createdPayload = payload;
    return {
      _id: "507f1f77bcf86cd799439099",
      quoteNumber: "QR-202612-ABC123",
      status: "new",
      ...payload,
    };
  };

  try {
    const res = makeResponse();
    await createQuoteRequest(
      {
        body: {
          fullName: "  Jordan Client ",
          email: "Jordan@Example.com ",
          phone: "404-555-1212",
          serviceType: "hourly",
          pickupLocation: "Hartsfield-Jackson Atlanta International Airport",
          dropoffLocation: "Downtown Atlanta",
          eventDate: futureDate(),
          estimatedDuration: "5 hours",
          passengers: "4",
          additionalInfo: "Need child seat",
        },
      },
      res
    );

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.quoteNumber, "QR-202612-ABC123");
    assert.match(res.body.message, /request only/i);
    assert.equal(res.body.quote.serviceType, "hourly-chauffeur");
    assert.equal(res.body.quote.serviceLabel, "Hourly / As-Directed Chauffeur");
    assert.equal(Object.hasOwn(res.body, "totalPrice"), false);
    assert.equal(Object.hasOwn(res.body.quote, "totalPrice"), false);

    assert.equal(createdPayload.fullName, "Jordan Client");
    assert.equal(createdPayload.email, "jordan@example.com");
    assert.equal(createdPayload.serviceType, "hourly-chauffeur");
    assert.equal(createdPayload.serviceLabel, "Hourly / As-Directed Chauffeur");
    assert.equal(createdPayload.passengers, 4);
    assert.equal(createdPayload.status, "new");
  } finally {
    QuoteRequest.create = originalCreate;
  }
});

test("admin quote listing validates filters and serializes records", async () => {
  const originalFind = QuoteRequest.find;
  try {
    const badRes = makeResponse();
    await listQuoteRequests({ query: { status: "bogus" } }, badRes);
    assert.equal(badRes.statusCode, 400);

    QuoteRequest.find = () => ({
      sort() {
        return this;
      },
      limit() {
        return Promise.resolve([
          {
            _id: "507f1f77bcf86cd799439099",
            quoteNumber: "QR-202612-ABC123",
            fullName: "Jordan Client",
            email: "jordan@example.com",
            phone: "4045551212",
            serviceType: "weddings",
            eventDate: new Date("2026-12-30T00:00:00.000Z"),
            status: "new",
            adminNotes: "Call tomorrow",
          },
        ]);
      },
    });

    const res = makeResponse();
    await listQuoteRequests({ query: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].serviceLabel, "Wedding Transportation");
    assert.equal(res.body[0].quoteNumber, "QR-202612-ABC123");
  } finally {
    QuoteRequest.find = originalFind;
  }
});

test("admin quote status updates enforce statuses and record contact timestamps", async () => {
  const quote = {
    _id: {
      toString: () => "507f1f77bcf86cd799439099",
    },
    quoteNumber: "QR-202612-ABC123",
    status: "new",
    adminNotes: "",
    contactedAt: null,
    quotedAt: null,
    save: async () => {},
  };
  const originalFindById = QuoteRequest.findById;
  QuoteRequest.findById = async (id) =>
    id === "507f1f77bcf86cd799439099" ? quote : null;

  try {
    const invalidRes = makeResponse();
    await updateQuoteStatus(
      { params: { id: "507f1f77bcf86cd799439099" }, body: { status: "done" } },
      invalidRes
    );
    assert.equal(invalidRes.statusCode, 400);

    const badIdRes = makeResponse();
    await updateQuoteStatus({ params: { id: "nope" }, body: { status: "quoted" } }, badIdRes);
    assert.equal(badIdRes.statusCode, 400);

    const missingRes = makeResponse();
    await updateQuoteStatus(
      { params: { id: "507f1f77bcf86cd799439088" }, body: { status: "quoted" } },
      missingRes
    );
    assert.equal(missingRes.statusCode, 404);

    const okRes = makeResponse();
    await updateQuoteStatus(
      {
        params: { id: "507f1f77bcf86cd799439099" },
        body: { status: "quoted", adminNotes: " Sent pricing by email " },
      },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(quote.status, "quoted");
    assert.equal(quote.adminNotes, "Sent pricing by email");
    assert.ok(quote.contactedAt instanceof Date);
    assert.ok(quote.quotedAt instanceof Date);
    assert.equal(okRes.body.quote.status, "quoted");
  } finally {
    QuoteRequest.findById = originalFindById;
  }
});

test("quote serializer keeps public fields and does not invent pricing", () => {
  const serialized = serializeQuoteRequest({
    _id: "507f1f77bcf86cd799439099",
    quoteNumber: "QR-202612-ABC123",
    fullName: "Jordan Client",
    email: "jordan@example.com",
    phone: "4045551212",
    serviceType: "weddings",
    status: "new",
  });
  assert.equal(serialized.serviceLabel, "Wedding Transportation");
  assert.equal(Object.hasOwn(serialized, "totalPrice"), false);
  assert.equal(Object.hasOwn(serialized, "booking"), false);
});

test("SMS helpers normalize US numbers and remain disabled without configuration", async () => {
  assert.equal(normalizeSmsNumber("404-555-1212"), "+14045551212");
  assert.equal(normalizeSmsNumber("+1 (404) 555-1212"), "+14045551212");
  assert.equal(normalizeSmsNumber("12"), null);
  assert.equal(normalizeSmsNumber(""), null);
  assert.equal(isSmsEnabled(), false);

  const result = await sendSms({ to: "+14045551212", body: "Test message" });
  assert.equal(result.sent, false);
  assert.equal(result.reason, "test");
});
