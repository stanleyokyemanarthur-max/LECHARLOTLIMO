// src/pages/ReservationPage.jsx
import React, { useState, useRef, useEffect, useMemo } from "react";
import { motion as Motion } from "framer-motion";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import dayjs from "dayjs";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";// Flatpickr dark theme
import { useDispatch } from "react-redux";
import { setTripData } from "../slices/bookingSlice";
import { GoogleMap, DirectionsRenderer, useJsApiLoader } from "@react-google-maps/api";
import { Clock3 } from "lucide-react";
import {
  BOOKING_SERVICE_OPTIONS,
  getBookingService,
  normalizeBookingServiceKey,
} from "../data/bookingServices";
import {
  getMapsLoadState,
  loadBookingDraft,
  saveBookingDraft,
} from "../utils/bookingDraft";
import { clearGuestBookingAccess, clearPendingGuestBookingToken } from "../utils/guestBookingSession";

const MAP_LIBRARIES = ["places"];
const MAP_CONTAINER_STYLE = {
  width: "100%",
  height: "100%"
};
const DEFAULT_CENTER = { lat: 39.8283, lng: -98.5795 }; // Center of USA
const parseBooleanQueryFlag = (value) => value === "1" || value === "true";

export default function ReservationPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const queryString = searchParams.toString();

  const { isLoaded, loadError } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: MAP_LIBRARIES,
  });

  const [tripData, setTripDataState] = useState(() => {
    const savedTrip = loadBookingDraft()?.tripData;
    const defaults = {
      tripType: "oneWay",
      serviceType: "general",
      preferredVehicle: "",
      pickupLocation: "",
      dropoffLocation: "",
      pickupIsAirport: false,
      dropoffIsAirport: false,
      flightNumber: "",
      specialRequests: "",
      pickupDate: null,
      returnDate: null,
      returnFlightNumber: "",
      passengers: "",
      luggage: "",
      distance: null,
      durationMinutes: null,
      durationText: "",
      trafficMinutes: null,
      trafficDurationText: "",
      returnDistance: null,
      returnDurationMinutes: null,
      returnDurationText: "",
      trafficDelayPercent: 0,
    };
    const initial = {
      ...defaults,
      ...savedTrip,
      pickupDate: savedTrip?.pickupDate ? new Date(savedTrip.pickupDate) : null,
      returnDate: savedTrip?.returnDate ? new Date(savedTrip.returnDate) : null,
    };

    const requestedService = searchParams.get("service");
    if (requestedService) {
      const normalizedService = normalizeBookingServiceKey(requestedService);
      if (normalizedService) initial.serviceType = normalizedService;
    }
    const queryPickup = searchParams.get("pickup");
    if (queryPickup?.trim()) initial.pickupLocation = queryPickup.trim().slice(0, 500);
    const queryDropoff = searchParams.get("dropoff");
    if (queryDropoff?.trim()) initial.dropoffLocation = queryDropoff.trim().slice(0, 500);
    const queryPickupIsAirport = searchParams.get("pickupIsAirport");
    if (queryPickupIsAirport !== null) {
      initial.pickupIsAirport = parseBooleanQueryFlag(queryPickupIsAirport);
    }
    const queryDropoffIsAirport = searchParams.get("dropoffIsAirport");
    if (queryDropoffIsAirport !== null) {
      initial.dropoffIsAirport = parseBooleanQueryFlag(queryDropoffIsAirport);
    }
    const queryPickupDate = searchParams.get("pickupDate");
    if (queryPickupDate) {
      const parsedDate = new Date(queryPickupDate);
      if (!Number.isNaN(parsedDate.getTime())) initial.pickupDate = parsedDate;
    }
    const queryPassengers = searchParams.get("passengers");
    if (queryPassengers && /^\d{1,3}$/.test(queryPassengers)) {
      initial.passengers = queryPassengers;
    }
    const queryVehicle = searchParams.get("vehicle");
    if (queryVehicle?.trim()) initial.preferredVehicle = queryVehicle.trim().slice(0, 100);

    return initial;
  });

  useEffect(() => {
    if (!queryString) return;
    const params = new URLSearchParams(queryString);
    setTripDataState((prev) => {
      const next = { ...prev };
      const requestedService = params.get("service");
      if (requestedService) {
        const normalizedService = normalizeBookingServiceKey(requestedService);
        if (normalizedService) next.serviceType = normalizedService;
      }
      const queryPickup = params.get("pickup");
      if (queryPickup?.trim()) next.pickupLocation = queryPickup.trim().slice(0, 500);
      const queryDropoff = params.get("dropoff");
      if (queryDropoff?.trim()) next.dropoffLocation = queryDropoff.trim().slice(0, 500);
      const queryPickupIsAirport = params.get("pickupIsAirport");
      if (queryPickupIsAirport !== null) {
        next.pickupIsAirport = parseBooleanQueryFlag(queryPickupIsAirport);
      }
      const queryDropoffIsAirport = params.get("dropoffIsAirport");
      if (queryDropoffIsAirport !== null) {
        next.dropoffIsAirport = parseBooleanQueryFlag(queryDropoffIsAirport);
      }
      const queryPickupDate = params.get("pickupDate");
      if (queryPickupDate) {
        const parsedDate = new Date(queryPickupDate);
        if (!Number.isNaN(parsedDate.getTime())) next.pickupDate = parsedDate;
      }
      const queryPassengers = params.get("passengers");
      if (queryPassengers && /^\d{1,3}$/.test(queryPassengers)) {
        next.passengers = queryPassengers;
      }
      const queryVehicle = params.get("vehicle");
      if (queryVehicle?.trim()) next.preferredVehicle = queryVehicle.trim().slice(0, 100);
      return next;
    });
  }, [queryString]);

  const [outboundDirections, setOutboundDirections] = useState(null);
  const [returnDirections, setReturnDirections] = useState(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [error, setError] = useState("");
  const [routeError, setRouteError] = useState("");
  const [routeAttempt, setRouteAttempt] = useState(0);

  const mapRef = useRef(null);
  const routeRequestId = useRef(0);
  const returnRequestId = useRef(0);

  const pickupRef = useRef(null);
  const dropoffRef = useRef(null);
  const returnPickupLocation = tripData.dropoffLocation;
  const returnDropoffLocation = tripData.pickupLocation;

  const returnPickupIsAirport = tripData.dropoffIsAirport;
  const returnDropoffIsAirport = tripData.pickupIsAirport;


  const computedDropoff = useMemo(() => {
    if (!tripData.pickupDate) return null;

    const tripMinutes =
      tripData.trafficMinutes ||
      tripData.durationMinutes;

    if (!tripMinutes) return null;

    const BUFFER_MINUTES = 15;

    return new Date(
      new Date(tripData.pickupDate).getTime() +
      (tripMinutes + BUFFER_MINUTES) * 60000
    );
  }, [
    tripData.pickupDate,
    tripData.trafficMinutes,
    tripData.durationMinutes,
  ]);



  // const minPickupDate = useMemo(() => new Date(Date.now() + 2 * 60 * 60 * 1000), []);

  const luxuryTheme = createTheme({
    palette: {
      mode: "dark",
      primary: {
        main: "#D4AF37",
      },
      background: {
        default: "#0B0B0B",
        paper: "#121212",
      },
    },
  });

  // Google Autocomplete setup
  useEffect(() => {
    if (!isLoaded) return;
    const options = {
      componentRestrictions: {
        country: "us",
      },
    };

    const pickupAutocomplete = new window.google.maps.places.Autocomplete(pickupRef.current, options);
    pickupAutocomplete.setFields([
      "name",
      "formatted_address",
      "geometry",
      "place_id",
      "types"
    ]);

    const dropoffAutocomplete =
      new window.google.maps.places.Autocomplete(
        dropoffRef.current,
        options
      );
    dropoffAutocomplete.setFields([
      "name",
      "formatted_address",
      "geometry",
      "place_id",
      "types"
    ]);

    const pickupListener = pickupAutocomplete.addListener("place_changed", () => {
      const place = pickupAutocomplete.getPlace();

      if (!place?.formatted_address) return;

      const isAirport =
        place.types?.includes("airport") ||
        place.name?.toLowerCase().includes("airport") ||
        place.formatted_address?.toLowerCase().includes("airport");

      setTripDataState((s) => ({
        ...s,

        pickupLocation: place.name
          ? `${place.name}, ${place.formatted_address}`
          : place.formatted_address,

        pickupIsAirport: isAirport,

        flightNumber: isAirport ? s.flightNumber : "",
      }));



    });


    const dropoffListener = dropoffAutocomplete.addListener("place_changed", () => {
      const place = dropoffAutocomplete.getPlace();

      if (!place?.formatted_address) return;

      const isAirport =
        place.types?.includes("airport") ||
        place.name?.toLowerCase().includes("airport") ||
        place.formatted_address?.toLowerCase().includes("airport");

      setTripDataState((s) => ({
        ...s,

        dropoffLocation: place.name
          ? `${place.name}, ${place.formatted_address}`
          : place.formatted_address,

        dropoffIsAirport: isAirport,
        flightNumber:
          (s.pickupIsAirport || isAirport)
            ? s.flightNumber
            : "",
      }));
    });


    return () => {
      pickupListener.remove();
      dropoffListener.remove();

      window.google.maps.event.clearInstanceListeners(pickupAutocomplete);
      window.google.maps.event.clearInstanceListeners(dropoffAutocomplete);
    };
  }, [isLoaded]);

  const handleInputChange = (e) =>
    setTripDataState((s) => ({
      ...s,
      [e.target.name]: e.target.value,

      ...(e.target.name === "tripType" &&
        e.target.value === "oneWay"
        ? {
          returnDate: null,
          returnFlightNumber: "",
          returnDistance: null,
          returnDurationMinutes: null,
          returnDurationText: "",
        }
        : {})
    }));

  const validateOneHourRule = () => {
    if (!tripData.pickupDate) return false;
    const pickup = dayjs(tripData.pickupDate);
    return pickup.diff(dayjs(), "minute") >= 60;
  };

  const totalDistance =
    tripData.tripType === "roundTrip"
      ? (tripData.distance || 0) + (tripData.returnDistance || 0)
      : tripData.distance || 0;

  useEffect(() => {
    const requestId = ++routeRequestId.current;
    setRouteError("");
    setOutboundDirections(null);
    setReturnDirections(null);
    setTripDataState((prev) => ({
      ...prev,
      distance: null,
      durationMinutes: null,
      durationText: "",
      trafficMinutes: null,
      trafficDurationText: "",
      returnDistance: null,
      returnDurationMinutes: null,
      returnDurationText: "",
    }));

    if (!tripData.pickupLocation || !tripData.dropoffLocation) {
      setLoadingRoute(false);
      setError("");
      return;
    }
    if (loadError) {
      setLoadingRoute(false);
      const message = "Maps could not load. Retry to calculate and verify your route.";
      setError(message);
      setRouteError(message);
      return;
    }
    if (!isLoaded) {
      setLoadingRoute(false);
      return;
    }

    setLoadingRoute(true);
    setError("");
    try {
      const directionsService = new window.google.maps.DirectionsService();
      directionsService.route(
        {
          origin: tripData.pickupLocation,
          destination: tripData.dropoffLocation,
          travelMode: window.google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (requestId !== routeRequestId.current) return;
          const leg = result?.routes?.[0]?.legs?.[0];
          if (status === "OK" && leg?.distance?.value && leg?.duration?.value) {
            const distanceMiles = leg.distance.value / 1609.344;
            const durationMinutes = Math.round(leg.duration.value / 60);
            setOutboundDirections(result);
            setTripDataState((prev) => ({
              ...prev,
              distance: distanceMiles,
              durationMinutes,
              durationText: leg.duration.text,
              trafficMinutes: durationMinutes,
              trafficDurationText: leg.duration.text,
              trafficDelayPercent: 0,
            }));
          } else {
            const message = "Could not verify this route. Check the locations and retry.";
            setError(message);
            setRouteError(message);
          }
          setLoadingRoute(false);
        },
      );
    } catch (routeError) {
      if (requestId === routeRequestId.current) {
        console.error("Route drawing failed:", routeError);
        const message = "Could not verify this route. Check the locations and retry.";
        setError(message);
        setRouteError(message);
        setLoadingRoute(false);
      }
    }
  }, [
    isLoaded,
    loadError,
    routeAttempt,
    tripData.pickupLocation,
    tripData.dropoffLocation,
  ]);

  useEffect(() => {
    if (!mapRef.current || !outboundDirections) return;

    // Wait for the return route if it's a round trip
    if (tripData.tripType === "roundTrip" && !returnDirections) return;

    const bounds = new window.google.maps.LatLngBounds();

    outboundDirections.routes[0].overview_path.forEach((point) => {
      bounds.extend(point);
    });

    if (returnDirections) {
      returnDirections.routes[0].overview_path.forEach((point) => {
        bounds.extend(point);
      });
    }

    mapRef.current.fitBounds(bounds);
  }, [
    outboundDirections,
    returnDirections,
    tripData.tripType,
  ]);

  useEffect(() => {
    const requestId = ++returnRequestId.current;
    if (
      !isLoaded ||
      loadError ||
      tripData.tripType !== "roundTrip" ||
      !tripData.pickupLocation ||
      !tripData.dropoffLocation
    ) {
      setReturnDirections(null);

      setTripDataState(prev => ({
        ...prev,
        returnDistance: null,
        returnDurationMinutes: null,
        returnDurationText: "",
      }));
      if (tripData.tripType === "roundTrip" && loadError) {
        const message = "Maps could not load the return route. Retry Maps before continuing.";
        setError(message);
        setRouteError(message);
      }
      return;
    }

    const directionsService =
      new window.google.maps.DirectionsService();

    try {
      directionsService.route(
        {
          origin: tripData.dropoffLocation,
          destination: tripData.pickupLocation,
          travelMode: window.google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (requestId !== returnRequestId.current) return;

          if (status === "OK" && result.routes?.length) {
            const leg = result.routes[0].legs[0];
            const returnDistance = leg.distance.value / 1609.344;
            const returnDurationMinutes = Math.round(leg.duration.value / 60);
            setReturnDirections(result);
            setTripDataState((prev) => ({
              ...prev,
              returnDistance,
              returnDurationMinutes,
              returnDurationText: leg.duration.text,
            }));
            setRouteError("");
          } else {
            setReturnDirections(null);
            setTripDataState((prev) => ({
              ...prev,
              returnDistance: null,
              returnDurationMinutes: null,
              returnDurationText: "",
            }));
            const message = "Could not verify the return route. Check the locations and retry.";
            setError(message);
            setRouteError(message);
          }
        },
      );
    } catch (routeError) {
      if (requestId === returnRequestId.current) {
        console.error("Return route calculation failed:", routeError);
        const message = "Could not verify the return route. Check the locations and retry.";
        setError(message);
        setRouteError(message);
      }
    }

  }, [
    isLoaded,
    loadError,
    tripData.tripType,
    tripData.pickupLocation,
    tripData.dropoffLocation,
  ]);


  const selectedService =
    getBookingService(tripData.serviceType) || getBookingService("general");
  const isQuoteOnlyService = Boolean(selectedService?.quoteOnly);

  const handlePreviewAndProceed = (e) => {
    e.preventDefault();
    setError("");

    if (isQuoteOnlyService) {
      setError("Hourly chauffeur service is quoted by our team. Request a quote to continue.");
      return;
    }

    if (
      !tripData.pickupLocation ||
      !tripData.dropoffLocation ||
      !tripData.pickupDate ||
      (tripData.tripType === "roundTrip" && !tripData.returnDate)
    ) {
      setError("Please fill pickup, drop-off, and pickup date/time.");
      return;
    }

    if (!validateOneHourRule()) {
      setError("Reservations are disallowed less than 1 hour(s) before trip time.");
      return;
    }

    if (
      tripData.tripType === "roundTrip" &&
      isReturnBeforePickup(tripData.pickupDate, tripData.returnDate)
    ) {
      setError("Return date cannot be before pickup date.");
      return;
    }

    if (getMapsLoadState(isLoaded, loadError) !== "ready") {
      setError("Route calculation is unavailable. Retry Maps before continuing.");
      return;
    }

    if (!tripData.distance || error) {
      setError("Please verify the route before continuing.");
      return;
    }

    if (
      tripData.tripType === "roundTrip" &&
      !tripData.returnDistance
    ) {
      setError("Please wait for the return route to load before continuing.");
      return;
    }

    const payload = {
      ...tripData,
      serviceType: selectedService?.key || "general",

      ...(tripData.tripType === "roundTrip" && {
        returnPickupLocation: tripData.dropoffLocation,
        returnDropoffLocation: tripData.pickupLocation,

        returnPickupIsAirport: tripData.dropoffIsAirport,
        returnDropoffIsAirport: tripData.pickupIsAirport,
      }),

      pickupDate: tripData.pickupDate
        ? tripData.pickupDate.toISOString()
        : null,

      returnDate: tripData.returnDate
        ? tripData.returnDate.toISOString()
        : null,

      dropoffDate: computedDropoff
        ? computedDropoff.toISOString()
        : null,

      distance: Number(tripData.distance.toFixed(2)),

      totalDistance: Number(totalDistance.toFixed(2)),

      returnDistance:
        tripData.returnDistance
          ? Number(tripData.returnDistance.toFixed(2))
          : null,

      returnDurationMinutes:
        tripData.returnDurationMinutes || null,

      returnDurationText:
        tripData.returnDurationText || "",
    };

    try {
      clearGuestBookingAccess();
      clearPendingGuestBookingToken();
      saveBookingDraft({ tripData: payload, step: "select-car" });
    } catch (draftError) {
      setError(draftError.message);
      return;
    }
    dispatch(setTripData(payload));
    navigate("/select-car");
  };

  const preserveDraftAndNavigate = (path) => {
    try {
      saveBookingDraft({ tripData, step: "reserve" });
      navigate(path);
    } catch (draftError) {
      setError(draftError.message || "Booking details could not be saved.");
    }
  };

  const retryMaps = () => {
    try {
      saveBookingDraft({ tripData, step: "reserve" });
      window.location.reload();
    } catch (draftError) {
      setError(draftError.message || "Booking details could not be saved.");
    }
  };


  return (
    <main className="lc-booking-page min-h-screen flex flex-col items-center font-[Poppins]">
      <header className="lc-booking-intro">
        <p className="lc-kicker">Private car service · Atlanta</p>
        <h1>Plan your journey.</h1>
        <p>Share your trip details to see available vehicles and a route-based quote.</p>
      </header>
      <ol className="lc-booking-steps" aria-label="Reservation steps">
        <li aria-current="step"><span>01</span> Trip details</li>
        <li><span>02</span> Choose a vehicle</li>
        <li><span>03</span> Confirm &amp; pay</li>
      </ol>
      <Motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="lc-booking-card grid items-stretch gap-8 md:grid-cols-2"
      >
        {/* Left: Form */}
        {/* form */}
        <ThemeProvider theme={luxuryTheme}>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <form onSubmit={handlePreviewAndProceed} className="space-y-6 text-[#EDEDED]">
              <h2 className="text-3xl  font-[Playfair_Display] font-semibold text-[#D4AF37] tracking-wide mb-4">
                Step 1 — Booking Information
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                {/* One Way */}
                <label
                  className={`
      relative cursor-pointer rounded-xl border p-5 transition-all duration-300 focus-within:ring-2 focus-within:ring-[#F5E7B8]
      ${tripData.tripType === "oneWay"
                      ? "border-[#D4AF37] bg-[#D4AF37]/10 shadow-[0_0_20px_rgba(212,175,55,0.25)]"
                      : "border-[#2D2D2D] bg-[#181818] hover:border-[#D4AF37]/50"
                    }
    `}
                >
                  <input
                    type="radio"
                    name="tripType"
                    value="oneWay"
                    checked={tripData.tripType === "oneWay"}
                    onChange={handleInputChange}
                    className="sr-only peer"
                  />

                  <div className="flex items-center gap-4">

                    <div
                      className={`
          w-6 h-6 rounded-full border-2 flex items-center justify-center
          ${tripData.tripType === "oneWay"
                          ? "border-[#D4AF37]"
                          : "border-gray-500"
                        }
        `}
                    >
                      {tripData.tripType === "oneWay" && (
                        <div className="w-3 h-3 rounded-full bg-[#D4AF37]" />
                      )}
                    </div>

                    <div>
                      <h3 className="text-white font-semibold text-lg">
                        One Way
                      </h3>
                      <p className="text-sm text-gray-400">
                        Single destination transfer
                      </p>
                    </div>

                  </div>
                </label>


                {/* Round Trip */}
                <label
                  className={`
      relative cursor-pointer rounded-xl border p-5 transition-all duration-300 focus-within:ring-2 focus-within:ring-[#F5E7B8]
      ${tripData.tripType === "roundTrip"
                      ? "border-[#D4AF37] bg-[#D4AF37]/10 shadow-[0_0_20px_rgba(212,175,55,0.25)]"
                      : "border-[#2D2D2D] bg-[#181818] hover:border-[#D4AF37]/50"
                    }
    `}
                >
                  <input
                    type="radio"
                    name="tripType"
                    value="roundTrip"
                    checked={tripData.tripType === "roundTrip"}
                    onChange={handleInputChange}
                    className="sr-only peer"
                  />

                  <div className="flex items-center gap-4">

                    <div
                      className={`
          w-6 h-6 rounded-full border-2 flex items-center justify-center
          ${tripData.tripType === "roundTrip"
                          ? "border-[#D4AF37]"
                          : "border-gray-500"
                        }
        `}
                    >
                      {tripData.tripType === "roundTrip" && (
                        <div className="w-3 h-3 rounded-full bg-[#D4AF37]" />
                      )}
                    </div>

                    <div>
                      <h3 className="text-white font-semibold text-lg">
                        Round Trip
                      </h3>
                      <p className="text-sm text-gray-400">
                        Return journey included
                      </p>
                    </div>

                  </div>
                </label>

              </div>

              {/* Service selection */}
              <div>
                <label
                  htmlFor="reservation-serviceType"
                  className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider"
                >
                  Service
                </label>
                <select
                  id="reservation-serviceType"
                  name="serviceType"
                  value={selectedService?.key || "general"}
                  onChange={handleInputChange}
                  className="w-full mt-2 bg-[#121212] border border-[#2D2D2D] text-[#F5F5F5] p-3 rounded-lg focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] transition"
                >
                  {BOOKING_SERVICE_OPTIONS.map((service) => (
                    <option key={service.key} value={service.key}>
                      {service.label}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-gray-400">
                  {selectedService?.description}
                </p>
              </div>

              {isQuoteOnlyService && (
                <div
                  role="status"
                  className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/5 p-4 text-sm text-gray-300"
                >
                  <p className="font-semibold text-white">
                    Hourly chauffeur service is quoted by our team.
                  </p>
                  <p className="mt-1 text-gray-400">
                    Hourly rates are not configured for online checkout, so this service
                    cannot be reserved at a distance-based price. Send a quote request with
                    your date and estimated duration and we will follow up with pricing.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                    <Link
                      to={`/quote?service=${encodeURIComponent(selectedService?.key || "hourly-chauffeur")}`}
                      className="font-semibold text-[#D4AF37] hover:underline"
                    >
                      Request an hourly quote
                    </Link>
                    <a
                      href="tel:+14044053738"
                      className="font-semibold text-[#D4AF37] hover:underline"
                    >
                      Call (404) 405-3738
                    </a>
                  </div>
                </div>
              )}

              {/* Hourly Booking Notice */}
              <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/5 p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-1 text-[#D4AF37]">
                    <Clock3 size={20} />
                  </div>

                  <div>
                    <h3 className="text-white font-semibold">
                      Need an hourly booking?
                    </h3>

                    <p className="text-sm text-gray-400 mt-1">
                      Hourly chauffeur service is quoted by our team. Send a quote request or call us with your date and estimated duration.
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <Link
                        to="/quote?service=hourly-chauffeur"
                        className="inline-flex items-center text-[#D4AF37] font-semibold hover:underline"
                      >
                        Request an hourly quote
                      </Link>
                      <a
                        href="tel:+14044053738"
                        className="inline-flex items-center text-[#D4AF37] font-semibold hover:underline"
                      >
                        Call (404) 405-3738
                      </a>
                    </div>
                  </div>
                </div>
              </div>


              {[{ label: "Pickup Location", name: "pickupLocation", ref: pickupRef, placeholder: "Enter an Atlanta-area pickup location" },
              { label: "Drop-off Location", name: "dropoffLocation", ref: dropoffRef, placeholder: "Enter an Atlanta-area destination" }].map((f) => (
                <div key={f.name}>
                  <label htmlFor={`reservation-${f.name}`} className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider">{f.label}</label>
                  <input
                    ref={f.ref}
                    id={`reservation-${f.name}`}
                    name={f.name}
                    value={tripData[f.name]}
                    onChange={(e) => setTripDataState((s) => ({ ...s, [f.name]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="w-full mt-2 bg-transparent border border-[#2D2D2D] text-[#F5F5F5] p-3 rounded-lg focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] transition"
                    required
                  />
                </div>
              ))}
              {tripData.pickupIsAirport && (
                <div>
                  <label className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider">
                    Arrival Flight Number (Optional)
                  </label>

                  <p className="text-xs text-gray-400 mt-1">
                    Helps our driver monitor your arriving flight.
                  </p>

                  <input
                    name="flightNumber"
                    value={tripData.flightNumber || ""}
                    onChange={handleInputChange}
                    placeholder="e.g. BA215"
                    className="w-full mt-2 bg-transparent border border-[#2D2D2D] text-[#F5F5F5] p-3 rounded-lg focus:border-[#D4AF37]"
                  />
                </div>

              )}
              {tripData.dropoffIsAirport && (
                <div>
                  <label className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider">
                    Departure Flight Number (Optional)
                  </label>
                  <p className="text-xs text-gray-400 mt-1">
                    Helps our driver track your departing flight time.
                  </p>

                  <input
                    name="flightNumber"
                    value={tripData.flightNumber || ""}
                    onChange={handleInputChange}
                    placeholder="e.g. AA432"
                    className="w-full mt-2 bg-transparent border border-[#2D2D2D] p-3 rounded-lg"
                  />
                </div>
              )}

              {/* 
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <DateTimePicker
                    label="Pickup Date & Time"
                    value={tripData.pickupDate ? dayjs(tripData.pickupDate) : null}
                    minDateTime={dayjs().add(1, "hour")}
                    onChange={(newValue) => {
                      setTripDataState((s) => ({
                        ...s,
                        pickupDate: newValue ? newValue.toDate() : null,
                      }));
                    }}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        sx: {
                          "& .MuiOutlinedInput-root": {
                            color: "#fff",
                            backgroundColor: "rgba(0,0,0,0.4)",
                            borderRadius: "12px",
                          },
                          "& .MuiInputLabel-root": {
                            color: "#C0C0C0",
                          },
                        },
                      },
                    }}
                  />

                  {tripData.tripType === "roundTrip" && (
                    <DateTimePicker
                      label="Return Date & Time"
                      value={
                        tripData.returnDate
                          ? dayjs(tripData.returnDate)
                          : null
                      }
                      minDateTime={
                        tripData.pickupDate
                          ? dayjs(tripData.pickupDate)
                          : dayjs().add(1, "hour")
                      }
                      onChange={(newValue) => {
                        setTripDataState((s) => ({
                          ...s,
                          returnDate: newValue ? newValue.toDate() : null,
                        }));
                      }}
                    />
                  )}
                </div>

              </div> */}
              {/* PICKUP DATE */}
              <div>
                <DateTimePicker
                  label="Pickup Date & Time"
                  value={
                    tripData.pickupDate
                      ? dayjs(tripData.pickupDate)
                      : null
                  }
                  minDateTime={dayjs().add(1, "hour")}
                  onChange={(newValue) => {
                    setTripDataState((s) => ({
                      ...s,
                      pickupDate: newValue
                        ? newValue.toDate()
                        : null,
                    }));
                  }}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      sx: {
                        "& .MuiOutlinedInput-root": {
                          color: "#fff",
                          backgroundColor: "rgba(0,0,0,0.4)",
                          borderRadius: "12px",
                        },
                        "& .MuiInputLabel-root": {
                          color: "#C0C0C0",
                        },
                      },
                    },
                  }}
                />
              </div>


              {/* ESTIMATED ARRIVAL */}
              {computedDropoff && (
                <div className="mt-4 p-3 rounded-lg border border-[#D4AF37] bg-black/20">
                  <p className="text-[#D4AF37] text-sm font-semibold">
                    Estimated Arrival Time
                  </p>

                  <p className="text-white">
                    {dayjs(computedDropoff).format(
                      "MMMM D, YYYY h:mm A"
                    )}
                  </p>

                  <p className="text-gray-400 text-sm mt-1">
                    Duration: {tripData.durationText}
                  </p>
                </div>
              )}


              {/* RETURN DATE ONLY FOR ROUND TRIP */}
              {tripData.tripType === "roundTrip" && (
                <div className="mt-6">

                  <DateTimePicker
                    label="Return Date & Time"
                    value={
                      tripData.returnDate
                        ? dayjs(tripData.returnDate)
                        : null
                    }
                    minDateTime={
                      tripData.pickupDate
                        ? dayjs(tripData.pickupDate)
                        : dayjs().add(1, "hour")
                    }
                    onChange={(newValue) => {
                      setTripDataState((s) => ({
                        ...s,
                        returnDate: newValue
                          ? newValue.toDate()
                          : null,
                      }));
                    }}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        sx: {
                          "& .MuiOutlinedInput-root": {
                            color: "#fff",
                            backgroundColor: "rgba(0,0,0,0.4)",
                            borderRadius: "12px",
                          },
                          "& .MuiInputLabel-root": {
                            color: "#C0C0C0",
                          },
                        },
                      },
                    }}
                  />

                </div>
              )}


              {/* RETURN JOURNEY */}
              {tripData.tripType === "roundTrip" && (
                <div className="mt-8 border-t border-[#2D2D2D] pt-6">

                  <h3 className="text-xl text-[#D4AF37] font-semibold mb-5">
                    Return Journey
                  </h3>

                  <div className="space-y-4">

                    <div>
                      <label>Pickup</label>
                      <div className="mt-1 p-3 rounded-lg border border-[#2D2D2D] bg-[#181818]">
                        {returnPickupLocation}
                      </div>
                    </div>


                    <div>
                      <label>Drop-off</label>
                      <div className="mt-1 p-3 rounded-lg border border-[#2D2D2D] bg-[#181818]">
                        {returnDropoffLocation}
                      </div>
                    </div>


                    {returnPickupIsAirport && (
                      <div>
                        <label>
                          Arrival Flight Number (Optional)
                        </label>

                        <p className="text-xs text-gray-400 mt-1">
                          Helps our driver track your arriving flight time.
                        </p >

                        <input
                          name="returnFlightNumber"
                          value={tripData.returnFlightNumber}
                          onChange={handleInputChange}
                          placeholder="e.g. AA432"
                          className="w-full mt-2 bg-transparent border border-[#2D2D2D] p-3 rounded-lg"
                        />
                      </div>
                    )}
                    {returnDropoffIsAirport && (
                      <div>
                        <label>
                          Departure Flight Number (Optional)
                        </label>

                        <p className="text-xs text-gray-400 mt-1">
                          Helps our driver track your departing flight time.
                        </p>

                        <input
                          name="returnFlightNumber"
                          value={tripData.returnFlightNumber}
                          onChange={handleInputChange}
                          placeholder="e.g. AA432"
                          className="w-full mt-2 bg-transparent border border-[#2D2D2D] p-3 rounded-lg"
                        />
                      </div>
                    )}

                  </div>
                </div>
              )}

              {/* Passengers / Luggage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[{ label: "Passengers", name: "passengers", placeholder: "3" },
                { label: "Luggage", name: "luggage", placeholder: "2" }].map((f) => (
                  <div key={f.name}>
                    <label className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider">{f.label}</label>
                    <input
                      type="number"
                      name={f.name}
                      min={f.name === "passengers" ? 1 : 0}
                      value={tripData[f.name]}
                      onChange={handleInputChange}
                      placeholder={f.placeholder}
                      className="w-full mt-2 bg-transparent border border-[#2D2D2D] text-[#F5F5F5] p-3 rounded-lg focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label
                  htmlFor="reservation-specialRequests"
                  className="text-sm uppercase text-[#C0C0C0] font-semibold tracking-wider"
                >
                  Additional Requirements (Optional)
                </label>
                <textarea
                  id="reservation-specialRequests"
                  name="specialRequests"
                  rows={3}
                  maxLength={500}
                  value={tripData.specialRequests || ""}
                  onChange={handleInputChange}
                  placeholder="Meet & greet sign, child seat, extra stops, accessibility needs…"
                  className="w-full mt-2 bg-transparent border border-[#2D2D2D] text-[#F5F5F5] p-3 rounded-lg focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                />
                <p className="mt-1 text-xs text-gray-500">
                  We’ll confirm special requests with you; they are not added to the fare automatically.
                </p>
              </div>

              {error && <p role="alert" className="rounded border border-red-400/30 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}

              <button
                type="submit"
                disabled={loadingRoute || isQuoteOnlyService}
                className="lc-button w-full disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isQuoteOnlyService
                  ? "Request a Quote for Hourly Service"
                  : loadingRoute
                    ? "Verifying route..."
                    : "Continue to Vehicle Selection"}
              </button>
              <p className="text-center text-sm text-gray-300">
                Already have an account?{" "}
                <Link
                  to="/signup"
                  className="text-[#D4AF37] underline"
                  onClick={(event) => {
                    event.preventDefault();
                    preserveDraftAndNavigate("/signup");
                  }}
                >
                  Create an account
                </Link>
                {" · "}
                <Link
                  to="/login"
                  className="text-[#D4AF37] underline"
                  onClick={(event) => {
                    event.preventDefault();
                    preserveDraftAndNavigate("/login");
                  }}
                >
                  Existing customer login
                </Link>
              </p>
            </form>
          </LocalizationProvider>
        </ThemeProvider>

        {/* Google Map */}
        <div className="overflow-hidden border border-white/10 h-full min-h-[400px] bg-[#0d0d0c]">
          {getMapsLoadState(isLoaded, loadError) === "error" ? (
            <div className="flex h-full min-h-[400px] flex-col items-center justify-center gap-4 bg-[#101010] p-6 text-center">
              <p role="alert" className="text-[#EDEDED]">
                Maps are unavailable. Your reservation form is still available,
                but a verified route is required before vehicle selection.
              </p>
              <button
                type="button"
                onClick={retryMaps}
                className="rounded-lg border border-[#D4AF37] px-5 py-2 text-[#D4AF37]"
              >
                Retry Maps
              </button>
            </div>
          ) : !isLoaded ? (
            <div
              role="status"
              className="flex h-full min-h-[400px] items-center justify-center bg-[#101010] p-6 text-center text-gray-300"
            >
              Loading Maps. You can complete the trip details while it loads.
            </div>
          ) : (
            <GoogleMap
              mapContainerStyle={MAP_CONTAINER_STYLE}
              center={outboundDirections ? undefined : DEFAULT_CENTER}
              zoom={outboundDirections ? undefined : 4}
              onLoad={(map) => {
                mapRef.current = map;
              }}
            >
              {outboundDirections && (
                <DirectionsRenderer
                  directions={outboundDirections}
                  options={{
                    suppressMarkers: false,
                    polylineOptions: {
                      strokeColor: "#D4AF37",
                      strokeWeight: 5,
                    },
                  }}
                />
              )}

              {returnDirections && (
                <DirectionsRenderer
                  directions={returnDirections}
                  options={{
                    suppressMarkers: true,
                    polylineOptions: {
                      strokeColor: "#4DA3FF",
                      strokeWeight: 5,
                      strokeOpacity: 0.8,
                    },
                  }}
                />
              )}
            </GoogleMap>
          )}
          {isLoaded && routeError && tripData.pickupLocation && tripData.dropoffLocation && (
            <div className="flex items-center justify-between gap-3 bg-[#101010] p-3 text-sm text-[#FFB4A9]">
              <span>{routeError}</span>
              <button
                type="button"
                onClick={() => setRouteAttempt((attempt) => attempt + 1)}
                className="shrink-0 underline"
              >
                Retry route
              </button>
            </div>
          )}
        </div>
      </Motion.div>
    </main>
  );
}

// Helper: check if dropoff is earlier than pickup
function isReturnBeforePickup(pickupDate, dropoffDate) {
  if (!pickupDate || !dropoffDate) return false;
  try {
    return dayjs(dropoffDate).isBefore(dayjs(pickupDate));
  } catch {
    return false;
  }
}
