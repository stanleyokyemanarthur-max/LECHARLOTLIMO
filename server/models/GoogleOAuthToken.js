import mongoose from "mongoose";

/**
 * Singleton store for Pierre's Google Business Profile OAuth 2.0 tokens.
 *
 * SECURITY NOTE:
 * - accessToken / refreshToken are server-only and are NEVER sent to the frontend.
 * - In a production deployment these should be encrypted at rest (field-level
 *   encryption or a secrets manager). This foundation stores them in MongoDB
 *   so Pierre can authorize once and the integration keeps working.
 */
const googleOAuthTokenSchema = new mongoose.Schema(
  {
    accessToken: { type: String },
    refreshToken: { type: String },
    expiryDate: { type: Date },
    scope: { type: String },
    tokenType: { type: String, default: "Bearer" },
    authorizedAt: { type: Date },
    locationId: { type: String },
  },
  { timestamps: true }
);

const GoogleOAuthToken =
  mongoose.models.GoogleOAuthToken ||
  mongoose.model("GoogleOAuthToken", googleOAuthTokenSchema);

export default GoogleOAuthToken;
