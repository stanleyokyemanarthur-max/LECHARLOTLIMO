import { getBookingServiceLabel, normalizeBookingServiceKey } from "../config/bookingServices.js";

const toId = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  return value._id?.toString?.() || value.toString?.() || null;
};

const safePopulated = (value, fields) => {
  if (!value || typeof value !== "object" || !value._id) return toId(value);
  return {
    _id: toId(value._id),
    ...Object.fromEntries(
      fields
        .filter((field) => value[field] != null)
        .map((field) => [field, value[field]])
    ),
  };
};

const safeCarSnapshot = (value) => {
  if (!value || typeof value !== "object") return null;
  return Object.fromEntries(
    ["name", "category", "type", "image"]
      .filter((field) => value[field] != null)
      .map((field) => [field, value[field]])
  );
};

const serializeBase = (booking) => {
  const value = typeof booking?.toObject === "function"
    ? booking.toObject()
    : booking || {};

  return {
    _id: toId(value._id),
    bookingNumber: value.bookingNumber || null,
    user: toId(value.user),
    car: toId(value.car),
    carSnapshot: safeCarSnapshot(value.carSnapshot),
    driver: toId(value.driver),
    driverStatus: value.driverStatus || "unassigned",
    serviceType: normalizeBookingServiceKey(value.serviceType) || "general",
    serviceLabel: getBookingServiceLabel(value.serviceType),
    pickupLocation: value.pickupLocation,
    dropoffLocation: value.dropoffLocation,
    pickupIsAirport: Boolean(value.pickupIsAirport),
    dropoffIsAirport: Boolean(value.dropoffIsAirport),
    flightNumber: value.flightNumber || null,
    specialRequests: value.specialRequests || "",
    passengers: value.passengers ?? 1,
    luggage: value.luggage ?? 0,
    pickupDate: value.pickupDate,
    dropoffDate: value.dropoffDate,
    tripType: value.tripType,
    returnTrip: value.returnTrip || null,
    distance: value.distance,
    returnDistance: value.returnDistance,
    totalDistance: value.totalDistance,
    totalPrice: value.totalPrice,
    pricing: value.pricing || null,
    pricingLocked: Boolean(value.pricingLocked),
    paymentStatus: value.paymentStatus,
    isPaid: Boolean(value.isPaid),
    reward: toId(value.reward),
    freeReason: value.freeReason || null,
    status: value.status,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

export const serializeCustomerBooking = (booking) => {
  const serialized = serializeBase(booking);
  const value = typeof booking?.toObject === "function"
    ? booking.toObject()
    : booking || {};

  if (value.car && typeof value.car === "object" && value.car._id) {
    serialized.car = safePopulated(value.car, ["name", "type", "image"]);
  }

  if (!serialized.user && value.guestDetails) {
    serialized.guestDetails = {
      fullName: value.guestDetails.fullName || null,
      email: value.guestDetails.email || null,
      phone: value.guestDetails.phone || null,
    };
  }

  return serialized;
};

export const serializeStaffBooking = (booking) => {
  const serialized = serializeBase(booking);
  const value = typeof booking?.toObject === "function"
    ? booking.toObject()
    : booking || {};

  serialized.user = safePopulated(value.user, ["name", "email", "phone"]);
  serialized.car = safePopulated(value.car, ["name", "type", "image"]);
  serialized.driver = safePopulated(value.driver, ["name", "email", "phone"]);

  if (!value.user?._id && value.guestDetails) {
    serialized.guestDetails = {
      fullName: value.guestDetails.fullName || null,
      email: value.guestDetails.email || null,
      phone: value.guestDetails.phone || null,
    };
  }

  return serialized;
};
