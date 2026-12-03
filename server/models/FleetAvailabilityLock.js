import mongoose from "mongoose";

const fleetAvailabilityLockSchema = new mongoose.Schema(
  {
    fleetKey: {
      type: String,
      required: true,
      unique: true,
    },
    lockVersion: {
      type: Number,
    },
  },
  { timestamps: true }
);

const FleetAvailabilityLock =
  mongoose.models.FleetAvailabilityLock ||
  mongoose.model("FleetAvailabilityLock", fleetAvailabilityLockSchema);

export default FleetAvailabilityLock;
