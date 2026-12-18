// server/routes/quoteRoutes.js
import express from "express";
import { protect, adminOnly } from "../middleware/authMiddleware.js";
import {
  createQuoteRequest,
  listQuoteRequests,
  updateQuoteStatus,
} from "../controllers/quoteController.js";

const router = express.Router();

// Public: submit a quote request (never creates a booking or price).
router.post("/", createQuoteRequest);

// Admin: review and manage quote requests.
router.get("/", protect, adminOnly, listQuoteRequests);
router.patch("/:id/status", protect, adminOnly, updateQuoteStatus);

export default router;
