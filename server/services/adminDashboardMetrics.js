export function buildAdminDashboardMetricsPipeline(trendStart) {
  return [
    {
      $facet: {
        collected: [
          {
            $match: {
              paymentStatus: { $ne: "refunded" },
              status: { $nin: ["cancelled", "expired"] },
              $or: [{ isPaid: true }, { paymentStatus: "paid" }],
            },
          },
          {
            $group: {
              _id: null,
              amount: { $sum: "$totalPrice" },
              count: { $sum: 1 },
            },
          },
        ],
        outstanding: [
          {
            $match: {
              isPaid: { $ne: true },
              paymentStatus: {
                $in: ["awaiting_payment", "processing", "failed"],
              },
              status: { $nin: ["cancelled", "expired"] },
              totalPrice: { $gt: 0 },
            },
          },
          {
            $group: {
              _id: null,
              amount: { $sum: "$totalPrice" },
              count: { $sum: 1 },
            },
          },
        ],
        bookingStatuses: [
          { $group: { _id: "$status", count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
        ],
        paymentStatuses: [
          { $group: { _id: "$paymentStatus", count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
        ],
        bookingTrend: [
          { $match: { createdAt: { $gte: trendStart } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m-%d",
                  date: "$createdAt",
                  timezone: "UTC",
                },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ];
}
