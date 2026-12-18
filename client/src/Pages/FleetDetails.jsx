
import React, { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import fleetData from "../data/fleetData.js";
import { motion as Motion, useReducedMotion } from "framer-motion";
import {
  ChevronRight,
  Plus,
  ArrowLeft,
  Users,
  Briefcase,
  Armchair,
  Radio,
  Music,
  GlassWater,
  Sparkles,
} from "lucide-react";

const SITE_URL = "https://www.lecharlotlimousine.com";

// Keep these icons decorative. The feature text carries the actual meaning.
const featureIcons = [
  Armchair,
  Sparkles,
  Briefcase,
  Radio,
  Music,
  GlassWater,
  Users,
];

function getAbsoluteImageUrl(imagePath) {
  if (!imagePath) return undefined;

  try {
    return new URL(imagePath, `${SITE_URL}/`).toString();
  } catch {
    return undefined;
  }
}

function useVehiclePageMetadata(fleet) {
  useEffect(() => {
    if (!fleet) return undefined;

    const pageUrl = `${SITE_URL}/fleet/${fleet.slug}`;
    const title = `${fleet.name} Chauffeur Service in Atlanta | Le Charlot Limousine`;
    const description = fleet.description;
    const imageUrl = getAbsoluteImageUrl(fleet.mainImage);

    const previousTitle = document.title;
    document.title = title;

    const managedMeta = [];

    function updateMeta(selector, attributes, content) {
      let element = document.head.querySelector(selector);
      const wasCreated = !element;

      if (!element) {
        element = document.createElement("meta");
        document.head.appendChild(element);
      }

      const previousContent = element.getAttribute("content");

      Object.entries(attributes).forEach(([key, value]) => {
        element.setAttribute(key, value);
      });

      element.setAttribute("content", content);

      managedMeta.push({
        element,
        wasCreated,
        previousContent,
      });
    }

    updateMeta(
      'meta[name="description"]',
      { name: "description" },
      description
    );

    updateMeta(
      'meta[property="og:type"]',
      { property: "og:type" },
      "website"
    );

    updateMeta(
      'meta[property="og:title"]',
      { property: "og:title" },
      title
    );

    updateMeta(
      'meta[property="og:description"]',
      { property: "og:description" },
      description
    );

    updateMeta(
      'meta[property="og:url"]',
      { property: "og:url" },
      pageUrl
    );

    updateMeta(
      'meta[name="twitter:card"]',
      { name: "twitter:card" },
      "summary_large_image"
    );

    updateMeta(
      'meta[name="twitter:title"]',
      { name: "twitter:title" },
      title
    );

    updateMeta(
      'meta[name="twitter:description"]',
      { name: "twitter:description" },
      description
    );

    if (imageUrl) {
      updateMeta(
        'meta[property="og:image"]',
        { property: "og:image" },
        imageUrl
      );

      updateMeta(
        'meta[name="twitter:image"]',
        { name: "twitter:image" },
        imageUrl
      );
    }

    // Create or update the canonical URL.
    let canonical = document.head.querySelector(
      'link[rel="canonical"]'
    );

    const canonicalWasCreated = !canonical;
    const previousCanonical = canonical?.getAttribute("href");

    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }

    canonical.setAttribute("href", pageUrl);

    return () => {
      document.title = previousTitle;

      managedMeta.forEach(
        ({ element, wasCreated, previousContent }) => {
          if (wasCreated) {
            element.remove();
          } else if (previousContent === null) {
            element.removeAttribute("content");
          } else {
            element.setAttribute("content", previousContent);
          }
        }
      );

      if (canonicalWasCreated) {
        canonical.remove();
      } else if (previousCanonical === null) {
        canonical.removeAttribute("href");
      } else {
        canonical.setAttribute("href", previousCanonical);
      }
    };
  }, [fleet]);
}

// --- Auto-slide vehicle gallery ---
function AutoSlideGallery({ images = [], vehicleName }) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    // No need to run a timer for zero or one image.
    if (!images || images.length <= 1) return undefined;

    // Respect the visitor's reduced-motion preference.
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) return undefined;

    const interval = window.setInterval(() => {
      setCurrent((previous) => (previous + 1) % images.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [images]);

  // Keep the selected index valid if the image list changes.
  useEffect(() => {
    if (current >= images.length) {
      setCurrent(0);
    }
  }, [current, images.length]);

  if (!images || images.length === 0) {
    return (
      <div
        className="relative mt-0 flex h-[320px] w-full items-center justify-center overflow-hidden rounded-2xl bg-[#111] text-gray-400 md:h-[420px]"
        role="img"
        aria-label={`No additional ${vehicleName} photos are currently available`}
      >
        Additional vehicle photos coming soon
      </div>
    );
  }

  return (
    <div className="relative mt-0 h-[320px] w-full overflow-hidden rounded-2xl bg-[#111] md:h-[420px]">
      <img
        key={images[current]}
        src={images[current]}
        alt={`${vehicleName} interior or exterior view ${current + 1}`}
        loading="lazy"
        decoding="async"
        className="absolute h-full w-full object-cover"
      />

      {images.length > 1 && (
        <div
          className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2"
          aria-label="Vehicle photo navigation"
        >
          {images.map((image, index) => (
            <button
              key={`${image}-${index}`}
              type="button"
              onClick={() => setCurrent(index)}
              aria-label={`Show ${vehicleName} photo ${index + 1} of ${images.length}`}
              aria-pressed={index === current}
              className={`flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${index === current ? "bg-[#D4AF37]" : "bg-gray-500/80"
                }`}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[#111111]"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// --- Accessible FAQ accordion ---
function FAQAccordion({ faqs }) {
  const [openIndex, setOpenIndex] = useState(null);

  return (
    <section className="mt-16" aria-labelledby="vehicle-faq-heading">
      <h2
        id="vehicle-faq-heading"
        className="mb-6 text-2xl font-semibold text-white"
      >
        Frequently Asked Questions
      </h2>

      <div className="space-y-3">
        {faqs.map((faq, index) => {
          const isOpen = openIndex === index;
          const questionId = `vehicle-faq-question-${index}`;
          const answerId = `vehicle-faq-answer-${index}`;

          return (
            <div
              key={faq.question}
              className="overflow-hidden rounded-xl border border-gray-800 bg-[#111]"
            >
              <button
                type="button"
                onClick={() => setOpenIndex(isOpen ? null : index)}
                id={questionId}
                aria-expanded={isOpen}
                aria-controls={answerId}
                className="group flex min-h-14 w-full items-center justify-between gap-4 p-5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <span className="flex items-center gap-3">
                  <Plus
                    aria-hidden="true"
                    className={`h-5 w-5 shrink-0 text-[#D4AF37] transition-transform ${isOpen ? "rotate-45" : ""
                      }`}
                  />

                  <span
                    className={`transition-colors ${isOpen ? "text-[#D4AF37]" : "text-gray-200"
                      }`}
                  >
                    {faq.question}
                  </span>
                </span>

                <ChevronRight
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 text-[#D4AF37] transition-transform ${isOpen ? "rotate-90" : ""
                    }`}
                />
              </button>

              {isOpen && (
                <Motion.div
                  id={answerId}
                  role="region"
                  aria-labelledby={questionId}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                  className="px-5 pb-5 leading-relaxed text-gray-400"
                >
                  {faq.answer}
                </Motion.div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// --- Main vehicle detail page ---
export default function FleetDetails() {
  const { slug } = useParams();
  const navigate = useNavigate();

  const fleet = fleetData.find((car) => car.slug === slug);

  // Hooks must run before any conditional return.
  useVehiclePageMetadata(fleet);

  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const faqs = [
    {
      question: `How many passengers can the ${fleet.name} accommodate?`,
      answer: `The ${fleet.name} is listed with a passenger capacity of ${fleet.capacity}. If you are travelling with a larger group or have special seating requirements, please contact our team before booking.`,
    },
    {
      question: `How much luggage can the ${fleet.name} carry?`,
      answer: `The listed luggage capacity for the ${fleet.name} is ${fleet.luggage}. Actual capacity may depend on the number of passengers and the size of their bags. Please confirm your luggage requirements with our team before your journey.`,
    },
    {
      question: `Can I book the ${fleet.name} for airport transportation in Atlanta?`,
      answer: `Yes. You can request the ${fleet.name} for airport transportation in the Atlanta metropolitan area. Please provide your pickup location, destination, travel date and flight details when making your reservation.`,
    },
    {
      question: "Do you offer hourly chauffeur services?",
      answer:
        "Yes, you can request an hourly or as-directed chauffeur arrangement. These bookings are handled by inquiry, with availability and pricing depending on your schedule, journey requirements and selected vehicle.",
    },
    {
      question: `Can I request a specific ${fleet.name} or vehicle configuration?`,
      answer:
        "You can request your preferred vehicle when contacting our team. Vehicle availability, seating configuration, colour and specific amenities must be confirmed before your reservation is finalized.",
    },
    {
      question: "How do I reserve this vehicle?",
      answer:
        "Use the Reserve This Vehicle option on this page or contact Le Charlot Limousine directly. Share your travel date, pickup and drop-off locations, passenger count and any special requirements so the team can assist with availability and pricing.",
    },
  ];

  if (!fleet) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-black px-6 text-center text-white">
        <h1 className="mb-4 text-3xl font-bold">Vehicle not found</h1>

        <p className="mb-6 max-w-md text-gray-400">
          The vehicle page you are looking for may have moved or may no longer
          be available.
        </p>

        <button
          type="button"
          onClick={() => navigate("/fleet")}
          className="btn btn-gold rounded-lg px-6 py-3 font-semibold text-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
        >
          Return to Fleet
        </button>
      </main>
    );
  }

  const pageUrl = `${SITE_URL}/fleet/${fleet.slug}`;
  const mainImageUrl = getAbsoluteImageUrl(fleet.mainImage);

  // Structured data describes the chauffeur service associated with this vehicle.
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: `${fleet.name} Chauffeur Service in Atlanta | Le Charlot Limousine`,
        description: fleet.description,
        isPartOf: {
          "@id": `${SITE_URL}/#website`,
        },
        about: {
          "@id": `${SITE_URL}/#organization`,
        },
        mainEntity: {
          "@id": `${pageUrl}#service`,
        },
        ...(mainImageUrl && {
          primaryImageOfPage: {
            "@type": "ImageObject",
            url: mainImageUrl,
          },
        }),
      },
      {
        "@type": "Service",
        "@id": `${pageUrl}#service`,
        name: `${fleet.name} Chauffeur Service`,
        serviceType: `${fleet.category} Chauffeur Transportation`,
        description: fleet.description,
        url: pageUrl,
        provider: {
          "@id": `${SITE_URL}/#organization`,
        },
        areaServed: [
          {
            "@type": "City",
            name: "Atlanta",
          },
          {
            "@type": "State",
            name: "Georgia",
          },
        ],
        ...(mainImageUrl && {
          image: mainImageUrl,
        }),
      },
    ],
  };

  return (
    <main className="lc-vehicle-detail min-h-screen text-gray-300">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />

      <div className="mx-auto max-w-7xl px-4">
        <button
          type="button"
          onClick={() => navigate("/fleet")}
          className="lc-vehicle-back flex min-h-11 items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
          Back to Fleet
        </button>

        {/* Main vehicle image and gallery */}
        <section
          className="lc-vehicle-gallery flex flex-col items-center gap-10 md:flex-row md:items-start"
          aria-label={`${fleet.name} vehicle photographs`}
        >
          <div className="w-full md:w-1/2">
            <Motion.img
              key={enableReveal ? "main-image-reveal" : "main-image-static"}
              src={fleet.mainImage}
              alt={`${fleet.name} chauffeur vehicle`}
              initial={enableReveal ? { opacity: 0, y: 20 } : false}
              animate={enableReveal ? { opacity: 1, y: 0 } : undefined}
              transition={enableReveal ? { duration: 0.5 } : undefined}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="lc-vehicle-main-image w-full object-contain"
            />
          </div>

          <div className="w-full md:w-1/2">
            <AutoSlideGallery
              images={fleet.gallery}
              vehicleName={fleet.name}
            />
          </div>
        </section>

        {/* Reservation action */}
        <div className="mx-auto mt-8 flex max-w-7xl flex-wrap gap-3">
          <Link
            to={`/reserve?vehicle=${encodeURIComponent(fleet.name)}`}
            className="lc-button min-h-12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
          >
            Reserve this vehicle <span aria-hidden="true">↗</span>
          </Link>
          <Link
            to="/quote"
            className="lc-button lc-button--outline min-h-12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
          >
            Request a quote
          </Link>
        </div>

        {/* Vehicle information */}
        <section className="lc-vehicle-copy mt-12">
          <p className="lc-kicker">{fleet.category}</p>

          <h1 className="mb-4 text-4xl font-semibold text-white md:text-5xl">
            {fleet.name}
          </h1>

          <p className="mb-10 max-w-3xl leading-relaxed text-gray-400">
            {fleet.description}
          </p>

          <div className="lc-vehicle-specs mb-12 grid gap-10 md:grid-cols-2">
            <section aria-labelledby="vehicle-capacity-heading">
              <h2
                id="vehicle-capacity-heading"
                className="mb-3 text-lg font-semibold text-white"
              >
                Capacity &amp; Luggage
              </h2>

              <ul className="space-y-3 text-gray-400">
                <li className="flex items-start gap-3">
                  <Users
                    aria-hidden="true"
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]"
                  />
                  <span>{fleet.capacity}</span>
                </li>

                <li className="flex items-start gap-3">
                  <Briefcase
                    aria-hidden="true"
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]"
                  />
                  <span>{fleet.luggage}</span>
                </li>
              </ul>
            </section>

            <section aria-labelledby="vehicle-features-heading">
              <h2
                id="vehicle-features-heading"
                className="mb-3 text-lg font-semibold text-white"
              >
                Key Features
              </h2>

              <ul className="space-y-3 text-gray-300">
                {fleet.features.map((feature, index) => {
                  const Icon =
                    featureIcons[index % featureIcons.length];

                  return (
                    <li
                      key={`${fleet.slug}-feature-${index}`}
                      className="flex items-start gap-3"
                    >
                      <Icon
                        aria-hidden="true"
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]"
                      />
                      <span>{feature}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </section>

        {/* Frequently asked questions */}
        <FAQAccordion faqs={faqs} />
      </div>

      {/* General chauffeur service call to action */}
      <section className="mx-auto mt-24 flex max-w-6xl flex-col items-center gap-10 px-4 md:flex-row">
        <div className="flex-1">
          <h2 className="mb-4 text-3xl font-bold text-white md:text-4xl">
            Chauffeur Services for Every Occasion
          </h2>

          <p className="mb-6 leading-relaxed text-gray-400">
            Whether you are travelling to an airport, attending a business
            meeting, or arranging transportation for a special occasion,
            Le Charlot Limousine offers chauffeured transportation across
            the Atlanta metropolitan area. Contact our team to discuss
            your journey and vehicle requirements.
          </p>

          <button
            type="button"
            onClick={() => navigate("/reserve")}
            className="btn btn-gold min-h-12 rounded-md px-8 py-3 font-semibold text-black transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
          >
            Book Your Ride
          </button>
        </div>

        <div className="flex-1">
          <Motion.img
            key={enableReveal ? "cta-image-reveal" : "cta-image-static"}
            src="/images/Flying.jpg"
            alt="Chauffeur transportation for airport and private travel"
            loading="lazy"
            decoding="async"
            initial={enableReveal ? { opacity: 0, x: 30 } : false}
            whileInView={enableReveal ? { opacity: 1, x: 0 } : undefined}
            viewport={{ once: true }}
            transition={enableReveal ? { duration: 0.6 } : undefined}
            className="w-full rounded-2xl object-cover shadow-xl"
          />
        </div>
      </section>
    </main>
  );
}
