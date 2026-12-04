import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

import { AdminThemeContext } from "./AdminThemeContext";

import {
  ADMIN_THEME_PREFERENCES,
  ADMIN_THEME_STORAGE_KEY,
  applyAdminThemeToDocument,
  clearAdminThemeFromDocument,
  getSystemPrefersDark,
  normalizeThemePreference,
  readStoredThemePreference,
  resolveThemePreference,
  writeStoredThemePreference,
} from "./adminTheme";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const getInitialPreference = (storageKey) => {
  if (
    storageKey === ADMIN_THEME_STORAGE_KEY &&
    typeof document !== "undefined"
  ) {
    const bootstrapPreference =
      document.documentElement.dataset.adminThemePreference;
    if (ADMIN_THEME_PREFERENCES.includes(bootstrapPreference)) {
      return bootstrapPreference;
    }
  }

  return readStoredThemePreference(
    typeof window !== "undefined" ? window.localStorage : null,
    storageKey,
  );
};

const getInitialResolvedTheme = (preference, storageKey) => {
  if (
    storageKey === ADMIN_THEME_STORAGE_KEY &&
    typeof document !== "undefined"
  ) {
    const bootstrapTheme = document.documentElement.dataset.adminTheme;
    if (bootstrapTheme === "light" || bootstrapTheme === "dark") {
      return bootstrapTheme;
    }
  }

  const mediaQuery =
    typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-color-scheme: dark)")
      : null;

  return resolveThemePreference(preference, getSystemPrefersDark(mediaQuery));
};

export function AdminThemeProvider({
  children,
  storageKey = ADMIN_THEME_STORAGE_KEY,
}) {
  const [preference, setPreferenceState] = useState(() =>
    getInitialPreference(storageKey),
  );
  const [resolvedTheme, setResolvedTheme] = useState(() =>
    getInitialResolvedTheme(preference, storageKey),
  );

  useIsomorphicLayoutEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const syncTheme = () => {
      const nextResolvedTheme = applyAdminThemeToDocument(
        document,
        preference,
        getSystemPrefersDark(mediaQuery),
      );
      setResolvedTheme(nextResolvedTheme);
    };

    syncTheme();
    writeStoredThemePreference(window.localStorage, preference, storageKey);

    if (preference !== "system") return undefined;

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", syncTheme);
      return () => mediaQuery.removeEventListener("change", syncTheme);
    }

    mediaQuery.addListener(syncTheme);
    return () => mediaQuery.removeListener(syncTheme);
  }, [preference, storageKey]);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== storageKey) return;
      setPreferenceState(normalizeThemePreference(event.newValue));
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      clearAdminThemeFromDocument(document);
    };
  }, [storageKey]);

  const setPreference = useCallback((nextPreference) => {
    setPreferenceState(normalizeThemePreference(nextPreference));
  }, []);

  const value = useMemo(
    () => ({ preference, resolvedTheme, setPreference }),
    [preference, resolvedTheme, setPreference],
  );

  return (
    <AdminThemeContext.Provider value={value}>
      {children}
    </AdminThemeContext.Provider>
  );
}
