import {
  resolvePublicReviews,
  buildAuthorizeUrl,
  exchangeCodeAndStore,
} from "../lib/googleReviews.js";
import { createState, consumeState } from "../lib/oauthState.js";

export const getReviews = async (req, res) => {
  try {
    const data = await resolvePublicReviews();
    return res.status(200).json(data);
  } catch (err) {
    console.error("Google Reviews getReviews error:", err.message);
    return res.status(500).json({
      connected: false,
      reviews: [],
      averageRating: 0,
      totalReviewCount: 0,
      message: "Unable to load reviews",
      fromCache: false,
    });
  }
};

export const authorize = (req, res) => {
  try {
    const redirectUri = process.env.GOOGLE_REDIRECT_URI;
    if (!redirectUri) {
      return res.status(500).json({
        error: "Google OAuth redirect URI is not configured on the server.",
      });
    }
    const state = createState(req.user?._id?.toString() || req.user?.id);
    const url = buildAuthorizeUrl(redirectUri) + `&state=${encodeURIComponent(state)}`;
    return res.redirect(url);
  } catch (err) {
    console.error("Google Reviews authorize error:", err.message);
    return res.status(500).json({ error: "Unable to start Google authorization" });
  }
};

export const callback = async (req, res) => {
  try {
    const { code, state, error } = req.query;

    if (error) {
      return res
        .status(400)
        .send("<html><body><h2>Google authorization cancelled</h2><p>You can retry connecting Google Business Profile from the website.</p></body></html>");
    }

    const stateEntry = consumeState(state);
    if (!stateEntry) {
      return res.status(400).send("<html><body><h2>Invalid or expired authorization state</h2><p>Please restart the connection flow.</p></body></html>");
    }

    if (!code) {
      return res.status(400).json({ error: "Missing authorization code from Google" });
    }

    const redirectUri = process.env.GOOGLE_REDIRECT_URI;
    const locationId = process.env.GOOGLE_REVIEW_LOCATION_ID;

    if (!redirectUri) {
      return res.status(500).json({ error: "OAuth redirect URI is not configured" });
    }

    await exchangeCodeAndStore({ code, redirectUri, locationId });

    return res.send(`
      <html>
        <body style="font-family:sans-serif;text-align:center;padding:40px;background:#0B0B0B;color:#fff;">
          <h2 style="color:#D4AF37;">Google Business Profile connected</h2>
          <p>Le Charlot Limousine reviews integration is authorized.</p>
          <p>You may close this window and return to the website.</p>
        </body>
      </html>
    `);
  } catch (err) {
    console.error("Google Reviews callback error:", err.message);
    return res.status(500).send(`
      <html>
        <body style="font-family:sans-serif;text-align:center;padding:40px;background:#0B0B0B;color:#fff;">
          <h2 style="color:#D4AF37;">Google authorization failed</h2>
          <p>Please try connecting again.</p>
        </body>
      </html>
    `);
  }
};

export const status = async (req, res) => {
  try {
    const token = await (await import("../models/GoogleOAuthToken.js")).default.findOne().sort({ updatedAt: -1 });
    const authorized = !!(token && (token.accessToken || token.refreshToken));
    return res.json({
      connected: authorized,
      locationConfigured: !!process.env.GOOGLE_REVIEW_LOCATION_ID,
      redirectUriConfigured: !!process.env.GOOGLE_REDIRECT_URI,
      encryptionConfigured: !!process.env.GOOGLE_TOKEN_ENCRYPTION_KEY,
    });
  } catch (err) {
    console.error("Google Reviews status error:", err.message);
    return res.status(500).json({ connected: false, error: "Unable to determine status" });
  }
};
