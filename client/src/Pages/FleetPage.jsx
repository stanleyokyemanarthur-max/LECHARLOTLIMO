
import React from "react";
import { Link } from "react-router-dom";
import PageHero from "../Components/PageHero";
import fleetData from "../data/fleetData";
import {
  Users,
  Briefcase,
  Armchair,
  Radio,
  Music,
  GlassWater,
  Sparkles,
} from "lucide-react";

// Display icons based on vehicle features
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

function FleetPage() {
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
        image: new URL(vehicle.mainImage, "https://www.lecharlotlimousine.com/").toString(),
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
        description="Explore the vehicles available for your journey, with capacity and comfort details to help you choose."
      />

      <div className="lc-fleet-grid">
        {fleetData.map((car) => (
          <article key={car.id} className="lc-fleet-card group">
            <div className="lc-fleet-card__image">
              <img
                src={car.mainImage}
                alt={`${car.name} chauffeur vehicle`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.035] motion-reduce:transform-none"
              />

              <span className="lc-fleet-card__index" aria-hidden="true">
                {String(car.id).padStart(2, "0")}
              </span>
            </div>

            <div className="lc-fleet-card__body">
              <div>
                <p className="lc-kicker">{car.category}</p>

                <h2 className="lc-fleet-card__title">
                  {car.name}
                </h2>

                <ul className="lc-fleet-card__specs">
                  <li className="flex items-center gap-2">
                    <Users
                      className="h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <span>{car.capacity}</span>
                  </li>

                  <li className="flex items-center gap-2">
                    <Briefcase
                      className="h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <span>{car.luggage}</span>
                  </li>

                  {car.features.slice(0, 2).map((feature, index) => {
                    const Icon = getFeatureIcon(index + 2);

                    return (
                      <li
                        key={`${car.id}-feature-${index}`}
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

              <Link
                to={`/fleet/${car.slug}`}
                className="lc-button lc-button--outline mt-7 w-full"
              >
                Explore vehicle <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

export default FleetPage;
