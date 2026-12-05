import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolvePublicReviews } from "../lib/googleReviews.js";

describe("Google Business Profile Reviews — public resolver (disconnected foundation)", () => {
  it("returns a safe disconnected state when no Google location is configured", async () => {
    const previous = process.env.GOOGLE_REVIEW_LOCATION_ID;
    delete process.env.GOOGLE_REVIEW_LOCATION_ID;
    try {
      const data = await resolvePublicReviews();

      assert.equal(data.connected, false);
      assert.equal(Array.isArray(data.reviews), true);
      assert.equal(data.reviews.length, 0);
      assert.equal(data.fromCache, false);
      assert.equal(data.averageRating, 0);
      assert.equal(data.totalReviewCount, 0);
      assert.ok(typeof data.message === "string" && data.message.length > 0);
    } finally {
      if (previous === undefined) {
        delete process.env.GOOGLE_REVIEW_LOCATION_ID;
      } else {
        process.env.GOOGLE_REVIEW_LOCATION_ID = previous;
      }
    }
  });
});
