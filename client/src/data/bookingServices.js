// Mirrors server/config/bookingServices.js so service context selected on the
// website resolves to the same canonical keys the backend validates and stores.
export const BOOKING_SERVICES = [
  {
    key: "general",
    label: "Chauffeur Service",
    shortLabel: "Chauffeur Service",
    description: "Point-to-point chauffeured transportation.",
    quoteOnly: false,
    aliases: ["", "chauffeur", "private-chauffeur", "transfer", "point-to-point", "standard", "one-way"],
  },
  {
    key: "airport-services",
    label: "Airport Transportation",
    shortLabel: "Airport Transfer",
    description: "Airport pickups and drop-offs with flight tracking details.",
    quoteOnly: false,
    aliases: ["airport", "airport-transfer", "airport-transportation", "fbo"],
  },
  {
    key: "business-travels",
    label: "Corporate & Business Travel",
    shortLabel: "Corporate Travel",
    description: "Executive transportation for meetings, roadshows and corporate travel.",
    quoteOnly: false,
    aliases: ["corporate", "business", "business-travel", "corporate-travel", "executive"],
  },
  {
    key: "weddings",
    label: "Wedding Transportation",
    shortLabel: "Wedding Transportation",
    description: "Wedding day chauffeur service and guest transportation.",
    quoteOnly: false,
    aliases: ["wedding", "wedding-limousine-service", "wedding-transportation"],
  },
  {
    key: "sporting-events",
    label: "Sporting Events",
    shortLabel: "Sporting Events",
    description: "Chauffeured transportation to games, tournaments and sporting venues.",
    quoteOnly: false,
    aliases: ["sporting-event", "sports", "game-day"],
  },
  {
    key: "anniversaries",
    label: "Anniversaries",
    shortLabel: "Anniversaries",
    description: "Anniversary dinners, celebrations and date-night transportation.",
    quoteOnly: false,
    aliases: ["anniversary", "anniversary-services"],
  },
  {
    key: "night-in-town",
    label: "Night Out",
    shortLabel: "Night Out",
    description: "A night out in the city with professional chauffeur service.",
    quoteOnly: false,
    aliases: ["night-out", "night-on-the-town"],
  },
  {
    key: "proms",
    label: "Proms",
    shortLabel: "Proms",
    description: "Prom night transportation for students and groups.",
    quoteOnly: false,
    aliases: ["prom", "prom-limousine-service", "prom-limo"],
  },
  {
    key: "concerts",
    label: "Concerts",
    shortLabel: "Concerts",
    description: "Chauffeured transportation to concerts and live music venues.",
    quoteOnly: false,
    aliases: ["concert"],
  },
  {
    key: "festival-event-transportation",
    label: "Festival & Cultural Events",
    shortLabel: "Festivals & Events",
    description: "Transportation for festivals, cultural events and group outings.",
    quoteOnly: false,
    aliases: ["festival", "festivals", "cultural-events", "event-transportation"],
  },
  {
    key: "wine-tours",
    label: "Wine Tours",
    shortLabel: "Wine Tours",
    description: "Chauffeured wine tours and vineyard visits.",
    quoteOnly: false,
    aliases: ["wine-tour", "vineyard-tour"],
  },
  {
    key: "fbo-executive-chauffeur-service",
    label: "FBO & Executive Chauffeur",
    shortLabel: "FBO & Executive",
    description: "Private aviation FBO and executive chauffeur service.",
    quoteOnly: false,
    aliases: ["fbo-executive", "fbo-chauffeur", "private-aviation"],
  },
  {
    key: "hourly-chauffeur",
    label: "Hourly / As-Directed Chauffeur",
    shortLabel: "Hourly Chauffeur",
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

export const getBookingServiceLabel = (value) => {
  const service = getBookingService(value);
  return service?.label || SERVICE_LOOKUP.get("general").label;
};

/** Dropdown options for the reservation form (all supported services). */
export const BOOKING_SERVICE_OPTIONS = BOOKING_SERVICES.map((service) => ({
  key: service.key,
  label: service.quoteOnly ? `${service.label} (request a quote)` : service.label,
  quoteOnly: service.quoteOnly,
}));

/** Options accepted by the Request a Quote form (all services including hourly). */
export const QUOTE_SERVICE_OPTIONS = BOOKING_SERVICES.map((service) => ({
  key: service.key,
  label: service.label,
}));

/**
 * Public entry point for a service: bookable services start the reservation
 * flow with the service context, quote-only services open the quote request.
 */
export const getServiceBookingPath = (value) => {
  const key = normalizeBookingServiceKey(value) || "general";
  const service = getBookingService(key);
  if (service?.quoteOnly) {
    return `/quote?service=${encodeURIComponent(key)}`;
  }
  return `/reserve?service=${encodeURIComponent(key)}`;
};
