import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import servicesData from "../data/servicesData";
import {
  getServiceBookingPath,
  normalizeBookingServiceKey,
} from "../data/bookingServices";
import { ChevronRight, ArrowLeft } from "lucide-react";

function Services() {
  const { slug } = useParams();
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;
  const service = servicesData.find((s) => s.slug === slug);

  const fadeIn = enableReveal
    ? { initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true } }
    : {};
  const fadeInUp = (delay, offset = 10) =>
    enableReveal
      ? { initial: { opacity: 0, y: offset }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true }, transition: { delay } }
      : {};
  const fadeInSide = (x, delay) =>
    enableReveal
      ? { initial: { opacity: 0, x }, whileInView: { opacity: 1, x: 0 }, viewport: { once: true }, transition: delay ? { duration: 0.6, delay } : { duration: 0.6 } }
      : {};

  if (!service) {
    return (
      <main className="lc-page text-center py-20">
        <h1 className="text-3xl font-semibold text-white mb-4">Service not found</h1>
        <Link to="/services" className="lc-button inline-flex">
          <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
          Back to All Services
        </Link>
      </main>
    );
  }

  const bookingServiceKey = normalizeBookingServiceKey(service.slug) || "general";
  const bookingPath = getServiceBookingPath(service.slug);
  const quotePath = `/quote?service=${encodeURIComponent(bookingServiceKey)}`;
  const resolveCtaLink = (link) => {
    if (!link || link === "/contact" || link === "/quote") return quotePath;
    if (link === "/reserve" || link === "/booking") return bookingPath;
    return link;
  };

  const SITE_URL = "https://www.lecharlotlimousine.com";

  const servicePageUrl = `${SITE_URL}/services/${service.slug}`;

  const serviceImageUrl = service.image
    ? new URL(service.image, `${SITE_URL}/`).toString()
    : undefined;

  const serviceDescription =
    service.longDescription?.trim() || service.description;

  const serviceStructuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${servicePageUrl}#webpage`,
        "url": servicePageUrl,
        "name": `${service.title} | Le Charlot Limousine`,
        "description": service.description,
        "isPartOf": {
          "@id": `${SITE_URL}/#website`
        },
        "about": {
          "@id": `${SITE_URL}/#organization`
        },
        "mainEntity": {
          "@id": `${servicePageUrl}#service`
        },
        ...(serviceImageUrl && {
          "primaryImageOfPage": {
            "@type": "ImageObject",
            "url": serviceImageUrl
          }
        })
      },
      {
        "@type": "Service",
        "@id": `${servicePageUrl}#service`,
        "name": service.title,
        "serviceType": service.title,
        "description": serviceDescription,
        "url": servicePageUrl,
        "mainEntityOfPage": {
          "@id": `${servicePageUrl}#webpage`
        },
        ...(serviceImageUrl && {
          "image": serviceImageUrl
        }),
        "provider": {
          "@id": `${SITE_URL}/#organization`
        },
        "areaServed": [
          {
            "@type": "City",
            "name": "Atlanta"
          },
          {
            "@type": "City",
            "name": "Roswell"
          },
          {
            "@type": "State",
            "name": "Georgia"
          }
        ]
      }
    ]
  };


  const renderSection = (section, idx) => {

    if (section.type === "mediaStrip") {
      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className="py-16 px-[8%] lg:px-[12%] border-t border-white/10 bg-[#0B0B0B]"
        >
          <div className="max-w-6xl mx-auto">
            <div className="mb-8">
              <h2 className="lc-section-title mb-2">{section.title}</h2>
              {section.note && (
                <p className="text-white/60 mt-2 max-w-2xl">{section.note}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {section.items?.map((card, i) => (
                <Motion.article
                  key={enableReveal ? `${i}-reveal` : i}
                  {...fadeInUp(i * 0.1, 20)}
                  className="bg-[#1a1a1a] border border-white/10 rounded-2xl overflow-hidden group"
                >
                  <img
                    src={card.image}
                    alt={card.title}
                    className="w-full h-40 object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none"
                    loading="lazy"
                  />
                  <div className="p-4">
                    <p className="text-white font-semibold">{card.title}</p>
                    {card.text && (
                      <p className="text-white/60 text-sm mt-1">{card.text}</p>
                    )}
                  </div>
                </Motion.article>
              ))}
            </div>
          </div>
        </Motion.section>
      );
    }

    // Large image + text (alternating premium sections)
    if (section.type === "imageText") {
      const reversed = section.reverse === true;
      const bgClass = section.bg === "dark" ? "bg-[#111]" : "bg-black";

      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className={`py-16 px-[8%] lg:px-[12%] border-t border-white/10 ${bgClass}`}
        >
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
            <Motion.div
              key={enableReveal ? "image-text-media-reveal" : "image-text-media-static"}
              className={reversed ? "lg:order-2" : ""}
              {...fadeInSide(reversed ? 30 : -30)}
            >
              <img
                src={section.image}
                alt={section.title}
                className="rounded-2xl shadow-xl w-full h-[320px] object-cover border border-white/10"
                loading="lazy"
              />
            </Motion.div>

            <Motion.div
              key={enableReveal ? "image-text-copy-reveal" : "image-text-copy-static"}
              className={reversed ? "lg:order-1" : ""}
              {...fadeInSide(reversed ? -30 : 30, 0.1)}
            >
              <h2 className="lc-section-title mb-4">
                {section.title}
              </h2>

              {section.text && (
                <p className="text-white/70 text-lg leading-relaxed mb-6">
                  {section.text}
                </p>
              )}

              {section.bullets?.length ? (
                <ul className="grid sm:grid-cols-2 gap-3">
                  {section.bullets.map((b, i) => (
                    <li
                      key={i}
                      className="bg-[#1a1a1a] border border-white/10 rounded-xl px-4 py-3 text-white/80 flex items-center gap-2"
                    >
                      <span className="h-2 w-2 rounded-full bg-[#D4AF37]" aria-hidden="true" />
                      {b}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Motion.div>
          </div>
        </Motion.section>
      );
    }

    // Existing sections (kept)
    if (section.type === "highlights") {
      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className="py-16 px-[8%] lg:px-[12%] bg-[#111] border-t border-white/10"
        >
          <div className="max-w-6xl mx-auto">
            <h2 className="lc-section-title mb-6">
              {section.title}
            </h2>

            <div className="grid md:grid-cols-2 gap-4">
              {section.items?.map((item, i) => (
                <Motion.div
                  key={enableReveal ? `${i}-reveal` : i}
                  {...fadeInUp(i * 0.05)}
                  className="bg-[#1a1a1a] p-5 rounded-2xl border border-white/10"
                >
                  <p className="text-white/80">{item}</p>
                </Motion.div>
              ))}
            </div>
          </div>
        </Motion.section>
      );
    }

    if (section.type === "events") {
      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className="py-16 px-[8%] lg:px-[12%] border-t border-white/10"
        >
          <div className="max-w-6xl mx-auto">
            <h2 className="lc-section-title mb-2">
              {section.title}
            </h2>
            {section.note && (
              <p className="text-white/60 mb-6">{section.note}</p>
            )}

            <div className="grid md:grid-cols-2 gap-4">
              {section.items?.map((e, i) => (
                <Motion.div
                  key={enableReveal ? `${i}-reveal` : i}
                  {...fadeInUp(i * 0.05)}
                  className="bg-[#1a1a1a] p-5 rounded-2xl border border-white/10"
                >
                  <p className="text-white font-semibold">{e.name}</p>
                  <p className="text-white/60 text-sm mt-1">{e.season}</p>
                </Motion.div>
              ))}
            </div>
          </div>
        </Motion.section>
      );
    }

    if (section.type === "logistics") {
      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className="py-16 px-[8%] lg:px-[12%] bg-[#111] border-t border-white/10"
        >
          <div className="max-w-6xl mx-auto">
            <h2 className="lc-section-title mb-6">
              {section.title}
            </h2>

            <div className="grid md:grid-cols-2 gap-6">
              {section.items?.map((row, i) => (
                <Motion.div
                  key={enableReveal ? `${i}-reveal` : i}
                  {...fadeInUp(i * 0.05)}
                  className="bg-[#1a1a1a] p-6 rounded-2xl border border-white/10"
                >
                  <p className="text-white font-semibold">{row.label}</p>
                  <p className="text-white/60 mt-2">{row.text}</p>
                </Motion.div>
              ))}
            </div>
          </div>
        </Motion.section>
      );
    }

    if (section.type === "cta") {
      return (
        <Motion.section
          key={enableReveal ? `${idx}-reveal` : idx}
          {...fadeIn}
          className="py-16 px-[8%] lg:px-[12%] border-t border-white/10"
        >
          <div className="max-w-6xl mx-auto bg-[#1a1a1a] border border-white/10 rounded-2xl p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <h2 className="lc-section-title mb-2">
                {section.title}
              </h2>
              <p className="text-white/60 mt-2">{section.text}</p>
            </div>

            <Link
              to={resolveCtaLink(section.buttonLink)}
              className="lc-button"
            >
              {section.buttonText || "Contact Us"}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Motion.section>
      );
    }

    return null;
  };

  return (
    <main className="lc-service-detail bg-black text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(serviceStructuredData).replace(/</g, "\\u003c")
        }}
      />
      <section className="relative bg-[#0a0a0a] mt-10 py-20 px-[8%] lg:px-[12%]">
        <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-center gap-10">
          <Motion.div
            key={enableReveal ? "hero-media-reveal" : "hero-media-static"}
            {...fadeInSide(-30)}
            className="w-full lg:w-1/2"
          >
            <img
              src={service.image || service.icon}
              alt={service.title}
              className="rounded-2xl shadow-xl w-full h-[320px] md:h-[420px] object-cover border border-white/10"
              loading="lazy"
            />
          </Motion.div>

          <Motion.div
            key={enableReveal ? "hero-copy-reveal" : "hero-copy-static"}
            {...fadeInSide(30, 0.1)}
            className="lg:w-1/2"
          >
            <span className="lc-kicker inline-block">
              Premium Chauffeur Service
            </span>

            <h1 className="lc-section-title mt-3 mb-4">
              {service.title}
            </h1>

            {service.tagline && (
              <p className="text-[#D4AF37] font-semibold mb-4">
                {service.tagline}
              </p>
            )}

            <p className="text-white/70 leading-relaxed text-lg">
              {service.description}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={bookingPath}
                className="lc-button"
              >
                Book Now
              </Link>

              <Link
                to={quotePath}
                className="lc-button lc-button--outline"
              >
                Request a Quote
              </Link>

              <Link
                to="/fleet"
                className="lc-button lc-button--outline"
              >
                View Fleet
              </Link>
            </div>
          </Motion.div>
        </div>
      </section>

      {/* FULL DESCRIPTION */}
      <section className="py-16 px-[8%] lg:px-[12%] border-t border-white/10">
        <div className="max-w-5xl mx-auto space-y-6 text-white/70 leading-relaxed text-lg">
          {service.longDescription
            ?.trim()
            .split("\n")
            .filter(Boolean)
            .map((para, i) => (
              <p key={i}>{para}</p>
            ))}
        </div>
      </section>

      {/* SECTIONS */}
      {service.sections?.map(renderSection)}

      {/* Back Button */}
      <div className="text-center pb-20 pt-6">
        <Link
          to="/services"
          className="lc-button lc-button--outline inline-flex"
        >
          <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
          Back to All Services
        </Link>
      </div>
    </main>
  );
}

export default Services;
