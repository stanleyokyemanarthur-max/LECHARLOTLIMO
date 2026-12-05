import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createState, consumeState } from "../lib/oauthState.js";
import { encryptToken, decryptToken } from "../lib/tokenCrypto.js";
import { resolvePublicReviews } from "../lib/googleReviews.js";

describe("OAuth state", () => {
  it("rejects missing/invalid/reused state", () => {
    assert.equal(consumeState(undefined), null);
    assert.equal(consumeState("not-a-real-state"), null);
    const s = createState("admin-1");
    assert.ok(consumeState(s));
    assert.equal(consumeState(s), null); // reused
  });
});

describe("Token encryption", () => {
  it("round-trips when key configured", () => {
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "0".repeat(64);
    const ct = encryptToken("secret-token");
    assert.notEqual(ct, "secret-token");
    assert.equal(decryptToken(ct), "secret-token");
    delete process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  });
});

describe("Public resolver disconnected", () => {
  it("returns sanitized disconnected state", async () => {
    const prev = process.env.GOOGLE_REVIEW_LOCATION_ID;
    delete process.env.GOOGLE_REVIEW_LOCATION_ID;
    const data = await resolvePublicReviews();
    assert.equal(data.connected, false);
    assert.equal(data.reviews.length, 0);
    assert.equal("lastError" in data, false);
    if (prev === undefined) delete process.env.GOOGLE_REVIEW_LOCATION_ID;
    else process.env.GOOGLE_REVIEW_LOCATION_ID = prev;
  });
});
