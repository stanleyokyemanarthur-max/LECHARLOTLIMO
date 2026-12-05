import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { adminOnly } from "../middleware/authMiddleware.js";
import {
  getReviews,
  authorize,
  callback,
  status,
} from "../controllers/reviewController.js";

const router = express.Router();

router.get("/", getReviews);
router.get("/authorize", protect, adminOnly, authorize);
router.get("/callback", callback);
router.get("/status", status);

export default router;
