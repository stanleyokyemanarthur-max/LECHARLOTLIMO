import express from "express";
import {
  createBooking,
  getUserBookings,
  getAllBookings,
  updateBookingStatus,
  cancelBooking,
  estimateBooking,
  getDriverBookings,
  assignDriver,
  confirmPayment,
  finalizeBookingQuote,
  getBooking,
  updateBookingDetails,
} from "../controllers/bookingController.js";
import { getBookingUpdates } from "../controllers/notificationController.js";
import {
  protect,
  optionalCustomerAuth,
  customerOrGuest,
  registeredCustomerOrGuest,
  adminOnly,
} from "../middleware/authMiddleware.js";
import { loadAccessibleBooking } from "../middleware/bookingOwnership.js";
import { bookingValidationRules } from "../validators/bookingValidator.js";
import { validateRequest } from "../middleware/validateRequest.js";


const router = express.Router();

// 📊 Public: Estimate booking cost
router.post("/estimate", estimateBooking);
// Assign driver (admin)
router.put("/:id/assign-driver", protect, adminOnly, assignDriver);
// Update trip details (admin)
router.patch("/:id/details", protect, adminOnly, updateBookingDetails);
router.put("/:id/details", protect, adminOnly, updateBookingDetails);
router.patch("/bookings/:id/pay", confirmPayment);

router.post(
  "/finalize-quote",
  customerOrGuest,
  registeredCustomerOrGuest,
  loadAccessibleBooking("body"),
  finalizeBookingQuote,
);
// 📝 Create booking (registered customer or validated guest)
router.post(
  "/",
  optionalCustomerAuth,
  bookingValidationRules,
  validateRequest,
  createBooking,
);

// 📌 Get bookings for logged-in user
router.get("/my-bookings", protect, getUserBookings);

// 📌 Admin: Get all bookings
router.get("/", protect, adminOnly, getAllBookings);

// 🔄 Update booking status (admin)
router.put("/:id/status", protect, updateBookingStatus);
router.get("/driver", protect, getDriverBookings);

// In-app updates for one booking (registered owner or guest capability)
router.get(
  "/:id/updates",
  customerOrGuest,
  registeredCustomerOrGuest,
  loadAccessibleBooking("params"),
  getBookingUpdates,
);

router.get(
  "/:id",
  customerOrGuest,
  registeredCustomerOrGuest,
  loadAccessibleBooking("params"),
  getBooking,
);

// ❌ Cancel booking (registered owner or guest capability)
router.post(
  "/:id/cancel",
  customerOrGuest,
  registeredCustomerOrGuest,
  loadAccessibleBooking("params"),
  cancelBooking,
);
router.put(
  "/:id/cancel",
  customerOrGuest,
  registeredCustomerOrGuest,
  loadAccessibleBooking("params"),
  cancelBooking,
);

export default router;
