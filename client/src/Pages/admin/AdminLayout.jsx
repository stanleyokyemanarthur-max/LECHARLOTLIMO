import React, { useEffect, useRef, useState } from "react";
import { useNavigate, Outlet, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Radio,
  Users,
  Car,
  LogOut,
  ArrowLeftCircle,
  Gift as GiftIcon,
  Menu,
  X,
} from "lucide-react";

import AdminThemeSwitcher from "./theme/AdminThemeSwitcher";
import { AdminThemeProvider } from "./theme/AdminThemeProvider";
import "./admin-design-system.css";

const menuItems = [
  {
    label: "Dashboard",
    icon: LayoutDashboard,
    path: "/admin/dashboard",
  },
  {
    label: "Bookings",
    icon: Car,
    path: "/admin/bookings",
  },
  {
    label: "Users",
    icon: Users,
    path: "/admin/users",
  },
  {
    label: "Cars",
    icon: Car,
    path: "/admin/cars",
  },
  {
    label: "Broadcast",
    icon: Radio,
    path: "/admin/broadcast",
  },
  {
    label: "Rewards",
    icon: GiftIcon,
    path: "/admin/rewards",
  },
];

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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mobileSidebarRef = useRef(null);
  const mobileMenuButtonRef = useRef(null);
  const mobileCloseButtonRef = useRef(null);

  const handleLogout = () => {
    localStorage.removeItem("token");
    navigate("/login");
  };

  const isActive = (path) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  useEffect(() => {
    if (!sidebarOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileCloseButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  const closeSidebar = () => {
    setSidebarOpen(false);
    mobileMenuButtonRef.current?.focus();
  };

  const renderNavItems = (mobile = false) =>
    menuItems.map((item) => {
      const Icon = item.icon;
      const active = isActive(item.path);

      return (
        <button
          key={item.path}
          type="button"
          onClick={() => {
            navigate(item.path);
            if (mobile) setSidebarOpen(false);
          }}
          className="admin-shell__nav-item"
          aria-current={active ? "page" : undefined}
        >
          <Icon className="admin-shell__nav-icon" size={19} strokeWidth={1.8} aria-hidden="true" />
          <span>{item.label}</span>
        </button>
      );
    });

  return (
    <div className="admin-app admin-shell flex min-h-screen mt-[4.7rem] lg:mt-24">
      {sidebarOpen && (
        <button
          type="button"
          className="admin-shell__overlay fixed inset-0 z-[10000] lg:hidden"
          aria-label="Close admin navigation"
          onClick={closeSidebar}
        />
      )}

      <aside
        id="mobile-admin-navigation"
        ref={mobileSidebarRef}
        aria-label="Admin navigation"
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className={`admin-shell__sidebar fixed left-0 top-0 z-[10001] flex h-full w-72 flex-col border-r transition-transform duration-300 lg:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--admin-border)] p-5">
          <h2 className="admin-shell__brand text-2xl font-bold">Admin Panel</h2>
          <button
            ref={mobileCloseButtonRef}
            type="button"
            className="admin-shell__icon-button"
            aria-label="Close admin navigation"
            onClick={closeSidebar}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col space-y-2 overflow-y-auto p-4">
          {renderNavItems(true)}
          <button
            type="button"
            onClick={() => {
              navigate("/");
              setSidebarOpen(false);
            }}
            className="admin-shell__nav-item mt-4"
          >
            <ArrowLeftCircle className="admin-shell__nav-icon" size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to Site</span>
          </button>
        </nav>

        <div className="mt-auto border-t border-[var(--admin-border)] p-4">
          <button
            type="button"
            onClick={handleLogout}
            className="admin-button admin-button--primary admin-button--block"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <aside
        aria-label="Admin navigation"
        className="admin-shell__sidebar hidden w-64 flex-col border-r p-6 lg:flex"
      >
        <h2 className="admin-shell__brand mb-8 text-2xl font-bold">Admin Panel</h2>
        <nav className="flex flex-col space-y-2">
          {renderNavItems()}
          <button
            type="button"
            onClick={() => navigate("/")}
            className="admin-shell__nav-item mt-4"
          >
            <ArrowLeftCircle className="admin-shell__nav-icon" size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to Site</span>
          </button>
        </nav>
        <div className="mt-auto">
          <button
            type="button"
            onClick={handleLogout}
            className="admin-button admin-button--primary admin-button--block"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="admin-shell__header sticky top-[4.7rem] z-30 mt-6 flex h-14 items-center justify-between border-b px-4 lg:top-24 lg:h-16 lg:px-8">
          <div className="flex items-center gap-3">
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
            <p className="text-lg font-semibold text-[var(--admin-text)] lg:text-xl">
              Welcome, Admin
            </p>
          </div>
          <AdminThemeSwitcher />
        </header>

        <div className="admin-shell__content flex-1 overflow-y-auto p-3 sm:p-5 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
