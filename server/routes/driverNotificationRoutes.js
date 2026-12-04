import express from "express";
import {
  listDriverNotifications,
  markDriverNotificationRead,
} from "../controllers/driverNotificationController.js";
import { driverOnly, protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", protect, driverOnly, listDriverNotifications);
router.patch("/:notificationId/read", protect, driverOnly, markDriverNotificationRead);

export default router;
