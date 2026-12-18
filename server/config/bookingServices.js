// server/config/bookingServices.js
// Canonical catalog of services that can be attached to a booking or quote request.
// Keys mirror the public service slugs used by the website so service context
// survives the hand-off from a service page to the reservation or quote flow.

export const BOOKING_SERVICES = [
  {
    key: "general",
    label: "Chauffeur Service",
    description: "Point-to-point chauffeured transportation.",
    quoteOnly: false,
    aliases: ["", "chauffeur", "private-chauffeur", "transfer", "point-to-point", "standard", "one-way"],
  },
  {
    key: "airport-services",
    label: "Airport Transportation",
    description: "Airport pickups and drop-offs with flight tracking details.",
    quoteOnly: false,
    aliases: ["airport", "airport-transfer", "airport-transportation", "fbo"],
  },
  {
    key: "business-travels",
    label: "Corporate & Business Travel",
    description: "Executive transportation for meetings, roadshows and corporate travel.",
    quoteOnly: false,
    aliases: ["corporate", "business", "business-travel", "corporate-travel", "executive"],
  },
  {
    key: "weddings",
    label: "Wedding Transportation",
    description: "Wedding day chauffeur service and guest transportation.",
    quoteOnly: false,
    aliases: ["wedding", "wedding-limousine-service", "wedding-transportation"],
  },
  {
    key: "sporting-events",
    label: "Sporting Events",
    description: "Chauffeured transportation to games, tournaments and sporting venues.",
    quoteOnly: false,
    aliases: ["sporting-event", "sports", "game-day"],
  },
  {
    key: "anniversaries",
    label: "Anniversaries",
    description: "Anniversary dinners, celebrations and date-night transportation.",
    quoteOnly: false,
    aliases: ["anniversary", "anniversary-services"],
  },
  {
    key: "night-in-town",
    label: "Night Out",
    description: "A night out in the city with professional chauffeur service.",
    quoteOnly: false,
    aliases: ["night-out", "night-on-the-town"],
  },
  {
    key: "proms",
    label: "Proms",
    description: "Prom night transportation for students and groups.",
    quoteOnly: false,
    aliases: ["prom", "prom-limousine-service", "prom-limo"],
  },
  {
    key: "concerts",
    label: "Concerts",
    description: "Chauffeured transportation to concerts and live music venues.",
    quoteOnly: false,
    aliases: ["concert"],
  },
  {
    key: "festival-event-transportation",
    label: "Festival & Cultural Events",
    description: "Transportation for festivals, cultural events and group outings.",
    quoteOnly: false,
    aliases: ["festival", "festivals", "cultural-events", "event-transportation"],
  },
  {
    key: "wine-tours",
    label: "Wine Tours",
    description: "Chauffeured wine tours and vineyard visits.",
    quoteOnly: false,
    aliases: ["wine-tour", "vineyard-tour"],
  },
  {
    key: "fbo-executive-chauffeur-service",
    label: "FBO & Executive Chauffeur",
    description: "Private aviation FBO and executive chauffeur service.",
    quoteOnly: false,
    aliases: ["fbo-executive", "fbo-chauffeur", "private-aviation"],
  },
  {
    key: "hourly-chauffeur",
    label: "Hourly / As-Directed Chauffeur",
    description: "Chauffeur service booked by the hour. Hourly rates are quoted by our team.",
    quoteOnly: true,
    aliases: ["hourly", "hourly-service", "hourly-chauffeur-service", "hourly-booking", "as-directed"],
  },
];

const normalizeToken = (value) =>
  typeof value === "string"
    ? value.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-")
    : "";

const SERVICE_LOOKUP = new Map();
for (const service of BOOKING_SERVICES) {
  SERVICE_LOOKUP.set(service.key, service);
  for (const alias of service.aliases) {
    if (alias) SERVICE_LOOKUP.set(alias, service);
  }
}

export const BOOKING_SERVICE_KEYS = BOOKING_SERVICES.map((service) => service.key);

export const QUOTE_ONLY_SERVICE_KEYS = BOOKING_SERVICES
  .filter((service) => service.quoteOnly)
  .map((service) => service.key);

export const getBookingService = (value) =>
  SERVICE_LOOKUP.get(normalizeToken(value)) || null;

/**
 * Resolve a requested service value to its canonical key.
 * Empty/undefined values map to "general". Unknown values return null.
 */
export const normalizeBookingServiceKey = (value) => {
  const token = normalizeToken(value);
  if (!token) return "general";
  return SERVICE_LOOKUP.get(token)?.key || null;
};

export const isBookableServiceKey = (value) => {
  const service = getBookingService(value);
  return Boolean(service && !service.quoteOnly);
};

export const getBookingServiceLabel = (value) => {
  const service = getBookingService(value);
  return service?.label || SERVICE_LOOKUP.get("general").label;
};
