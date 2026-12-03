import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Car from "../models/Car.js";
import FleetAvailabilityLock from "../models/FleetAvailabilityLock.js";
import { createCar, updateCar } from "../controllers/carController.js";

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

test("fleet creation persists the submitted availability and fleet key", async (t) => {
  let savedCar;
  t.mock.method(Car.prototype, "save", async function save() {
    savedCar = this;
    return this;
  });
  const response = makeResponse();

  await createCar(
    {
      body: {
        name: "Local test vehicle",
        type: "SUV",
        seats: "4",
        transmission: "Automatic",
        fuel: "Hybrid",
        perMileRate: "5",
        fleetKey: "local-test-fleet",
        status: "unavailable",
      },
      file: { path: "local-test-vehicle.jpg" },
    },
    response,
  );

  assert.equal(response.statusCode, 201);
  assert.equal(savedCar.fleetKey, "local-test-fleet");
  assert.equal(savedCar.status, "unavailable");
});

test("fleet updates lock both fleet keys in stable order through the existing API", async (t) => {
  const car = {
    fleetKey: "old-fleet",
    status: "available",
    async save() {
      return this;
    },
  };
  const query = Promise.resolve(car);
  query.session = async () => car;
  t.mock.method(Car, "findById", () => query);
  const session = {
    withTransaction: async (operation) => operation(),
    endSession() {},
  };
  t.mock.method(mongoose, "startSession", async () => session);
  const lockedKeys = [];
  t.mock.method(FleetAvailabilityLock, "findOneAndUpdate", async (filter) => {
    lockedKeys.push(filter.fleetKey);
    return {};
  });
  const response = makeResponse();

  await updateCar(
    {
      params: { id: "local-test-car" },
      body: { fleetKey: "new-fleet", status: "unavailable" },
    },
    response,
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.fleetKey, "new-fleet");
  assert.equal(response.body.status, "unavailable");
  assert.deepEqual(lockedKeys, ["new-fleet", "old-fleet"]);
});
