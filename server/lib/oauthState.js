import crypto from "node:crypto";

const TTL_MS = 10 * 60 * 1000;
const store = new Map();

export function createState(adminUserId) {
  const state = crypto.randomBytes(32).toString("hex");
  store.set(state, { adminUserId, createdAt: Date.now() });
  return state;
}

export function consumeState(state) {
  if (typeof state !== "string" || !state) return null;
  const entry = store.get(state);
  if (!entry) return null;
  store.delete(state);
  if (Date.now() - entry.createdAt > TTL_MS) return null;
  return entry;
}

export function clearExpiredStates() {
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (now - v.createdAt > TTL_MS) store.delete(k);
  }
}
