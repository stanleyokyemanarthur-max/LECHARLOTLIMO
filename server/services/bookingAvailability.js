import Booking from "../models/Booking.js";
import FleetAvailabilityLock from "../models/FleetAvailabilityLock.js";
import { INITIAL_BOOKING_HOLD_MS } from "./bookingDeadlines.js";

export const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed", "enroute"];

const invalidTrip = (message) =>
  Object.assign(new Error(message), { statusCode: 400 });

const asDate = (value, label) => {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw invalidTrip(`${label} must be a valid date`);
  }
  return date;
};

export const buildTripIntervals = ({
  pickupDate,
  dropoffDate,
  tripType = "oneWay",
  returnTrip,
}) => {
  if (!["oneWay", "roundTrip"].includes(tripType)) {
    throw invalidTrip("Invalid trip type");
  }

  const outboundStart = asDate(pickupDate, "Pickup date");
  const outboundEnd = asDate(dropoffDate, "Dropoff date");
  if (outboundEnd <= outboundStart) {
    throw invalidTrip("Dropoff date must be after pickup date");
  }

  const intervals = [{ start: outboundStart, end: outboundEnd }];

  if (tripType === "roundTrip") {
    const returnStart = asDate(returnTrip?.pickupDate, "Return pickup date");
    const returnEnd = asDate(returnTrip?.dropoffDate, "Return dropoff date");
    if (returnEnd <= returnStart) {
      throw invalidTrip("Return dropoff date must be after return pickup date");
    }
    if (returnStart < outboundEnd) {
      throw invalidTrip("Return pickup must be after the outbound dropoff");
    }
    intervals.push({ start: returnStart, end: returnEnd });
  }

  return intervals;
};

const intervalOverlapFilter = ({ start, end }) => ({
  $or: [
    {
      pickupDate: { $lt: end },
      dropoffDate: { $gt: start },
    },
    {
      "returnTrip.pickupDate": { $lt: end },
      "returnTrip.dropoffDate": { $gt: start },
    },
  ],
});

const activeHoldFilter = (now) => {
  const legacyCutoff = new Date(now.getTime() - INITIAL_BOOKING_HOLD_MS);

  return {
    $or: [
      { status: { $ne: "pending" } },
      { checkoutExpiresAt: { $gt: now } },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: { $gt: now },
      },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: null,
        createdAt: { $gt: legacyCutoff },
      },
    ],
  };
};

export const buildFleetOverlapFilter = ({ fleetKey, intervals, now = new Date() }) => ({
  fleetKey,
  status: { $in: ACTIVE_BOOKING_STATUSES },
  paymentStatus: { $nin: ["expired", "cancelled"] },
  $and: [
    { $or: intervals.map(intervalOverlapFilter) },
    activeHoldFilter(now),
  ],
});

export const lockFleetAvailability = async (fleetKey, session) => {
  try {
    await FleetAvailabilityLock.findOneAndUpdate(
      { fleetKey },
      {
        $setOnInsert: { fleetKey },
        $inc: { lockVersion: 1 },
      },
      { upsert: true, new: true, session }
    );
  } catch (error) {
    if (error.code === 11000) {
      throw Object.assign(new Error("Fleet availability lock contended"), {
        code: 112,
      });
    }
    throw error;
  }
};

export const lockFleetAvailabilityKeys = async (fleetKeys, session) => {
  const keys = [...new Set(fleetKeys.filter(Boolean))].sort();
  for (const fleetKey of keys) {
    await lockFleetAvailability(fleetKey, session);
  }
};

export const countFleetOverlaps = async ({
  fleetKey,
  intervals,
  session,
  now = new Date(),
}) => Booking.countDocuments(
  buildFleetOverlapFilter({ fleetKey, intervals, now })
).session(session);

export const getFleetUsageForInterval = async ({ start, end, now = new Date() }) => {
  const bookings = await Booking.find(
    buildFleetOverlapFilter({
      fleetKey: { $exists: true, $ne: null },
      intervals: [{ start, end }],
      now,
    })
  )
    .select("fleetKey")
    .lean();

  const usage = new Map();
  for (const booking of bookings) {
    const fleetKey = booking.fleetKey;
    if (!fleetKey) continue;
    usage.set(fleetKey, (usage.get(fleetKey) || 0) + 1);
  }
  return usage;
};

const isRetryableTransactionError = (error) =>
  Boolean(error?.hasErrorLabel?.("TransientTransactionError")) ||
  Boolean(error?.hasErrorLabel?.("UnknownTransactionCommitResult")) ||
  [112, 251].includes(error?.code);

export const runWithTransactionRetry = async (session, operation, attempts = 5) => {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await session.withTransaction(operation);
    } catch (error) {
      if (!isRetryableTransactionError(error) || attempt === attempts) throw error;
    }
  }
};
