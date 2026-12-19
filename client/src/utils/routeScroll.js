// Shared helpers for resetting window scroll on route changes while leaving
// query-only updates and same-page anchor navigation alone.
export const ROUTE_SCROLL_ACTIONS = Object.freeze({
  NONE: "none",
  TOP: "top",
  HASH: "hash",
  HASH_OR_TOP: "hash-or-top",
});

export function getRouteScrollAction(previousLocation, nextLocation) {
  if (!previousLocation || !nextLocation) return ROUTE_SCROLL_ACTIONS.NONE;

  const previousPathname = previousLocation.pathname ?? "";
  const nextPathname = nextLocation.pathname ?? "";
  const previousHash = previousLocation.hash ?? "";
  const nextHash = nextLocation.hash ?? "";

  if (previousPathname !== nextPathname) {
    return nextHash ? ROUTE_SCROLL_ACTIONS.HASH_OR_TOP : ROUTE_SCROLL_ACTIONS.TOP;
  }

  // Query-string-only updates keep the same pathname and hash, so they are ignored.
  if (nextHash && nextHash !== previousHash) {
    return ROUTE_SCROLL_ACTIONS.HASH;
  }

  return ROUTE_SCROLL_ACTIONS.NONE;
}

export function resolveScrollTarget(
  hash,
  doc = typeof document !== "undefined" ? document : null,
) {
  if (!doc || typeof hash !== "string" || !hash.startsWith("#") || hash.length < 2) {
    return null;
  }

  const rawId = hash.slice(1);
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }

  if (!id) return null;
  return doc.getElementById?.(id) || doc.getElementsByName?.(id)?.[0] || null;
}

export function scrollWindowToTop(win = typeof window !== "undefined" ? window : null) {
  if (!win || typeof win.scrollTo !== "function") return;

  try {
    win.scrollTo({ top: 0, left: 0, behavior: "instant" });
  } catch {
    win.scrollTo(0, 0);
  }
}
