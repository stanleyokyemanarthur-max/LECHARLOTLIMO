import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getPublicPageMetadata } from "./publicRoutes.js";

function setMeta(attribute, key, content) {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

function setCanonical(href) {
  let element = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", "canonical");
    document.head.appendChild(element);
  }
  element.setAttribute("href", href);
}

export default function RouteMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const page = getPublicPageMetadata(pathname);
    if (!page) {
      setMeta("name", "robots", "noindex, nofollow");
      setCanonical(null);
      return;
    }

    document.title = page.title;
    setMeta("name", "description", page.description);
    setMeta("name", "robots", "index, follow, max-image-preview:large");
    setMeta("property", "og:type", "website");
    setMeta("property", "og:title", page.title);
    setMeta("property", "og:description", page.description);
    setMeta("property", "og:url", page.canonical);
    setMeta("property", "og:image", page.imageUrl);
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", page.title);
    setMeta("name", "twitter:description", page.description);
    setMeta("name", "twitter:image", page.imageUrl);
    setCanonical(page.canonical);
  }, [pathname]);

  return null;
}
