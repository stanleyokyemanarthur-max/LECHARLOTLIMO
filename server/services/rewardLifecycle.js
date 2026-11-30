import Reward from "../models/Reward.js";

const rewardUnavailableError = () =>
  Object.assign(new Error("Reward is not available for this booking"), {
    statusCode: 409,
  });

export const lockRewardForBooking = async ({
  rewardId,
  userId,
  now = new Date(),
  session,
}) => {
  const reward = await Reward.findOneAndUpdate(
    {
      _id: rewardId,
      user: userId,
      type: "freeRide",
      status: "AVAILABLE",
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: "LOCKED",
        lockedAt: now,
      },
    },
    { new: true, session }
  );

  if (!reward) throw rewardUnavailableError();
  return reward;
};

export const attachRewardToBooking = async ({ rewardId, bookingId, session }) =>
  Reward.updateOne(
    {
      _id: rewardId,
      status: "LOCKED",
      booking: null,
    },
    {
      $set: {
        booking: bookingId,
      },
    },
    { session }
  );

export const releaseRewardForBooking = async (booking, session = null) => {
  const rewardId = booking?.reward?._id || booking?.reward;
  if (!rewardId) return null;

  return Reward.findOneAndUpdate(
    {
      _id: rewardId,
      status: "LOCKED",
      booking: booking._id,
    },
    {
      $set: {
        status: "AVAILABLE",
        lockedAt: null,
        booking: null,
        isSlotFull: false,
      },
    },
    { new: true, session }
  );
};

export const consumeRewardForBooking = async (booking, session = null) => {
  const rewardId = booking?.reward?._id || booking?.reward;
  if (!rewardId) return null;

  return Reward.findOneAndUpdate(
    {
      _id: rewardId,
      user: booking.user?._id || booking.user,
      type: "freeRide",
      status: "LOCKED",
      booking: booking._id,
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        status: "USED",
        usedAt: new Date(),
        lockedAt: null,
        isSlotFull: false,
      },
    },
    { new: true, session }
  );
};

export const isLockedFreeRideReward = (reward, booking, now = new Date()) => {
  const rewardId = reward?._id || reward;
  const bookingRewardId = booking?.reward?._id || booking?.reward;
  const rewardUserId = reward?.user?._id || reward?.user;
  const bookingUserId = booking?.user?._id || booking?.user;

  return Boolean(
    rewardId &&
      bookingRewardId &&
      String(rewardId) === String(bookingRewardId) &&
      reward?.type === "freeRide" &&
      reward?.status === "LOCKED" &&
      String(reward?.booking?._id || reward?.booking) === String(booking?._id) &&
      String(rewardUserId) === String(bookingUserId) &&
      reward?.expiresAt &&
      new Date(reward.expiresAt) > now
  );
};
