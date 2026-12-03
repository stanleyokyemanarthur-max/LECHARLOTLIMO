import assert from "node:assert/strict";
import test from "node:test";
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import { getFleetAvailability } from "../controllers/carController.js";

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

test("fleet availability only exposes selectable vehicles and preserves capacity data", async (t) => {
  const cars = [
    {
      _id: "available-car",
      status: "available",
      fleetKey: "available-fleet",
      totalUnits: 2,
    },
    {
      _id: "unavailable-car",
      status: "unavailable",
      fleetKey: "unavailable-fleet",
      totalUnits: 1,
    },
    {
      _id: "legacy-car",
      fleetKey: "legacy-fleet",
      totalUnits: 2,
    },
  ];

  t.mock.method(Car, "find", () => ({
    lean: async () => cars,
  }));
  t.mock.method(Booking, "find", () => ({
    select() {
      return this;
    },
    lean: async () => [{ fleetKey: "available-fleet" }],
  }));

  const response = makeResponse();
  await getFleetAvailability(
    {
      query: {
        from: "2027-01-01T10:00:00.000Z",
        to: "2027-01-01T11:00:00.000Z",
      },
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(
    response.body.map(({ _id }) => _id),
    ["available-car", "legacy-car"],
  );
  assert.equal(response.body[0].availableUnits, 1);
  assert.equal(response.body[1].availableUnits, 2);
});
