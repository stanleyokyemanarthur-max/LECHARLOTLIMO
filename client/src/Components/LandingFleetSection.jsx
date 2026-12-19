import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import fleetData from "../data/fleetData";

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
// booking links and the fleet detail pages are left untouched. Transparent
// cutouts use genuine studio photographs already in the repository. Genuine
// isolated exterior photographs for the Sprinter are still needed, so that
// card uses an authentic interior photograph meanwhile.
const VEHICLE_IMAGE_OVERRIDES = {
  "cadillac-escalade": {
    src: "/images/-Cadillac.png",
    alt: "Cadillac Escalade luxury SUV",
    layout: "cutout",
    position: "50% 55%",
  },
  "chevrolet-suburban": {
    src: "/images/suburban.png",
    alt: "Chevrolet Suburban full-size SUV",
    layout: "cutout",
    position: "50% 55%",
  },
  "gmc-yukon-denali": {
    src: "/images/fleet-home/gmc-yukon-denali.png",
    alt: "GMC Yukon Denali luxury SUV",
    layout: "cutout",
    position: "50% 55%",
  },
  "sprinter-van": {
    src: "/images/Sprinter-.jpg",
    alt: "Mercedes-Benz Sprinter Van passenger seating and interior",
    layout: "photo",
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

function LandingFleetSection() {
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const getCards = useCallback(
    () =>
      Array.from(
        scrollRef.current?.querySelectorAll("[data-fleet-card]") || [],
      ),
    [],
  );

  const syncActiveIndex = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;

    const cards = getCards();
    if (!cards.length) return;

    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;

    cards.forEach((card, index) => {
      const distance = Math.abs(card.offsetLeft - container.scrollLeft);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });

    setActiveIndex(closestIndex);
  }, [getCards]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return undefined;

    let frameId = null;
    const handleScroll = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        syncActiveIndex();
      });
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      container.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, [syncActiveIndex]);

  const goToVehicle = useCallback(
    (index) => {
      const container = scrollRef.current;
      if (!container) return;

      const cards = getCards();
      const clampedIndex = Math.max(
        0,
        Math.min(index, homepageFleet.length - 1),
      );
      const card = cards[clampedIndex];
      if (!card) return;

      const maxScroll = Math.max(
        0,
        container.scrollWidth - container.clientWidth,
      );
      const targetLeft = Math.min(card.offsetLeft, maxScroll);

      container.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      setActiveIndex(clampedIndex);
    },
    [getCards, prefersReducedMotion],
  );

  const handleTrackKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToVehicle(activeIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goToVehicle(activeIndex + 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goToVehicle(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goToVehicle(homepageFleet.length - 1);
    }
  };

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
          id="fleet-showcase-track"
          ref={scrollRef}
          role="region"
          aria-roledescription="carousel"
          aria-label="Le Charlot Limousine fleet vehicles"
          tabIndex={0}
          onKeyDown={handleTrackKeyDown}
          className="lc-fleet-showcase__track"
        >
          {homepageFleet.map((car, index) => {
            const image = getVehicleImage(car);

            return (
              <Motion.article
                key={enableReveal ? `${car.id}-reveal` : car.id}
                data-fleet-card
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
                  <div
                    className={`lc-fleet-showcase__media${
                      image.layout === "cutout"
                        ? " lc-fleet-showcase__media--cutout"
                        : ""
                    }`}
                  >
                    <img
                      src={image.src}
                      alt={image.alt}
                      style={{ objectPosition: image.position }}
                      loading="lazy"
                      decoding="async"
                    />
                    <div
                      className="lc-fleet-showcase__media-shade"
                      aria-hidden="true"
                    />

                    <div className="lc-fleet-showcase__caption">
                      <h3 className="lc-fleet-showcase__name">{car.name}</h3>
                      <span
                        className="lc-fleet-showcase__media-arrow"
                        aria-hidden="true"
                      >
                        <ArrowUpRight size={20} />
                      </span>
                    </div>
                  </div>
                </Link>
              </Motion.article>
            );
          })}
        </div>

        <div className="lc-fleet-showcase__controls">
          <p className="lc-fleet-showcase__counter" aria-live="polite">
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

          <div
            className="lc-fleet-showcase__dots"
            role="group"
            aria-label="Choose a vehicle"
          >
            {homepageFleet.map((car, index) => (
              <button
                key={car.id}
                type="button"
                onClick={() => goToVehicle(index)}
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
              onClick={() => goToVehicle(activeIndex - 1)}
              disabled={activeIndex === 0}
              aria-label="Previous vehicle"
              aria-controls="fleet-showcase-track"
              className="lc-fleet-showcase__arrow-btn"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goToVehicle(activeIndex + 1)}
              disabled={activeIndex === homepageFleet.length - 1}
              aria-label="Next vehicle"
              aria-controls="fleet-showcase-track"
              className="lc-fleet-showcase__arrow-btn"
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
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
