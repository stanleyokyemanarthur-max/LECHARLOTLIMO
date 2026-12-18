import React from "react";
import { Link, useParams } from "react-router-dom";
import ChauffeurData from "../data/chauffeurData.js";
import {
  getServiceBookingPath,
  normalizeBookingServiceKey,
} from "../data/bookingServices";

function ServiceDetails() {
  const { slug } = useParams();
  const service = ChauffeurData.find((s) => s.slug === slug);

  if (!service)
    return (
      <div className="text-white flex items-center justify-center h-screen bg-black">
        Service not found.
      </div>
    );


  const bookingServiceKey = normalizeBookingServiceKey(service.slug) || "general";
  const bookingPath = getServiceBookingPath(service.slug);
  const quotePath = `/quote?service=${encodeURIComponent(bookingServiceKey)}`;
  const ctaTarget =
    !service.hero.cta || service.hero.cta.link === "/reserve" || service.hero.cta.link === "/booking"
      ? bookingPath
      : service.hero.cta.link;

  const SITE_URL = "https://www.lecharlotlimousine.com";

  const servicePageUrl = `${SITE_URL}/service/${service.slug}`;

  const serviceImageUrl = service.hero.image
    ? new URL(service.hero.image, `${SITE_URL}/`).toString()
    : undefined;

  const serviceDescription = service.hero.description.join(" ");

  const serviceStructuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${servicePageUrl}#webpage`,
        "url": servicePageUrl,
        "name": `${service.title} | Le Charlot Limousine`,
        "description": serviceDescription,
        "isPartOf": {
          "@id": `${SITE_URL}/#website`
        },
        "mainEntity": {
          "@id": `${servicePageUrl}#service`
        }
      },
      {
        "@type": "Service",
        "@id": `${servicePageUrl}#service`,
        "name": service.title,
        "serviceType": service.title,
        "description": serviceDescription,
        "url": servicePageUrl,
        ...(serviceImageUrl && { "image": serviceImageUrl }),
        "provider": {
          "@id": `${SITE_URL}/#organization`
        },
        "areaServed": [
          { "@type": "City", "name": "Atlanta" },
          { "@type": "State", "name": "Georgia" },
          { "@type": "Country", "name": "United States" }
        ]
      }
    ]
  };

  return (
    <div className="bg-black text-white">

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(serviceStructuredData).replace(/</g, "\\u003c")
        }}
      />

      {/* Hero Section */}
      <div className="min-h-screen flex flex-col lg:flex-row items-center justify-center px-6 lg:px-16 py-16 gap-8">
        <div className="lg:w-1/2 max-w-xl space-y-6 mx-auto lg:mx-0 text-center lg:text-left">
          <h1 className="text-4xl lg:text-5xl font-bold">{service.title}</h1>
          <div className="space-y-4 text-gray-300 text-lg">
            {service.hero.description.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
          {service.hero.cta && (
            <div className="mt-4 flex flex-wrap justify-center lg:justify-start gap-3">
              <Link
                to={ctaTarget}
                className="inline-block btn btn-gold text-black font-semibold px-6 py-3 rounded hover:bg-[#D4AF37] transition"
              >
                {service.hero.cta.text}
              </Link>
              <Link
                to={quotePath}
                className="inline-block border border-[#D4AF37]/60 text-[#D4AF37] font-semibold px-6 py-3 rounded hover:bg-[#D4AF37]/10 transition"
              >
                Request a Quote
              </Link>
            </div>
          )}
        </div>
        <div className="lg:w-1/2 max-w-xl mx-auto">
          <img
            src={service.hero.image}
            alt={service.title}
            className="rounded-lg shadow-lg w-full object-cover max-h-[400px]"
          />
        </div>
      </div>

      {/* Sections */}
      {service.sections.map((section, index) => (
        <div
          key={index}
          className={`flex flex-col lg:flex-row items-center justify-center gap-8 px-6 lg:px-16 py-12 ${index % 2 === 1 ? "lg:flex-row-reverse" : ""
            }`}
        >
          {/* Image */}
          <div className="lg:w-1/2 max-w-lg mx-auto">
            <img
              src={section.image}
              alt={section.title}
              className="rounded-lg shadow-lg w-full object-cover max-h-[400px]"
            />
          </div>

          {/* Text */}
          <div className="lg:w-1/2 max-w-lg mx-auto text-gray-300 text-lg text-center lg:text-left space-y-4">
            <h2 className="text-2xl font-semibold text-[#B08D57]">{section.title}</h2>
            {section.text.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default ServiceDetails;
