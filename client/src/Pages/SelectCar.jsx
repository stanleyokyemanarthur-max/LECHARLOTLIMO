import React, { useEffect, useMemo, useRef, useState } from "react";
import { API_ORIGIN } from "../config/api";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { useSelector, useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { setEstimate, setSelectedCar, setTripData } from "../slices/bookingSlice";
import axios from "axios";
import dayjs from "dayjs";
import { getBookingServiceLabel } from "../data/bookingServices";
import {
  findAvailableDraftVehicle,
  isBookingTripComplete,
  loadBookingDraft,
  saveBookingDraft,
} from "../utils/bookingDraft";
import {
  Car,
  MapPin,
  Clock,
  Route,
  TrendingDown,
  Banknote
} from "lucide-react";

const normalizeVehicleToken = (value) =>
  typeof value === "string"
    ? value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    : "";

const vehicleMatchesPreference = (car, preferredToken) => {
  if (!preferredToken) return false;
  const candidates = [
    normalizeVehicleToken(car?.name),
    normalizeVehicleToken(car?.fleetKey),
  ].filter(Boolean);
  return candidates.some(
    (token) =>
      token === preferredToken ||
      token.includes(preferredToken) ||
      (token.length >= 4 && preferredToken.includes(token)),
  );
};

export default function SelectCar() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { tripData } = useSelector((state) => state.bookings);

  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // per-car state system (clean + scalable)
  const [activeCarId, setActiveCarId] = useState(null);
  const [loadingCarId, setLoadingCarId] = useState(null);
  const [estimates, setEstimates] = useState({});
  const [readyCarId, setReadyCarId] = useState(null);
  const restoreAttempted = useRef(false);

  const serviceLabel = getBookingServiceLabel(tripData?.serviceType);
  const preferredToken = normalizeVehicleToken(tripData?.preferredVehicle);
  const passengersNeeded = Number(tripData?.passengers) || 0;

  const eligibleCars = useMemo(
    () =>
      cars.filter((car) => {
        const available = Number(car?.availableUnits) > 0 && !car?.isSoldOut;
        const seats = Number(car?.seats);
        const seatsOk =
          !passengersNeeded ||
          !Number.isFinite(seats) ||
          seats <= 0 ||
          seats >= passengersNeeded;
        return available && seatsOk;
      }),
    [cars, passengersNeeded],
  );

  const visibleCars = useMemo(() => {
    if (!preferredToken) return eligibleCars;
    return [...eligibleCars].sort(
      (a, b) =>
        Number(vehicleMatchesPreference(b, preferredToken)) -
        Number(vehicleMatchesPreference(a, preferredToken)),
    );
  }, [eligibleCars, preferredToken]);

  useEffect(() => {
    if (tripData) return;
    const draft = loadBookingDraft();
    if (!draft || !isBookingTripComplete(draft.tripData)) {
      navigate("/reserve", { replace: true });
      return;
    }
    dispatch(setTripData(draft.tripData));
  }, [dispatch, tripData, navigate]);

  // reset UI on trip change
  useEffect(() => {
    setActiveCarId(null);
    setLoadingCarId(null);
    setEstimates({});
  }, [tripData?.pickupDate, tripData?.dropoffDate]);

  // fetch cars
  useEffect(() => {
    if (!tripData?.pickupDate || !tripData?.dropoffDate) return;

    const fetchCars = async () => {
      try {
        setLoading(true);
        const res = await axios.get(
          `${API_ORIGIN}/api/fleet/availability`,
          {
            params: {
              from: new Date(tripData.pickupDate).toISOString(),
              to: new Date(tripData.dropoffDate).toISOString(),
            },
          }
        );
        setCars(res.data);
      } catch (err) {
        console.error("Vehicle availability request failed:", err.message);
        setError("Unable to fetch vehicles.");
      } finally {
        setLoading(false);
      }
    };

    fetchCars();
  }, [tripData]);



  // get estimate per car
  const handleSelect = async (car) => {
    try {
      setActiveCarId(car._id);
      setLoadingCarId(car._id);
      setError("");

      const res = await axios.post(

        `${API_ORIGIN}/api/bookings/estimate`,
        {
          pickup: tripData.pickupLocation,
          dropoff: tripData.dropoffLocation,
          carId: car._id,

          distance: tripData.distance,

          tripType: tripData.tripType,

          returnPickup:
            tripData.tripType === "roundTrip"
              ? tripData.returnPickupLocation
              : null,

          returnDropoff:
            tripData.tripType === "roundTrip"
              ? tripData.returnDropoffLocation
              : null,

          returnDistance:
            tripData.tripType === "roundTrip"
              ? tripData.returnDistance
              : 0,

        }
      );

      const estimate = { ...res.data, car };
      setEstimates((prev) => ({
        ...prev,
        [car._id]: estimate,
      }));

      setReadyCarId(car._id);
      const draft = loadBookingDraft();
      if (draft?.step === "final-details") {
        dispatch(setSelectedCar(car));
        dispatch(setEstimate(estimate));
        saveBookingDraft({
          tripData,
          step: "final-details",
          selectedCarId: car._id,
          bookingId: draft.bookingId,
          estimate,
        });
        navigate("/final-details", {
          state: { rideInfo: tripData, selectedCar: car, estimate },
          replace: true,
        });
      }

    } catch (err) {
      console.error("Vehicle estimate request failed:", err.message);

      setError(
        err?.response?.data?.error ||
        "Unable to generate estimate. Please try again."
      );

    } finally {
      setLoadingCarId(null);
    }
  };


  const proceedToBooking = (car, estimate) => {
    try {
      const draft = loadBookingDraft();
      saveBookingDraft({
        tripData,
        step: "final-details",
        selectedCarId: car._id,
        bookingId:
          draft?.selectedCarId === car._id ? draft.bookingId : null,
        estimate,
      });
    } catch (draftError) {
      setError(draftError.message || "Booking details could not be saved.");
      return;
    }
    dispatch(setSelectedCar(car));
    dispatch(setEstimate(estimate));

    navigate("/final-details", {
      state: {
        rideInfo: tripData,
        selectedCar: car,
        estimate,
      },
    });
  };

  useEffect(() => {
    if (!tripData || loading || error || restoreAttempted.current) return;
    const draft = loadBookingDraft();
    if (draft?.step !== "final-details" || !draft.selectedCarId) return;

    restoreAttempted.current = true;
    const availableCar = findAvailableDraftVehicle(cars, draft.selectedCarId);
    const isEligible = Boolean(
      availableCar && eligibleCars.some((car) => car._id === availableCar._id),
    );
    if (!isEligible) {
      try {
        saveBookingDraft({
          tripData,
          step: "select-car",
        });
      } catch (draftError) {
        setError(draftError.message || "Booking details could not be saved.");
        return;
      }
      setError(
        "Your previous vehicle is no longer available for these trip dates. Select another vehicle.",
      );
      return;
    }
    handleSelect(availableCar);
  }, [cars, eligibleCars, error, loading, tripData]);

  if (!tripData) {
    return (
      <div
        role="status"
        className="min-h-screen bg-[#0B0B0B] px-4 py-10 text-center text-gray-400"
      >
        Restoring your reservation details…
      </div>
    );
  }

  const format = (d) =>
    d ? dayjs(d).format("MM/DD/YYYY hh:mm A") : "";



  return (
    <div className="min-h-screen bg-[#0B0B0B] mt-10 py-10 px-4 flex flex-col items-center">
      <Motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-6xl w-full bg-[#121212] rounded-2xl p-8 shadow-[0_0_25px_rgba(212,175,55,0.2)]"
      >
        {/* HEADER */}
        <h2 className="text-3xl font-bold text-[#D4AF37] mb-2">
          Step 2 — Select Vehicle
        </h2>

        <p className="text-gray-400 text-sm mb-6">
          Sort By: <span className="text-white font-semibold">Price — Low to High</span>
        </p>

        {/* TRIP SUMMARY */}
        <div className="bg-[#1E1E1E] rounded-xl p-4 mb-8 text-sm text-gray-300 grid md:grid-cols-2 gap-3">
          <p><span className="text-[#D4AF37] font-semibold">Service:</span> {serviceLabel}</p>
          <p><span className="text-[#D4AF37] font-semibold">Trip type:</span> {tripData.tripType === "roundTrip" ? "Round Trip" : "One Way"}</p>
          <p><span className="text-[#D4AF37] font-semibold">Pickup:</span> {tripData.pickupLocation}</p>
          <p><span className="text-[#D4AF37] font-semibold">Drop-off:</span> {tripData.dropoffLocation}</p>
          <p><span className="text-[#D4AF37] font-semibold">Pickup time:</span> {format(tripData.pickupDate)}</p>
          <p><span className="text-[#D4AF37] font-semibold">Estimated arrival:</span> {format(tripData.dropoffDate)}</p>
          <p><span className="text-[#D4AF37] font-semibold">Passengers:</span> {tripData.passengers || "—"}</p>
          <p><span className="text-[#D4AF37] font-semibold">Luggage:</span> {tripData.luggage || "—"}</p>
          <p><span className="text-[#D4AF37] font-semibold">Distance:</span> {tripData.distance != null ? `${Number(tripData.distance).toFixed(2)} mi` : "—"}</p>
          {tripData.flightNumber && (
            <p>
              <span className="text-[#D4AF37] font-semibold">Flight:</span> {tripData.flightNumber}
            </p>
          )}
          {tripData.tripType === "roundTrip" && (
            <>
              <p>
                <span className="text-[#D4AF37] font-semibold">
                  Return Pickup:
                </span>{" "}
                {tripData.returnPickupLocation}
              </p>

              <p>
                <span className="text-[#D4AF37] font-semibold">
                  Return Drop-off:
                </span>{" "}
                {tripData.returnDropoffLocation}
              </p>

              <p>
                <span className="text-[#D4AF37] font-semibold">
                  Return Distance:
                </span>{" "}
                {tripData.returnDistance != null ? `${Number(tripData.returnDistance).toFixed(2)} mi` : "—"}
              </p>
              <p>
                <span className="text-[#D4AF37] font-semibold">
                  Return Date:
                </span>{" "}
                {format(tripData.returnDate)}
              </p>

              {tripData.returnFlightNumber && (
                <p>
                  <span className="text-[#D4AF37] font-semibold">
                    Return Flight:
                  </span>{" "}
                  {tripData.returnFlightNumber}
                </p>
              )}
            </>
          )}
          {tripData.specialRequests && (
            <p className="md:col-span-2">
              <span className="text-[#D4AF37] font-semibold">Additional requirements:</span> {tripData.specialRequests}
            </p>
          )}
        </div>

        {/* STATES */}
        {loading ? (
          <p className="text-gray-400">Loading vehicles…</p>
        ) : error ? (
          <p role="alert" className="text-red-400">{error}</p>
        ) : visibleCars.length === 0 ? (
          <div className="rounded-xl border border-[#333] bg-[#1E1E1E] p-6 text-gray-300">
            <p className="font-semibold text-white">
              {cars.length === 0
                ? "No vehicles are currently listed."
                : "No vehicles are available for this trip."}
            </p>
            <p className="mt-2 text-sm text-gray-400">
              {cars.length === 0
                ? "Our fleet could not be loaded right now. Please contact us or request a quote and our team will help."
                : "Every matching vehicle is already reserved for the selected time, or does not seat the number of passengers requested. Try different times or request a quote and our team will follow up."}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                to={`/quote?service=${encodeURIComponent(tripData.serviceType || "general")}`}
                className="rounded-full border border-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#D4AF37] transition hover:bg-[#D4AF37]/10"
              >
                Request a Quote
              </Link>
              <a
                href="tel:+14044053738"
                className="rounded-full border border-[#444] px-5 py-2 text-sm font-semibold text-white transition hover:border-[#D4AF37]"
              >
                Call (404) 405-3738
              </a>
              <Link
                to="/reserve"
                className="rounded-full border border-[#444] px-5 py-2 text-sm font-semibold text-white transition hover:border-[#D4AF37]"
              >
                Change trip details
              </Link>
            </div>
          </div>
        ) : (
          <div>
            <p className="mb-4 text-sm text-gray-400">
              {visibleCars.length} {visibleCars.length === 1 ? "vehicle" : "vehicles"} available for {format(tripData.pickupDate)}
              {passengersNeeded ? ` and ${passengersNeeded} ${passengersNeeded === 1 ? "passenger" : "passengers"}` : ""}.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleCars.map((car) => {
              const estimate = estimates[car._id];
              const isActive = activeCarId === car._id;
              const isLoading = loadingCarId === car._id;
              const isPreferred = vehicleMatchesPreference(car, preferredToken);

              const outbound = estimate?.outbound;
              const returnTrip = estimate?.return;

              const displayDistance =
                tripData.tripType === "roundTrip"
                  ? (outbound?.distanceMiles ?? tripData.distance ?? 0) +
                  (returnTrip?.distanceMiles ?? tripData.returnDistance ?? 0)
                  : (outbound?.distanceMiles ?? tripData.distance ?? 0);

              const totalDuration =
                tripData.tripType === "roundTrip"
                  ? (outbound?.durationMinutes ?? 0) +
                  (returnTrip?.durationMinutes ?? 0)
                  : (outbound?.durationMinutes ?? 0);

              const formatMinutes = (minutes) => {
                const hrs = Math.floor(minutes / 60);
                const mins = Math.round(minutes % 60);

                if (hrs > 0 && mins > 0) {
                  return `${hrs} hr${hrs > 1 ? "s" : ""} ${mins} min`;
                }

                if (hrs > 0) {
                  return `${hrs} hr${hrs > 1 ? "s" : ""}`;
                }

                return `${mins} mins`;
              };

              const totalTrafficDuration =
                tripData.tripType === "roundTrip"
                  ? (outbound?.trafficMinutes || 0) +
                  (returnTrip?.trafficMinutes || 0)
                  : (outbound?.trafficMinutes || 0);


              const delayPercent =
                totalDuration > 0
                  ? Math.round(
                    ((totalTrafficDuration - totalDuration) / totalDuration) * 100
                  )
                  : 0;
              return (
                <Motion.div
                  key={car._id}
                  whileHover={{ scale: 1.03 }}
                  className={`group bg-[#1E1E1E] rounded-xl overflow-hidden border flex flex-col transition ${isActive
                    ? "border-[#D4AF37] shadow-[0_0_25px_rgba(212,175,55,0.25)]"
                    : isPreferred
                      ? "border-[#D4AF37]/60"
                      : "border-[#333]"
                    }`}
                >
                  <div className="relative overflow-hidden">
                    <img
                      src={car.image}
                      className="h-44 w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      alt={car.name}
                    />
                    {isPreferred && (
                      <span className="absolute left-3 top-3 rounded-full bg-black/80 px-3 py-1 text-xs font-semibold text-[#D4AF37] border border-[#D4AF37]/50">
                        Your preferred vehicle
                      </span>
                    )}
                  </div>

                  <div className="p-4 flex flex-col flex-1 justify-between">
                    {/* INFO */}
                    <div>
                      <h3 className="text-white font-semibold text-lg">
                        {car.name}
                      </h3>

                      <p className="text-[#D4AF37] text-sm font-medium">
                        {car.availableUnits} available
                      </p>
                      <p className="text-gray-400 text-xs">
                        {car.availableUnits} of {car.totalUnits} vehicles available
                      </p>
                      <p className="text-gray-400 text-sm">
                        {car.seats} Seats • {car.transmission} • {car.fuel}
                      </p>

                      {car.description && (
                        <p className="text-gray-500 text-sm mt-2">
                          {car.description}
                        </p>
                      )}
                    </div>

                    {/* ACTION */}
                    <div className="mt-5">
                      <p className="text-xs text-[#D4AF37] mb-3 tracking-wide uppercase">
                        Personalized Chauffeur Quote
                      </p>

                      <Motion.button
                        layout
                        onClick={
                          readyCarId === car._id
                            ? () => proceedToBooking(car, estimates[car._id])
                            : () => handleSelect(car)
                        }
                        disabled={isLoading}
                        className="w-full rounded-full text-black font-semibold py-3 bg-[linear-gradient(145deg,_#7a5a12_0%,_#b8891a_30%,_#f2d27a_40%,_#c79b2a_60%,_#8a6316_80%)]
                        border border-[rgba(255,248,221,0.12)] shadow-[inset_0_2px_4px_rgba(255,255,255,0.25),inset_0_-3px_6px_rgba(0,0,0,0.35),0_12px_30px_rgba(0,0,0,0.35)]
                        transition-all duration-300 hover:brightness-110 hover:scale-[1.02] disabled:opacity-70"
                      >
                        <AnimatePresence mode="wait">
                          <Motion.span
                            key={
                              isLoading
                                ? "loading"
                                : readyCarId === car._id
                                  ? "continue"
                                  : "estimate"
                            }
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.15 }}
                            className="flex items-center justify-center "
                          >
                            {isLoading
                              ? "Generating Quote..."
                              : readyCarId === car._id
                                ? "Confirm & Continue →"
                                : "View Personalized Quote"}
                          </Motion.span>
                        </AnimatePresence>
                      </Motion.button>
                    </div>

                    {/* ESTIMATE */}
                    <AnimatePresence>
                      {estimate && isActive && (
                        <Motion.div
                          initial={{ opacity: 0, y: 15 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 10 }}
                          className="mt-4 p-4 rounded-xl bg-[#141414] border border-[#D4AF37]/20"
                        >

                          {/* <div className="flex items-center gap-2 text-white font-semibold mb-3">
                            <Car size={16} className="text-[#D4AF37]" />
                            {estimate.car.name}
                          </div> */}


                          <div className="space-y-2 text-sm text-gray-400">
                            <div className="flex justify-between items-center">
                              <span className="flex items-center gap-2">
                                <MapPin size={14} /> Distance
                              </span>
                              <span className="text-white">
                                {displayDistance.toFixed(2)} mi
                              </span>
                            </div>

                            <div className="flex justify-between items-center">
                              <span className="flex items-center gap-2">
                                <Clock size={14} /> Duration
                              </span>

                              <span className="text-white">
                                {formatMinutes(totalDuration)}
                              </span>
                            </div>

                            <div className="flex justify-between items-center">
                              <span className="flex items-center gap-2">
                                <Route size={14} /> Traffic Impact
                              </span>

                              <span className="text-white">
                                {formatMinutes(totalTrafficDuration)}
                              </span>
                            </div>

                            <div className="flex justify-between items-center">
                              <span className="flex items-center gap-2">
                                <TrendingDown size={14} /> Delay
                              </span>

                              <span className="text-white">
                                {delayPercent}%
                              </span>
                            </div>
                          </div>


                          <div className="mt-4 pt-3 border-t border-[#2A2A2A] flex justify-between items-center">
                            <span className="flex items-center gap-2 text-gray-400">
                              <Banknote size={16} /> Estimated Fare
                            </span>

                            <span className="text-white text-xl font-bold">
                              ${Number(estimate.totalPrice || 0).toFixed(2)}
                            </span>
                          </div>
                        </Motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </Motion.div>
              );
            })}
            </div>
          </div>
        )}
      </Motion.div>
    </div>
  );
}