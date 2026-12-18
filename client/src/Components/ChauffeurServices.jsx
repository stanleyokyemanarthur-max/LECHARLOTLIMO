import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronRight } from "lucide-react";

const services = [
  {
    id: 1,
    title: "Airport Services",
    slug: "airport-services",
    image: "/images/Air.jpg",
    description:
      "Enjoy professional airport transfer service with timely pickups and drop-offs, ensuring your journey begins or ends in complete comfort.",
  },
  {
    id: 2,
    title: "Wine Tours",
    slug: "wine-tours",
    image: "/images/wine.jpg",
    description:
      "Private jet travelers receive VIP ground transportation to and from FBO terminals with our premium fleet.",
  },
  {
    id: 3,
    title: "Concerts",
    slug: "concerts",
    image: "/images/concert.jpg",
    description:
      "Arrive at meetings and events in style with professional chauffeurs and executive-class vehicles.",
  },
  {
    id: 4,
    title: "Weddings",
    slug: "wedding-limousine-service",
    image: "/images/Peacwed.jpg",
    description:
      "Make your big day even more special with elegant limousine transportation for the couple and guests.",
  },
  {
    id: 5,
    title: "Night Outs",
    slug: "night-in-town",
    image: "/images/night.jpg",
    description:
      "Enjoy the nightlife with safe, stylish, and luxurious limousine transportation for your group.",
  },
  {
    id: 6,
    title: "Proms",
    slug: "prom-limousine-service",
    image: "/images/Prom 25.jpg",
    description:
      "Celebrate prom night in a glamorous limo with your friends, ensuring a memorable and safe experience.",
  },
  {
    id: 7,
    title: "Anniversaries",
    slug: "anniversary-services",
    image: "/images/anni.jpg",
    description:
      "Celebrate your anniversary with elegant chauffeur service designed around your plans.",
  },
  {
    id: 8,
    title: "Sporting Events",
    slug: "sporting-events",
    image: "/images/sport.jpg",
    description:
      "Chauffeured transportation for high-attendance events — strategic drop-offs, staged pickups, and smooth departure planning.",
  },
  {
    id: 9,
    title: "FBO Executive Chauffeur Service",
    slug: "fbo-executive-chauffeur-service",
    image: "/images/fboimg.jpeg",
    description:
      "Private aviation travelers receive VIP ground transportation to and from FBO terminals with our premium fleet.",
  },
];

function ChauffeurServices() {
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  return (
    <section className="lc-home-services py-16 lg:py-24 px-5 sm:px-8 lg:px-[10%]">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Title */}
        <div className="text-center mb-12">
          <p className="lc-kicker">Designed around the occasion</p>
          <h2 className="lc-section-title mb-3">Chauffeur services</h2>
          <p className="mx-auto mb-10 max-w-2xl text-sm leading-7 text-white/65">
            From airport journeys to special occasions, explore the services available across Metro Atlanta.
          </p>
        </div>

        {/* Services Grid */}
        <div className="lc-home-services__grid grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {services.map((service, index) => (
            <motion.article
              key={enableReveal ? `${service.id}-reveal` : service.id}
              initial={enableReveal ? { opacity: 0, y: 20 } : false}
              whileInView={enableReveal ? { opacity: 1, y: 0 } : undefined}
              viewport={{ once: true, margin: "-50px" }}
              transition={enableReveal ? { duration: 0.5, delay: index * 0.08 } : undefined}
            >
              <Link
                to={`/service/${service.slug}`}
                className="lc-home-service-card relative group block h-full"
              >
                <img
                  src={service.image}
                  alt={service.title}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04] motion-reduce:transform-none"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <div className="lc-home-service-card__label relative z-10">
                  <h3>{service.title}</h3>
                  <ChevronRight className="h-5 w-5 text-[#D4AF37] transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </Link>
            </motion.article>
          ))}
        </div>

        {/* Button */}
        <div className="mt-10 text-center">
          <Link
            to="/services"
            className="lc-button lc-button--outline inline-flex"
          >
            View All Services <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default ChauffeurServices;
