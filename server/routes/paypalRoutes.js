import express from "express";
import {
  createPayPalOrder,
  capturePayPalOrder,
} from "../controllers/paypalController.js";
import {
  customerOrGuest,
  registeredCustomerOrGuest,
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.post(
  "/create-order",
  customerOrGuest,
  registeredCustomerOrGuest,
  createPayPalOrder,
);
router.post(
  "/capture-order",
  customerOrGuest,
  registeredCustomerOrGuest,
  capturePayPalOrder,
);

export default router;