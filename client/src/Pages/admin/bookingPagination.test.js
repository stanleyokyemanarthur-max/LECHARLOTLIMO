import assert from "node:assert/strict";
import test from "node:test";
import { clampPage, getPageCount } from "./bookingPagination.js";

test("clamps a stale booking page after filtering or refreshing reduces page count", () => {
  assert.equal(clampPage(4, getPageCount(21, 20)), 2);
  assert.equal(clampPage(3, getPageCount(0, 20)), 1);
  assert.equal(clampPage(0, 3), 1);
  assert.equal(clampPage(2, 3), 2);
});

test("page count follows filtered and refreshed result sizes", () => {
  let page = 4;

  page = clampPage(page, getPageCount(61, 20));
  assert.equal(page, 4);

  page = clampPage(page, getPageCount(21, 20));
  assert.equal(page, 2);

  page = clampPage(page, getPageCount(20, 20));
  assert.equal(page, 1);

  page = clampPage(page, getPageCount(0, 20));
  assert.equal(page, 1);
});
