export const ADMIN_THEME_STORAGE_KEY = "le-charlot-admin-theme";

export const ADMIN_THEME_PREFERENCES = Object.freeze([
  "light",
  "dark",
  "system",
]);

export const normalizeThemePreference = (value) =>
  ADMIN_THEME_PREFERENCES.includes(value) ? value : "system";

export const resolveThemePreference = (preference, systemPrefersDark = false) => {
  const normalized = normalizeThemePreference(preference);
  if (normalized === "system") return systemPrefersDark ? "dark" : "light";
  return normalized;
};

export const getSystemPrefersDark = (mediaQuery) => Boolean(mediaQuery?.matches);

export const readStoredThemePreference = (storage) => {
  try {
    return normalizeThemePreference(storage?.getItem(ADMIN_THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
};

export const writeStoredThemePreference = (storage, preference) => {
  try {
    storage?.setItem(ADMIN_THEME_STORAGE_KEY, normalizeThemePreference(preference));
    return true;
  } catch {
    return false;
  }
};

export const applyAdminThemeToDocument = (
  documentRoot,
  preference,
  systemPrefersDark = false,
) => {
  const normalized = normalizeThemePreference(preference);
  const resolvedTheme = resolveThemePreference(normalized, systemPrefersDark);

  if (documentRoot?.documentElement) {
    documentRoot.documentElement.dataset.adminTheme = resolvedTheme;
    documentRoot.documentElement.dataset.adminThemePreference = normalized;
  }

  return resolvedTheme;
};

export const clearAdminThemeFromDocument = (documentRoot) => {
  if (!documentRoot?.documentElement) return;
  delete documentRoot.documentElement.dataset.adminTheme;
  delete documentRoot.documentElement.dataset.adminThemePreference;
};
