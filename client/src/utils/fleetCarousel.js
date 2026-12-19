// Pure loop/autoplay helpers for the homepage fleet carousel.
// Clone track layout when clonesReady is true:
//   [lastClone, ...realSlides, firstClone]
// so the track can move one slide at a time across the seam and then snap
// silently from the clone to its identical real slide.

export const FLEET_AUTOPLAY_INTERVAL_MS = 4500;
export const FLEET_INTERACTION_RESUME_DELAY_MS = 6000;
export const FLEET_SCROLL_SETTLE_MS = 140;

export function normalizeVehicleIndex(index, total) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return ((index % total) + total) % total;
}

export function getTrackSlideIndex(realIndex, total, clonesReady) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return normalizeVehicleIndex(realIndex, total) + (clonesReady ? 1 : 0);
}

export function getLoopStepTarget({
  activeIndex,
  direction,
  total,
  clonesReady,
}) {
  if (!Number.isFinite(total) || total <= 1) return null;
  const current = normalizeVehicleIndex(activeIndex, total);

  if (direction > 0) {
    if (current === total - 1) {
      return clonesReady
        ? { realIndex: 0, trackIndex: total + 1, usesClone: true }
        : { realIndex: 0, trackIndex: 0, usesClone: false };
    }
    const realIndex = current + 1;
    return {
      realIndex,
      trackIndex: getTrackSlideIndex(realIndex, total, clonesReady),
      usesClone: false,
    };
  }

  if (current === 0) {
    return clonesReady
      ? { realIndex: total - 1, trackIndex: 0, usesClone: true }
      : { realIndex: total - 1, trackIndex: total - 1, usesClone: false };
  }
  const realIndex = current - 1;
  return {
    realIndex,
    trackIndex: getTrackSlideIndex(realIndex, total, clonesReady),
    usesClone: false,
  };
}

export function getVehicleTarget(realIndex, total, clonesReady) {
  if (!Number.isFinite(total) || total <= 0) return null;
  const normalized = normalizeVehicleIndex(realIndex, total);
  return {
    realIndex: normalized,
    trackIndex: getTrackSlideIndex(normalized, total, clonesReady),
    usesClone: false,
  };
}

export function resolveVehicleIndexFromSlide(slideIndex, total, clonesReady) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  if (!clonesReady) return normalizeVehicleIndex(slideIndex, total);
  if (slideIndex <= 0) return total - 1;
  if (slideIndex >= total + 1) return 0;
  return normalizeVehicleIndex(slideIndex - 1, total);
}

export function getCloneSnapSlideIndex(slideIndex, total, clonesReady) {
  if (!clonesReady || !Number.isFinite(total) || total <= 1) return null;
  if (slideIndex <= 0) return total;
  if (slideIndex >= total + 1) return 1;
  return null;
}
