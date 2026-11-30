import mongoose from "mongoose";

const processedStripeEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
    },
    type: {
      type: String,
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    lastError: {
      type: String,
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

const ProcessedStripeEvent =
  mongoose.models.ProcessedStripeEvent ||
  mongoose.model("ProcessedStripeEvent", processedStripeEventSchema);

export default ProcessedStripeEvent;
