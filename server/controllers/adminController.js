// server/controllers/adminController.js
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import Car from "../models/Car.js";
import { buildAdminDashboardMetricsPipeline } from "../services/adminDashboardMetrics.js";

export const getAdminStats = async (req, res) => {
  try {
    const trendStart = new Date();
    trendStart.setUTCDate(trendStart.getUTCDate() - 13);
    trendStart.setUTCHours(0, 0, 0, 0);

    const [totalUsers, totalCars, totalBookings, metrics, recentBookings] =
      await Promise.all([
        User.countDocuments(),
        Car.countDocuments(),
        Booking.countDocuments(),
        Booking.aggregate(buildAdminDashboardMetricsPipeline(trendStart)),
        Booking.find()
          .populate("car", "name")
          .populate("user", "name")
          .sort({ createdAt: -1 })
          .limit(5),
      ]);

    const dashboardMetrics = metrics[0] || {};
    const collected = dashboardMetrics.collected?.[0] || {};
    const outstanding = dashboardMetrics.outstanding?.[0] || {};

    res.json({
      totalUsers,
      totalCars,
      totalBookings,
      totalRevenue: collected.amount || 0,
      collectedRevenue: collected.amount || 0,
      collectedPaymentCount: collected.count || 0,
      outstandingRevenue: outstanding.amount || 0,
      outstandingPaymentCount: outstanding.count || 0,
      bookingStatuses: dashboardMetrics.bookingStatuses || [],
      paymentStatuses: dashboardMetrics.paymentStatuses || [],
      bookingTrend: dashboardMetrics.bookingTrend || [],
      recentBookings,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to fetch stats" });
  }
};
