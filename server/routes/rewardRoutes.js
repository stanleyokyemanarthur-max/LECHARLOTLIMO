import express from "express";
import {
  getMyRewards,
  lockReward,
} from "../controllers/rewardController.js";
import { customerOnly, protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/my", protect, customerOnly, getMyRewards);
router.post("/:id/lock", protect, customerOnly, lockReward);

export default router;
