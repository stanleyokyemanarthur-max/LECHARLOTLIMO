const STORAGE_KEY = "lecharlotlimo.guestBookingAccess";
const PENDING_STORAGE_KEY = "lecharlotlimo.pendingGuestBookingAccess";
const STORAGE_VERSION = 1;
const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const BOOKING_ID_PATTERN = /^[a-f\d]{24}$/i;
let pendingAccess = null;

const bytesToBase64Url = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
};

const hashGuestToken = async (token) => {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
};

export async function createGuestAccessCredential(bookingKey) {
  if (typeof bookingKey !== "string" || !bookingKey) {
    throw new Error("A booking key is required for guest access.");
  }

  let stored = null;
  try {
    const value = globalThis.sessionStorage.getItem(PENDING_STORAGE_KEY);
    stored = value ? JSON.parse(value) : pendingAccess;
  } catch {
    stored = pendingAccess;
  }

  if (
    stored?.version === STORAGE_VERSION &&
    stored.bookingKey === bookingKey &&
    typeof stored.guestAccessToken === "string" &&
    GUEST_TOKEN_PATTERN.test(stored.guestAccessToken)
  ) {
    pendingAccess = stored;
    return {
      guestAccessToken: stored.guestAccessToken,
      guestAccessTokenHash: await hashGuestToken(stored.guestAccessToken),
    };
  }

  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const guestAccessToken = bytesToBase64Url(bytes);
  const access = {
    version: STORAGE_VERSION,
    bookingKey,
    guestAccessToken,
  };
  pendingAccess = access;

  try {
    globalThis.sessionStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(access));
  } catch {
    // The in-memory credential still allows retries in this tab.
  }

  return {
    guestAccessToken,
    guestAccessTokenHash: await hashGuestToken(guestAccessToken),
  };
}

export function clearPendingGuestBookingToken() {
  pendingAccess = null;
  try {
    globalThis.sessionStorage.removeItem(PENDING_STORAGE_KEY);
  } catch {
    // Session storage may be unavailable.
  }
}

export function saveGuestBookingAccess({ bookingId, guestAccessToken } = {}) {
  if (
    typeof bookingId !== "string" ||
    !BOOKING_ID_PATTERN.test(bookingId) ||
    typeof guestAccessToken !== "string" ||
    !GUEST_TOKEN_PATTERN.test(guestAccessToken)
  ) {
    throw new Error("Invalid guest booking access details.");
  }

  const access = {
    version: STORAGE_VERSION,
    bookingId,
    guestAccessToken,
  };
  globalThis.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(access));
  return access;
}

export function loadGuestBookingAccess() {
  let stored;
  try {
    stored = globalThis.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!stored) return null;

  try {
    const access = JSON.parse(stored);
    if (
      access?.version !== STORAGE_VERSION ||
      typeof access.bookingId !== "string" ||
      !BOOKING_ID_PATTERN.test(access.bookingId) ||
      typeof access.guestAccessToken !== "string" ||
      !GUEST_TOKEN_PATTERN.test(access.guestAccessToken)
    ) {
      clearGuestBookingAccess();
      return null;
    }

    return {
      version: STORAGE_VERSION,
      bookingId: access.bookingId,
      guestAccessToken: access.guestAccessToken,
    };
  } catch {
    clearGuestBookingAccess();
    return null;
  }
}

export function clearGuestBookingAccess() {
  try {
    globalThis.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Session storage may be unavailable; the in-memory booking flow still works.
  }
}

export function getGuestBookingHeaders(access = loadGuestBookingAccess()) {
  return access
    ? { Authorization: `Bearer ${access.guestAccessToken}` }
    : {};
}
