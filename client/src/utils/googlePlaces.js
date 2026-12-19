// Shared Google Places helpers used by the homepage Instant Booking form.
// The option shape, requested fields, address formatting and airport detection
// mirror the main reservation page implementation so both flows stay consistent.

export const PLACES_AUTOCOMPLETE_FIELDS = Object.freeze([
  "name",
  "formatted_address",
  "geometry",
  "place_id",
  "types",
]);

export function getPlacesAutocompleteOptions() {
  return {
    componentRestrictions: {
      country: "us",
    },
  };
}

export function formatPlaceLocation(place) {
  if (
    !place ||
    typeof place.formatted_address !== "string" ||
    !place.formatted_address.trim()
  ) {
    return "";
  }

  const formattedAddress = place.formatted_address.trim();
  const name = typeof place.name === "string" ? place.name.trim() : "";
  const label = name ? `${name}, ${formattedAddress}` : formattedAddress;

  return label.slice(0, 500);
}

export function isAirportPlace(place) {
  if (!place || typeof place !== "object") return false;

  const types = Array.isArray(place.types) ? place.types : [];
  const name = typeof place.name === "string" ? place.name.toLowerCase() : "";
  const formattedAddress =
    typeof place.formatted_address === "string"
      ? place.formatted_address.toLowerCase()
      : "";

  return (
    types.includes("airport") ||
    name.includes("airport") ||
    formattedAddress.includes("airport")
  );
}

function readCoordinate(location, key) {
  if (!location) return null;
  const value = location[key];
  if (typeof value === "function") {
    try {
      const coordinate = Number(value.call(location));
      return Number.isFinite(coordinate) ? coordinate : null;
    } catch {
      return null;
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

export function normalizeSelectedPlace(place) {
  const label = formatPlaceLocation(place);
  if (!label) return null;

  const types = Array.isArray(place.types)
    ? place.types.filter((type) => typeof type === "string")
    : [];
  const lat = readCoordinate(place.geometry?.location, "lat");
  const lng = readCoordinate(place.geometry?.location, "lng");

  return {
    placeId: typeof place.place_id === "string" ? place.place_id : "",
    name: typeof place.name === "string" ? place.name.trim() : "",
    formattedAddress: place.formatted_address.trim(),
    label,
    isAirport: isAirportPlace(place),
    types,
    coordinates: lat !== null && lng !== null ? { lat, lng } : null,
  };
}
