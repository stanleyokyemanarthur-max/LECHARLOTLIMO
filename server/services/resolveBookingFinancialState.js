export function resolveBookingFinancialState({ reward }, now = new Date()) {
  const rewardValid = Boolean(
    reward &&
      reward.type === "freeRide" &&
      reward.status === "LOCKED" &&
      reward.expiresAt &&
      new Date(reward.expiresAt) > now
  );

  if (rewardValid) {
    return {
      isFree: true,
      freeReason: "reward",
    };
  }

  return {
    isFree: false,
    freeReason: null,
  };
}
