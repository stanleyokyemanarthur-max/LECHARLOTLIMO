import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import EliteMembership from "../Components/EliteMembership";
import { Swiper, SwiperSlide } from "swiper/react";
import { Pagination, Autoplay } from "swiper/modules";
import "swiper/css";
import "swiper/css/pagination";
import { CalendarCheck, PhoneCall, Star, ShieldCheck, Car, ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

function About() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const reveal = (from, transition = {}) =>
    enableReveal
      ? {
          initial: from,
          whileInView: { opacity: 1, x: 0, y: 0 },
          viewport: { once: true },
          transition,
        }
      : {};

  const testimonials = [
    {
      name: "Jim W.",
      text: "Impressive service from start to finish. My chauffeur was punctual, discreet, and the vehicle was spotless. The perfect experience for airport transfers — truly first-class.",
    },
    {
      name: "Fatima B.",
      text: "Le Charlot Limousine delivers a level of comfort and professionalism you don't find often. Smooth ride, elegant vehicle, and exceptional attention to detail. Highly recommended.",
    },
    {
      name: "Caleb C.",
      text: "From the moment we booked, everything felt effortless. The chauffeur was polished and respectful, and the experience was pure luxury. We arrived in style — exactly what we wanted.",
    },
  ];

  const values = [
    { icon: Star, title: "Precision", desc: "Your schedule matters. We plan ahead, confirm details, and operate with dispatcher-level attention." },
    { icon: ShieldCheck, title: "Privacy", desc: "Quiet professionalism, respectful presence, and a smooth ride — ideal for executives and VIP clients." },
    { icon: Car, title: "Comfort", desc: "Every ride is prepared and inspected so you step into a clean, elegant space that feels first-class." },
  ];

  const occasions = [
    { title: "Airport Transfers", desc: "Reliable pickups and smooth arrivals." },
    { title: "Corporate Travel", desc: "Quiet, polished, executive-ready." },
    { title: "Weddings & Events", desc: "Arrive with elegance and ease." },
    { title: "VIP Nights Out", desc: "Discreet service for premium evenings." },
    { title: "Hourly Charters", desc: "Flexible time blocks for your plans." },
    { title: "Group Transport", desc: "Comfort for guests and teams." },
  ];

  const whyChoose = [
    "Professionally Trained Chauffeurs",
    "24/7 Availability for Global Travel",
    "Fleet of Luxury SUVs & Sprinters",
    "Personalized VIP & Corporate Services",
    "Discreet service for VIP clients",
  ];

  return (
    <div className="bg-[#0a0a0a] text-white">
      {/* Hero Banner */}
      <section
        className="lc-about-hero relative"
        style={{
          backgroundImage: "url('/images/cinema.png')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/70 to-black/30" />
        <div className="lc-about-hero__content relative z-10">
          <p className="lc-kicker">About Le Charlot</p>
          <h1 className="text-4xl md:text-6xl lg:text-7xl font-[Playfair_Display] font-medium leading-tight mb-6">
            Considered service.<br />Thoughtful journeys.
          </h1>
          <p className="text-white/70 text-lg md:text-xl max-w-2xl mb-8">
            A more personal approach to chauffeur-driven travel, grounded in
            professionalism, comfort, and care across Atlanta.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate("/reserve")}
              className="lc-button"
            >
              Begin a reservation <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              onClick={() => navigate("/fleet")}
              className="lc-button lc-button--outline"
            >
              Explore the fleet
            </button>
          </div>
        </div>
      </section>

      {/* Our Story */}
      <section className="py-16 lg:py-24 px-6 lg:px-[10%] bg-[#0B0B0B]">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <motion.div
            key={enableReveal ? "story-media-reveal" : "story-media-static"}
            {...reveal({ opacity: 0, x: -30 }, { duration: 0.7 })}
            className="relative"
          >
            <div className="rounded-2xl overflow-hidden aspect-[4/3] lg:aspect-[16/10]">
              <img src="/images/3ec.jpg" alt="Le Charlot Limousine vehicle" loading="lazy" decoding="async" className="w-full h-full object-cover" />
            </div>
            <div className="absolute -bottom-6 -right-6 lg:-bottom-8 lg:-right-8 bg-black/80 backdrop-blur-sm border border-white/10 rounded-2xl p-6 max-w-xs">
              <p className="text-xs uppercase tracking-widest text-[#D4AF37] mb-1">Le Charlot Limousine</p>
              <p className="text-xl font-[Playfair_Display] text-white">Serving Atlanta with Distinction</p>
              <p className="text-white/60 text-sm mt-1">Discreet, chauffeur-driven travel across Atlanta</p>
            </div>
          </motion.div>

          <motion.div
            key={enableReveal ? "story-text-reveal" : "story-text-static"}
            {...reveal({ opacity: 0, x: 20 }, { duration: 0.7, delay: 0.1 })}
          >
            <p className="lc-kicker">Our Story</p>
            <h2 className="lc-section-title mb-6">
              Crafting Unforgettable <span className="text-[#D4AF37]">Experiences</span>
            </h2>
            <p className="text-white/70 leading-relaxed mb-4 text-lg">
              At Le Charlot Limousine, we don't just move people; we move moments. Our fleet, expertly maintained and paired with professional chauffeurs, is designed to create unforgettable journeys across Atlanta and surrounding areas.
            </p>
            <p className="text-white/70 leading-relaxed mb-6 text-lg">
              Founded in Atlanta with a mission to offer a more discreet, elevated alternative to traditional rideshare.
            </p>
            <ul className="space-y-3 mb-8">
              {whyChoose.map((item, i) => (
                <motion.li
                  key={enableReveal ? `${i}-story-reveal` : i}
                  {...reveal({ opacity: 0, x: -20 }, { delay: i * 0.08 })}
                  className="flex items-center gap-3"
                >
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37]/10 flex items-center justify-center text-[#D4AF37] flex-shrink-0">
                    <Star size={18} aria-hidden="true" />
                  </span>
                  <span className="text-white">{item}</span>
                </motion.li>
              ))}
            </ul>
            <button
              onClick={() => navigate("/reserve")}
              className="lc-button lc-button--large"
            >
              Make a Reservation <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        </div>
      </section>

      {/* The Le Charlot Experience */}
      <section className="py-16 lg:py-24 px-6 lg:px-[10%] bg-[#0a0a0a]">
        <motion.div
          key={enableReveal ? "experience-header-reveal" : "experience-header-static"}
          className="text-center mb-16"
          {...reveal({ opacity: 0, y: 20 })}
        >
          <p className="lc-kicker">The Le Charlot Experience</p>
          <h2 className="lc-section-title mb-4">
            Luxury you can feel, before you arrive.
          </h2>
          <p className="text-white/60 mt-4 max-w-3xl mx-auto text-lg">
            We focus on precision, privacy, and comfort. From your first click to your final drop-off,
            everything is curated to feel effortless, polished, and premium.
          </p>
        </motion.div>

        {/* Experience Cards */}
        <div className="grid lg:grid-cols-3 gap-6 mb-16">
          {values.map((v, i) => (
            <motion.div
              key={enableReveal ? `${i}-value-reveal` : i}
              {...reveal({ opacity: 0, y: 20 }, { delay: i * 0.1, type: "spring", stiffness: 220, damping: 18 })}
              whileHover={prefersReducedMotion ? undefined : { y: -6, scale: 1.01 }}
              className="bg-[#151515] rounded-2xl p-6 lg:p-8 border border-white/10 hover:border-[#D4AF37]/50 hover:shadow-[0_0_30px_rgba(212,175,55,0.1)] transition-all duration-300"
            >
              <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/10 flex items-center justify-center text-[#D4AF37] mb-4">
                <v.icon size={26} aria-hidden="true" />
              </div>
              <p className="text-xs uppercase tracking-widest text-[#D4AF37] mb-2">{v.title}</p>
              <h3 className="text-xl font-semibold text-white mb-2">{v.title}</h3>
              <p className="text-white/60">{v.desc}</p>
            </motion.div>
          ))}
        </div>

        {/* How it Works + Moments */}
        <div className="grid lg:grid-cols-2 gap-8">
          {/* How it Works */}
          <motion.div
            key={enableReveal ? "how-it-works-reveal" : "how-it-works-static"}
            {...reveal({ opacity: 0, x: -20 })}
            className="bg-[#111] rounded-2xl p-6 lg:p-8 border border-white/10 hover:border-[#D4AF37]/50 hover:shadow-[0_0_30px_rgba(212,175,55,0.1)] transition-all duration-300"
          >
            <p className="lc-kicker mb-2">How it works</p>
            <h3 className="text-2xl md:text-3xl font-[Playfair_Display] font-medium mb-6">
              A smooth process, every time
            </h3>

            <div className="space-y-4">
              {[
                { n: 1, t: "Reserve in minutes", d: "Choose your ride details and confirm your pickup time." },
                { n: 2, t: "Payment received", d: "You'll get an email confirming payment and reservation details." },
                { n: 3, t: "Dispatch confirmation", d: "We confirm the ride and you receive your final confirmation email." },
                { n: 4, t: "Chauffeur arrives", d: "Professional pickup, smooth transport, and a premium arrival." },
              ].map((s, i) => (
                <motion.div
                  key={enableReveal ? `${i}-step-reveal` : i}
                  {...reveal({ opacity: 0, y: 10 }, { delay: i * 0.08, type: "spring", stiffness: 260, damping: 20 })}
                  className="flex gap-4"
                  whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                >
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#7a5a12] via-[#f2d27a] to-[#8a6316] flex items-center justify-center font-bold text-white flex-shrink-0">
                    {s.n}
                  </div>
                  <div>
                    <p className="font-semibold text-white">{s.t}</p>
                    <p className="text-white/60 text-sm">{s.d}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* Moments / Occasions */}
          <motion.div
            key={enableReveal ? "occasions-card-reveal" : "occasions-card-static"}
            {...reveal({ opacity: 0, x: 20 })}
            className="bg-[#111] rounded-2xl p-6 lg:p-8 border border-white/10 hover:border-[#D4AF37]/50 hover:shadow-[0_0_30px_rgba(212,175,55,0.1)] transition-all duration-300"
          >
            <p className="lc-kicker mb-2">Moments we elevate</p>
            <h3 className="text-2xl md:text-3xl font-[Playfair_Display] font-medium mb-6">
              Built for your occasion
            </h3>

            <div className="grid sm:grid-cols-2 gap-4 mb-8">
              {occasions.map((item, i) => (
                <motion.div
                  key={enableReveal ? `${i}-occasion-reveal` : i}
                  {...reveal({ opacity: 0, y: 10 }, { delay: i * 0.05 })}
                  whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                  className="bg-[#151515] rounded-xl p-4 border border-white/10 hover:border-[#D4AF37]/50 transition"
                >
                  <p className="font-semibold text-white">{item.title}</p>
                  <p className="text-white/60 text-sm mt-1">{item.desc}</p>
                </motion.div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <motion.button
                onClick={() => navigate("/reserve")}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                className="lc-button"
              >
                <CalendarCheck size={18} aria-hidden="true" />
                <span>Make a Reservation</span>
              </motion.button>

              <motion.a
                href="tel:+14044053738"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                className="lc-button lc-button--outline"
              >
                <PhoneCall size={18} aria-hidden="true" />
                <span>Call Us</span>
              </motion.a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Elite Membership */}
      <EliteMembership />

      {/* Why Choose Us */}
      <section className="py-16 lg:py-24 px-6 lg:px-[10%] bg-[#1a1a1a]">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <motion.div
            key={enableReveal ? "why-choose-text-reveal" : "why-choose-text-static"}
            {...reveal({ opacity: 0, x: -20 })}
          >
            <p className="lc-kicker">Why Choose Us</p>
            <h2 className="lc-section-title mb-6">
              Driven by <span className="text-[#D4AF37]">Excellence &amp; Elegance</span>
            </h2>
            <p className="text-white/70 leading-relaxed mb-6 text-lg">
              Every ride with Le Charlot Limousine in Atlanta is a promise of refinement, comfort, and precision. We take care of every detail, from vehicle cleanliness to chauffeur etiquette, so you can enjoy the journey in absolute luxury.
            </p>
            <ul className="space-y-3">
              {whyChoose.map((item, i) => (
                <motion.li
                  key={enableReveal ? `${i}-why-reveal` : i}
                  {...reveal({ opacity: 0, x: -20 }, { delay: i * 0.08 })}
                  className="flex items-center gap-3"
                >
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37]/10 flex items-center justify-center text-[#D4AF37] flex-shrink-0">
                    <Star size={18} aria-hidden="true" />
                  </span>
                  <span className="text-white">{item}</span>
                </motion.li>
              ))}
            </ul>
          </motion.div>
          <motion.div
            key={enableReveal ? "private-image-reveal" : "private-image-static"}
            {...reveal({ opacity: 0, x: 20 })}
            className="relative"
          >
            <div className="rounded-2xl overflow-hidden aspect-[4/3]">
              <img src="/images/private.jpg" alt="Chauffeur Service" className="w-full h-full object-cover" />
            </div>
          </motion.div>
        </div>
      </section>

      {/* Mission & Values */}
      <section className="py-16 lg:py-24 px-6 lg:px-[12%]">
        <div className="grid lg:grid-cols-2 gap-8">
          <motion.div
            key={enableReveal ? "mission-card-reveal" : "mission-card-static"}
            {...reveal({ opacity: 0, y: 20 })}
            className="bg-[#222] rounded-2xl p-6 lg:p-8 relative hover:shadow-[0_0_40px_rgba(212,175,55,0.1)] transition-all duration-500"
          >
            <h2 className="text-2xl md:text-3xl font-[Playfair_Display] font-medium mb-4">Our Mission</h2>
            <p className="text-white/70 leading-relaxed mb-6">
              To deliver a world-class chauffeured experience marked by elegance, precision, and hospitality throughout Atlanta. Seamless, refined transportation for clients who value discretion, comfort, and flawless service.
            </p>
            <div className="absolute bottom-6 left-6 w-10 h-10 rounded-full bg-gradient-to-br from-[#7a5a12] via-[#f2d27a] to-[#8a6316] flex items-center justify-center font-bold text-white shadow-md">1</div>
          </motion.div>
          <motion.div
            key={enableReveal ? "values-card-reveal" : "values-card-static"}
            {...reveal({ opacity: 0, y: 20 }, { delay: 0.1 })}
            className="bg-[#222] rounded-2xl p-6 lg:p-8 relative hover:shadow-[0_0_40px_rgba(212,175,55,0.1)] transition-all duration-500"
          >
            <h2 className="text-2xl md:text-3xl font-[Playfair_Display] font-medium mb-4">Our Values</h2>
            <p className="text-white/70 leading-relaxed mb-6">
              To be recognized as the most distinguished luxury transportation brand in Atlanta, elevating every journey into a personalized first-class experience with elite chauffeurs and unmatched client care.
            </p>
            <div className="absolute bottom-6 left-6 w-10 h-10 rounded-full bg-gradient-to-br from-[#7a5a12] via-[#f2d27a] to-[#8a6316] flex items-center justify-center font-bold text-white shadow-md">2</div>
          </motion.div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-16 lg:py-24 px-6 lg:px-[12%]">
        <div className="text-center mb-12">
          <p className="lc-kicker">Client Testimonials</p>
          <h2 className="lc-section-title mb-2">Trusted by Atlanta Clients</h2>
        </div>
        <Swiper
          modules={[Pagination, Autoplay]}
          spaceBetween={30}
          pagination={{ clickable: true }}
          loop
          autoplay={prefersReducedMotion ? false : { delay: 5000 }}
          speed={prefersReducedMotion ? 0 : 300}
          breakpoints={{
            0: { slidesPerView: 1 },
            768: { slidesPerView: 2 },
            1200: { slidesPerView: 3 },
          }}
        >
          {testimonials.map((t, idx) => (
            <SwiperSlide key={idx}>
              <div className="bg-[#1a1a1a] rounded-2xl p-6 lg:p-8 border border-white/10 h-full flex flex-col">
                <div className="flex justify-between mb-4">
                  <span className="text-3xl text-[#D4AF37]" aria-hidden="true">"</span>
                  <div className="flex gap-1" aria-hidden="true">
                    {Array(5).fill().map((_, i) => (
                      <span key={i} className="text-[#D4AF37]">★</span>
                    ))}
                  </div>
                </div>
                <p className="text-white/70 italic mb-6 flex-1">{t.text}</p>
                <p className="font-[Playfair_Display] text-[#D4AF37] text-lg mt-auto">{t.name}</p>
              </div>
            </SwiperSlide>
          ))}
        </Swiper>
      </section>

      {/* Final CTA */}
      <section className="py-16 lg:py-24 bg-[#0a0a0a] text-center border-t border-white/10">
        <h2 className="lc-section-title mb-4 text-[#D4AF37]">
          Experience Luxury Today
        </h2>
        <p className="text-white/60 mb-8 text-lg">Your private chauffeur in Atlanta is just a click away.</p>
        <button
          onClick={() => navigate("/reserve")}
          className="lc-button lc-button--large mb-4"
        >
          Reserve Your Ride <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <a
          href="tel:+14044053738"
          className="lc-button lc-button--outline inline-flex"
        >
          <PhoneCall size={18} aria-hidden="true" />
          <span>Call Us Now</span>
        </a>
      </section>
    </div>
  );
}

export default About;
