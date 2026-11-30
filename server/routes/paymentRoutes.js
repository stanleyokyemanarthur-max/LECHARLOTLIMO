import express from "express";
import {
  createCheckoutSession,
  handleCancelledPayment,
  verifyPaymentStatus
} from "../controllers/paymentController.js";
import {
  customerOrGuest,
  registeredCustomerOrGuest,
} from "../middleware/authMiddleware.js";

const router = express.Router();

// 💳 Create Stripe checkout session
router.post(
  "/create-checkout-session",
  customerOrGuest,
  registeredCustomerOrGuest,
  createCheckoutSession,
);

// ❌ Handle cancelled or failed payment
router.get("/cancel", handleCancelledPayment);
router.get(
  "/verify",
  customerOrGuest,
  registeredCustomerOrGuest,
  verifyPaymentStatus,
);

export default router;
