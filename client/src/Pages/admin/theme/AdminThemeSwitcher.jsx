import { useMemo } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import AdminDropdown from "../ui/AdminDropdown";
import { useAdminTheme } from "./AdminThemeContext";

const themeOptions = [
  {
    value: "light",
    label: "Light",
    description: "Bright surfaces with warm gold accents",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Charcoal surfaces with champagne gold",
    icon: Moon,
  },
  {
    value: "system",
    label: "System",
    description: "Follow this device's appearance",
    icon: Monitor,
  },
];

export default function AdminThemeSwitcher({ label = "Admin theme" }) {
  const { preference, setPreference } = useAdminTheme();

  const items = useMemo(
    () =>
      themeOptions.map((option) => ({
        ...option,
        selected: option.value === preference,
        onSelect: setPreference,
      })),
    [preference, setPreference],
  );

  const ActiveIcon =
    themeOptions.find((option) => option.value === preference)?.icon || Monitor;
  const activeLabel =
    themeOptions.find((option) => option.value === preference)?.label || "System";

  return (
    <AdminDropdown
      label={label}
      items={items}
      trigger={
        <>
          <ActiveIcon size={16} strokeWidth={1.8} aria-hidden="true" />
          <span className="hidden sm:inline">{activeLabel}</span>
          <span className="sr-only sm:hidden">Theme: {activeLabel}</span>
        </>
      }
    />
  );
}
