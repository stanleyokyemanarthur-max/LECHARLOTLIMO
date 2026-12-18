import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Phone,
  Send,
  ShieldCheck,
} from "lucide-react";
import PageHero from "../Components/PageHero";
import { API_ORIGIN } from "../config/api";
import {
  QUOTE_SERVICE_OPTIONS,
  getBookingService,
  normalizeBookingServiceKey,
} from "../data/bookingServices";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INITIAL_FORM = {
  fullName: "",
  email: "",
  phone: "",
  serviceType: "",
  pickupLocation: "",
  dropoffLocation: "",
  eventDate: "",
  estimatedDuration: "",
  passengers: "",
  additionalInfo: "",
};

const inputClass =
  "w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition";

const resolveRequestedService = (value) => {
  if (typeof value !== "string" || !value.trim()) return "";
  return normalizeBookingServiceKey(value.trim()) || "";
};

const asTrimmedQueryValue = (value, maxLength) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

const localDateString = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Submit a stable midday timestamp so the server's "today" comparison does not
// reject today's date because of timezone parsing of a bare YYYY-MM-DD string.
const toEventDateISO = (dateValue) => {
  if (!dateValue) return "";
  const parsed = new Date(`${dateValue}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? dateValue : parsed.toISOString();
};

const formatEventDate = (dateValue) => {
  if (!dateValue) return "";
  const parsed = new Date(`${dateValue}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateValue;
  return parsed.toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const validateForm = (form, minDate) => {
  const errors = [];
  const fullName = form.fullName.trim();
  const email = form.email.trim();
  const phone = form.phone.trim();

  if (fullName.length < 2 || fullName.length > 120) {
    errors.push("Full name is required (2–120 characters).");
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    errors.push("A valid email address is required.");
  }
  if (phone.replace(/\D/g, "").length < 7 || phone.length > 32) {
    errors.push("A valid phone number is required.");
  }
  if (!form.serviceType) {
    errors.push("Please select the service you are requesting a quote for.");
  }
  if (!form.eventDate) {
    errors.push("Event or journey date is required.");
  } else if (minDate && form.eventDate < minDate) {
    errors.push("Event or journey date cannot be in the past.");
  }
  if (form.passengers !== "") {
    const parsed = Number(form.passengers);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      errors.push("Passengers must be a whole number between 1 and 100.");
    }
  }
  if (form.additionalInfo.trim().length > 2000) {
    errors.push("Additional information must be 2000 characters or fewer.");
  }

  return errors;
};

function QuotePage() {
  const [searchParams] = useSearchParams();
  const requestedService = searchParams.get("service");
  const requestedPickup = searchParams.get("pickup");
  const requestedDropoff = searchParams.get("dropoff");
  const requestedDate = searchParams.get("date");
  const requestedPassengers = searchParams.get("passengers");

  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    serviceType: resolveRequestedService(requestedService),
    pickupLocation: asTrimmedQueryValue(requestedPickup, 200),
    dropoffLocation: asTrimmedQueryValue(requestedDropoff, 200),
    eventDate: /^\d{4}-\d{2}-\d{2}$/.test(requestedDate || "") ? requestedDate : "",
    passengers: /^\d{1,3}$/.test(requestedPassengers || "") ? requestedPassengers : "",
  }));
  const [minDate, setMinDate] = useState("");
  const [errors, setErrors] = useState([]);
  const [submitError, setSubmitError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submittedQuote, setSubmittedQuote] = useState(null);
  const errorSummaryRef = useRef(null);

  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  useEffect(() => {
    setMinDate(localDateString(new Date()));
  }, []);

  useEffect(() => {
    const nextService = resolveRequestedService(requestedService);
    if (!nextService) return;
    setForm((previous) =>
      previous.serviceType === nextService
        ? previous
        : { ...previous, serviceType: nextService },
    );
  }, [requestedService]);

  const enableReveal = motionReady && !prefersReducedMotion;
  const selectedService = form.serviceType
    ? getBookingService(form.serviceType)
    : null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError("");
    setErrors([]);

    const nextErrors = validateForm(form, minDate);
    if (nextErrors.length) {
      setErrors(nextErrors);
      setSubmitError(nextErrors[0]);
      window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_ORIGIN}/api/quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          serviceType: form.serviceType,
          pickupLocation: form.pickupLocation.trim(),
          dropoffLocation: form.dropoffLocation.trim(),
          eventDate: toEventDateISO(form.eventDate),
          estimatedDuration: form.estimatedDuration.trim(),
          passengers: form.passengers === "" ? null : Number(form.passengers),
          additionalInfo: form.additionalInfo.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const list =
          Array.isArray(data.errors) && data.errors.length
            ? data.errors
            : [
                data.error ||
                  "Your quote request could not be submitted. Please try again or call our team.",
              ];
        setErrors(list);
        setSubmitError(list[0]);
        window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
        return;
      }

      setSubmittedQuote({
        quoteNumber: data.quoteNumber || data.quote?.quoteNumber || "",
        serviceLabel:
          data.quote?.serviceLabel ||
          selectedService?.label ||
          "Chauffeur Service",
        eventDate: form.eventDate,
        fullName: form.fullName.trim(),
      });
      setForm(INITIAL_FORM);
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    } catch {
      setSubmitError(
        "Your quote request could not be submitted right now. Please check your connection or call our team at (404) 405-3738.",
      );
      window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
    } finally {
      setLoading(false);
    }
  };

  if (submittedQuote) {
    return (
      <main className="lc-page">
        <PageHero
          eyebrow="Request a Quote"
          title="Quote request received."
          description="Thank you — our team has your request and will follow up with pricing and availability."
        />

        <section className="mx-auto max-w-3xl">
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#141414] p-6 sm:p-10">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#D4AF37]/10 text-[#D4AF37]">
              <CheckCircle2 size={26} aria-hidden="true" />
            </div>
            <h2 className="mb-2 text-2xl font-semibold text-white">
              Your request was submitted
            </h2>
            {submittedQuote.quoteNumber && (
              <p className="mb-4 break-all text-sm text-white/80">
                <span className="font-semibold text-white">Quote request reference: </span>
                <span className="font-mono">{submittedQuote.quoteNumber}</span>
              </p>
            )}

            <div className="mb-6 space-y-2 rounded-xl border border-white/10 bg-black/40 p-5 text-sm text-white/80">
              <p>
                <span className="font-semibold text-white">Name: </span>
                {submittedQuote.fullName}
              </p>
              <p>
                <span className="font-semibold text-white">Service requested: </span>
                {submittedQuote.serviceLabel}
              </p>
              <p>
                <span className="font-semibold text-white">Requested date: </span>
                {formatEventDate(submittedQuote.eventDate)}
              </p>
            </div>

            <div
              role="status"
              className="mb-6 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-5 text-sm leading-6 text-white"
            >
              This is a quote request only — no price has been quoted and no
              reservation has been confirmed or held. A member of our team will
              review your request and contact you with pricing and availability.
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/" className="lc-button lc-button--large inline-flex items-center justify-center gap-2">
                Back to Home <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <a
                href="tel:+14044053738"
                className="lc-button lc-button--outline lc-button--large inline-flex items-center justify-center gap-2"
              >
                <Phone size={18} aria-hidden="true" /> Call (404) 405-3738
              </a>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="lc-page">
      <PageHero
        eyebrow="Request a Quote"
        title="Request a tailored quote."
        description="For hourly chauffeur service, custom itineraries, groups and special events. A quote request is not a reservation — our team will confirm pricing and availability with you."
      />

      <section className="lc-contact-layout">
        <Motion.div
          key={enableReveal ? "quote-form-reveal" : "quote-form-static"}
          initial={enableReveal ? { opacity: 0, x: -20 } : false}
          whileInView={enableReveal ? { opacity: 1, x: 0 } : undefined}
          viewport={{ once: true }}
        >
          <p className="lc-kicker mb-2">Quote request form</p>
          <h2 className="lc-section-title mb-8">Tell us about your journey</h2>

          {(errors.length > 0 || submitError) && (
            <div
              ref={errorSummaryRef}
              role="alert"
              tabIndex={-1}
              className="mb-6 rounded-xl border border-red-400/60 bg-red-950/50 p-4 text-sm text-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <p className="mb-1 font-semibold">
                Please review the following before submitting:
              </p>
              {errors.length > 0 ? (
                <ul className="list-disc space-y-1 pl-5">
                  {errors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              ) : (
                <p>{submitError}</p>
              )}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-5 contact-inputs"
            aria-busy={loading}
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="quote-fullName" className="mb-2 block text-sm text-white/80">
                  Full name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="quote-fullName"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={form.fullName}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quote-email" className="mb-2 block text-sm text-white/80">
                  Email address <span aria-hidden="true">*</span>
                </label>
                <input
                  id="quote-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={form.email}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="quote-phone" className="mb-2 block text-sm text-white/80">
                  Phone number <span aria-hidden="true">*</span>
                </label>
                <input
                  id="quote-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  maxLength={32}
                  value={form.phone}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quote-serviceType" className="mb-2 block text-sm text-white/80">
                  Service requested <span aria-hidden="true">*</span>
                </label>
                <select
                  id="quote-serviceType"
                  name="serviceType"
                  required
                  value={form.serviceType}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                >
                  <option value="">Select a service</option>
                  {QUOTE_SERVICE_OPTIONS.map((service) => (
                    <option key={service.key} value={service.key}>
                      {service.label}
                    </option>
                  ))}
                </select>
                {selectedService && (
                  <p className="mt-2 text-xs leading-5 text-white/60">
                    {selectedService.description}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="quote-pickupLocation" className="mb-2 block text-sm text-white/80">
                  Pickup location
                </label>
                <input
                  id="quote-pickupLocation"
                  name="pickupLocation"
                  type="text"
                  maxLength={200}
                  placeholder="Address, airport or venue"
                  value={form.pickupLocation}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quote-dropoffLocation" className="mb-2 block text-sm text-white/80">
                  Destination
                </label>
                <input
                  id="quote-dropoffLocation"
                  name="dropoffLocation"
                  type="text"
                  maxLength={200}
                  placeholder="Address or venue (if applicable)"
                  value={form.dropoffLocation}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div>
                <label htmlFor="quote-eventDate" className="mb-2 block text-sm text-white/80">
                  Event / journey date <span aria-hidden="true">*</span>
                </label>
                <input
                  id="quote-eventDate"
                  name="eventDate"
                  type="date"
                  required
                  min={minDate || undefined}
                  value={form.eventDate}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quote-estimatedDuration" className="mb-2 block text-sm text-white/80">
                  Estimated duration
                </label>
                <input
                  id="quote-estimatedDuration"
                  name="estimatedDuration"
                  type="text"
                  maxLength={80}
                  placeholder="e.g. 4 hours"
                  value={form.estimatedDuration}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quote-passengers" className="mb-2 block text-sm text-white/80">
                  Passengers
                </label>
                <input
                  id="quote-passengers"
                  name="passengers"
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  inputMode="numeric"
                  placeholder="Number of guests"
                  value={form.passengers}
                  disabled={loading}
                  onChange={handleChange}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="quote-additionalInfo" className="mb-2 block text-sm text-white/80">
                Additional information
              </label>
              <textarea
                id="quote-additionalInfo"
                name="additionalInfo"
                rows="5"
                maxLength={2000}
                placeholder="Itinerary details, stops, luggage, accessibility needs or any special requirements"
                value={form.additionalInfo}
                disabled={loading}
                onChange={handleChange}
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="lc-button lc-button--large flex w-full items-center justify-center gap-2 md:w-auto"
            >
              {loading ? "Submitting request..." : "Submit quote request"}
              {!loading && <Send className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>
        </Motion.div>

        <Motion.aside
          key={enableReveal ? "quote-note-reveal" : "quote-note-static"}
          initial={enableReveal ? { opacity: 0, x: 12 } : false}
          whileInView={enableReveal ? { opacity: 1, x: 0 } : undefined}
          viewport={{ once: true }}
          className="lc-contact-note"
        >
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/10 text-[#D4AF37]">
            <FileText size={20} aria-hidden="true" />
          </div>
          <p className="lc-kicker">Book now or request a quote?</p>
          <h2 className="lc-section-title mb-4">What happens next</h2>
          <ul className="space-y-4 text-sm leading-6 text-white/75">
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <span>
                Submitting this form does not charge you and does not reserve a
                vehicle. No price is quoted until our team reviews your request.
              </span>
            </li>
            <li className="flex gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <span>
                We review your details and contact you with pricing and
                availability. Hourly and custom itineraries are always quoted by
                our team.
              </span>
            </li>
            <li className="flex gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <span>
                Prefer instant online booking for point-to-point or round-trip
                travel? Use Book Now to see eligible vehicles and live pricing
                for your route.
              </span>
            </li>
          </ul>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/reserve" className="lc-button lc-button--outline inline-flex items-center gap-2">
              Book Now <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a href="tel:+14044053738" className="lc-button lc-button--outline inline-flex items-center gap-2">
              <Phone size={16} aria-hidden="true" /> Call (404) 405-3738
            </a>
          </div>
        </Motion.aside>
      </section>
    </main>
  );
}

export default QuotePage;
