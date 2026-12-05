import axios from "axios";
import { GoogleReview, GoogleReviewStats } from "../models/GoogleReview.js";
import GoogleOAuthToken from "../models/GoogleOAuthToken.js";
import { encryptToken, decryptToken, isEncryptionConfigured } from "./tokenCrypto.js";

/**
 * Google Business Profile Reviews integration.
 *
 * Uses the officially supported Google Business Profile API (mybusiness.googleapis.com/v4)
 * and OAuth 2.0. Reviews are fetched for a verified location, then cached in MongoDB so the
 * frontend never calls Google directly and credentials never reach the browser.
 *
 * Required environment variables (set by Pierre; never modified here):
 *   GOOGLE_CLIENT_ID          OAuth client id (Google Cloud Console)
 *   GOOGLE_CLIENT_SECRET      OAuth client secret
 *   GOOGLE_REDIRECT_URI       OAuth redirect uri, e.g. https://api.example.com/api/reviews/callback
 *   GOOGLE_REVIEW_LOCATION_ID Full location resource name, e.g. accounts/123/locations/456
 *
 * Supported OAuth scope (official):
 *   https://www.googleapis.com/auth/business.manage
 */

const GOOGLE_API_BASE = "https://mybusiness.googleapis.com/v4";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";

const BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";

// Cache freshness window: 24 hours
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/** Extract the review id tail from a Google review resource name. */
function reviewIdFromName(name) {
  if (!name) return null;
  const marker = "/reviews/";
  const idx = name.lastIndexOf(marker);
  return idx === -1 ? null : name.substring(idx + marker.length);
}

/** Get the single stored OAuth token record (Pierre's account). */
async function getStoredToken() {
  return GoogleOAuthToken.findOne().sort({ updatedAt: -1 });
}

/**
 * Refresh an expired access token using the stored refresh token.
 * Returns a fresh access token.
 */
async function refreshAccessToken(stored) {
  const clientId = requiredEnv("GOOGLE_CLIENT_ID");
  const clientSecret = requiredEnv("GOOGLE_CLIENT_SECRET");
  const refreshToken = decryptToken(stored.refreshToken);
  if (!refreshToken) {
    throw new Error("No Google refresh token stored");
  }

  const response = await axios.post(
    OAUTH_TOKEN_URL,
    null,
    {
      params: {
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }
  );

  const { access_token, refresh_token, expires_in } = response.data || {};
  if (!access_token) {
    throw new Error("Google token refresh returned no access token");
  }

  const expiryDate = new Date(Date.now() + (Number(expires_in) || 3600) * 1000);

  stored.accessToken = encryptToken(access_token);
  stored.expiryDate = expiryDate;
  if (refresh_token) {
    stored.refreshToken = encryptToken(refresh_token);
  }
  await stored.save();

  return access_token;
}

/**
 * Resolve a usable Google access token.
 * Returns null when no OAuth tokens have been stored yet (disconnected state).
 */
async function getAccessToken() {
  const stored = await getStoredToken();
  if (!stored) return null;

  const needsRefresh =
    !stored.accessToken ||
    !stored.expiryDate ||
    new Date() >= new Date(stored.expiryDate);

  if (needsRefresh) {
    return refreshAccessToken(stored);
  }

  return decryptToken(stored.accessToken);
}

/**
 * Fetch a page of reviews directly from the Google Business Profile API.
 * Throws when not authorized or when the API responds with an error.
 */
async function fetchReviewsFromGoogle(locationId) {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error("Google Business Profile is not authorized");
  }

  const parent = requiredEnv("GOOGLE_REVIEW_LOCATION_ID");

  const response = await axios.get(`${GOOGLE_API_BASE}/${parent}/reviews`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    params: { pageSize: 50, orderBy: "updateTime desc" },
    timeout: 20000,
  });

  return response.data || {};
}

/**
 * Upsert fetched reviews into the cache and update aggregate stats.
 */
async function upsertReviews(locationId, googleResponse) {
  const reviews = Array.isArray(googleResponse.reviews) ? googleResponse.reviews : [];

  const validReviews = reviews.filter(
    (r) => r.comment || (r.rating && Number(r.rating) > 0)
  );

  if (validReviews.length) {
    const ops = validReviews.map((r) => ({
      updateOne: {
        filter: { reviewId: reviewIdFromName(r.name), locationId },
        update: {
          $set: {
            authorName:
              r.reviewer && r.reviewer.displayName
                ? r.reviewer.displayName
                : "Google User",
            authorProfilePhotoUrl:
              r.reviewer && r.reviewer.profilePhotoUrl
                ? r.reviewer.profilePhotoUrl
                : null,
            rating: Number(r.rating) || 0,
            text: r.comment || "",
            createTime: r.createTime ? new Date(r.createTime) : null,
            updateTime: r.updateTime ? new Date(r.updateTime) : null,
            fetchSource: "google_business_profile",
            fetchedAt: new Date(),
          },
        },
        upsert: true,
      },
    }));
    await GoogleReview.bulkWrite(ops);
  }

  const averageRating = Number(googleResponse.averageRating) || 0;
  const totalReviewCount = Number(googleResponse.totalReviewCount) || 0;

  await GoogleReviewStats.findOneAndUpdate(
    { locationId },
    {
      $set: {
        averageRating,
        totalReviewCount,
        lastFetchedAt: new Date(),
        fetchStatus: "success",
        lastError: null,
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * Record a fetch failure in the stats doc so the frontend can show a safe state.
 */
async function recordFetchFailure(locationId, error) {
  await GoogleReviewStats.findOneAndUpdate(
    { locationId },
    {
      $set: {
        lastFetchedAt: new Date(),
        fetchStatus: "failed",
        lastError: error.message || String(error),
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * Fetch fresh reviews from Google and cache them. Returns the cached payload.
 */
export async function fetchAndCacheReviews(locationId) {
  const googleResponse = await fetchReviewsFromGoogle(locationId);
  await upsertReviews(locationId, googleResponse);
  return getCachedReviews(locationId);
}

/**
 * Read cached reviews + stats from MongoDB.
 * Marks the result stale when older than the cache TTL.
 */
export async function getCachedReviews(locationId) {
  const stats = await GoogleReviewStats.findOne({ locationId }).lean();

  const rawReviews = await GoogleReview.find({ locationId })
    .sort({ updateTime: -1, fetchedAt: -1 })
    .lean();

  const isStale =
    !stats ||
    !stats.lastFetchedAt ||
    Date.now() - new Date(stats.lastFetchedAt).getTime() > CACHE_TTL_MS;

  return {
    reviews: rawReviews.map((r) => ({
      id: r.reviewId,
      authorName: r.authorName || "Google User",
      authorProfilePhotoUrl: r.authorProfilePhotoUrl || null,
      rating: Number(r.rating) || 0,
      text: r.text || "",
      createTime: r.createTime ? new Date(r.createTime).toISOString() : null,
      updateTime: r.updateTime ? new Date(r.updateTime).toISOString() : null,
    })),
    averageRating: stats ? Number(stats.averageRating) : 0,
    totalReviewCount: stats ? Number(stats.totalReviewCount) : 0,
    lastFetchedAt: stats ? stats.lastFetchedAt : null,
    isStale,
    connected: stats ? stats.fetchStatus === "success" : false,
  };
}

/**
 * Public read-only resolver used by the GET /api/reviews endpoint.
 * Returns cached reviews when fresh, attempts a live refresh when stale,
 * and degrades gracefully (stale cache or disconnected) when Google is unavailable.
 */
export async function resolvePublicReviews() {
  const locationId = process.env.GOOGLE_REVIEW_LOCATION_ID;

  if (!locationId) {
    return {
      connected: false,
      reviews: [],
      averageRating: 0,
      totalReviewCount: 0,
      lastFetchedAt: null,
      isStale: true,
      message: "Google Business Profile location is not configured",
      fromCache: false,
    };
  }

  const cached = await getCachedReviews(locationId);

  // Avoid hitting Google when Pierre has not authorized OAuth yet.
  const storedToken = await getStoredToken();
  const hasToken = !!(storedToken && (storedToken.accessToken || storedToken.refreshToken));
  if (!hasToken) {
    if (cached.reviews.length) {
      return { ...cached, fromCache: true, lastError: undefined };
    }
    return {
      connected: false,
      reviews: [],
      averageRating: 0,
      totalReviewCount: 0,
      lastFetchedAt: null,
      isStale: true,
      message: "Google Business Profile is not authorized",
      fromCache: false,
    };
  }

  // Fresh cache: serve immediately without calling Google.
  if (!cached.isStale && cached.reviews.length) {
    return { ...cached, fromCache: true };
  }

  // Stale or empty: try a live refresh (only works if Pierre has authorized OAuth).
  try {
    const fresh = await fetchAndCacheReviews(locationId);
    return { ...fresh, fromCache: false };
  } catch (fetchErr) {
    console.error("Google Reviews live fetch failed:", fetchErr.message);

    // Degrade to stale cache if available, otherwise report disconnected.
    if (cached.reviews.length) {
      return {
        ...cached,
        fromCache: true,
        warning: "Showing cached reviews; live refresh unavailable.",
      };
    }

    return {
      connected: false,
      reviews: [],
      averageRating: 0,
      totalReviewCount: 0,
      lastFetchedAt: null,
      isStale: true,
      message: fetchErr.message || "Unable to load Google reviews",
      fromCache: false,
    };
  }
}

/**
 * Build the Google OAuth 2.0 authorization URL for Pierre to consent.
 */
export function buildAuthorizeUrl(redirectUri) {
  const clientId = requiredEnv("GOOGLE_CLIENT_ID");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: BUSINESS_SCOPE,
    access_type: "offline",
    prompt: "consent",
  });
  return `${OAUTH_AUTHORIZE_URL}?${params.toString()}`;
}

/**
 * Exchange an authorization code for access + refresh tokens and store them.
 * Optionally triggers an initial review fetch.
 */
export async function exchangeCodeAndStore({ code, redirectUri, locationId }) {
  const clientId = requiredEnv("GOOGLE_CLIENT_ID");
  const clientSecret = requiredEnv("GOOGLE_CLIENT_SECRET");

  const response = await axios.post(
    OAUTH_TOKEN_URL,
    null,
    {
      params: {
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }
  );

  const { access_token, refresh_token, expires_in, scope } = response.data || {};
  if (!access_token || !refresh_token) {
    throw new Error("Google OAuth token exchange failed");
  }

  const expiryDate = new Date(Date.now() + (Number(expires_in) || 3600) * 1000);

  await GoogleOAuthToken.findOneAndUpdate(
    {},
    {
      $set: {
        accessToken: encryptToken(access_token),
        refreshToken: encryptToken(refresh_token),
        expiryDate,
        scope: scope || BUSINESS_SCOPE,
        tokenType: "Bearer",
        authorizedAt: new Date(),
        locationId: locationId || process.env.GOOGLE_REVIEW_LOCATION_ID,
      },
    },
    { upsert: true, new: true }
  );

  // Best-effort initial review fetch so Pierre sees results right away.
  const resolvedLocationId = locationId || process.env.GOOGLE_REVIEW_LOCATION_ID;
  if (resolvedLocationId) {
    try {
      await fetchAndCacheReviews(resolvedLocationId);
    } catch (err) {
      console.error("Initial Google review fetch after authorization failed:", err.message);
    }
  }

  return { accessToken: access_token, scope };
}
