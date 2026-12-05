import cron from "node-cron";
import { fetchAndCacheReviews } from "../lib/googleReviews.js";

let task = null;

/**
 * Scheduled job that refreshes cached Google Business Profile reviews once per day.
 * Only schedules when Google credentials are configured; otherwise it is a no-op.
 */
export function startGoogleReviewsRefreshJob() {
  if (
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_REVIEW_LOCATION_ID
  ) {
    console.log(
      "ℹ️ Google Reviews refresh job skipped: Google credentials not configured"
    );
    return;
  }

  // Run every day at 02:00 server time.
  task = cron.schedule("0 2 * * *", async () => {
    try {
      await fetchAndCacheReviews(process.env.GOOGLE_REVIEW_LOCATION_ID);
      console.log("✅ Google Reviews refreshed via scheduled job");
    } catch (err) {
      console.error("❌ Google Reviews scheduled refresh failed:", err.message);
    }
  });

  console.log("⏰ Google Reviews refresh job scheduled (daily 02:00)");
}

export function stopGoogleReviewsRefreshJob() {
  if (task) {
    task.stop();
    task = null;
  }
}
