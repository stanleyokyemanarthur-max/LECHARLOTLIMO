import { evaluateMilestonesForUser } from "./milestone.service.js";

export async function evaluateMilestones(user, session = null) {
  return evaluateMilestonesForUser(user, session);
}
