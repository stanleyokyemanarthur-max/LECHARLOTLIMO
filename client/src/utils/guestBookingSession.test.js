import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  clearGuestBookingAccess,
  clearPendingGuestBookingToken,
  createGuestAccessCredential,
  getGuestBookingHeaders,
  loadGuestBookingAccess,
  saveGuestBookingAccess,
} from "./guestBookingSession.js";

const storage = new Map();
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};

const validAccess = () => ({
  bookingId: "0123456789abcdef01234567",
  guestAccessToken: "a".repeat(43),
});

test("guest credentials are stored only in session storage with validated fields", () => {
  clearGuestBookingAccess();
  const access = saveGuestBookingAccess({
    ...validAccess(),
    guestTokenHash: "must-not-be-stored",
  });

  assert.deepEqual(access, {
    version: 1,
    ...validAccess(),
  });
  assert.deepEqual(loadGuestBookingAccess(), access);
  assert.deepEqual(getGuestBookingHeaders(access), {
    Authorization: `Bearer ${access.guestAccessToken}`,
  });
  assert.equal(storage.size, 1);
  assert.equal(
    storage.get("lecharlotlimo.guestBookingAccess").includes("must-not-be-stored"),
    false,
  );
});

test("invalid guest credentials cannot replace a valid session", () => {
  const access = saveGuestBookingAccess(validAccess());
  assert.throws(
    () => saveGuestBookingAccess({ bookingId: "not-an-object-id", guestAccessToken: "short" }),
    /Invalid guest booking access details/,
  );
  assert.deepEqual(loadGuestBookingAccess(), access);
});

test("corrupt guest sessions are rejected and cleared", () => {
  storage.set("lecharlotlimo.guestBookingAccess", "{not-json");
  assert.equal(loadGuestBookingAccess(), null);
  assert.equal(storage.has("lecharlotlimo.guestBookingAccess"), false);
  assert.deepEqual(getGuestBookingHeaders(), {});
});

test("pending guest credentials are unique, hashed, and reusable for the same booking", async () => {
  clearPendingGuestBookingToken();
  const first = await createGuestAccessCredential("booking-key-one");
  const retry = await createGuestAccessCredential("booking-key-one");
  const different = await createGuestAccessCredential("booking-key-two");

  assert.match(first.guestAccessToken, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first.guestAccessToken, different.guestAccessToken);
  assert.equal(retry.guestAccessToken, first.guestAccessToken);
  assert.equal(
    first.guestAccessTokenHash,
    createHash("sha256").update(first.guestAccessToken).digest("hex"),
  );
  assert.equal(
    retry.guestAccessTokenHash,
    first.guestAccessTokenHash,
  );
  assert.equal(
    storage.has("lecharlotlimo.pendingGuestBookingAccess"),
    true,
  );
  assert.equal(
    storage.get("lecharlotlimo.pendingGuestBookingAccess").includes(
      first.guestAccessTokenHash,
    ),
    false,
  );
  clearPendingGuestBookingToken();
});

test("clearing a pending guest credential forces a new capability", async () => {
  clearPendingGuestBookingToken();
  const first = await createGuestAccessCredential("booking-key-retry");
  clearPendingGuestBookingToken();

  assert.equal(storage.has("lecharlotlimo.pendingGuestBookingAccess"), false);
  const replacement = await createGuestAccessCredential("booking-key-retry");
  assert.notEqual(replacement.guestAccessToken, first.guestAccessToken);
  clearPendingGuestBookingToken();
});
