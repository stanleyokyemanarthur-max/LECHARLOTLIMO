import assert from "node:assert/strict";
import test from "node:test";
import {
  FLEET_AUTOPLAY_INTERVAL_MS,
  FLEET_INTERACTION_RESUME_DELAY_MS,
  FLEET_SCROLL_SETTLE_MS,
  getCloneSnapSlideIndex,
  getLoopStepTarget,
  getTrackSlideIndex,
  getVehicleTarget,
  normalizeVehicleIndex,
  resolveVehicleIndexFromSlide,
} from "./fleetCarousel.js";

const TOTAL = 4;

test("autoplay interval and pause durations stay in the expected range", () => {
  assert.ok(FLEET_AUTOPLAY_INTERVAL_MS >= 4000);
  assert.ok(FLEET_AUTOPLAY_INTERVAL_MS <= 5000);
  assert.ok(FLEET_INTERACTION_RESUME_DELAY_MS > 0);
  assert.ok(FLEET_SCROLL_SETTLE_MS > 0);
});

test("vehicle indices wrap across exactly four categories", () => {
  assert.equal(normalizeVehicleIndex(0, TOTAL), 0);
  assert.equal(normalizeVehicleIndex(3, TOTAL), 3);
  assert.equal(normalizeVehicleIndex(4, TOTAL), 0);
  assert.equal(normalizeVehicleIndex(-1, TOTAL), 3);
  assert.equal(normalizeVehicleIndex(9, TOTAL), 1);
  assert.equal(normalizeVehicleIndex(0, 0), 0);
});

test("clone track layout offsets real slides by one and keeps clones at the seams", () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => getTrackSlideIndex(i, TOTAL, true)), [
    1, 2, 3, 4,
  ]);
  assert.deepEqual([0, 1, 2, 3].map((i) => getTrackSlideIndex(i, TOTAL, false)), [
    0, 1, 2, 3,
  ]);
  assert.equal(getTrackSlideIndex(4, TOTAL, true), 1);
});

test("next and previous steps loop seamlessly through the four slides", () => {
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 0, direction: 1, total: TOTAL, clonesReady: true }),
    { realIndex: 1, trackIndex: 2, usesClone: false },
  );
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 2, direction: 1, total: TOTAL, clonesReady: true }),
    { realIndex: 3, trackIndex: 4, usesClone: false },
  );
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 3, direction: 1, total: TOTAL, clonesReady: true }),
    { realIndex: 0, trackIndex: 5, usesClone: true },
  );
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 0, direction: -1, total: TOTAL, clonesReady: true }),
    { realIndex: 3, trackIndex: 0, usesClone: true },
  );
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 1, direction: -1, total: TOTAL, clonesReady: true }),
    { realIndex: 0, trackIndex: 1, usesClone: false },
  );
});

test("wrap targets fall back to direct slides before clones are ready", () => {
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 3, direction: 1, total: TOTAL, clonesReady: false }),
    { realIndex: 0, trackIndex: 0, usesClone: false },
  );
  assert.deepEqual(
    getLoopStepTarget({ activeIndex: 0, direction: -1, total: TOTAL, clonesReady: false }),
    { realIndex: 3, trackIndex: 3, usesClone: false },
  );
  assert.equal(
    getLoopStepTarget({ activeIndex: 0, direction: 1, total: 1, clonesReady: true }),
    null,
  );
});

test("every autoplay step resolves back to the intended real vehicle", () => {
  for (let active = 0; active < TOTAL; active += 1) {
    for (const direction of [1, -1]) {
      const target = getLoopStepTarget({
        activeIndex: active,
        direction,
        total: TOTAL,
        clonesReady: true,
      });
      assert.equal(
        resolveVehicleIndexFromSlide(target.trackIndex, TOTAL, true),
        target.realIndex,
      );
      assert.equal(
        target.realIndex,
        (active + direction + TOTAL) % TOTAL,
      );
    }
  }
});

test("direct vehicle targets and clone resolution map to the right slide", () => {
  assert.deepEqual(getVehicleTarget(2, TOTAL, true), {
    realIndex: 2,
    trackIndex: 3,
    usesClone: false,
  });
  assert.deepEqual(getVehicleTarget(-1, TOTAL, true), {
    realIndex: 3,
    trackIndex: 4,
    usesClone: false,
  });

  assert.equal(resolveVehicleIndexFromSlide(0, TOTAL, true), 3);
  assert.equal(resolveVehicleIndexFromSlide(1, TOTAL, true), 0);
  assert.equal(resolveVehicleIndexFromSlide(4, TOTAL, true), 3);
  assert.equal(resolveVehicleIndexFromSlide(5, TOTAL, true), 0);
  assert.equal(resolveVehicleIndexFromSlide(0, TOTAL, false), 0);
  assert.equal(resolveVehicleIndexFromSlide(3, TOTAL, false), 3);
});

test("clones snap silently to their identical real slide", () => {
  assert.equal(getCloneSnapSlideIndex(0, TOTAL, true), 4);
  assert.equal(getCloneSnapSlideIndex(5, TOTAL, true), 1);
  assert.equal(getCloneSnapSlideIndex(1, TOTAL, true), null);
  assert.equal(getCloneSnapSlideIndex(4, TOTAL, true), null);
  assert.equal(getCloneSnapSlideIndex(0, TOTAL, false), null);
  assert.equal(getCloneSnapSlideIndex(0, 1, true), null);
});
