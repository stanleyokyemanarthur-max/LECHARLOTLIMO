import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHero from "../Components/PageHero";
import fleetData from "../data/fleetData";
import {
  ChevronRight,
  Users,
  Briefcase,
  Check,
} from "lucide-react";

// The Fleet page showcases only the four vehicle categories currently offered.
// Other catalogue entries remain in fleetData for their existing detail routes
// and metadata until a separate, approved change removes them there.
const FLEET_PAGE_SLUGS = [
  "cadillac-escalade",
  "chevrolet-suburban",
  "gmc-yukon-denali",
  "sprinter-van",
];

const fleetVehicles = FLEET_PAGE_SLUGS.map((slug) =>
  fleetData.find((vehicle) => vehicle.slug === slug),
).filter(Boolean);

// Presentation-only image and copy mapping for the showroom cards. Vehicle
// data, booking links, detail pages and SEO metadata are left untouched.
const SHOWROOM_PRESENTATION = {
  "cadillac-escalade": {
    src: "/images/fleet-showcase/cadillac-escalade.png",
    alt: "Cadillac Escalade luxury SUV",
    summary:
      "Flagship luxury SUV for executive airport transfers and VIP travel.",
  },
  "chevrolet-suburban": {
    src: "/images/fleet-showcase/chevrolet-suburban.png",
    alt: "Chevrolet Suburban full-size SUV",
    summary:
      "Full-size SUV with generous space for groups and corporate travel.",
  },
  "gmc-yukon-denali": {
    src: "/images/fleet-showcase/gmc-yukon-denali.png",
    alt: "GMC Yukon Denali luxury SUV",
    summary:
      "Refined luxury SUV pairing quiet comfort with commanding presence.",
  },
  "sprinter-van": {
    src: "/images/fleet-showcase/mercedes-sprinter.png",
    alt: "Mercedes-Benz Sprinter Van passenger van",
    summary:
      "Executive passenger van designed for corporate groups and events.",
  },
};

const getShowroomPresentation = (vehicle) => {
  const presentation = SHOWROOM_PRESENTATION[vehicle.slug];
  if (presentation?.src) {
    return {
      src: presentation.src,
      alt: presentation.alt || `${vehicle.name} chauffeur vehicle`,
      summary: presentation.summary || vehicle.description,
    };
  }

  return {
    src: vehicle.mainImage,
    alt: `${vehicle.name} chauffeur vehicle`,
    summary: vehicle.description,
  };
};

const ALL_CATEGORIES = "all";
const MAX_CARD_FEATURES = 3;

function FleetPage() {
  const [activeCategory, setActiveCategory] = useState(ALL_CATEGORIES);

  const categories = useMemo(() => {
    const unique = [];
    fleetVehicles.forEach((vehicle) => {
      if (!unique.includes(vehicle.category)) unique.push(vehicle.category);
    });
    return unique;
  }, []);

  const visibleVehicles = useMemo(
    () =>
      activeCategory === ALL_CATEGORIES
        ? fleetVehicles
        : fleetVehicles.filter(
            (vehicle) => vehicle.category === activeCategory,
          ),
    [activeCategory],
  );

  const fleetStructuredData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Le Charlot Limousine Fleet",
    numberOfItems: fleetVehicles.length,
    itemListElement: fleetVehicles.map((vehicle, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Vehicle",
        name: vehicle.name,
        category: vehicle.category,
        description: getShowroomPresentation(vehicle).summary,
        image: new URL(
          getShowroomPresentation(vehicle).src,
          "https://www.lecharlotlimousine.com/",
        ).toString(),
        url: `https://www.lecharlotlimousine.com/fleet/${vehicle.slug}`,
      },
    })),
  };

  return (
    <main className="lc-page lc-fleet-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(fleetStructuredData).replace(/</g, "\\u003c"),
        }}
      />
      <PageHero
        eyebrow="The Collection"
        title={
          <>
            Our{" "}
            <em className="lc-fleet-page__title-accent">Fleet</em>
          </>
        }
        description="A curated collection of executive SUVs and a flagship passenger van, each prepared for airport transfers, corporate travel and milestone occasions across Atlanta. Availability is confirmed for your travel date during booking."
      />

      <section className="lc-fleet-showroom" aria-label="Vehicle collection">
        <div className="lc-fleet-showroom__toolbar">
          <div
            role="group"
            aria-label="Filter vehicles by category"
            className="lc-fleet-showroom__filters"
          >
            <button
              type="button"
              onClick={() => setActiveCategory(ALL_CATEGORIES)}
              aria-pressed={activeCategory === ALL_CATEGORIES}
              className="lc-fleet-showroom__filter"
            >
              All vehicles
            </button>
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                aria-pressed={activeCategory === category}
                className="lc-fleet-showroom__filter"
              >
                {category}
              </button>
            ))}
          </div>
          <p
            className="lc-fleet-showroom__count"
            role="status"
            aria-live="polite"
          >
            Showing <span>{visibleVehicles.length}</span> of{" "}
            {fleetVehicles.length} vehicles
          </p>
        </div>

        <div className="lc-fleet-showroom__grid">
          {visibleVehicles.map((car) => {
            const presentation = getShowroomPresentation(car);
            const catalogueNumber = fleetVehicles.indexOf(car) + 1;

            return (
              <article
                key={`${activeCategory}-${car.id}`}
                className="lc-fleet-showroom__card group"
              >
                <div className="lc-fleet-showroom__media">
                  <img
                    src={presentation.src}
                    alt={presentation.alt}
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="lc-fleet-showroom__index" aria-hidden="true">
                    {String(catalogueNumber).padStart(2, "0")}
                  </span>
                </div>

                <div className="lc-fleet-showroom__body">
                  <p className="lc-kicker">{car.category}</p>
                  <h2 className="lc-fleet-showroom__title">{car.name}</h2>
                  <p className="lc-fleet-showroom__summary">
                    {presentation.summary}
                  </p>

                  <ul className="lc-fleet-showroom__specs">
                    <li>
                      <Users aria-hidden="true" />
                      <span>{car.capacity}</span>
                    </li>
                    <li>
                      <Briefcase aria-hidden="true" />
                      <span>{car.luggage}</span>
                    </li>
                  </ul>

                  <ul
                    className="lc-fleet-showroom__features"
                    aria-label={`${car.name} key features`}
                  >
                    {car.features
                      .slice(0, MAX_CARD_FEATURES)
                      .map((feature, featureIndex) => (
                        <li key={`${car.id}-feature-${featureIndex}`}>
                          <Check aria-hidden="true" />
                          <span>{feature}</span>
                        </li>
                      ))}
                  </ul>

                  <div className="lc-fleet-showroom__actions">
                    <Link
                      to={`/reserve?vehicle=${encodeURIComponent(car.name)}`}
                      className="lc-button lc-fleet-showroom__cta"
                    >
                      Reserve This Vehicle
                    </Link>
                    <Link
                      to={`/fleet/${car.slug}`}
                      className="lc-button lc-button--outline lc-fleet-showroom__cta"
                    >
                      Explore Vehicle
                      <ChevronRight
                        className="h-4 w-4 transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="lc-fleet-showroom__closing">
          <p>
            Looking for hourly service or a custom itinerary? Request a tailored
            quote and our team will confirm pricing and availability.
          </p>
          <Link
            to="/quote"
            className="lc-button lc-button--outline lc-button--large"
          >
            Request a Quote
          </Link>
        </div>
      </section>
    </main>
  );
}

export default FleetPage;
