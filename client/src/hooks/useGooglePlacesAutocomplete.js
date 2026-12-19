import { useEffect, useRef, useState } from "react";
import { useJsApiLoader } from "@react-google-maps/api";
import {
  getPlacesAutocompleteOptions,
  normalizeSelectedPlace,
  PLACES_AUTOCOMPLETE_FIELDS,
} from "../utils/googlePlaces";

const MAP_LIBRARIES = ["places"];

// Reuses the same Google Maps loader options and native Places Autocomplete
// widget as the main reservation page. Callers mount this only when the
// homepage location fields are used so the Maps script is not loaded upfront.
export default function useGooglePlacesAutocomplete({
  pickupRef,
  dropoffRef,
  onPickupPlace,
  onDropoffPlace,
}) {
  const { isLoaded, loadError } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: MAP_LIBRARIES,
  });
  const [initError, setInitError] = useState(null);
  const callbacksRef = useRef({ onPickupPlace, onDropoffPlace });
  callbacksRef.current = { onPickupPlace, onDropoffPlace };

  useEffect(() => {
    if (!isLoaded) return undefined;

    const places = window.google?.maps?.places;
    if (!places?.Autocomplete) {
      setInitError(
        new Error("Google Places Autocomplete is unavailable."),
      );
      return undefined;
    }

    setInitError(null);
    const instances = [];
    const listeners = [];

    const attachAutocomplete = (input, callbackKey) => {
      if (!input) return;
      const autocomplete = new places.Autocomplete(
        input,
        getPlacesAutocompleteOptions(),
      );
      autocomplete.setFields([...PLACES_AUTOCOMPLETE_FIELDS]);

      const listener = autocomplete.addListener("place_changed", () => {
        const place = normalizeSelectedPlace(autocomplete.getPlace());
        if (!place) return;
        callbacksRef.current[callbackKey]?.(place);
      });

      instances.push(autocomplete);
      listeners.push(listener);
    };

    try {
      attachAutocomplete(pickupRef?.current, "onPickupPlace");
      attachAutocomplete(dropoffRef?.current, "onDropoffPlace");
    } catch (error) {
      listeners.forEach((listener) => listener.remove?.());
      instances.forEach((instance) =>
        window.google?.maps?.event?.clearInstanceListeners?.(instance),
      );
      setInitError(
        error instanceof Error
          ? error
          : new Error("Location suggestions could not be started."),
      );
    }

    return () => {
      listeners.forEach((listener) => listener.remove?.());
      instances.forEach((instance) =>
        window.google?.maps?.event?.clearInstanceListeners?.(instance),
      );
    };
  }, [isLoaded, pickupRef, dropoffRef]);

  const error = loadError || initError;
  return {
    isLoaded,
    error: error || null,
    status: error ? "error" : isLoaded ? "ready" : "loading",
  };
}
