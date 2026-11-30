import Milestone from "../models/Milestone.js";
import Reward from "../models/Reward.js";
import Booking from "../models/Booking.js";
import { createRewardForUser } from "../utils/createReward.js";

/**
 * Evaluate milestones for a user
 * @param {Object} user - Mongoose User document
 * @param {Object} session - Optional mongoose session for transactions
 */
export async function evaluateMilestonesForUser(user, session = null) {
  if (!user) return;

  const pendingPaidBooking = await Booking.exists({
    user: user._id,
    isPaid: true,
    status: { $in: ["pending", "confirmed", "enroute"] },
  }).session(session);

  if (!pendingPaidBooking) {
    await Reward.updateMany(
      { user: user._id, status: "QUEUED" },
      {
        $set: {
          status: "AVAILABLE",
          lockedAt: null,
          booking: null,
          isSlotFull: false,
        },
      },
      { session }
    );
  }

  const milestones = await Milestone.find({ isActive: true }).session(session);
  if (!milestones.length) return;

  const needsRideCount = milestones.some(
    (milestone) => milestone.triggerType === "RIDES"
  );
  const needsSpendTotal = milestones.some(
    (milestone) => milestone.triggerType === "SPEND"
  );
  const completedFilter = {
    user: user._id,
    status: "completed",
    isPaid: true,
  };
  const [completedRides, spendTotals] = await Promise.all([
    needsRideCount
      ? Booking.countDocuments(completedFilter).session(session)
      : 0,
    needsSpendTotal
      ? Booking.aggregate([
          { $match: completedFilter },
          { $group: { _id: null, total: { $sum: "$totalPrice" } } },
        ]).session(session)
      : [],
  ]);
  const totalSpend = spendTotals[0]?.total || 0;

  for (const milestone of milestones) {
    let achieved = false;

    switch (milestone.triggerType) {
      case "RIDES":
        achieved = completedRides >= milestone.threshold;
        break;
      case "SPEND":
        achieved = totalSpend >= milestone.threshold;
        break;
      default:
        achieved = false;
    }

    if (!achieved) continue;

    const reference = `milestone:${milestone._id}`;
    const alreadyRewarded = await Reward.findOne({
      user: user._id,
      reference,
    }).session(session);
    if (alreadyRewarded) continue;

    await createRewardForUser({
      userId: user._id,
      milestone,
      status: pendingPaidBooking ? "QUEUED" : "AVAILABLE",
      session,
    });
  }
}
