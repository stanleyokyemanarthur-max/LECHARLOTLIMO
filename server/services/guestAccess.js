import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const GUEST_TOKEN_BYTES = 32;
const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_ACCESS_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const POST_TRIP_ACCESS_WINDOW_MS = 24 * 60 * 60 * 1000;

export const generateGuestAccessToken = () =>
  randomBytes(GUEST_TOKEN_BYTES).toString("base64url");

export const hashGuestAccessToken = (token) =>
  createHash("sha256").update(token, "utf8").digest("hex");

export const isGuestAccessTokenFormat = (token) =>
  typeof token === "string" && GUEST_TOKEN_PATTERN.test(token);

export const guestAccessTokenMatches = (token, storedHash) => {
  if (!isGuestAccessTokenFormat(token) || typeof storedHash !== "string") {
    return false;
  }

  const supplied = Buffer.from(hashGuestAccessToken(token), "hex");
  const stored = Buffer.from(storedHash, "hex");

  return (
    supplied.length === stored.length &&
    timingSafeEqual(supplied, stored)
  );
};

export const getGuestAccessExpiry = (dropoffDate) => {
  const tripEnd = new Date(dropoffDate).getTime();
  const minimumExpiry = Date.now() + DEFAULT_ACCESS_WINDOW_MS;
  const expiry = Number.isFinite(tripEnd)
    ? Math.max(minimumExpiry, tripEnd + POST_TRIP_ACCESS_WINDOW_MS)
    : minimumExpiry;

  return new Date(expiry);
};
