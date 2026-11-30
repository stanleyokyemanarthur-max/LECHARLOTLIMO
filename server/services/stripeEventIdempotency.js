import ProcessedStripeEvent from "../models/ProcessedStripeEvent.js";

const CLAIM_TIMEOUT_MS = 5 * 60 * 1000;

export const claimStripeEvent = async (event) => {
  if (!event?.id) {
    throw Object.assign(new Error("Stripe event ID is required"), {
      statusCode: 400,
    });
  }

  const staleBefore = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  let processedEvent;

  try {
    processedEvent = await ProcessedStripeEvent.findOneAndUpdate(
      {
        eventId: event.id,
        $or: [
          { status: { $nin: ["completed", "processing"] } },
          { status: { $exists: false } },
          {
            status: "processing",
            updatedAt: { $lte: staleBefore },
          },
        ],
      },
      {
        $setOnInsert: {
          eventId: event.id,
          type: event.type,
        },
        $set: {
          status: "processing",
          lastError: null,
          processedAt: null,
        },
        $inc: { attempts: 1 },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
    processedEvent = null;
  }

  if (!processedEvent) {
    const existing = await ProcessedStripeEvent.findOne({ eventId: event.id });
    if (existing?.status === "completed") {
      return { duplicate: true };
    }
    return { inProgress: true };
  }

  if (processedEvent.status === "completed") {
    return { duplicate: true };
  }

  return { claimed: true, processedEvent };
};

export const completeStripeEvent = async (eventId) => {
  await ProcessedStripeEvent.updateOne(
    { eventId },
    {
      $set: {
        status: "completed",
        processedAt: new Date(),
        lastError: null,
      },
    }
  );
};

export const failStripeEvent = async (eventId, error) => {
  await ProcessedStripeEvent.updateOne(
    { eventId },
    {
      $set: {
        status: "failed",
        lastError: String(error?.message || error).slice(0, 500),
      },
    }
  );
};
