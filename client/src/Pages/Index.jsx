import React, { useEffect, useState } from 'react';
import { Swiper, SwiperSlide } from 'swiper/react';
import 'swiper/css';
import 'swiper/css/autoplay';
import { motion as Motion, useReducedMotion } from "framer-motion";
import { Autoplay, EffectFade } from "swiper/modules";
import { useNavigate } from 'react-router-dom';
import LandingFleetSection from '../Components/LandingFleetSection';
import InstantBookingSection from '../Components/InstantBookingSection';
import GoogleReviews from '../Components/GoogleReviews';
import "swiper/css/effect-fade";
import ChauffeurServices from '../Components/ChauffeurServices';
import EliteMembership from '../Components/EliteMembership';
import { Car, Clock, Zap, Droplet, CreditCard, UserCheck, ShieldCheck, MapPin } from "lucide-react";

function Index() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const features = [
    { icon: ShieldCheck, label: "Licensed & Insured" },
    { icon: UserCheck, label: "Professional Chauffeurs" },
    { icon: Clock, label: "24/7 Support" },
    { icon: MapPin, label: "Metro Atlanta Coverage" },
  ];

  const heroSlides = [
    {
      bg: "/images/glovs.jpeg",
      eyebrow: "COMFORT · CLASS · PRECISION",
      titleLines: ["Executive Chauffeur", "Service in Atlanta."],
      subcopy: "Premium airport and corporate transportation with professional chauffeurs, pristine vehicles, and seamless booking.",
      italic: "Discretion. Presence. Confidence.",
    },
    {
      bg: "/images/gloves.png",
      eyebrow: "COMFORT · CLASS · PRECISION",
      titleLines: ["Drive in Style.", "Arrive Distinguished."],
      subcopy: "Chauffeur-driven airport and corporate transportation across Atlanta and its metro areas, for those who value discretion, comfort, and thoughtful service.",
      italic: "Discretion. Presence. Confidence.",
    },
    {
      bg: "/images/chau.jpg",
      eyebrow: "COMFORT · CLASS · PRECISION",
      titleLines: ["A Seamless Journey,", "Defined by Excellence"],
      subcopy: "From airport transfers to corporate engagements, every detail is curated to exceed expectations.",
      italic: "Discretion. Presence. Confidence.",
    },
  ];

  const renderHeroTitle = (lines) =>
    lines.map((line, lineIndex) => (
      <span key={lineIndex}>
        {lineIndex > 0 && <br />}
        {line}
      </span>
    ));

  return (
    <main className="lc-home">
      <div className="hero pt-[env(safe-area-inset-top)] min-h-[100svh] flex items-center">
        <Swiper
          modules={[Autoplay, EffectFade]}
          slidesPerView={1}
          effect="fade"
          fadeEffect={{ crossFade: true }}
          loop
          autoplay={prefersReducedMotion ? false : { delay: 7000, disableOnInteraction: false }}
          speed={prefersReducedMotion ? 0 : 1000}
          className="hero-swiper"
        >
          {heroSlides.map((slide, index) => (
            <SwiperSlide key={index}>
              <Motion.div
                key={enableReveal ? "hero-slide-reveal" : "hero-slide-static"}
                className="hero-slide"
                style={{ "--hero-bg": `url('${slide.bg}')` }}
                initial={enableReveal ? { opacity: 0, y: 20 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={enableReveal ? { duration: 0.8, ease: "easeOut" } : undefined}
              >
                <div className="hero-inner">
                  <div className="hero-content">
                    <span className="hero-eyebrow">{slide.eyebrow}</span>

                    {index === 0 ? (
                      <h1 className="hero-title">{renderHeroTitle(slide.titleLines)}</h1>
                    ) : (
                      <h2 className="hero-title">{renderHeroTitle(slide.titleLines)}</h2>
                    )}

                    <p className="hero-subcopy">
                      {slide.subcopy}
                    </p>

                    <p className="hero-italic">{slide.italic}</p>

                    <div className="hero-actions">
                      <button
                        onClick={() => navigate("/reserve")}
                        className="hero-btn hero-btn--gold flex items-center justify-center gap-2 text-sm sm:text-base"
                      >
                        <span>Reserve Your Chauffeur</span>
                      </button>

                      <button
                        onClick={() => navigate("/fleet")}
                        className="hero-btn hero-btn--link flex items-center justify-center gap-2 text-sm sm:text-base"
                      >
                        <span>View Fleet</span>
                      </button>
                    </div>

                    <div className="hero-features">
                      {features.map((f, i) => (
                        <span key={i} className="flex items-center gap-1.5">
                          <f.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          {f.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="hero-bottom">
                  <span>↓</span>
                  <span>Discover the Experience</span>
                </div>
              </Motion.div>
            </SwiperSlide>
          ))}
        </Swiper>
      </div>

      <InstantBookingSection />

      <div className="lc-membership-section">
        <EliteMembership />
      </div>

      {/* ABOUT SECTION */}
      <section className="w-full bg-[#0B0B0B] py-20 px-6 md:px-16">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-12 items-center">

          {/* Image Side */}
          <div className="relative">
            <div className="rounded-2xl overflow-hidden border border-[#D4AF37]/20 shadow-[0_0_40px_rgba(212,175,55,0.15)]">
              <img
                src="/images/headmug.jpeg"
                  alt="Pierre Charlot, founder of Le Charlot Limousine"
                className="w-full h-[500px] object-cover object-top"
                  loading="lazy"
                  decoding="async"
              />
            </div>

            {/* subtle glow */}
            <div className="absolute -inset-4 bg-[#D4AF37]/10 blur-3xl rounded-3xl -z-10"></div>
          </div>

          {/* Text Side */}
          <div className="text-[#EDEDED] space-y-6">

            <div>
              <h2 className="text-3xl md:text-4xl font-[Playfair_Display] text-[#D4AF37]">
                About the Founder
              </h2>
              <div className="w-20 h-[2px] bg-gradient-to-r from-[#7a5a12] via-[#f2d27a] to-[#8a6316] mt-3"></div>
            </div>

            <p className="leading-relaxed text-[#CFC7B2]">
              Inspired by the timeless elegance, hospitality, and attention to detail associated
              with French culture, Pierre Charlot founded <span className="text-[#D4AF37] font-medium">Le Charlot Limousine</span> with a simple vision:
              to bring a higher standard of service to luxury transportation in Atlanta.
            </p>

            <p className="leading-relaxed text-[#CFC7B2]">
              Drawing inspiration from his French heritage, Pierre believes that true luxury is not defined solely by the vehicle,
              but by the experience. Professionalism, punctuality, discretion, elegance, hospitality, uncompromising service and genuine care are the principles that guide every journey
            </p>

            <p className="leading-relaxed text-[#CFC7B2]">
              Whether serving executives, families, airport travelers, or guests attending special events,
              Le Charlot Limousine is committed to delivering a seamless experience marked by comfort,
              reliability, and exceptional service.
            </p>

            <div className="pt-2">
              <p className="italic text-[#D4AF37]">
                "At Le Charlot Limousine, every detail matters—because excellence is never an accident; it is a standard."
              </p>
            </div>

          </div>
        </div>
      </section>

      {/* RESERVATION BANNER */}
      <section className="banner-section bg-[#0c0c0c] lg:px-[12%] px-[8%] py-[80px] lg:py-[120px] text-center text-white relative">
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent z-0" />
        <div className="relative z-10 max-w-4xl mx-auto">

          <p className="uppercase text-[16px] font-bold tracking-[0.4em] text-[#D4AF37] mb-6">
            Reservations
          </p>

          <h2 className="font-[Playfair_Display] text-4xl md:text-5xl leading-tight font-semibold mb-6">
            Reserve Your Chauffeured Experience
          </h2>

          <p className="text-white max-w-2xl mx-auto text-base md:text-lg leading-relaxed mb-10">
            Whether booking in advance or arranging last-minute travel,
            our reservation process is designed to be seamless, discreet,
            and tailored to your needs.
          </p>

          <div className="mt-10 flex flex-col md:flex-row md:items-center md:justify-center gap-6">
            <div className="text-center md:text-left">
              <a href="tel:+14044053738" className="inline-flex min-h-11 items-center text-xl font-medium text-white transition-colors hover:text-[#F5E7B8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]">
                <span className='text-md'>Immediate Assistance:</span>
                404-405-3738
              </a>
            </div>

            <button
              onClick={() => navigate("/reserve")}
              className="lc-button lc-button--large"
            >
              Begin Reservation
            </button>
          </div>

        </div>
      </section>

      {/* SAFETY & FEATURES */}
      <section className="bg-black text-white py-16 px-[8%] lg:px-[12%]">
        <div className="text-center mb-12">
          <h3 className="text-3xl md:text-4xl font-semibold mb-3 font-[Playfair_Display]">
            Every Trip is designed with your Safety & Comfort in mind.
          </h3>
          <p className="text-white text-sm md:text-base">
            Experience premium comfort, style, and reliability wherever you go.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6 text-center">
          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <Car size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">Luxury Cars</p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <Clock size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">24/7 Support</p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <Zap size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">Instant Booking</p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <Droplet size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">Sanitized</p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <CreditCard size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">Flexible Payments</p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl border border-white/10 bg-[#111] transition hover:border-[#D4AF37]/50">
            <UserCheck size={32} className="text-[#D4AF37] mb-2" />
            <p className="font-medium">Professional Drivers</p>
          </div>
        </div>
      </section>

      {/* FLEET */}
      <LandingFleetSection />
      <ChauffeurServices />

      {/* VALUES */}
      <div className="lc-values-section lg:px-[12%] px-[8%] py-[50px] lg:py-[90px]">
        <div className="our-service-content mb-20 text-center text-white">
          <p className="uppercase text-sm tracking-[5px] text-[#D4AF37] mb-2">
            Our Philosophy
          </p>
          <h2 className="text-4xl md:text-5xl font-bold mb-3 font-[Playfair_Display]">
            Our Mission &amp; Values
          </h2>
        </div>

        <div className="our-service-wrapper">
          <div className="grid w-full gap-12 grid-cols-1 lg:grid-cols-2 2xl:grid-cols-2">
            {/* Mission */}
            <div className="service-item relative text-white rounded-[20px] bg-[#222222] p-6 w-full">
              <h2 className="font-semibold text-3xl mb-3 font-[Playfair_Display]">
                Our Mission
              </h2>
              <p className="text-white text-md leading-relaxed">
                Our mission is to deliver a world-class chauffeured experience marked by elegance, precision, and exceptional hospitality. We provide seamless, refined transportation for high-earning professionals who value discretion, comfort, and flawless service in every mile.
              </p>
              <div className="curv absolute left-0 bottom-0">
                <div className="service-item-curv section-item-curv w-6 h-6 rounded-full bg-gradient-to-br from-[#7a5a12] via-[#f2d27a] to-[#8a6316] flex items-center justify-center text-white text-lg font-bold shadow-md">
                  1
                </div>
              </div>
            </div>

            {/* Values */}
            <div className="service-item relative text-white rounded-[20px] bg-[#222222] p-6 w-full">
              <h2 className="font-semibold text-3xl mb-3 font-[Playfair_Display]">
                Our Values
              </h2>
              <p className="text-white text-md leading-relaxed">
                We operate with an uncompromising commitment to precision, discretion, and accountability.
                Every detail is anticipated. Every standard is enforced. Every journey is executed with discipline and control.

                We understand that our clients do not measure value in cost, but in time, reliability, and trust.
                For that reason, we deliver a level of service defined by consistency, professionalism, and quiet excellence—without exception.
              </p>
              <div className="curv absolute left-0 bottom-0">
                <div className="service-item-curv section-item-curv w-6 h-6 rounded-full bg-gradient-to-br from-[#7a5a12] via-[#f2d27a] to-[#8a6316] flex items-center justify-center text-white text-lg font-bold shadow-md">
                  2
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* REVIEWS */}
      <GoogleReviews />

    </main>
  );
}

export default Index;
