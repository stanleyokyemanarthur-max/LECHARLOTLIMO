import Reward from "../models/Reward.js";

export const createRewardForUser = async ({
  userId,
  milestone,
  status = "AVAILABLE",
  session = null,
}) => {
  const template = milestone.rewardTemplate;
  const type = template?.type === "voucher" ? "discount" : template?.type;
  if (!Reward.schema.path("type").enumValues.includes(type)) {
    throw Object.assign(new Error("Invalid milestone reward type"), {
      statusCode: 400,
    });
  }

  const title = template.title?.trim();
  if (!title) {
    throw Object.assign(new Error("Milestone reward title is required"), {
      statusCode: 400,
    });
  }

  const reference = `milestone:${milestone._id}`;
  const reward = {
    user: userId,
    source: "milestone",
    reference,
    title,
    description: template.description?.trim() || title,
    type,
    value: template.value || 0,
    status,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  };

  try {
    return await Reward.create(reward, session ? { session } : undefined);
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Reward.findOne({ user: userId, reference }).session(session);
  }
};
