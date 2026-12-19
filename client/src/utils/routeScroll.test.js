import assert from "node:assert/strict";
import test from "node:test";
import {
  getRouteScrollAction,
  resolveScrollTarget,
  ROUTE_SCROLL_ACTIONS,
  scrollWindowToTop,
} from "./routeScroll.js";

test("pathname changes request a scroll to the top", () => {
  assert.equal(
    getRouteScrollAction(
      { pathname: "/", search: "", hash: "" },
      { pathname: "/services", search: "", hash: "" },
    ),
    ROUTE_SCROLL_ACTIONS.TOP,
  );
});

test("pathname changes with a hash fall back to the top when no target exists", () => {
  assert.equal(
    getRouteScrollAction(
      { pathname: "/", search: "", hash: "" },
      { pathname: "/fleet", search: "", hash: "#escalade" },
    ),
    ROUTE_SCROLL_ACTIONS.HASH_OR_TOP,
  );
});

test("query-string-only updates do not reset scroll", () => {
  assert.equal(
    getRouteScrollAction(
      { pathname: "/quote", search: "?service=general", hash: "" },
      { pathname: "/quote", search: "?service=airport", hash: "" },
    ),
    ROUTE_SCROLL_ACTIONS.NONE,
  );
});

test("same-page anchor changes scroll without resetting the page", () => {
  assert.equal(
    getRouteScrollAction(
      { pathname: "/services", search: "", hash: "" },
      { pathname: "/services", search: "", hash: "#faq" },
    ),
    ROUTE_SCROLL_ACTIONS.HASH,
  );
  assert.equal(
    getRouteScrollAction(
      { pathname: "/services", search: "", hash: "#faq" },
      { pathname: "/services", search: "", hash: "#faq" },
    ),
    ROUTE_SCROLL_ACTIONS.NONE,
  );
  assert.equal(
    getRouteScrollAction(
      { pathname: "/services", search: "", hash: "#faq" },
      { pathname: "/services", search: "", hash: "" },
    ),
    ROUTE_SCROLL_ACTIONS.NONE,
  );
});

test("scroll targets resolve by id or name with URI decoding", () => {
  const idTarget = { id: "fleet-section" };
  const nameTarget = { name: "contact-section" };
  const doc = {
    getElementById: (id) => (id === "fleet-section" ? idTarget : null),
    getElementsByName: (name) => (name === "contact-section" ? [nameTarget] : []),
  };

  assert.equal(resolveScrollTarget("#fleet-section", doc), idTarget);
  assert.equal(resolveScrollTarget("#contact-section", doc), nameTarget);
  assert.equal(
    resolveScrollTarget("#fleet%2Dsection", doc),
    idTarget,
  );
  assert.equal(resolveScrollTarget("#contact%2Dsection", doc), nameTarget);
  assert.equal(resolveScrollTarget("#", doc), null);
  assert.equal(resolveScrollTarget("", doc), null);
  assert.equal(resolveScrollTarget("#missing", doc), null);
  assert.equal(resolveScrollTarget(null, doc), null);
});

test("invalid percent escapes in a hash still resolve the raw id", () => {
  const target = { id: "%E0%A4%A" };
  const doc = {
    getElementById: (id) => (id === "%E0%A4%A" ? target : null),
    getElementsByName: () => [],
  };

  assert.equal(resolveScrollTarget("#%E0%A4%A", doc), target);
});

test("window scrolling uses an instant top reset with a legacy fallback", () => {
  const calls = [];
  const win = {
    scrollTo: (...args) => calls.push(args),
  };

  scrollWindowToTop(win);
  assert.deepEqual(calls[0], [
    { top: 0, left: 0, behavior: "instant" },
  ]);

  let firstAttempt = true;
  const fallbackCalls = [];
  const legacyWin = {
    scrollTo: (...args) => {
      if (firstAttempt) {
        firstAttempt = false;
        throw new TypeError("behavior instant not supported");
      }
      fallbackCalls.push(args);
    },
  };

  scrollWindowToTop(legacyWin);
  assert.deepEqual(fallbackCalls[0], [0, 0]);
});
