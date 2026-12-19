import mongoose from "mongoose";
import { BOOKING_SERVICE_KEYS } from "../config/bookingServices.js";

const bookingSchema = new mongoose.Schema(
  {
    // =========================
    // CUSTOMER
    // =========================

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    guestDetails: {
      fullName: {
        type: String,
        trim: true,
        default: null,
        maxlength: 120,
      },
      email: {
        type: String,
        trim: true,
        lowercase: true,
        default: null,
        maxlength: 254,
      },
      phone: {
        type: String,
        trim: true,
        default: null,
        maxlength: 32,
      },
    },

    guestTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    guestAccessExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },

    guestAccessRevokedAt: {
      type: Date,
      default: null,
      select: false,
    },

    // =========================
    // DRIVER
    // =========================

    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    driverAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      select: false,
    },

    driverStatus: {
      type: String,
      enum: [
        "unassigned",
        "assigned",
        "picked_up",
        "enroute",
        "completed",
      ],
      default: "unassigned",
    },

    // =========================
    // VEHICLE
    // =========================

    car: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Car",
      required: true,
      index: true,
    },

    carSnapshot: {
      name: String,
      category: String,
      type: { type: String },
      image: String,

      pricePerMile: {
        type: Number,
        required: true,
      },

      rateMultiplier: {
        type: Number,
        default: 1,
      },

      totalUnits: {
        type: Number,
        default: 1,
      },

      fleetKey: {
        type: String,
        required: true,
        index: true,
      },
    },

    // =========================
    // TRIP DETAILS
    // =========================

    serviceType: {
      type: String,
      enum: BOOKING_SERVICE_KEYS,
      default: "general",
      index: true,
    },

    tripType: {
      type: String,
      enum: ["oneWay", "roundTrip"],
      default: "oneWay",
      index: true,
    },

    pickupLocation: {
      type: String,
      required: true,
    },

    dropoffLocation: {
      type: String,
      required: true,
    },

    pickupDate: {
      type: Date,
      required: true,
      index: true,
    },

    dropoffDate: {
      type: Date,
      required: true,
      index: true,
    },
    pickupIsAirport: {
      type: Boolean,
      default: false,
    },

    dropoffIsAirport: {
      type: Boolean,
      default: false,
    },

    // outbound flight
    flightNumber: {
      type: String,
      default: null,
    },

    specialRequests: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    passengers: {
      type: Number,
      default: 1,
    },

    luggage: {
      type: Number,
      default: 0,
    },

    distance: {
      type: Number,
      required: true,
    },

    totalDistance: {
      type: Number,
      default: 0,
    },

    returnDistance: {
      type: Number,
      default: 0,
    },

    // =========================
    // ROUND TRIP
    // =========================

    returnTrip: {
      pickupLocation: {
        type: String,
        default: null,
      },

      dropoffLocation: {
        type: String,
        default: null,
      },

      pickupDate: {
        type: Date,
        default: null,
      },

      dropoffDate: {
        type: Date,
        default: null,
      },
      pickupIsAirport: {
        type: Boolean,
        default: false,
      },

      dropoffIsAirport: {
        type: Boolean,
        default: false,
      },

      distance: {
        type: Number,
        default: 0,
      },

      flightNumber: {
        type: String,
        default: null,
      },
    },

    // =========================
    // PRICING
    // =========================

    totalPrice: {
      type: Number,
      default: null,
    },

    pricing: {
      outboundFare: {
        type: Number,
        default: 0,
      },

      returnFare: {
        type: Number,
        default: 0,
      },

      outboundDistance: {
        type: Number,
        default: 0,
      },

      returnDistance: {
        type: Number,
        default: 0,
      },
    },

    pricingLocked: {
      type: Boolean,
      default: false,
    },

    // =========================
    // PAYMENT
    // =========================

    paymentStatus: {
      type: String,
      enum: [
        "unquoted",
        "quoted",
        "awaiting_payment",
        "processing",
        "paid",
        "failed",
        "refunded",
        "cancelled",
        "expired",
      ],
      default: "unquoted",
      index: true,
    },

    paymentProvider: {
      type: String,
      enum: ["stripe", "paypal", null],
      default: null,
    },

    paymentProviderAttemptId: {
      type: String,
      default: null,
    },

    paymentProviderClaimedAt: {
      type: Date,
      default: null,
    },

    isPaid: {
      type: Boolean,
      default: false,
    },

    holdExpiresAt: {
      type: Date,
      default: null,
    },

    checkoutStartedAt: {
      type: Date,
      default: null,
    },

    checkoutExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },

    expiredAt: {
      type: Date,
      default: null,
    },

    paymentReceivedAt: {
      type: Date,
      default: null,
    },

    lastPaymentReconciledAt: {
      type: Date,
      default: null,
      select: false,
    },

    latePayment: {
      type: Boolean,
      default: false,
    },

    requiresPaymentReview: {
      type: Boolean,
      default: false,
    },

    paymentProviderTransactionId: {
      type: String,
      default: null,
      select: false,
    },

    stripeSessionId: {
      type: String,
      default: null,
      index: true,
    },

    paypalOrderId: {
      type: String,
      default: null,
      index: true,
    },

    paypalOrderRequestId: {
      type: String,
      default: null,
    },

    paypalCaptureAttemptId: {
      type: String,
      default: null,
    },

    paypalCaptureStartedAt: {
      type: Date,
      default: null,
    },

    paypalCaptureRequestId: {
      type: String,
      default: null,
    },

    paypalCaptureCompletedAt: {
      type: Date,
      default: null,
    },

    paypalCaptureId: {
      type: String,
      default: null,
      select: false,
    },

    paypalCaptureAmount: {
      type: Number,
      default: null,
      select: false,
    },

    paypalCaptureCurrency: {
      type: String,
      default: null,
      select: false,
    },

    // =========================
    // REWARDS
    // =========================

    freeReason: {
      type: String,
      enum: ["reward", "admin", null],
      default: null,
    },

    reward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reward",
      default: null,
    },

    // =========================
    // AVAILABILITY
    // =========================

    fleetKey: {
      type: String,
      required: true,
      index: true,
    },

    // =========================
    // BOOKING STATUS
    // =========================

    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "enroute",
        "completed",
        "cancelled",
        "expired",
      ],
      default: "pending",
      index: true,
    },

    // =========================
    // NOTIFICATIONS
    // =========================

    notificationFlags: {
      bookingConfirmedNotifiedUser: {
        type: Boolean,
        default: false,
      },

      enrouteNotifiedUser: {
        type: Boolean,
        default: false,
      },

      completedNotifiedUser: {
        type: Boolean,
        default: false,
      },

      expiredNotifiedUser: {
        type: Boolean,
        default: false,
      },

      expiryNotificationClaimedAt: {
        type: Date,
        default: null,
      },

      paymentReceivedNotifiedUser: {
        type: Boolean,
        default: false,
      },

      paymentReceivedNotifiedAdmin: {
        type: Boolean,
        default: false,
      },

      bookingCreatedNotifiedAdmin: {
        type: Boolean,
        default: false,
      },

      bookingCreatedNotifiedUser: {
        type: Boolean,
        default: false,
      },

      cancellationNotifiedUser: {
        type: Boolean,
        default: false,
      },

      cancellationNotifiedAdmin: {
        type: Boolean,
        default: false,
      },

      paymentFailedNotifiedUser: {
        type: Boolean,
        default: false,
      },

      paymentFailedNotifiedAdmin: {
        type: Boolean,
        default: false,
      },
    },
  },
  {
    timestamps: true,
  }
);

// ===================================
// PERFORMANCE INDEXES
// ===================================

bookingSchema.index({
  status: 1,
  fleetKey: 1,
  pickupDate: 1,
  dropoffDate: 1,
});

bookingSchema.index({
  status: 1,
  fleetKey: 1,
  "returnTrip.pickupDate": 1,
  "returnTrip.dropoffDate": 1,
});

bookingSchema.index({ status: 1, checkoutExpiresAt: 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });

bookingSchema.index(
  { guestTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { guestTokenHash: { $type: "string" } },
  }
);
bookingSchema.index({ guestAccessExpiresAt: 1 });
bookingSchema.index({ guestAccessRevokedAt: 1 });

bookingSchema.pre("validate", function validateGuestIdentity(next) {
  if (this.user) {
    const hasGuestDetails = [
      this.guestDetails?.fullName,
      this.guestDetails?.email,
      this.guestDetails?.phone,
    ].some(Boolean);

    if (
      hasGuestDetails ||
      this.guestTokenHash ||
      this.guestAccessExpiresAt ||
      this.guestAccessRevokedAt
    ) {
      return next(new Error("Registered bookings cannot contain guest access data"));
    }
    return next();
  }

  const { fullName, email, phone } = this.guestDetails || {};
  if (!fullName || fullName.trim().length < 2) {
    return next(new Error("Guest full name is required"));
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return next(new Error("Valid guest email is required"));
  }
  if (!phone || phone.replace(/\D/g, "").length < 7) {
    return next(new Error("Valid guest phone is required"));
  }
  if (!this.guestTokenHash || !this.guestAccessExpiresAt) {
    return next(new Error("Guest access credential is required"));
  }
  if (this.reward) {
    return next(new Error("Guest bookings cannot use registered-user rewards"));
  }

  return next();
});

const Booking =
  mongoose.models.Booking ||
  mongoose.model("Booking", bookingSchema);

export default Booking;