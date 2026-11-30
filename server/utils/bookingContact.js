export const getBookingContact = (booking) => {
  const user = booking?.user;
  const guest = booking?.guestDetails;
  const registeredUser = user && typeof user === "object" && user._id
    ? user
    : null;

  return {
    name: registeredUser?.name || guest?.fullName || null,
    email: registeredUser?.email || guest?.email || null,
    phone: registeredUser?.phone || guest?.phone || null,
    isGuest: !registeredUser,
  };
};

export const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
