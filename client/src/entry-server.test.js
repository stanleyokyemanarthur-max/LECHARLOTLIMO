import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { resolve, join } from "node:path";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";
import { writePrerenderedPages } from "../scripts/build.mjs";

const clientRoot = fileURLToPath(new URL("../", import.meta.url));
let viteServer;
let createPublicStore;
let fetchUserFromToken;
let renderPublicPage;
let publicRoutes;
let publicPageMetadata;
let outputDirectory;
let servicesData;
let chauffeurData;
let fleetData;
let SelectCar;
let DriverDashboard;
let MyBookings;

before(async () => {
  viteServer = await createServer({
    root: clientRoot,
    configFile: resolve(clientRoot, "vite.config.js"),
    envDir: false,
    appType: "custom",
    logLevel: "silent",
    server: {
      hmr: false,
      middlewareMode: true,
    },
  });

  ({ renderPublicPage } = await viteServer.ssrLoadModule("/src/entry-server.jsx"));
  ({ publicPageMetadata } = await viteServer.ssrLoadModule("/src/seo/publicRoutes.js"));
  ({ createPublicStore } = await viteServer.ssrLoadModule("/src/redux/store.js"));
  ({ fetchUserFromToken } = await viteServer.ssrLoadModule("/src/slices/authSlice.js"));
  ({ default: SelectCar } = await viteServer.ssrLoadModule("/src/Pages/SelectCar.jsx"));
  ({ default: DriverDashboard } = await viteServer.ssrLoadModule(
    "/src/Pages/driver/DriverDashboard.jsx",
  ));
  ({ default: MyBookings } = await viteServer.ssrLoadModule(
    "/src/Pages/MyBookings.jsx",
  ));

  const [{ default: serviceEntries }, { default: chauffeurEntries }, { default: fleetEntries }] =
    await Promise.all([
      viteServer.ssrLoadModule("/src/data/servicesData.js"),
      viteServer.ssrLoadModule("/src/data/chauffeurData.js"),
      viteServer.ssrLoadModule("/src/data/fleetData.js"),
    ]);
  servicesData = serviceEntries;
  chauffeurData = chauffeurEntries;
  fleetData = fleetEntries;

  publicRoutes = [
    "/",
    "/about",
    "/contact",
    "/services",
    "/fleet",
    "/quote",
    "/policies",
    ...servicesData.map(({ slug }) => `/services/${slug}`),
    ...chauffeurData.map(({ slug }) => `/service/${slug}`),
    ...fleetData.map(({ slug }) => `/fleet/${slug}`),
  ];
});

after(async () => {
  await viteServer?.close();
  if (outputDirectory) {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test("public store uses the production reducers with a deterministic guest auth state", () => {
  const state = createPublicStore().getState();

  assert.deepEqual(Object.keys(state).sort(), [
    "adminRewards",
    "alerts",
    "auth",
    "bookings",
    "rewards",
  ]);
  assert.deepEqual(state.auth, {
    token: null,
    userInfo: null,
    status: "idle",
    error: null,
  });
  assert.deepEqual(state.rewards.items, []);
});

test("vehicle selection shows a status while booking state is being restored", () => {
  const markup = renderToString(
    createElement(
      Provider,
      { store: createPublicStore() },
      createElement(
        MemoryRouter,
        { initialEntries: ["/select-car"] },
        createElement(SelectCar),
      ),
    ),
  );

  assert.match(markup, /Restoring your reservation details/);
});

test("driver dashboard renders a clear loading state without exposing booking data", () => {
  const markup = renderToString(
    createElement(
      Provider,
      { store: createPublicStore() },
      createElement(
        MemoryRouter,
        { initialEntries: ["/driver/dashboard"] },
        createElement(DriverDashboard),
      ),
    ),
  );

  assert.match(markup, /Loading your ride assignments/);
});

test("customer bookings renders a themed loading state before private data loads", () => {
  const markup = renderToString(
    createElement(
      Provider,
      { store: createPublicStore() },
      createElement(
        MemoryRouter,
        { initialEntries: ["/my-bookings"] },
        createElement(MyBookings),
      ),
    ),
  );

  assert.match(markup, /Loading your bookings/);
  assert.doesNotMatch(markup, /customer@example\.test|Passenger Name/);
});

test("existing token restoration validates and stores the authenticated user", async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, "Bearer synthetic-customer-token");
    return {
      ok: true,
      json: async () => ({
        user: { _id: "synthetic-customer", name: "Synthetic Customer", role: "customer" },
      }),
    };
  };

  try {
    const store = createPublicStore();
    await store.dispatch(fetchUserFromToken("synthetic-customer-token")).unwrap();

    assert.equal(store.getState().auth.token, "synthetic-customer-token");
    assert.equal(store.getState().auth.userInfo.role, "customer");
    assert.equal(storage.get("token"), "synthetic-customer-token");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("expired sessions are rejected and cleared by the existing auth reducer", async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const storage = new Map([["token", "synthetic-expired-token"], ["user", "{}"]]);
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.fetch = async () => ({
    ok: false,
    json: async () => ({ message: "Synthetic session expired" }),
  });

  try {
    const store = createPublicStore();
    await assert.rejects(
      store.dispatch(fetchUserFromToken("synthetic-expired-token")).unwrap(),
      /Synthetic session expired/,
    );

    assert.equal(store.getState().auth.token, null);
    assert.equal(store.getState().auth.userInfo, null);
    assert.equal(storage.has("token"), false);
    assert.equal(storage.has("user"), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("all current public routes render with guest navigation and a stable footer year", async (t) => {
  for (const route of publicRoutes) {
    await t.test(route, () => {
      const markup = renderPublicPage(route, 2042);

      assert.match(markup, /<nav[^>]+aria-label="Main navigation"/);
      assert.match(markup, />Login</);
      assert.match(markup, /©(?: <!-- -->)?2042/);
      assert.match(markup, /<h1(?:\s|>)/);
    });
  }
});

test("the prerender allowlist rejects unknown, private, and API routes", () => {
  for (const route of ["/unknown", "/reserve", "/admin", "/services/not-a-service"]) {
    assert.throws(() => renderPublicPage(route, 2042), /not in the public prerender allowlist/);
  }
});

test("public route metadata is unique and excludes transactional pages", () => {
  const paths = publicPageMetadata.map(({ path }) => path);
  const canonicals = publicPageMetadata.map(({ canonical }) => canonical);
  const titles = publicPageMetadata.map(({ title }) => title);
  const expectedPaths = [
    "/",
    "/about",
    "/contact",
    "/services",
    "/fleet",
    "/quote",
    "/policies",
    ...servicesData.map(({ slug }) => `/services/${slug}`),
    ...chauffeurData.map(({ slug }) => `/service/${slug}`),
    ...fleetData.map(({ slug }) => `/fleet/${slug}`),
  ];

  assert.equal(new Set(paths).size, paths.length);
  assert.equal(new Set(canonicals).size, canonicals.length);
  assert.equal(new Set(titles).size, titles.length);
  assert.deepEqual(paths, expectedPaths);
  assert.ok(paths.includes("/quote"));
  assert.ok(paths.includes("/policies"));
  assert.ok(paths.includes("/service/wine-tours"));
  assert.ok(paths.includes("/services/festival-event-transportation"));
  assert.ok(paths.includes("/fleet/stretch-limo-10"));
  assert.ok(paths.every((path) => !/\/(reserve|admin|login|booking-success)(\/|$)/.test(path)));

  assert.ok(
    publicPageMetadata.every(
      ({ path, canonical, description, imageUrl }) =>
        Boolean(description) &&
        canonical ===
          new URL(path, "https://www.lecharlotlimousine.com/").toString() &&
        imageUrl.startsWith("https://www.lecharlotlimousine.com/"),
    ),
  );

  for (const [path, expectedTitle] of [
    ["/quote", "Request a Quote | Le Charlot Limousine"],
    ["/policies", "Booking & Payment Policies | Le Charlot Limousine"],
  ]) {
    const page = publicPageMetadata.find((entry) => entry.path === path);
    assert.ok(page, `${path} metadata must exist`);
    assert.equal(page.title, expectedTitle);
    assert.equal(page.canonical, `https://www.lecharlotlimousine.com${path}`);
  }
});

test("the six previously broken service CTAs still target the existing reserve route", () => {
  const callsToAction = servicesData.flatMap((service) =>
    service.sections
      .filter((section) => section.type === "cta")
      .map((section) => section.buttonLink),
  );

  assert.equal(callsToAction.filter((destination) => destination === "/reserve").length, 6);
  assert.ok(callsToAction.every((destination) => ["/reserve", "/contact"].includes(destination)));
});

test("build output has route-specific HTML, noindex SPA shell, sitemap and 404", async () => {
  outputDirectory = await mkdtemp(join(tmpdir(), "lecharlot-prerender-"));
  const template = `<!doctype html><html lang="en-US"><head>
<title>Home</title><meta name="description" content="Home description">
<meta name="robots" content="index, follow"><link rel="canonical" href="https://www.lecharlotlimousine.com/">
<meta property="og:title" content="Home"><meta property="og:description" content="Home">
<meta property="og:url" content="https://www.lecharlotlimousine.com/">
<meta name="twitter:title" content="Home"><meta name="twitter:description" content="Home">
</head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>`;
  await writeFile(join(outputDirectory, "index.html"), template);
  await writePrerenderedPages(outputDirectory, renderPublicPage, publicPageMetadata);

  const airportPage = await readFile(
    join(outputDirectory, "services", "airport-services.html"),
    "utf8",
  );
  assert.match(airportPage, /data-render-mode="public"/);
  assert.match(airportPage, /Luxury airport transportation built for precision/);
  assert.match(airportPage, /<title>Airport Services \| Le Charlot Limousine<\/title>/);
  assert.match(airportPage, /rel="canonical" href="https:\/\/www\.lecharlotlimousine\.com\/services\/airport-services"/);
  assert.match(airportPage, /property="og:url" content="https:\/\/www\.lecharlotlimousine\.com\/services\/airport-services"/);
  assert.match(airportPage, /type="application\/ld\+json"/);

  const fleetPage = await readFile(join(outputDirectory, "fleet.html"), "utf8");
  assert.match(fleetPage, /"@type":"Vehicle"/);
  assert.match(fleetPage, /<title>Luxury Chauffeur Fleet in Atlanta \| Le Charlot Limousine<\/title>/);

  const quotePage = await readFile(join(outputDirectory, "quote.html"), "utf8");
  assert.match(quotePage, /<title>Request a Quote \| Le Charlot Limousine<\/title>/);
  assert.match(quotePage, /rel="canonical" href="https:\/\/www\.lecharlotlimousine\.com\/quote"/);

  const policiesPage = await readFile(join(outputDirectory, "policies.html"), "utf8");
  assert.match(policiesPage, /<title>Booking &amp; Payment Policies \| Le Charlot Limousine<\/title>/);
  assert.match(policiesPage, /rel="canonical" href="https:\/\/www\.lecharlotlimousine\.com\/policies"/);

  const spaShell = await readFile(join(outputDirectory, "spa.html"), "utf8");
  assert.match(spaShell, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(spaShell, /rel="canonical"/);
  assert.doesNotMatch(spaShell, /data-render-mode="public"/);

  const sitemap = await readFile(join(outputDirectory, "sitemap.xml"), "utf8");
  assert.equal((sitemap.match(/<url>/g) || []).length, publicPageMetadata.length);
  assert.match(sitemap, /\/service\/wine-tours/);
  assert.doesNotMatch(sitemap, /\/reserve|\/admin|\/login|\/booking-success/);

  const robots = await readFile(join(outputDirectory, "robots.txt"), "utf8");
  assert.match(robots, /User-agent: \*\nAllow: \//);
  assert.match(robots, /Sitemap: https:\/\/www\.lecharlotlimousine\.com\/sitemap\.xml/);

  const notFound = await readFile(join(outputDirectory, "404.html"), "utf8");
  assert.match(notFound, /name="robots" content="noindex, nofollow"/);
  assert.match(notFound, /<h1>Page not found<\/h1>/);
});

test("Vercel rewrites preserve known SPA routes without a catch-all", async () => {
  const config = JSON.parse(
    await readFile(resolve(clientRoot, "vercel.json"), "utf8"),
  );
  const sources = config.rewrites.map(({ source }) => source);

  assert.equal(config.cleanUrls, true);
  assert.ok(config.rewrites.every(({ destination }) => destination === "/spa"));
  for (const route of ["/reserve", "/select-car", "/final-details"]) {
    assert.ok(sources.includes(route), `${route} must load through the SPA shell`);
  }
  assert.ok(sources.includes("/car/:id"));
  assert.ok(sources.includes("/reset-password/:token"));
  assert.ok(sources.includes("/admin/dashboard"));
  assert.ok(sources.includes("/driver/dashboard"));
  assert.ok(sources.every((source) => !/[(*]$/.test(source)));
});
