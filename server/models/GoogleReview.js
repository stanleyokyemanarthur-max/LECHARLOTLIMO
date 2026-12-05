import mongoose from "mongoose";

/**
 * Cached Google Business Profile reviews for a location.
 * Populated server-side only; never contains OAuth tokens or credentials.
 */
const googleReviewSchema = new mongoose.Schema(
  {
    locationId: { type: String, required: true, index: true },
    // Google review resource name tail, e.g. the part after "/reviews/"
    reviewId: { type: String, required: true, unique: true, index: true },
    authorName: { type: String, required: true, trim: true },
    authorProfilePhotoUrl: { type: String },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, trim: true },
    createTime: { type: Date },
    updateTime: { type: Date },
    fetchSource: { type: String, default: "google_business_profile" },
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

/**
 * Singleton aggregate stats per location (average rating + total count).
 */
const googleReviewStatsSchema = new mongoose.Schema(
  {
    locationId: { type: String, required: true, unique: true, index: true },
    averageRating: { type: Number, min: 0, max: 5, default: 0 },
    totalReviewCount: { type: Number, default: 0 },
    lastFetchedAt: { type: Date },
    fetchStatus: {
      type: String,
      enum: ["pending", "success", "failed"],
      default: "pending",
    },
    lastError: { type: String },
  },
  { timestamps: true }
);

export const GoogleReview =
  mongoose.models.GoogleReview ||
  mongoose.model("GoogleReview", googleReviewSchema);

export const GoogleReviewStats =
  mongoose.models.GoogleReviewStats ||
  mongoose.model("GoogleReviewStats", googleReviewStatsSchema);
