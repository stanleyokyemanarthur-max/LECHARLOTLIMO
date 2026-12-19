import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import {
  getRouteScrollAction,
  resolveScrollTarget,
  ROUTE_SCROLL_ACTIONS,
  scrollWindowToTop,
} from "../utils/routeScroll";

function performScrollAction(action, hash) {
  if (action === ROUTE_SCROLL_ACTIONS.TOP) {
    scrollWindowToTop();
    return;
  }

  if (
    action === ROUTE_SCROLL_ACTIONS.HASH ||
    action === ROUTE_SCROLL_ACTIONS.HASH_OR_TOP
  ) {
    const target = resolveScrollTarget(hash);
    if (target) {
      target.scrollIntoView({
        block: "start",
        // Keep CSS smooth scrolling for in-page anchors; jump immediately on
        // route changes so the new page does not animate from the old offset.
        behavior: action === ROUTE_SCROLL_ACTIONS.HASH ? "auto" : "instant",
      });
      return;
    }

    if (action === ROUTE_SCROLL_ACTIONS.HASH_OR_TOP) {
      scrollWindowToTop();
    }
  }
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

// Mounted once inside the router so every route change updates scroll in one
// place. It registers no global scroll listeners or history handlers.
export default function RouteScrollToTop() {
  const location = useLocation();
  const previousLocation = useRef(location);

  useIsomorphicLayoutEffect(() => {
    const previous = previousLocation.current;
    previousLocation.current = location;
    const action = getRouteScrollAction(previous, location);

    if (action === ROUTE_SCROLL_ACTIONS.NONE) return;

    // Runs before paint so the new route never flashes at the old offset.
    performScrollAction(action, location.hash);
  }, [location]);

  return null;
}
