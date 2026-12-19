import React, { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  ArrowLeftCircle,
  CarFront,
  FileText,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Milestone,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  X,
} from "lucide-react";

import { logout } from "../../slices/authSlice";
import AdminThemeSwitcher from "./theme/AdminThemeSwitcher";
import { AdminThemeProvider } from "./theme/AdminThemeProvider";
import NotificationBell from "../../Components/NotificationBell";
import "./admin-design-system.css";

const navigationGroups = [
  {
    label: "Operations",
    items: [
      { label: "Overview", path: "/admin/dashboard", icon: LayoutDashboard },
      { label: "Bookings", path: "/admin/bookings", icon: CarFront },
      { label: "Quote requests", path: "/admin/quotes", icon: FileText },
    ],
  },
  {
    label: "Business",
    items: [
      { label: "Customers & drivers", path: "/admin/users", icon: Users },
      { label: "Fleet management", path: "/admin/cars", icon: CarFront },
    ],
  },
  {
    label: "Loyalty",
    items: [
      { label: "Rewards", path: "/admin/rewards", icon: Gift },
      { label: "Milestones", path: "/admin/milestones", icon: Milestone },
    ],
  },
  {
    label: "Communications",
    items: [
      { label: "Broadcast", path: "/admin/broadcast", icon: MessageSquareText },
    ],
  },
];

const FOCUSABLE_SELECTOR =
  "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])";

export default function AdminLayout() {
  return (
    <AdminThemeProvider>
      <AdminShell />
    </AdminThemeProvider>
  );
}

function AdminShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mobileSidebarRef = useRef(null);
  const mobileMenuButtonRef = useRef(null);
  const mobileCloseButtonRef = useRef(null);

  const handleLogout = () => {
    dispatch(logout());
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    if (!sidebarOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileCloseButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSidebarOpen(false);
        mobileMenuButtonRef.current?.focus();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = Array.from(
        mobileSidebarRef.current?.querySelectorAll(FOCUSABLE_SELECTOR) || [],
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  const closeMobileSidebar = () => {
    setSidebarOpen(false);
    mobileMenuButtonRef.current?.focus();
  };

  const renderNavigation = (mobile = false) => (
    <>
      {navigationGroups.map((group) => (
        <div className="admin-shell__nav-group" key={group.label}>
          <p className="admin-shell__nav-heading">{group.label}</p>
          {group.items.map(({ label, path, icon }) => (
            <NavLink
              key={path}
              to={path}
              title={sidebarCollapsed && !mobile ? label : undefined}
              aria-label={sidebarCollapsed && !mobile ? label : undefined}
              onClick={mobile ? closeMobileSidebar : undefined}
              className={({ isActive }) =>
                `admin-shell__nav-item${isActive ? " is-active" : ""}`
              }
              aria-current={location.pathname === path ? "page" : undefined}
              end
            >
              {React.createElement(icon, {
                className: "admin-shell__nav-icon",
                size: 19,
                strokeWidth: 1.8,
                "aria-hidden": true,
              })}
              <span className="admin-shell__nav-label">{label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </>
  );

  return (
    <div
      className={`admin-app admin-shell min-h-screen ${
        sidebarCollapsed ? "admin-shell--collapsed" : ""
      }`}
    >
      {sidebarOpen && (
        <button
          type="button"
          className="admin-shell__overlay fixed inset-0 z-[10000] lg:hidden"
          aria-label="Close admin navigation"
          onClick={closeMobileSidebar}
        />
      )}

      <aside
        id="mobile-admin-navigation"
        ref={mobileSidebarRef}
        aria-label="Admin navigation"
        aria-hidden={!sidebarOpen}
        aria-modal={sidebarOpen || undefined}
        role={sidebarOpen ? "dialog" : undefined}
        inert={!sidebarOpen}
        className={`admin-shell__sidebar admin-shell__sidebar--mobile fixed inset-y-0 left-0 z-[10001] flex h-full w-[min(20rem,88vw)] flex-col border-r transition-transform duration-300 lg:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="admin-shell__sidebar-brand flex items-center justify-between border-b p-5">
          <div>
            <p className="admin-shell__eyebrow">Le Charlot</p>
            <h2 className="admin-shell__brand text-2xl">Operations</h2>
          </div>
          <button
            ref={mobileCloseButtonRef}
            type="button"
            className="admin-shell__icon-button"
            aria-label="Close admin navigation"
            onClick={closeMobileSidebar}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className="admin-shell__navigation flex-1 space-y-4 overflow-y-auto p-4">
          {renderNavigation(true)}
        </nav>

        <div className="admin-shell__sidebar-footer border-t p-4">
          <NavLink
            to="/admin/design-system"
            onClick={closeMobileSidebar}
            className="admin-shell__nav-item"
          >
            <PanelLeftOpen size={19} aria-hidden="true" />
            <span className="admin-shell__nav-label">Design system</span>
          </NavLink>
          <button
            type="button"
            onClick={() => {
              navigate("/");
              closeMobileSidebar();
            }}
            className="admin-shell__nav-item"
          >
            <ArrowLeftCircle size={19} aria-hidden="true" />
            <span className="admin-shell__nav-label">Back to site</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="admin-button admin-button--secondary admin-button--block mt-3"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <aside
        aria-label="Admin navigation"
        className="admin-shell__sidebar admin-shell__sidebar--desktop sticky top-0 hidden h-screen shrink-0 flex-col border-r p-4 transition-[width] duration-200 lg:flex"
      >
        <div className="admin-shell__sidebar-brand flex items-center justify-between gap-2 px-2 py-3">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="admin-shell__eyebrow">Le Charlot</p>
              <h2 className="admin-shell__brand text-2xl">Operations</h2>
            </div>
          )}
          <button
            type="button"
            className="admin-shell__icon-button ml-auto"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={19} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={19} aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="admin-shell__navigation mt-5 flex-1 space-y-4 overflow-y-auto">
          {renderNavigation()}
        </nav>

        <div className="admin-shell__sidebar-footer border-t pt-4">
          <NavLink
            to="/admin/design-system"
            title={sidebarCollapsed ? "Design system" : undefined}
            className={({ isActive }) =>
              `admin-shell__nav-item${isActive ? " is-active" : ""}`
            }
          >
            <PanelLeftOpen size={19} aria-hidden="true" />
            <span className="admin-shell__nav-label">Design system</span>
          </NavLink>
          <button
            type="button"
            onClick={() => navigate("/")}
            title={sidebarCollapsed ? "Back to site" : undefined}
            className="admin-shell__nav-item"
          >
            <ArrowLeftCircle size={19} aria-hidden="true" />
            <span className="admin-shell__nav-label">Back to site</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title={sidebarCollapsed ? "Log out" : undefined}
            className="admin-button admin-button--secondary admin-button--block mt-3"
          >
            <LogOut size={16} aria-hidden="true" />
            <span className="admin-shell__nav-label">Log out</span>
          </button>
        </div>
      </aside>

      <main className="admin-shell__main flex min-w-0 flex-1 flex-col">
        <header className="admin-shell__header sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              className="admin-shell__icon-button lg:hidden"
              aria-label="Open admin navigation"
              aria-expanded={sidebarOpen}
              aria-controls="mobile-admin-navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="admin-shell__eyebrow hidden sm:block">
                Le Charlot · Admin workspace
              </p>
              <p className="truncate text-base font-semibold text-[var(--admin-text)] sm:text-lg">
                {navigationGroups
                  .flatMap((group) => group.items)
                  .find((item) => item.path === location.pathname)?.label ||
                  (location.pathname === "/admin/design-system"
                    ? "Design system"
                    : "Operations")}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <AdminThemeSwitcher />
            <NotificationBell role="admin" />
          </div>
        </header>

        <div className="admin-shell__content min-h-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
