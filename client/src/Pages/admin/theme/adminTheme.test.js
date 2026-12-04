import assert from "node:assert/strict";
import test from "node:test";

import {
  ADMIN_THEME_STORAGE_KEY,
  CUSTOMER_THEME_STORAGE_KEY,
  DRIVER_THEME_STORAGE_KEY,
  applyAdminThemeToDocument,
  clearAdminThemeFromDocument,
  getUserThemeStorageKey,
  normalizeThemePreference,
  readStoredThemePreference,
  resolveThemePreference,
  writeStoredThemePreference,
} from "./adminTheme.js";

test("normalizes invalid theme preferences to system", () => {
  assert.equal(normalizeThemePreference("light"), "light");
  assert.equal(normalizeThemePreference("dark"), "dark");
  assert.equal(normalizeThemePreference("system"), "system");
  assert.equal(normalizeThemePreference("sepia"), "system");
  assert.equal(normalizeThemePreference(undefined), "system");
});

test("resolves system theme from the operating-system preference", () => {
  assert.equal(resolveThemePreference("system", false), "light");
  assert.equal(resolveThemePreference("system", true), "dark");
  assert.equal(resolveThemePreference("light", true), "light");
  assert.equal(resolveThemePreference("dark", false), "dark");
});

test("persists only normalized theme preferences", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  assert.equal(writeStoredThemePreference(storage, "dark"), true);
  assert.equal(values.get(ADMIN_THEME_STORAGE_KEY), "dark");
  assert.equal(readStoredThemePreference(storage), "dark");

  writeStoredThemePreference(storage, "invalid");
  assert.equal(values.get(ADMIN_THEME_STORAGE_KEY), "system");
});

test("driver, customer, and admin theme preferences use independent storage keys", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  writeStoredThemePreference(storage, "dark");
  writeStoredThemePreference(storage, "light", DRIVER_THEME_STORAGE_KEY);
  writeStoredThemePreference(storage, "dark", CUSTOMER_THEME_STORAGE_KEY);

  assert.equal(readStoredThemePreference(storage), "dark");
  assert.equal(readStoredThemePreference(storage, DRIVER_THEME_STORAGE_KEY), "light");
  assert.equal(readStoredThemePreference(storage, CUSTOMER_THEME_STORAGE_KEY), "dark");
  assert.equal(values.size, 3);
});

test("driver and customer theme keys are scoped to the signed-in account", () => {
  const driverKey = getUserThemeStorageKey(DRIVER_THEME_STORAGE_KEY, "driver-1");
  const customerKey = getUserThemeStorageKey(CUSTOMER_THEME_STORAGE_KEY, "customer-1");

  assert.equal(driverKey, `${DRIVER_THEME_STORAGE_KEY}:driver-1`);
  assert.equal(customerKey, `${CUSTOMER_THEME_STORAGE_KEY}:customer-1`);
  assert.notEqual(driverKey, customerKey);
  assert.equal(
    getUserThemeStorageKey(DRIVER_THEME_STORAGE_KEY, null),
    DRIVER_THEME_STORAGE_KEY,
  );
});

test("applies and clears admin-only document theme attributes", () => {
  const documentRoot = { documentElement: { dataset: {} } };

  assert.equal(
    applyAdminThemeToDocument(documentRoot, "system", true),
    "dark",
  );
  assert.equal(documentRoot.documentElement.dataset.adminTheme, "dark");
  assert.equal(
    documentRoot.documentElement.dataset.adminThemePreference,
    "system",
  );

  clearAdminThemeFromDocument(documentRoot);
  assert.equal(documentRoot.documentElement.dataset.adminTheme, undefined);
  assert.equal(
    documentRoot.documentElement.dataset.adminThemePreference,
    undefined,
  );
});
