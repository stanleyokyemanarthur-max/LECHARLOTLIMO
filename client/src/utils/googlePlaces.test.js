import assert from "node:assert/strict";
import test from "node:test";
import {
  formatPlaceLocation,
  getPlacesAutocompleteOptions,
  isAirportPlace,
  normalizeSelectedPlace,
  PLACES_AUTOCOMPLETE_FIELDS,
} from "./googlePlaces.js";

const airportPlace = {
  name: "Hartsfield-Jackson Atlanta International Airport",
  formatted_address:
    "6000 N Terminal Pkwy Suite 4000, Atlanta, GA 30320, USA",
  place_id: "ChIJairportExample",
  types: ["airport", "point_of_interest", "establishment"],
  geometry: {
    location: {
      lat: () => 33.6407,
      lng: () => -84.4277,
    },
  },
};

test("autocomplete options and requested fields match the reservation flow", () => {
  assert.deepEqual(getPlacesAutocompleteOptions(), {
    componentRestrictions: { country: "us" },
  });
  assert.deepEqual([...PLACES_AUTOCOMPLETE_FIELDS], [
    "name",
    "formatted_address",
    "geometry",
    "place_id",
    "types",
  ]);
  assert.notEqual(
    getPlacesAutocompleteOptions(),
    getPlacesAutocompleteOptions(),
  );
});

test("airport suggestions preserve formatted address, place id, types and coordinates", () => {
  const place = normalizeSelectedPlace(airportPlace);

  assert.equal(place.isAirport, true);
  assert.equal(place.placeId, "ChIJairportExample");
  assert.equal(place.name, "Hartsfield-Jackson Atlanta International Airport");
  assert.equal(
    place.label,
    "Hartsfield-Jackson Atlanta International Airport, 6000 N Terminal Pkwy Suite 4000, Atlanta, GA 30320, USA",
  );
  assert.deepEqual(place.coordinates, { lat: 33.6407, lng: -84.4277 });
  assert.deepEqual(place.types, [
    "airport",
    "point_of_interest",
    "establishment",
  ]);
});

test("street addresses format the same way as the main booking page", () => {
  const place = normalizeSelectedPlace({
    name: "Fox Theatre",
    formatted_address: "660 Peachtree St NE, Atlanta, GA 30308, USA",
    place_id: "ChIJfoxExample",
    types: ["establishment", "point_of_interest"],
    geometry: { location: { lat: 33.7725, lng: -84.3854 } },
  });

  assert.equal(place.isAirport, false);
  assert.equal(
    place.label,
    "Fox Theatre, 660 Peachtree St NE, Atlanta, GA 30308, USA",
  );
  assert.deepEqual(place.coordinates, { lat: 33.7725, lng: -84.3854 });
  assert.equal(formatPlaceLocation({ formatted_address: "  Atlanta, GA  " }), "Atlanta, GA");
});

test("airport detection also covers name and address text", () => {
  assert.equal(
    isAirportPlace({
      name: "Some Airport Terminal",
      formatted_address: "1 Terminal Dr, Atlanta, GA",
      types: ["establishment"],
    }),
    true,
  );
  assert.equal(
    isAirportPlace({
      name: "Midtown Hotel",
      formatted_address: "1 Airport Blvd, Atlanta, GA",
      types: ["lodging"],
    }),
    true,
  );
  assert.equal(
    isAirportPlace({
      name: "Midtown Hotel",
      formatted_address: "123 Peachtree St, Atlanta, GA",
      types: ["lodging"],
    }),
    false,
  );
});

test("incomplete or failed place details are ignored", () => {
  assert.equal(normalizeSelectedPlace(null), null);
  assert.equal(normalizeSelectedPlace({}), null);
  assert.equal(normalizeSelectedPlace({ name: "Atlanta" }), null);
  assert.equal(formatPlaceLocation({ formatted_address: "   " }), "");
});
