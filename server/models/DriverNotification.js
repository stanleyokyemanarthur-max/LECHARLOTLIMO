import mongoose from "mongoose";

const driverNotificationSchema = new mongoose.Schema(
  {
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      unique: true,
      immutable: true,
    },
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
    },
    bookingNumber: { type: String, default: null },
    pickupLocation: { type: String, required: true },
    dropoffLocation: { type: String, required: true },
    pickupDate: { type: Date, required: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

driverNotificationSchema.index({ driver: 1, createdAt: -1 });
driverNotificationSchema.index({ driver: 1, readAt: 1, createdAt: -1 });

export default mongoose.model("DriverNotification", driverNotificationSchema);
