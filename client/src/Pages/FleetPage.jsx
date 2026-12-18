import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHero from "../Components/PageHero";
import fleetData from "../data/fleetData";
import { motion as Motion, useReducedMotion } from "framer-motion";
import {
  ChevronRight,
  Users,
  Briefcase,
  Armchair,
  Radio,
  Music,
  GlassWater,
  Sparkles,
} from "lucide-react";

const featureIcons = [
  Users,
  Briefcase,
  Armchair,
  Sparkles,
  Radio,
  Music,
  GlassWater,
];

function getFeatureIcon(index) {
  return featureIcons[index] || Sparkles;
}

const ALL_CATEGORIES = "all";

function FleetPage() {
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);
  const [activeCategory, setActiveCategory] = useState(ALL_CATEGORIES);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const categories = useMemo(() => {
    const unique = [];
    fleetData.forEach((vehicle) => {
      if (!unique.includes(vehicle.category)) unique.push(vehicle.category);
    });
    return unique;
  }, []);

  const visibleVehicles = useMemo(
    () =>
      activeCategory === ALL_CATEGORIES
        ? fleetData
        : fleetData.filter((vehicle) => vehicle.category === activeCategory),
    [activeCategory],
  );

  const fleetStructuredData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Le Charlot Limousine Fleet",
    itemListElement: fleetData.map((vehicle, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Vehicle",
        name: vehicle.name,
        category: vehicle.category,
        description: vehicle.description,
        image: new URL(
          vehicle.mainImage,
          "https://www.lecharlotlimousine.com/",
        ).toString(),
        url: `https://www.lecharlotlimousine.com/fleet/${vehicle.slug}`,
      },
    })),
  };

  return (
    <main className="lc-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(fleetStructuredData).replace(/</g, "\\u003c"),
        }}
      />
      <PageHero
        eyebrow="The fleet"
        title="A considered collection."
        description="Explore the vehicles available for your journey, with capacity and comfort details to help you choose. Availability is confirmed for your travel date during booking."
      />

      <div className="mb-10 flex flex-col items-center gap-4">
        <div
          role="group"
          aria-label="Filter vehicles by category"
          className="flex flex-wrap justify-center gap-2"
        >
          <button
            type="button"
            onClick={() => setActiveCategory(ALL_CATEGORIES)}
            aria-pressed={activeCategory === ALL_CATEGORIES}
            className={`min-h-11 rounded-full border px-5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
              activeCategory === ALL_CATEGORIES
                ? "border-[#D4AF37] bg-[#D4AF37] text-black"
                : "border-white/20 text-white/75 hover:border-[#D4AF37]/60 hover:text-white"
            }`}
          >
            All vehicles
          </button>
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              aria-pressed={activeCategory === category}
              className={`min-h-11 rounded-full border px-5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
                activeCategory === category
                  ? "border-[#D4AF37] bg-[#D4AF37] text-black"
                  : "border-white/20 text-white/75 hover:border-[#D4AF37]/60 hover:text-white"
              }`}
            >
              {category}
            </button>
          ))}
        </div>
        <p className="text-sm text-white/55" role="status">
          Showing {visibleVehicles.length} of {fleetData.length} vehicles
        </p>
      </div>

      <div className="lc-fleet-grid">
        {visibleVehicles.map((car, index) => (
          <Motion.article
            key={
              enableReveal
                ? `${activeCategory}-${car.id}-reveal`
                : `${activeCategory}-${car.id}`
            }
            initial={enableReveal ? { opacity: 0, y: 20 } : false}
            whileInView={enableReveal ? { opacity: 1, y: 0 } : undefined}
            viewport={{ once: true, margin: "-50px" }}
            transition={
              enableReveal
                ? { duration: 0.45, delay: index * 0.07 }
                : undefined
            }
            className="lc-fleet-card group flex flex-col"
          >
            <div className="lc-fleet-card__image">
              <img
                src={car.mainImage}
                alt={`${car.name} chauffeur vehicle`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05] motion-reduce:transform-none"
              />

              <span className="lc-fleet-card__index" aria-hidden="true">
                {String(car.id).padStart(2, "0")}
              </span>
            </div>

            <div className="lc-fleet-card__body">
              <div>
                <p className="lc-kicker">{car.category}</p>

                <h2 className="lc-fleet-card__title">{car.name}</h2>

                <p className="mt-3 line-clamp-3 text-sm leading-6 text-white/65">
                  {car.description}
                </p>

                <ul className="lc-fleet-card__specs">
                  <li className="flex items-center gap-2">
                    <Users
                      className="h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <span>{car.capacity}</span>
                  </li>

                  <li className="flex items-start gap-2">
                    <Briefcase
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <span>{car.luggage}</span>
                  </li>

                  {car.features.slice(0, 3).map((feature, featureIndex) => {
                    const Icon = getFeatureIcon(featureIndex + 2);

                    return (
                      <li
                        key={`${car.id}-feature-${featureIndex}`}
                        className="flex items-center gap-2"
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 text-[#D4AF37]"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-7 flex flex-col gap-2">
                <Link
                  to={`/reserve?vehicle=${encodeURIComponent(car.name)}`}
                  className="lc-button w-full justify-center"
                >
                  Reserve this vehicle
                </Link>
                <Link
                  to={`/fleet/${car.slug}`}
                  className="lc-button lc-button--outline flex w-full items-center justify-center gap-2"
                >
                  Explore vehicle
                  <ChevronRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </Motion.article>
        ))}
      </div>

      <div className="mx-auto mt-14 flex max-w-2xl flex-col items-center gap-3 text-center">
        <p className="text-sm leading-6 text-white/60">
          Looking for hourly service or a custom itinerary? Request a tailored
          quote and our team will confirm pricing and availability.
        </p>
        <Link to="/quote" className="lc-button lc-button--outline">
          Request a quote
        </Link>
      </div>
    </main>
  );
}

export default FleetPage;
