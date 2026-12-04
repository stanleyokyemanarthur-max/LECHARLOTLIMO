import React, { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { createPublicStore } from "./redux/store.js";
import { PublicAppRoutes } from "./PublicApp.jsx";
import { getPublicPageMetadata } from "./seo/publicRoutes.js";

export function renderPublicPage(url, renderYear) {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) {
    throw new Error("A local public route path is required.");
  }

  const pathname = new URL(url, "https://www.lecharlotlimousine.com").pathname;
  if (!getPublicPageMetadata(pathname)) {
    throw new Error(`Route is not in the public prerender allowlist: ${pathname}`);
  }

  if (!Number.isInteger(renderYear)) {
    throw new Error("Public pages require a deterministic render year.");
  }

  const store = createPublicStore();
  const markup = renderToString(
    <StrictMode>
      <Provider store={store}>
        <MemoryRouter initialEntries={[url]}>
          <PublicAppRoutes renderYear={renderYear} />
        </MemoryRouter>
      </Provider>
    </StrictMode>,
  );

  return markup;
}
