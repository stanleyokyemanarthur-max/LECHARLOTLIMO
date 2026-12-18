import servicesData from "../data/servicesData.js";
import chauffeurData from "../data/chauffeurData.js";
import fleetData from "../data/fleetData.js";

const SITE_URL = "https://www.lecharlotlimousine.com";

function absoluteUrl(path) {
  return new URL(path, `${SITE_URL}/`).toString();
}

function shortenDescription(value) {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= 160) return text;
  return `${text.slice(0, 157).replace(/\s+\S*$/, "")}...`;
}

const fixedPages = [
  {
    path: "/",
    title: "Le Charlot Limousine | Luxury Chauffeur & Airport Transportation in Atlanta",
    description:
      "Experience luxury chauffeur-driven airport transfers, corporate transportation and private travel with Le Charlot Limousine in Atlanta.",
    image: "/images/cinema.png",
  },
  {
    path: "/about",
    title: "About Le Charlot Limousine | Chauffeur Service in Atlanta",
    description:
      "Learn about Le Charlot Limousine's personal approach to chauffeur-driven travel, grounded in professionalism, comfort and care across Atlanta.",
    image: "/images/cinema.png",
  },
  {
    path: "/contact",
    title: "Contact Le Charlot Limousine | Plan Your Atlanta Journey",
    description:
      "Speak with Le Charlot Limousine about your trip, service area or reservation details in Atlanta, Georgia.",
    image: "/images/cinema.png",
  },
  {
    path: "/services",
    title: "Chauffeur Services in Metro Atlanta | Le Charlot Limousine",
    description:
      "Explore chauffeur services across Metro Atlanta, including airport transfers, executive travel and special occasions.",
    image: "/images/newairpot.jpg",
  },
  {
    path: "/fleet",
    title: "Luxury Chauffeur Fleet in Atlanta | Le Charlot Limousine",
    description:
      "Explore Le Charlot Limousine vehicles and compare passenger capacity, luggage space and comfort features.",
    image: "/images/escasuv.jpg",
  },
  {
    path: "/quote",
    title: "Request a Quote | Le Charlot Limousine",
    description:
      "Request a tailored quote for hourly chauffeur service, custom itineraries, groups and special events across Metro Atlanta.",
    image: "/images/cinema.png",
  },
  {
    path: "/policies",
    title: "Booking & Payment Policies | Le Charlot Limousine",
    description:
      "Review booking, payment and cancellation information for Le Charlot Limousine reservations before you book.",
    image: "/images/cinema.png",
  },
];

export const publicPageMetadata = Object.freeze([
  ...fixedPages,
  ...servicesData.map((service) => ({
    path: `/services/${service.slug}`,
    title: `${service.title} | Le Charlot Limousine`,
    description: service.description,
    image: service.image || service.icon,
  })),
  ...chauffeurData.map((service) => ({
    path: `/service/${service.slug}`,
    title: `${service.title} Chauffeur Service | Le Charlot Limousine`,
    description: shortenDescription(service.hero.description.join(" ")),
    image: service.hero.image,
  })),
  ...fleetData.map((vehicle) => ({
    path: `/fleet/${vehicle.slug}`,
    title: `${vehicle.name} Chauffeur Service in Atlanta | Le Charlot Limousine`,
    description: vehicle.description,
    image: vehicle.mainImage,
  })),
].map((page) =>
  Object.freeze({
    ...page,
    canonical: absoluteUrl(page.path),
    imageUrl: absoluteUrl(page.image),
  }),
));

const pagesByPath = new Map(
  publicPageMetadata.map((page) => [page.path, page]),
);

export function normalizePublicPath(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return null;
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "");
}

export function getPublicPageMetadata(pathname) {
  const normalizedPath = normalizePublicPath(pathname);
  return normalizedPath ? pagesByPath.get(normalizedPath) ?? null : null;
}

export function getPublicPagePaths() {
  return publicPageMetadata.map(({ path }) => path);
}

export function getPublicPageUrl(pathname) {
  const page = getPublicPageMetadata(pathname);
  return page?.canonical ?? null;
}
