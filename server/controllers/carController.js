import Car from "../models/Car.js";
import mongoose from "mongoose";
import {
  getFleetUsageForInterval,
  lockFleetAvailabilityKeys,
  runWithTransactionRetry,
} from "../services/bookingAvailability.js";

// ✅ Allowed fields for updates
const CAR_UPDATE_FIELDS = [
  "name",
  "type",
  "seats",
  "transmission",
  "fuel",
  "speed",
  "perMileRate",
  "rateMultiplier",
  "totalUnits",
  "description",
  "status",
  "fleetKey",
];

export const createCar = async (req, res) => {
  console.log("Incoming fleetKey:", req.body.fleetKey);
  try {
    const {
      name,
      type,
      seats,
      transmission,
      fuel,
      speed,
      perMileRate,
      totalUnits,
      status,
      fleetKey,
    } = req.body;

    if (!name || !type || !perMileRate || !fleetKey) {
      return res.status(400).json({ message: "Name, type, perMileRate, and fleetKey are required" });
    }

    const newCar = new Car({
      name,
      type,
      seats: Number(seats),
      transmission,
      fuel,
      speed,
      perMileRate: Number(perMileRate),
      rateMultiplier: Number(req.body.rateMultiplier ?? 1),

      totalUnits: Number(req.body.totalUnits ?? 1),
      fleetKey,
      status: status || "available",

      image: req.file?.path,
    });

    await newCar.save();
    res.status(201).json(newCar);
  } catch (err) {
    console.error("Create car error:", err);
    res.status(500).json({ message: "Error creating car", error: err.message });
  }
};

export const getCars = async (req, res) => {
  try {
    const cars = await Car.find();
    res.json(cars);
  } catch (err) {
    console.error("Get cars error:", err);
    res.status(500).json({ message: "Error fetching cars" });
  }
};

export const getCar = async (req, res) => {
  try {
    const car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ message: "Car not found" });
    res.json(car);
  } catch (err) {
    console.error("Get car error:", err);
    res.status(500).json({ message: "Error fetching car" });
  }
};

export const updateCar = async (req, res) => {
  let session;
  try {
    const candidateCar = await Car.findById(req.params.id);
    if (!candidateCar) return res.status(404).json({ message: "Car not found" });
    const requestedFleetKey =
      req.body.fleetKey === undefined
        ? candidateCar.fleetKey
        : req.body.fleetKey;
    const fleetKeys = [candidateCar.fleetKey, requestedFleetKey];
    let updatedCar;

    session = await mongoose.startSession();
    await runWithTransactionRetry(session, async () => {
      await lockFleetAvailabilityKeys(fleetKeys, session);

      const car = await Car.findById(req.params.id).session(session);
      if (!car) {
        throw Object.assign(new Error("Car not found"), { statusCode: 404 });
      }
      if (car.fleetKey !== candidateCar.fleetKey) {
        throw Object.assign(
          new Error("Vehicle fleet changed while updating. Refresh and retry."),
          { statusCode: 409 },
        );
      }

      CAR_UPDATE_FIELDS.forEach((field) => {
        if (req.body[field] !== undefined) car[field] = req.body[field];
      });

      if (req.file) car.image = req.file.path;
      updatedCar = await car.save({ session });
    });
    res.json(updatedCar);
  } catch (err) {
    console.error("Update car error:", err);
    const statusCode = err.statusCode || 500;
    res.status(statusCode).json({
      message: statusCode === 500 ? "Error updating car" : err.message,
      error: err.message,
    });
  } finally {
    if (session) await session.endSession();
  }
};

export const deleteCar = async (req, res) => {
  try {
    const car = await Car.findByIdAndDelete(req.params.id);
    if (!car) return res.status(404).json({ message: "Car not found" });
    res.json({ message: "Car deleted successfully" });
  } catch (err) {
    console.error("Delete car error:", err);
    res.status(500).json({ message: "Error deleting car" });
  }
};


export const getFleetAvailability = async (req, res) => {
  try {
    const { from, to } = req.query;

    if (!from || !to) {
      return res.status(400).json({ message: "Missing date range" });
    }

    const start = new Date(from);
    const end = new Date(to);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      return res.status(400).json({ message: "Invalid date range" });
    }
    if (end <= start) {
      return res.status(400).json({ message: "End date must be after start date" });
    }

    const [cars, fleetUsage] = await Promise.all([
      Car.find().lean(),
      getFleetUsageForInterval({ start, end }),
    ]);

    const result = cars
      .filter((car) => car.status !== "unavailable")
      .map((car) => {
        const used = fleetUsage.get(car.fleetKey) || 0;
        const availableUnits = Math.max(0, Number(car.totalUnits) - used);

        return {
          ...car,
          usedUnits: used,
          availableUnits,
          isSoldOut: availableUnits === 0,
        };
      });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
// export const getAvailableCars = async (req, res) => {
//   try {
//     const { from, to } = req.query;

//     if (!from || !to) {
//       return res.status(400).json({ message: "Missing date range" });
//     }

//     const start = new Date(from);
//     const end = new Date(to);

//     const activeStatuses = ["pending", "confirmed", "enroute"];

//     // 1. get all cars
//     const cars = await Car.find({ status: "available" }).lean();

//     // 2. get overlapping bookings ONLY for time window
//     const bookings = await Booking.find({
//       status: { $in: activeStatuses },
//       pickupDate: { $lt: end },
//       dropoffDate: { $gt: start },
//       car: { $ne: null },
//     }).lean();

//     // 3. count bookings per car
//     const bookingMap = new Map();

//     for (const b of bookings) {
//       const id = String(b.car);
//       bookingMap.set(id, (bookingMap.get(id) || 0) + 1);
//     }

//     // 4. compute availability correctly
//     const result = cars.map((car) => {
//       const booked = bookingMap.get(String(car._id)) || 0;

//       const availableUnits = Math.max(0, car.totalUnits - booked);

//       return {
//         ...car,
//         bookedUnits: booked,
//         availableUnits,
//         isSoldOut: availableUnits === 0,
//       };
//     });

//     return res.json(result);
//   } catch (err) {
//     console.error(err);
//     return res.status(500).json({ message: "Failed to fetch cars" });
//   }
// };