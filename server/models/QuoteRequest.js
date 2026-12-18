// server/models/QuoteRequest.js
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { BOOKING_SERVICE_KEYS } from "../config/bookingServices.js";

export const QUOTE_STATUSES = ["new", "contacted", "quoted", "converted", "closed"];

export const generateQuoteNumber = (now = new Date()) => {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `QR-${year}${month}-${suffix}`;
};

const quoteRequestSchema = new mongoose.Schema(
  {
    quoteNumber: {
      type: String,
      unique: true,
      index: true,
      default: () => generateQuoteNumber(),
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    serviceType: {
      type: String,
      required: true,
      enum: BOOKING_SERVICE_KEYS,
      default: "general",
      index: true,
    },
    serviceLabel: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },
    pickupLocation: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },
    dropoffLocation: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },
    eventDate: {
      type: Date,
      required: true,
      index: true,
    },
    estimatedDuration: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    passengers: {
      type: Number,
      min: 1,
      max: 100,
      default: null,
    },
    additionalInfo: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    status: {
      type: String,
      enum: QUOTE_STATUSES,
      default: "new",
      index: true,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    contactedAt: {
      type: Date,
      default: null,
    },
    quotedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

quoteRequestSchema.index({ status: 1, createdAt: -1 });

const QuoteRequest =
  mongoose.models.QuoteRequest ||
  mongoose.model("QuoteRequest", quoteRequestSchema);

export default QuoteRequest;
