export const INITIAL_BOOKING_HOLD_MS = 15 * 60 * 1000;
export const CHECKOUT_PAYMENT_WINDOW_MS = 30 * 60 * 1000;

export const getBookingPaymentDeadline = (booking) => {
  if (booking?.checkoutExpiresAt) return booking.checkoutExpiresAt;
  if (booking?.holdExpiresAt) return booking.holdExpiresAt;
  if (booking?.createdAt) {
    return new Date(booking.createdAt.getTime() + INITIAL_BOOKING_HOLD_MS);
  }
  return null;
};

export const isBookingPaymentExpired = (booking, now = new Date()) => {
  const deadline = getBookingPaymentDeadline(booking);
  return Boolean(deadline && deadline <= now);
};

export const paymentDeadlineFilter = (now = new Date()) => {
  const legacyCutoff = new Date(now.getTime() - INITIAL_BOOKING_HOLD_MS);

  return {
    $or: [
      { checkoutExpiresAt: { $gt: now } },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: { $gt: now },
      },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: null,
        createdAt: { $gt: legacyCutoff },
      },
    ],
  };
};

export const expiredPaymentDeadlineFilter = (now = new Date()) => {
  const legacyCutoff = new Date(now.getTime() - INITIAL_BOOKING_HOLD_MS);

  return {
    $or: [
      { checkoutExpiresAt: { $lte: now } },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: { $lte: now },
      },
      {
        checkoutExpiresAt: null,
        holdExpiresAt: null,
        createdAt: { $lte: legacyCutoff },
      },
    ],
  };
};
