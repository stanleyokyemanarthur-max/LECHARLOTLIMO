import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import fleetData from "../data/fleetData";
import {
  FLEET_AUTOPLAY_INTERVAL_MS,
  FLEET_INTERACTION_RESUME_DELAY_MS,
  FLEET_SCROLL_SETTLE_MS,
  getCloneSnapSlideIndex,
  getLoopStepTarget,
  getVehicleTarget,
  resolveVehicleIndexFromSlide,
} from "../utils/fleetCarousel";

// Homepage showcases only the four vehicle categories currently in service.
// Other catalog entries remain in fleetData for the fleet page until a
// separate, approved change removes them there.
const HOMEPAGE_FLEET_SLUGS = [
  "cadillac-escalade",
  "chevrolet-suburban",
  "gmc-yukon-denali",
  "sprinter-van",
];

const homepageFleet = HOMEPAGE_FLEET_SLUGS.map((slug) =>
  fleetData.find((car) => car.slug === slug),
).filter(Boolean);

// Presentation-only image mapping for the homepage showcase. Vehicle data,
// booking links and the fleet detail pages are left untouched. All four cards
// use optimised transparent PNG cutouts framed on a shared 800x600 canvas so
// scale, ground line and presentation stay consistent across the carousel.
const VEHICLE_IMAGE_OVERRIDES = {
  "cadillac-escalade": {
    src: "/images/fleet-showcase/cadillac-escalade.png",
    alt: "Cadillac Escalade luxury SUV",
    layout: "cutout",
    position: "50% 50%",
  },
  "chevrolet-suburban": {
    src: "/images/fleet-showcase/chevrolet-suburban.png",
    alt: "Chevrolet Suburban full-size SUV",
    layout: "cutout",
    position: "50% 50%",
  },
  "gmc-yukon-denali": {
    src: "/images/fleet-showcase/gmc-yukon-denali.png",
    alt: "GMC Yukon Denali luxury SUV",
    layout: "cutout",
    position: "50% 50%",
  },
  "sprinter-van": {
    src: "/images/fleet-showcase/mercedes-sprinter.png",
    alt: "Mercedes-Benz Sprinter Van passenger van",
    layout: "cutout",
    position: "50% 50%",
  },
};

const getVehicleImage = (car) => {
  const override = VEHICLE_IMAGE_OVERRIDES[car.slug];
  if (override) return override;

  return {
    src: car.mainImage,
    alt: `${car.name} chauffeur vehicle`,
    layout: "photo",
    position: "50% 55%",
  };
};

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function LandingFleetSection() {
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);
  const [clonesReady, setClonesReady] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isInView, setIsInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const [isInteractionCooling, setIsInteractionCooling] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

  const carouselRef = useRef(null);
  const scrollRef = useRef(null);
  const activeIndexRef = useRef(0);
  const programmaticScrollRef = useRef(null);
  const userPointerRef = useRef(false);
  const coolingRef = useRef(false);
  const interactionTimeoutRef = useRef(null);
  const settleTimeoutRef = useRef(null);
  const scrollFrameRef = useRef(null);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const setActiveVehicleIndex = useCallback((index) => {
    activeIndexRef.current = index;
    setActiveIndex(index);
  }, []);

  const getSlides = useCallback(
    () =>
      Array.from(
        scrollRef.current?.querySelectorAll("[data-fleet-slide]") || [],
      ),
    [],
  );

  const settleScrollRef = useRef(null);

  const scheduleSettle = useCallback(() => {
    if (settleTimeoutRef.current) {
      window.clearTimeout(settleTimeoutRef.current);
    }
    settleTimeoutRef.current = window.setTimeout(() => {
      settleTimeoutRef.current = null;
      settleScrollRef.current?.();
    }, FLEET_SCROLL_SETTLE_MS);
  }, []);

  // Add loop clones after hydration so the prerendered markup keeps exactly
  // four real vehicle cards and four links. The next layout effect aligns the
  // track with the real first slide before the clones are painted.
  useIsomorphicLayoutEffect(() => {
    if (clonesReady || homepageFleet.length <= 1) return;
    setClonesReady(true);
  }, [clonesReady]);

  useIsomorphicLayoutEffect(() => {
    if (!clonesReady) return;
    const container = scrollRef.current;
    if (!container) return;
    const slides = getSlides();
    const target = getVehicleTarget(
      activeIndexRef.current,
      homepageFleet.length,
      true,
    );
    const slide = target ? slides[target.trackIndex] : null;
    if (!slide) return;
    const maxScroll = Math.max(
      0,
      container.scrollWidth - container.clientWidth,
    );
    container.scrollTo({
      left: Math.min(slide.offsetLeft, maxScroll),
      behavior: "auto",
    });
  }, [clonesReady, getSlides]);

  const findClosestSlideIndex = useCallback((container, slides) => {
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;

    slides.forEach((slide, index) => {
      const distance = Math.abs(slide.offsetLeft - container.scrollLeft);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });

    return closestIndex;
  }, []);

  const syncActiveIndexFromScroll = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;
    // A programmatic smooth scroll already set the intended index; reading
    // intermediate scroll positions would make the counter flicker.
    if (programmaticScrollRef.current) return;

    const slides = getSlides();
    if (!slides.length) return;

    const closestIndex = findClosestSlideIndex(container, slides);
    setActiveVehicleIndex(
      resolveVehicleIndexFromSlide(
        closestIndex,
        homepageFleet.length,
        clonesReady,
      ),
    );
  }, [
    clonesReady,
    findClosestSlideIndex,
    getSlides,
    setActiveVehicleIndex,
  ]);

  const settleScroll = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;

    const total = homepageFleet.length;
    const slides = getSlides();
    if (!slides.length) return;

    const maxScroll = Math.max(
      0,
      container.scrollWidth - container.clientWidth,
    );
    const pendingTarget = programmaticScrollRef.current;

    if (pendingTarget) {
      const targetSlide = slides[pendingTarget.trackIndex];
      const targetLeft = targetSlide
        ? Math.min(targetSlide.offsetLeft, maxScroll)
        : null;
      const arrived =
        targetLeft !== null &&
        Math.abs(container.scrollLeft - targetLeft) <= 4;
      const timedOut = performance.now() - pendingTarget.startedAt > 3000;

      // The scroll timer can fire during a stalled animation frame; wait for
      // the target position instead of settling on an intermediate slide.
      if (!arrived && !timedOut) {
        scheduleSettle();
        return;
      }

      if (arrived) {
        programmaticScrollRef.current = null;
        const snapIndex = getCloneSnapSlideIndex(
          pendingTarget.trackIndex,
          total,
          clonesReady,
        );
        if (snapIndex !== null && slides[snapIndex]) {
          container.scrollTo({
            left: Math.min(slides[snapIndex].offsetLeft, maxScroll),
            behavior: "auto",
          });
        }
        setActiveVehicleIndex(pendingTarget.realIndex);
        return;
      }

      programmaticScrollRef.current = null;
    }

    const closestIndex = findClosestSlideIndex(container, slides);
    let resolvedSlideIndex = closestIndex;

    // After looping across the seam, silently snap from the clone to its
    // identical real slide. Skip while a finger is still on the track.
    if (!userPointerRef.current) {
      const snapIndex = getCloneSnapSlideIndex(
        closestIndex,
        total,
        clonesReady,
      );
      if (snapIndex !== null && slides[snapIndex]) {
        container.scrollTo({
          left: Math.min(slides[snapIndex].offsetLeft, maxScroll),
          behavior: "auto",
        });
        resolvedSlideIndex = snapIndex;
      }
    }

    setActiveVehicleIndex(
      resolveVehicleIndexFromSlide(
        resolvedSlideIndex,
        total,
        clonesReady,
      ),
    );
  }, [
    clonesReady,
    findClosestSlideIndex,
    getSlides,
    scheduleSettle,
    setActiveVehicleIndex,
  ]);

  useIsomorphicLayoutEffect(() => {
    settleScrollRef.current = settleScroll;
  }, [settleScroll]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return undefined;

    const handleScroll = () => {
      if (scrollFrameRef.current === null) {
        scrollFrameRef.current = window.requestAnimationFrame(() => {
          scrollFrameRef.current = null;
          syncActiveIndexFromScroll();
        });
      }
      scheduleSettle();
    };

    container.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      container.removeEventListener("scroll", handleScroll);
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      if (settleTimeoutRef.current) {
        window.clearTimeout(settleTimeoutRef.current);
        settleTimeoutRef.current = null;
      }
    };
  }, [scheduleSettle, syncActiveIndexFromScroll]);

  useEffect(() => {
    const handleResize = () => {
      const container = scrollRef.current;
      if (!container) return;
      const target = getVehicleTarget(
        activeIndexRef.current,
        homepageFleet.length,
        clonesReady,
      );
      const slides = getSlides();
      const slide = target ? slides[target.trackIndex] : null;
      if (!slide) return;
      const maxScroll = Math.max(
        0,
        container.scrollWidth - container.clientWidth,
      );
      container.scrollTo({
        left: Math.min(slide.offsetLeft, maxScroll),
        behavior: "auto",
      });
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [clonesReady, getSlides]);

  useEffect(() => {
    const node = carouselRef.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => setIsInView(entry.isIntersecting));
      },
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const handleVisibility = () => setPageVisible(!document.hidden);
    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const scrollToSlide = useCallback(
    (slideIndex, realIndex) => {
      const container = scrollRef.current;
      if (!container) return;

      const slides = getSlides();
      const slide = slides[slideIndex];
      if (!slide) return;

      const maxScroll = Math.max(
        0,
        container.scrollWidth - container.clientWidth,
      );
      const targetLeft = Math.min(slide.offsetLeft, maxScroll);
      const behavior = prefersReducedMotion ? "auto" : "smooth";
      const shouldAnimate =
        behavior === "smooth" &&
        Math.abs(container.scrollLeft - targetLeft) > 1;
      const resolvedRealIndex =
        typeof realIndex === "number"
          ? realIndex
          : resolveVehicleIndexFromSlide(
              slideIndex,
              homepageFleet.length,
              clonesReady,
            );
      programmaticScrollRef.current = shouldAnimate
        ? {
            trackIndex: slideIndex,
            realIndex: resolvedRealIndex,
            startedAt: performance.now(),
          }
        : null;

      container.scrollTo({
        left: targetLeft,
        behavior,
      });
    },
    [clonesReady, getSlides, prefersReducedMotion],
  );

  const goToVehicle = useCallback(
    (index) => {
      const target = getVehicleTarget(
        index,
        homepageFleet.length,
        clonesReady,
      );
      if (!target) return;
      setActiveVehicleIndex(target.realIndex);
      scrollToSlide(target.trackIndex, target.realIndex);
    },
    [clonesReady, scrollToSlide, setActiveVehicleIndex],
  );

  const stepVehicle = useCallback(
    (direction) => {
      const target = getLoopStepTarget({
        activeIndex: activeIndexRef.current,
        direction,
        total: homepageFleet.length,
        clonesReady,
      });
      if (!target) return;
      setActiveVehicleIndex(target.realIndex);
      scrollToSlide(target.trackIndex, target.realIndex);
    },
    [clonesReady, scrollToSlide, setActiveVehicleIndex],
  );

  const startInteractionCooldown = useCallback(() => {
    if (interactionTimeoutRef.current) {
      window.clearTimeout(interactionTimeoutRef.current);
    }
    if (!coolingRef.current) {
      coolingRef.current = true;
      setIsInteractionCooling(true);
    }
    interactionTimeoutRef.current = window.setTimeout(() => {
      interactionTimeoutRef.current = null;
      coolingRef.current = false;
      setIsInteractionCooling(false);
    }, FLEET_INTERACTION_RESUME_DELAY_MS);
  }, []);

  const cancelInteractionCooldown = useCallback(() => {
    if (interactionTimeoutRef.current) {
      window.clearTimeout(interactionTimeoutRef.current);
      interactionTimeoutRef.current = null;
    }
    if (coolingRef.current) {
      coolingRef.current = false;
      setIsInteractionCooling(false);
    }
  }, []);

  useEffect(
    () => () => {
      if (interactionTimeoutRef.current) {
        window.clearTimeout(interactionTimeoutRef.current);
      }
      if (settleTimeoutRef.current) {
        window.clearTimeout(settleTimeoutRef.current);
      }
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
      }
    },
    [],
  );

  const canAutoplay =
    motionReady &&
    !prefersReducedMotion &&
    clonesReady &&
    homepageFleet.length > 1;
  const isAutoplayActive =
    canAutoplay &&
    isInView &&
    pageVisible &&
    !isHovered &&
    !isFocusWithin &&
    !isTouching &&
    !isInteractionCooling &&
    !userPaused;

  useEffect(() => {
    if (!isAutoplayActive) return undefined;
    const timer = window.setTimeout(() => {
      stepVehicle(1);
    }, FLEET_AUTOPLAY_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isAutoplayActive, stepVehicle]);

  const handleManualStep = (direction) => {
    startInteractionCooldown();
    stepVehicle(direction);
  };

  const handleSelectVehicle = (index) => {
    startInteractionCooldown();
    goToVehicle(index);
  };

  const handleToggleUserPaused = () => {
    setUserPaused((previous) => !previous);
  };

  const handleWrapperPointerEnter = (event) => {
    if (event.pointerType === "mouse") setIsHovered(true);
  };

  const handleWrapperPointerLeave = (event) => {
    if (event.pointerType === "mouse") setIsHovered(false);
  };

  const handleWrapperFocus = (event) => {
    const supportsFocusVisible =
      typeof event.target.matches === "function" &&
      event.target.matches(":focus-visible");
    if (supportsFocusVisible) setIsFocusWithin(true);
  };

  const handleWrapperBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsFocusWithin(false);
    }
  };

  const handleWrapperKeyDownCapture = () => {
    setIsFocusWithin(true);
    startInteractionCooldown();
  };

  const beginTouchInteraction = () => {
    programmaticScrollRef.current = null;
    userPointerRef.current = true;
    cancelInteractionCooldown();
    setIsTouching(true);
    if (settleTimeoutRef.current) {
      window.clearTimeout(settleTimeoutRef.current);
      settleTimeoutRef.current = null;
    }
  };

  const endTouchInteraction = () => {
    if (!userPointerRef.current) return;
    userPointerRef.current = false;
    setIsTouching(false);
    startInteractionCooldown();
    scheduleSettle();
  };

  const handleTouchStart = () => {
    beginTouchInteraction();
  };

  const handleTouchEnd = () => {
    endTouchInteraction();
  };

  const handlePointerDown = (event) => {
    if (event.pointerType !== "touch") return;
    beginTouchInteraction();
  };

  const handlePointerUp = (event) => {
    if (event.pointerType !== "touch") return;
    endTouchInteraction();
  };

  const handleWheel = () => {
    programmaticScrollRef.current = null;
    startInteractionCooldown();
  };

  const handleTrackKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      handleManualStep(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      handleManualStep(1);
    } else if (event.key === "Home") {
      event.preventDefault();
      startInteractionCooldown();
      goToVehicle(0);
    } else if (event.key === "End") {
      event.preventDefault();
      startInteractionCooldown();
      goToVehicle(homepageFleet.length - 1);
    }
  };

  const enableReveal = motionReady && !prefersReducedMotion;
  const shouldShowAutoplayToggle =
    motionReady && !prefersReducedMotion && homepageFleet.length > 1;
  const realSlides = homepageFleet.map((car, index) => ({
    key: car.id,
    car,
    index,
    clone: false,
  }));
  const trackSlides =
    clonesReady && homepageFleet.length > 1
      ? [
          {
            key: "clone-last",
            car: homepageFleet[homepageFleet.length - 1],
            index: homepageFleet.length - 1,
            clone: true,
          },
          ...realSlides,
          {
            key: "clone-first",
            car: homepageFleet[0],
            index: 0,
            clone: true,
          },
        ]
      : realSlides;

  return (
    <section
      className="lc-fleet-showcase"
      aria-labelledby="fleet-showcase-title"
    >
      <div className="lc-fleet-showcase__inner">
        <Motion.header
          key={enableReveal ? "fleet-header-reveal" : "fleet-header-static"}
          initial={enableReveal ? { opacity: 0, y: 22 } : false}
          whileInView={enableReveal ? { opacity: 1, y: 0 } : undefined}
          viewport={{ once: true, amount: 0.3 }}
          transition={enableReveal ? { duration: 0.65, ease: "easeOut" } : undefined}
          className="lc-fleet-showcase__header"
        >
          <p className="lc-fleet-showcase__eyebrow">The Collection</p>
          <h2 id="fleet-showcase-title" className="lc-fleet-showcase__title">
            Our <span className="lc-fleet-showcase__title-accent">Fleet</span>
          </h2>
          <p className="lc-fleet-showcase__intro">
            From the Cadillac Escalade and Chevrolet Suburban to the GMC Yukon
            Denali and Mercedes-Benz Sprinter Van, explore the four vehicles
            available for chauffeur-driven travel across Atlanta and the
            surrounding metropolitan area. Availability is confirmed for your
            travel date when you book.
          </p>
        </Motion.header>

        <div
          ref={carouselRef}
          className="lc-fleet-showcase__carousel"
          data-autoplay={isAutoplayActive ? "running" : "paused"}
          onPointerEnter={handleWrapperPointerEnter}
          onPointerLeave={handleWrapperPointerLeave}
          onFocus={handleWrapperFocus}
          onBlur={handleWrapperBlur}
          onKeyDownCapture={handleWrapperKeyDownCapture}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          <div
            id="fleet-showcase-track"
            ref={scrollRef}
            role="region"
            aria-roledescription="carousel"
            aria-label="Le Charlot Limousine fleet vehicles"
            tabIndex={0}
            onKeyDown={handleTrackKeyDown}
            className="lc-fleet-showcase__track"
          >
            {trackSlides.map((slide) => {
              const { car, index, clone } = slide;
              const image = getVehicleImage(car);
              const media = (
                <div
                  className={`lc-fleet-showcase__media${
                    image.layout === "cutout"
                      ? " lc-fleet-showcase__media--cutout"
                      : ""
                  }`}
                >
                  <img
                    src={image.src}
                    alt={clone ? "" : image.alt}
                    style={{ objectPosition: image.position }}
                    loading="lazy"
                    decoding="async"
                  />
                  <div
                    className="lc-fleet-showcase__media-shade"
                    aria-hidden="true"
                  />

                  <div className="lc-fleet-showcase__caption">
                    {clone ? (
                      <div className="lc-fleet-showcase__name">{car.name}</div>
                    ) : (
                      <h3 className="lc-fleet-showcase__name">{car.name}</h3>
                    )}
                    <span
                      className="lc-fleet-showcase__media-arrow"
                      aria-hidden="true"
                    >
                      <ArrowUpRight size={20} />
                    </span>
                  </div>
                </div>
              );

              if (clone) {
                return (
                  <div
                    key={slide.key}
                    data-fleet-slide="true"
                    data-fleet-clone="true"
                    aria-hidden="true"
                    className="lc-fleet-showcase__card lc-fleet-showcase__card--clone pointer-events-none select-none"
                  >
                    <div className="lc-fleet-showcase__card-link">{media}</div>
                  </div>
                );
              }

              return (
                <Motion.article
                  key={enableReveal ? `${car.id}-reveal` : car.id}
                  data-fleet-card
                  data-fleet-slide="true"
                  data-fleet-index={index}
                  aria-label={car.name}
                  initial={enableReveal ? { opacity: 0, y: 26 } : false}
                  whileInView={enableReveal ? { opacity: 1, y: 0 } : undefined}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={
                    enableReveal
                      ? { duration: 0.55, delay: index === 0 ? 0.12 : 0.05 }
                      : undefined
                  }
                  className="lc-fleet-showcase__card group"
                >
                  <Link
                    to={`/fleet/${car.slug}`}
                    aria-label={`View ${car.name} details`}
                    className="lc-fleet-showcase__card-link"
                  >
                    {media}
                  </Link>
                </Motion.article>
              );
            })}
          </div>

          <div className="lc-fleet-showcase__controls">
            <div className="lc-fleet-showcase__status">
              <p
                className="lc-fleet-showcase__counter"
                aria-live={isAutoplayActive ? "off" : "polite"}
              >
                <span className="lc-fleet-showcase__counter-current">
                  {String(activeIndex + 1).padStart(2, "0")}
                </span>
                <span className="lc-fleet-showcase__counter-sep" aria-hidden="true">
                  /
                </span>
                <span className="lc-fleet-showcase__counter-total">
                  {String(homepageFleet.length).padStart(2, "0")}
                </span>
              </p>

              {shouldShowAutoplayToggle && (
                <button
                  type="button"
                  onClick={handleToggleUserPaused}
                  aria-label={
                    userPaused
                      ? "Resume automatic vehicle slideshow"
                      : "Pause automatic vehicle slideshow"
                  }
                  aria-pressed={userPaused}
                  className="lc-fleet-showcase__autoplay-btn"
                >
                  {userPaused ? (
                    <Play size={15} aria-hidden="true" />
                  ) : (
                    <Pause size={15} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            <div
              className="lc-fleet-showcase__dots"
              role="group"
              aria-label="Choose a vehicle"
            >
              {homepageFleet.map((car, index) => (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => handleSelectVehicle(index)}
                  aria-label={`Show ${car.name}`}
                  aria-controls="fleet-showcase-track"
                  aria-current={activeIndex === index ? "true" : undefined}
                  className="lc-fleet-showcase__dot"
                />
              ))}
            </div>

            <div className="lc-fleet-showcase__arrows">
              <button
                type="button"
                onClick={() => handleManualStep(-1)}
                aria-label="Previous vehicle"
                aria-controls="fleet-showcase-track"
                className="lc-fleet-showcase__arrow-btn"
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleManualStep(1)}
                aria-label="Next vehicle"
                aria-controls="fleet-showcase-track"
                className="lc-fleet-showcase__arrow-btn"
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="lc-fleet-showcase__footer">
          <p className="lc-fleet-showcase__note">
            Vehicle availability depends on your travel date and is confirmed
            during the booking process. Need a custom arrangement or hourly
            service? <Link to="/quote">Request a quote</Link>.
          </p>
          <Link
            to="/fleet"
            className="lc-button lc-button--outline lc-fleet-showcase__all"
          >
            Explore the full fleet
            <ChevronRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default LandingFleetSection;
