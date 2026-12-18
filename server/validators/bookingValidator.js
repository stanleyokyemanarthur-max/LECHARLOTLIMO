// validators/bookingValidator.js
import { body } from "express-validator";
import {
  getBookingService,
  normalizeBookingServiceKey,
} from "../config/bookingServices.js";

export const bookingValidationRules = [
  body("serviceType")
    .optional({ values: "falsy" })
    .isString().withMessage("Service type must be text")
    .bail()
    .custom((value) => {
      const key = normalizeBookingServiceKey(value);
      if (!key) {
        throw new Error("Unsupported service type");
      }
      const service = getBookingService(key);
      if (service?.quoteOnly) {
        throw new Error("This service requires a quote request and cannot be booked online");
      }
      return true;
    }),

  body("car")
    .notEmpty().withMessage("Car ID is required")
    .isMongoId().withMessage("Invalid Car ID"),

  body("pickupLocation")
    .trim()
    .notEmpty().withMessage("Pickup location is required"),

  body("dropoffLocation")
    .trim()
    .notEmpty().withMessage("Dropoff location is required")
    .custom((value, { req }) => {
      if (value === req.body.pickupLocation) {
        throw new Error("Pickup and dropoff cannot be the same");
      }
      return true;
    }),

  body("specialRequests")
    .optional({ values: "falsy" })
    .isString().withMessage("Additional requirements must be text")
    .bail()
    .trim()
    .isLength({ max: 500 }).withMessage("Additional requirements must be 500 characters or fewer"),

  body("pickupDate")
    .notEmpty().withMessage("Pickup date is required")
    .isISO8601().withMessage("Pickup date must be a valid date"),

  body("dropoffDate")
    .notEmpty().withMessage("Dropoff date is required")
    .isISO8601().withMessage("Dropoff date must be a valid date")
    .custom((value, { req }) => {
      if (new Date(value) <= new Date(req.body.pickupDate)) {
        throw new Error("Dropoff date must be after pickup date");
      }
      return true;
    }),
  body("guestDetails.fullName")
    .if((_value, { req }) => !req.user)
    .trim()
    .notEmpty().withMessage("Guest full name is required")
    .isLength({ min: 2, max: 120 }).withMessage("Guest full name must be between 2 and 120 characters"),

  body("guestDetails.email")
    .if((_value, { req }) => !req.user)
    .trim()
    .notEmpty().withMessage("Guest email is required")
    .isEmail().withMessage("Valid guest email is required")
    .isLength({ max: 254 }).withMessage("Guest email is too long"),

  body("guestDetails.phone")
    .if((_value, { req }) => !req.user)
    .trim()
    .notEmpty().withMessage("Guest phone is required")
    .custom((value) => {
      if (value.replace(/\D/g, "").length < 7) {
        throw new Error("Valid guest phone is required");
      }
      return true;
    })
    .isLength({ max: 32 }).withMessage("Guest phone is too long"),

  body("guestAccessTokenHash")
    .if((_value, { req }) => !req.user)
    .optional({ values: "undefined" })
    .matches(/^[a-f0-9]{64}$/i)
    .withMessage("Guest access hash must be a SHA-256 hash"),

  body("rewardId")
    .optional()
    .isMongoId()
    .withMessage("Invalid reward ID")
    .custom((_value, { req }) => {
      if (!req.user) {
        throw new Error("Guest bookings cannot use rewards");
      }
      return true;
    }),
];
