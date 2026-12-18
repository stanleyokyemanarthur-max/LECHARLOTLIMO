import React from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CreditCard,
  FileText,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";
import PageHero from "../Components/PageHero";

const verifiedBookingFacts = [
  {
    icon: CreditCard,
    title: "Full payment before confirmation",
    detail:
      "Full payment is required before a reservation is confirmed. A booking is confirmed only after payment has been completed and verified by our system.",
  },
  {
    icon: CalendarClock,
    title: "Vehicle hold and checkout window",
    detail:
      "When you confirm a reservation, the vehicle is held for 15 minutes so you can begin online checkout. Once checkout is started, you have 30 minutes to complete payment.",
  },
  {
    icon: ShieldCheck,
    title: "Expired holds are released automatically",
    detail:
      "If payment is not completed within the hold window, the unpaid booking expires automatically and the held vehicle is released for other reservations.",
  },
  {
    icon: Lock,
    title: "Server-validated pricing",
    detail:
      "Your total is calculated and validated on our server from the route distance and the vehicle you selected. The amount sent to Stripe or PayPal matches the validated amount shown before you pay.",
  },
];

const cancellationFacts = [
  "Unpaid pending bookings can be cancelled online from My Bookings (registered customers) or from the guest booking page (guest bookings).",
  "Paid bookings cannot be cancelled online. Please contact our team directly to discuss your reservation.",
  "Payment failures and expired holds never confirm a reservation.",
];

const unpublishedPolicies = [
  {
    title: "Cancellation periods and refund percentages",
    detail:
      "Time-based cancellation windows and refund percentages have not been published on this website yet.",
  },
  {
    title: "Waiting-time allowances",
    detail:
      "Included waiting time and any waiting charges have not been published on this website yet.",
  },
  {
    title: "No-show policy",
    detail:
      "No-show definitions and any related charges have not been published on this website yet.",
  },
  {
    title: "Additional fees and gratuity guidance",
    detail:
      "Any additional charges beyond the validated checkout total, and gratuity guidance, have not been published on this website yet.",
  },
  {
    title: "Privacy policy and website terms & conditions",
    detail:
      "Formal privacy and terms documents have not been published on this website yet.",
  },
];

function Policies() {
  return (
    <main className="lc-page">
      <PageHero
        eyebrow="Policies & Booking Information"
        title="Clear expectations before you ride."
        description="The booking, payment and cancellation details below reflect how Le Charlot Limousine reservations currently work online."
      />

      <section className="mx-auto max-w-5xl space-y-10">
        <div>
          <p className="lc-kicker mb-2">Reservations &amp; payment</p>
          <h2 className="lc-section-title mb-6">How online booking works</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {verifiedBookingFacts.map((fact) => {
              const FactIcon = fact.icon;
              return (
                <article
                  key={fact.title}
                  className="rounded-2xl border border-white/10 bg-[#141414] p-6"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/10 text-[#D4AF37]">
                    <FactIcon size={20} aria-hidden="true" />
                  </div>
                  <h3 className="mb-2 text-lg font-semibold text-white">{fact.title}</h3>
                  <p className="text-sm leading-6 text-white/70">{fact.detail}</p>
                </article>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#141414] p-6 sm:p-8">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/10 text-[#D4AF37]">
            <FileText size={20} aria-hidden="true" />
          </div>
          <h2 className="mb-4 text-2xl font-semibold text-white">
            Cancellations at a glance
          </h2>
          <ul className="list-disc space-y-3 pl-5 text-sm leading-6 text-white/75">
            {cancellationFacts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#141414] p-6 sm:p-8">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/10 text-[#D4AF37]">
            <AlertCircle size={20} aria-hidden="true" />
          </div>
          <h2 className="mb-2 text-2xl font-semibold text-white">
            Policy details not yet published
          </h2>
          <p className="mb-6 max-w-3xl text-sm leading-6 text-white/70">
            The following policies are still being finalised for publication on
            this website. We have not listed specific periods, percentages,
            allowances or fees here because they are not yet confirmed. Please
            contact our team for current terms before booking.
          </p>
          <div className="space-y-4">
            {unpublishedPolicies.map(({ title, detail }) => (
              <div
                key={title}
                className="rounded-xl border border-white/10 bg-black/40 p-4"
              >
                <h3 className="mb-1 font-semibold text-white">{title}</h3>
                <p className="text-sm leading-6 text-white/70">{detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#141414] p-6 sm:p-8">
          <p className="lc-kicker mb-2">Questions about a policy?</p>
          <h2 className="lc-section-title mb-4">Speak with our team</h2>
          <p className="mb-6 max-w-2xl text-sm leading-6 text-white/70">
            Our team can confirm current cancellation, waiting-time, no-show and
            refund terms for your specific reservation before you book.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href="tel:+14044053738"
              className="lc-button inline-flex items-center gap-2"
            >
              <Phone size={16} aria-hidden="true" /> Call (404) 405-3738
            </a>
            <a
              href="mailto:info@lecharlotlimousine.com"
              className="lc-button lc-button--outline inline-flex items-center gap-2"
            >
              <Mail size={16} aria-hidden="true" /> info@lecharlotlimousine.com
            </a>
            <Link
              to="/contact"
              className="lc-button lc-button--outline inline-flex items-center gap-2"
            >
              Contact page <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

export default Policies;
