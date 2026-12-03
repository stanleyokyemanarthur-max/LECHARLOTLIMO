import assert from "node:assert/strict";
import test from "node:test";
import { buildAdminDashboardMetricsPipeline } from "../services/adminDashboardMetrics.js";

const matchesQuery = (document, query) =>
  Object.entries(query).every(([field, condition]) => {
    if (field === "$or") {
      return condition.some((clause) => matchesQuery(document, clause));
    }

    if (
      condition &&
      typeof condition === "object" &&
      !Array.isArray(condition)
    ) {
      return Object.entries(condition).every(([operator, operand]) => {
        const value = document[field];
        switch (operator) {
          case "$gt":
            return value > operand;
          case "$in":
            return operand.includes(value);
          case "$ne":
            return value !== operand;
          case "$nin":
            return !operand.includes(value);
          default:
            throw new Error(`Unsupported query operator in test: ${operator}`);
        }
      });
    }

    return document[field] === condition;
  });

test("revenue metrics follow the verified paid-state rule without double counting", () => {
  const [facet] = buildAdminDashboardMetricsPipeline(new Date(0));
  const bookings = [
    { _id: "paid", status: "confirmed", paymentStatus: "paid", isPaid: true, totalPrice: 100 },
    { _id: "paid-status-only", status: "confirmed", paymentStatus: "paid", isPaid: false, totalPrice: 110 },
    { _id: "paid-flag-only", status: "confirmed", paymentStatus: "failed", isPaid: true, totalPrice: 120 },
    { _id: "awaiting", status: "pending", paymentStatus: "awaiting_payment", isPaid: false, totalPrice: 130 },
    { _id: "failed", status: "pending", paymentStatus: "failed", isPaid: false, totalPrice: 140 },
    { _id: "quoted", status: "pending", paymentStatus: "quoted", isPaid: false, totalPrice: 150 },
    { _id: "cancelled-booking", status: "cancelled", paymentStatus: "paid", isPaid: true, totalPrice: 160 },
    { _id: "expired-booking", status: "expired", paymentStatus: "awaiting_payment", isPaid: false, totalPrice: 170 },
    { _id: "expired-payment", status: "pending", paymentStatus: "expired", isPaid: false, totalPrice: 180 },
    { _id: "cancelled-payment", status: "pending", paymentStatus: "cancelled", isPaid: false, totalPrice: 190 },
    { _id: "refunded", status: "completed", paymentStatus: "refunded", isPaid: false, totalPrice: 200 },
    { _id: "refunded-flag-conflict", status: "completed", paymentStatus: "refunded", isPaid: true, totalPrice: 210 },
  ];
  const collectedMatch = facet.$facet.collected[0].$match;
  const outstandingMatch = facet.$facet.outstanding[0].$match;
  const collected = bookings.filter((booking) =>
    matchesQuery(booking, collectedMatch),
  );
  const outstanding = bookings.filter((booking) =>
    matchesQuery(booking, outstandingMatch),
  );

  assert.deepEqual(
    collected.map(({ _id }) => _id),
    ["paid", "paid-status-only", "paid-flag-only"],
  );
  assert.deepEqual(
    outstanding.map(({ _id }) => _id),
    ["awaiting", "failed"],
  );
  assert.equal(collected.reduce((sum, booking) => sum + booking.totalPrice, 0), 330);
  assert.equal(outstanding.reduce((sum, booking) => sum + booking.totalPrice, 0), 270);
  assert.deepEqual(
    collected.filter((booking) =>
      outstanding.some((item) => item._id === booking._id),
    ),
    [],
  );
  assert.equal(facet.$facet.collected[1].$group.count.$sum, 1);
  assert.equal(facet.$facet.outstanding[1].$group.count.$sum, 1);
});

test("booking trend is bounded by the supplied start date and groups by UTC day", () => {
  const trendStart = new Date("2026-03-01T00:00:00.000Z");
  const [facet] = buildAdminDashboardMetricsPipeline(trendStart);
  const [match, group] = facet.$facet.bookingTrend;

  assert.equal(match.$match.createdAt.$gte, trendStart);
  assert.equal(group.$group._id.$dateToString.timezone, "UTC");
});
