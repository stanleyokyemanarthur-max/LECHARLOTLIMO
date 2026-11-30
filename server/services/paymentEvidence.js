export const STRIPE_CURRENCY = "usd";

export const stripeSessionMatchesBooking = (
  session,
  booking,
  { requirePaid = false, secretKey = process.env.STRIPE_SECRET_KEY } = {}
) => {
  const bookingId = booking?._id?.toString?.();
  const expectedAmount = Number.isFinite(booking?.totalPrice)
    ? Math.round(booking.totalPrice * 100)
    : NaN;
  const expectedLivemode = /^(?:sk|rk)_live_/.test(secretKey || "");

  return Boolean(
    bookingId &&
    session?.id === booking.stripeSessionId &&
    session.metadata?.bookingId === bookingId &&
    session.client_reference_id === bookingId &&
    session.mode === "payment" &&
    (!requirePaid || session.payment_status === "paid") &&
    session.currency === STRIPE_CURRENCY &&
    Number.isFinite(expectedAmount) &&
    expectedAmount > 0 &&
    session.amount_total === expectedAmount &&
    (typeof expectedLivemode !== "boolean" || session.livemode === expectedLivemode)
  );
};
