import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import {
  guestAccessTokenMatches,
  hashGuestAccessToken,
  isGuestAccessTokenFormat,
} from "../services/guestAccess.js";

const getBearerCredential = (req) => {
  const header = req.headers?.authorization;
  if (header == null) return { provided: false };
  if (typeof header !== "string") return { provided: true, malformed: true };

  const match = header.match(/^Bearer[ \t]+(\S+)$/);
  if (!match) return { provided: true, malformed: true };

  return { provided: true, token: match[1] };
};

const reject = (res, message = "Not authorized") =>
  res.status(401).json({ message });

const loadRegisteredUser = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (!decoded?.id) throw new Error("Invalid token payload");

  const user = await User.findById(decoded.id).select("-password");
  if (!user || user.status === "blocked") {
    throw new Error("User is not authorized");
  }
  return user;
};

const loadGuestBooking = async (token) => {
  if (!isGuestAccessTokenFormat(token)) return null;

  const tokenHash = hashGuestAccessToken(token);
  const booking = await Booking.findOne({
    guestTokenHash: tokenHash,
    user: null,
    guestAccessRevokedAt: null,
    guestAccessExpiresAt: { $gt: new Date() },
  }).select("+guestTokenHash +guestAccessExpiresAt +guestAccessRevokedAt");

  if (!booking || !guestAccessTokenMatches(token, booking.guestTokenHash)) {
    return null;
  }

  return booking;
};

export const protect = async (req, res, next) => {
  const credential = getBearerCredential(req);
  if (!credential.provided) return reject(res, "Not authorized, no token");
  if (credential.malformed) return reject(res, "Not authorized, invalid token");

  try {
    req.user = await loadRegisteredUser(credential.token);
    req.authType = "registered";
    return next();
  } catch {
    return reject(res, "Not authorized, invalid token");
  }
};

export const customerOrGuest = async (req, res, next) => {
  const credential = getBearerCredential(req);
  if (!credential.provided) return reject(res, "Not authorized, no token");
  if (credential.malformed) return reject(res, "Not authorized, invalid token");

  try {
    let user;
    try {
      user = await loadRegisteredUser(credential.token);
    } catch (jwtError) {
      if (jwtError.name !== "JsonWebTokenError" && jwtError.name !== "TokenExpiredError") {
        const guestBooking = await loadGuestBooking(credential.token);
        if (!guestBooking) return reject(res, "Not authorized, invalid token");
        req.guestBooking = guestBooking;
        req.authType = "guest";
        return next();
      }
    }

    if (!user) {
      const guestBooking = await loadGuestBooking(credential.token);
      if (!guestBooking) return reject(res, "Not authorized, invalid token");
      req.guestBooking = guestBooking;
      req.authType = "guest";
      return next();
    }

    req.user = user;
    req.authType = "registered";
    return next();
  } catch {
    return reject(res, "Not authorized, invalid token");
  }
};

export const optionalCustomerAuth = async (req, res, next) => {
  const credential = getBearerCredential(req);
  if (!credential.provided) return next();
  if (credential.malformed) return reject(res, "Not authorized, invalid token");

  try {
    let user;
    try {
      user = await loadRegisteredUser(credential.token);
    } catch (jwtError) {
      if (jwtError.name !== "JsonWebTokenError" && jwtError.name !== "TokenExpiredError") {
        const guestBooking = await loadGuestBooking(credential.token);
        if (!guestBooking) return reject(res, "Not authorized, invalid token");
        req.guestBooking = guestBooking;
        req.authType = "guest";
        return next();
      }
    }

    if (!user) {
      const guestBooking = await loadGuestBooking(credential.token);
      if (!guestBooking) return reject(res, "Not authorized, invalid token");
      req.guestBooking = guestBooking;
      req.authType = "guest";
      return next();
    }

    req.user = user;
    req.authType = "registered";
    return next();
  } catch {
    return reject(res, "Not authorized, invalid token");
  }
};

export const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === "admin") next();
  else res.status(403).json({ message: "Not authorized as admin" });
};

export const customerOnly = (req, res, next) => {
  if (req.user && req.user.role === "customer") return next();
  return res.status(403).json({ message: "Customer account required" });
};

export const driverOnly = (req, res, next) => {
  if (req.user && req.user.role === "driver") return next();
  return res.status(403).json({ message: "Driver account required" });
};

export const registeredCustomerOrGuest = (req, res, next) => {
  if (req.user?.role === "customer" || req.guestBooking) return next();
  return res.status(403).json({ message: "Customer account or guest access required" });
};
