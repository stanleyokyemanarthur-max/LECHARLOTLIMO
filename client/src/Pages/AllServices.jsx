import React from "react";
import { Link } from "react-router-dom";
import servicesData from "../data/servicesData.js";
import { getServiceBookingPath } from "../data/bookingServices.js";
const SITE_URL = "https://www.lecharlotlimousine.com";

const servicesStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "CollectionPage",
      "@id": `${SITE_URL}/services#webpage`,
      "url": `${SITE_URL}/services`,
      "name": "Chauffeur Services | Le Charlot Limousine",
      "description":
        "Explore luxury chauffeur services across Metro Atlanta, including airport transfers, executive travel, weddings, sporting events and special occasions.",
      "isPartOf": {
        "@id": `${SITE_URL}/#website`
      },
      "about": {
        "@id": `${SITE_URL}/#organization`
      },
      "mainEntity": {
        "@id": `${SITE_URL}/services#itemlist`
      }
    },
    {
      "@type": "ItemList",
      "@id": `${SITE_URL}/services#itemlist`,
      "name": "Le Charlot Limousine Chauffeur Services",
      "itemListOrder": "https://schema.org/ItemListUnordered",
      "numberOfItems": servicesData.length,
      "itemListElement": servicesData.map((service, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "item": {
          "@type": "Service",
          "name": service.title,
          "description": service.description,
          "url": `${SITE_URL}/services/${service.slug}`,
          "provider": {
            "@id": `${SITE_URL}/#organization`
          },
          "areaServed": {
            "@type": "City",
            "name": "Atlanta"
          }
        }
      }))
    }
  ]
};
import PageHero from "../Components/PageHero";

function AllServices() {

  return (
    <main className="lc-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(servicesStructuredData).replace(/</g, "\\u003c")
        }}
      />

      <PageHero
        eyebrow="Our expertise"
        title="Journeys, thoughtfully arranged."
        description="Le Charlot Limousine offers chauffeur services across Metro Atlanta, with options for airport transfers, executive travel, and special occasions."
      />

      <div className="lc-service-grid">
        {servicesData.map((service) => (
          <article
            key={service.id}
            className="lc-service-card"
          >
            <div className="lc-service-card__icon">
              <img
                src={service.icon}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
              />
            </div>
            <p className="lc-kicker">{service.tagline || "Chauffeur service"}</p>
            <h2 className="lc-service-card__title">{service.title}</h2>

            <p className="lc-service-card__description">
              {service.description}
            </p>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link
                to={getServiceBookingPath(service.slug)}
                className="lc-text-link"
              >
                Book this service <span aria-hidden="true">↗</span>
              </Link>
              <Link
                to={`/services/${service.slug}`}
                className="lc-text-link"
              >
                Explore service <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

export default AllServices;