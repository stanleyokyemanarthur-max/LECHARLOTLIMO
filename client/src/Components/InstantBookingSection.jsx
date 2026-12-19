import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Info, MapPin, Phone, Users } from "lucide-react";
import {
  BOOKING_SERVICE_OPTIONS,
  getBookingService,
} from "../data/bookingServices";
import useGooglePlacesAutocomplete from "../hooks/useGooglePlacesAutocomplete";
import {
  localDateString,
  pickupDateToISOString,
  revalidatePickupTime,
  validatePickupDateTime,
} from "../utils/bookingDateTime";
import BookingDateField from "./BookingDateField";
import BookingTimeField from "./BookingTimeField";

const INITIAL_FORM = {
  serviceType: "general",
  pickupLocation: "",
  dropoffLocation: "",
  pickupDate: "",
  pickupTime: "",
  passengers: "",
};

const inputClass =
  "w-full rounded-lg border border-white/15 bg-[#121212] px-4 py-3.5 text-white placeholder:text-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition";

const LOCATION_STATUS_MESSAGES = {
  idle: "Location suggestions appear as you type. Select a suggestion for accurate pickup and routing.",
  loading: "Loading location suggestions…",
  ready:
    "Start typing a city, airport, landmark or street address, then select a suggestion. No matches? Try a nearby city or a full street address.",
  error:
    "Location suggestions are temporarily unavailable. You can still type your pickup and destination and continue.",
};

function PlacesAutocompleteBridge({
  pickupRef,
  dropoffRef,
  onPickupPlace,
  onDropoffPlace,
  onStatusChange,
}) {
  const { status } = useGooglePlacesAutocomplete({
    pickupRef,
    dropoffRef,
    onPickupPlace,
    onDropoffPlace,
  });

  useEffect(() => {
    onStatusChange(status);
  }, [onStatusChange, status]);

  return null;
}

function InstantBookingSection() {
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL_FORM);
  const [minDate, setMinDate] = useState("");
  const [errors, setErrors] = useState([]);
  const [timeNotice, setTimeNotice] = useState("");
  const [placesEnabled, setPlacesEnabled] = useState(false);
  const [placesStatus, setPlacesStatus] = useState("idle");
  const [selectedPlaces, setSelectedPlaces] = useState({
    pickup: null,
    dropoff: null,
  });
  const pickupRef = useRef(null);
  const dropoffRef = useRef(null);

  useEffect(() => {
    setMinDate(localDateString(new Date()));
  }, []);

  const selectedService = useMemo(
    () => getBookingService(form.serviceType) || getBookingService("general"),
    [form.serviceType],
  );
  const isQuoteOnly = Boolean(selectedService?.quoteOnly);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    if (errors.length) setErrors([]);
  };

  const handlePickupDateSelect = (dateValue) => {
    const now = new Date();
    const keptTime = revalidatePickupTime(dateValue, form.pickupTime, now);
    setForm((previous) => ({
      ...previous,
      pickupDate: dateValue,
      pickupTime: keptTime,
    }));
    if (form.pickupTime && !keptTime) {
      setTimeNotice(
        "The previously selected pickup time is no longer available for this date. Please choose a new pickup time.",
      );
    } else {
      setTimeNotice("");
    }
    if (errors.length) setErrors([]);
  };

  const handlePickupTimeSelect = (timeValue) => {
    setForm((previous) => ({ ...previous, pickupTime: timeValue }));
    setTimeNotice("");
    if (errors.length) setErrors([]);
  };

  const handleLocationChange = (event) => {
    const { name, value } = event.target;
    const key = name === "pickupLocation" ? "pickup" : "dropoff";
    setForm((previous) => ({ ...previous, [name]: value }));
    setSelectedPlaces((previous) =>
      previous[key]?.label === value ? previous : { ...previous, [key]: null },
    );
    setPlacesEnabled(true);
    if (errors.length) setErrors([]);
  };

  const handlePickupPlace = useCallback((place) => {
    setForm((previous) => ({ ...previous, pickupLocation: place.label }));
    setSelectedPlaces((previous) => ({ ...previous, pickup: place }));
    setErrors([]);
  }, []);

  const handleDropoffPlace = useCallback((place) => {
    setForm((previous) => ({ ...previous, dropoffLocation: place.label }));
    setSelectedPlaces((previous) => ({ ...previous, dropoff: place }));
    setErrors([]);
  }, []);

  const validate = () => {
    const nextErrors = [];
    const pickup = form.pickupLocation.trim();
    const dropoff = form.dropoffLocation.trim();

    if (!pickup) nextErrors.push("Enter a pickup location.");
    if (!isQuoteOnly && !dropoff) nextErrors.push("Enter a destination.");
    if (!form.pickupDate) nextErrors.push("Choose a pickup date.");
    if (!form.pickupTime) nextErrors.push("Choose a pickup time.");

    if (form.passengers !== "") {
      const parsed = Number(form.passengers);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
        nextErrors.push("Passengers must be a whole number between 1 and 100.");
      }
    }

    if (form.pickupDate && form.pickupTime) {
      const pickupError = validatePickupDateTime(form.pickupDate, form.pickupTime);
      if (pickupError) nextErrors.push(pickupError);
    }

    return nextErrors;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextErrors = validate();
    if (nextErrors.length) {
      setErrors(nextErrors);
      return;
    }

    const pickup = form.pickupLocation.trim();
    const dropoff = form.dropoffLocation.trim();
    const serviceKey = selectedService?.key || "general";
    const params = new URLSearchParams({ service: serviceKey });

    if (pickup) params.set("pickup", pickup);
    if (dropoff) params.set("dropoff", dropoff);

    if (isQuoteOnly) {
      if (form.pickupDate) params.set("date", form.pickupDate);
      if (form.passengers !== "") params.set("passengers", String(Number(form.passengers)));
      navigate(`/quote?${params.toString()}`);
      return;
    }

    params.set("pickupIsAirport", selectedPlaces.pickup?.isAirport ? "1" : "0");
    params.set("dropoffIsAirport", selectedPlaces.dropoff?.isAirport ? "1" : "0");
    const pickupDateISO = pickupDateToISOString(
      form.pickupDate,
      form.pickupTime,
    );
    if (!pickupDateISO) {
      setErrors(["Enter a valid pickup date and time."]);
      return;
    }
    params.set("pickupDate", pickupDateISO);
    if (form.passengers !== "") params.set("passengers", String(Number(form.passengers)));
    navigate(`/reserve?${params.toString()}`);
  };

  return (
    <section
      id="instant-booking"
      aria-labelledby="instant-booking-heading"
      className="relative border-y border-[#D4AF37]/20 bg-[#0B0B0B] px-5 py-14 sm:px-8 lg:px-[8%] lg:py-20"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#D4AF37]/70 to-transparent" />
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="lc-kicker mb-3">Instant booking</p>
            <h2
              id="instant-booking-heading"
              className="font-[Playfair_Display] text-3xl font-semibold leading-tight text-white sm:text-4xl"
            >
              Start your reservation in <span className="text-[#D4AF37]">seconds.</span>
            </h2>
            <p className="mt-3 text-sm leading-6 text-white/70 sm:text-base">
              Share your journey and we will take you straight to available
              vehicles with route-based pricing. No account required.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/70">
            <a
              href="tel:+14044053738"
              className="inline-flex items-center gap-2 font-medium text-white transition-colors hover:text-[#D4AF37] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <Phone size={16} className="text-[#D4AF37]" aria-hidden="true" />
              (404) 405-3738
            </a>
            <Link
              to="/quote"
              className="inline-flex items-center gap-2 font-medium text-[#D4AF37] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              Need hourly or custom? Request a quote
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-[#D4AF37]/35 bg-gradient-to-br from-[#171614] to-[#0e0e0d] p-5 shadow-[0_0_40px_rgba(212,175,55,0.08)] sm:p-7"
        >
          {errors.length > 0 && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-400/60 bg-red-950/50 p-4 text-sm text-red-100"
            >
              <p className="mb-1 font-semibold">Please check the following:</p>
              <ul className="list-disc space-y-1 pl-5">
                {errors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
            <div className="xl:col-span-3">
              <label
                htmlFor="instant-serviceType"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Service
              </label>
              <select
                id="instant-serviceType"
                name="serviceType"
                value={form.serviceType}
                onChange={handleChange}
                className={inputClass}
              >
                {BOOKING_SERVICE_OPTIONS.map((service) => (
                  <option key={service.key} value={service.key}>
                    {service.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="xl:col-span-3">
              <label
                htmlFor="instant-pickupLocation"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Pickup location
              </label>
              <div className="relative">
                <MapPin
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <input
                  ref={pickupRef}
                  id="instant-pickupLocation"
                  name="pickupLocation"
                  type="text"
                  autoComplete="off"
                  required
                  maxLength={500}
                  placeholder="Address, airport or hotel"
                  aria-describedby="instant-location-status"
                  value={form.pickupLocation}
                  onFocus={() => setPlacesEnabled(true)}
                  onChange={handleLocationChange}
                  className={`${inputClass} pl-10`}
                />
              </div>
            </div>

            <div className="xl:col-span-3">
              <label
                htmlFor="instant-dropoffLocation"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Destination {isQuoteOnly && <span className="normal-case text-white/40">(optional)</span>}
              </label>
              <div className="relative">
                <MapPin
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <input
                  ref={dropoffRef}
                  id="instant-dropoffLocation"
                  name="dropoffLocation"
                  type="text"
                  autoComplete="off"
                  required={!isQuoteOnly}
                  maxLength={500}
                  placeholder="Address, airport or venue"
                  aria-describedby="instant-location-status"
                  value={form.dropoffLocation}
                  onFocus={() => setPlacesEnabled(true)}
                  onChange={handleLocationChange}
                  className={`${inputClass} pl-10`}
                />
              </div>
            </div>

            <div className="xl:col-span-3">
              <label
                htmlFor="instant-pickupDate"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Pickup date
              </label>
              <BookingDateField
                id="instant-pickupDate"
                value={form.pickupDate}
                minDate={minDate}
                onChange={handlePickupDateSelect}
              />
            </div>

            <div className="md:col-span-1 xl:col-span-3">
              <label
                htmlFor="instant-pickupTime"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Pickup time
              </label>
              <BookingTimeField
                id="instant-pickupTime"
                value={form.pickupTime}
                pickupDate={form.pickupDate}
                onChange={handlePickupTimeSelect}
              />
            </div>

            <div className="md:col-span-1 xl:col-span-3">
              <label
                htmlFor="instant-passengers"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/70"
              >
                Passengers
              </label>
              <div className="relative">
                <Users
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <input
                  id="instant-passengers"
                  name="passengers"
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  inputMode="numeric"
                  placeholder="1"
                  value={form.passengers}
                  onChange={handleChange}
                  className={`${inputClass} pl-10`}
                />
              </div>
            </div>

            <div className="flex items-end md:col-span-2 xl:col-span-6">
              <button
                type="submit"
                className="lc-button lc-button--large flex w-full items-center justify-center gap-2"
              >
                {isQuoteOnly
                  ? "Request an hourly quote"
                  : "Continue to vehicle selection"}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {timeNotice && (
            <p
              role="status"
              className="mt-3 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-3 py-2 text-xs leading-5 text-[#E5D2A7]"
            >
              {timeNotice}
            </p>
          )}

          {placesEnabled && (
            <PlacesAutocompleteBridge
              pickupRef={pickupRef}
              dropoffRef={dropoffRef}
              onPickupPlace={handlePickupPlace}
              onDropoffPlace={handleDropoffPlace}
              onStatusChange={setPlacesStatus}
            />
          )}

          <p
            id="instant-location-status"
            role={placesStatus === "error" ? "alert" : undefined}
            aria-live="polite"
            className={`mt-4 text-xs leading-5 ${
              placesStatus === "error" ? "text-red-200" : "text-white/55"
            }`}
          >
            {LOCATION_STATUS_MESSAGES[placesStatus] ||
              LOCATION_STATUS_MESSAGES.idle}
          </p>

          {isQuoteOnly && (
            <p
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-3 text-sm text-white/75"
            >
              <Info size={17} className="mt-0.5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <span>
                Hourly and as-directed chauffeur service is quoted by our team.
                Continue to send a quote request — no price is charged online.
              </span>
            </p>
          )}

          {!isQuoteOnly && selectedService && (
            <p className="mt-4 text-xs leading-5 text-white/50">
              {selectedService.description} You can review and edit every detail
              on the next step, then choose from available vehicles.
            </p>
          )}
        </form>
      </div>
    </section>
  );
}

export default InstantBookingSection;
