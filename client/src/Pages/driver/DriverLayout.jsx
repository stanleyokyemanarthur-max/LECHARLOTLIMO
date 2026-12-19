import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeftCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from "lucide-react";

import { logout } from "../../slices/authSlice";
import AdminThemeSwitcher from "../admin/theme/AdminThemeSwitcher";
import { AdminThemeProvider } from "../admin/theme/AdminThemeProvider";
import {
  DRIVER_THEME_STORAGE_KEY,
  getUserThemeStorageKey,
} from "../admin/theme/adminTheme";
import "../admin/admin-design-system.css";
import NotificationBell from "../../Components/NotificationBell";

const FOCUSABLE_SELECTOR =
  "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])";

export default function DriverLayout() {
  const userId = useSelector((state) => state.auth.userInfo?._id);
  const storageKey = getUserThemeStorageKey(DRIVER_THEME_STORAGE_KEY, userId);

  return (
    <AdminThemeProvider key={storageKey} storageKey={storageKey}>
      <DriverShell />
    </AdminThemeProvider>
  );
}

function DriverShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mobileSidebarRef = useRef(null);
  const mobileMenuButtonRef = useRef(null);
  const mobileCloseButtonRef = useRef(null);

  const closeSidebar = () => {
    setSidebarOpen(false);
    mobileMenuButtonRef.current?.focus();
  };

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

  const renderNavigation = (mobile = false) => (
    <>
      <NavLink
        to="/driver/dashboard"
        end
        aria-current={location.pathname === "/driver/dashboard" ? "page" : undefined}
        onClick={mobile ? closeSidebar : undefined}
        className={({ isActive }) =>
          `admin-shell__nav-item${isActive ? " is-active" : ""}`
        }
      >
        <LayoutDashboard className="admin-shell__nav-icon" size={19} aria-hidden="true" />
        <span className="admin-shell__nav-label">Dashboard</span>
      </NavLink>
      <button
        type="button"
        onClick={() => {
          navigate("/");
          if (mobile) closeSidebar();
        }}
        className="admin-shell__nav-item"
      >
        <ArrowLeftCircle className="admin-shell__nav-icon" size={19} aria-hidden="true" />
        <span className="admin-shell__nav-label">Back to site</span>
      </button>
    </>
  );

  return (
    <div className="admin-app admin-shell mt-16 min-h-screen md:mt-20 lg:mt-36">
      {sidebarOpen && (
        <button
          type="button"
          className="admin-shell__overlay fixed inset-0 z-[10000] lg:hidden"
          aria-label="Close driver navigation"
          onClick={closeSidebar}
        />
      )}

      <aside
        id="mobile-driver-navigation"
        ref={mobileSidebarRef}
        aria-label="Driver navigation"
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
            <h2 className="admin-shell__brand text-2xl">Driver workspace</h2>
          </div>
          <button
            ref={mobileCloseButtonRef}
            type="button"
            className="admin-shell__icon-button"
            aria-label="Close driver navigation"
            onClick={closeSidebar}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <nav className="admin-shell__navigation flex-1 space-y-3 overflow-y-auto p-4">
          {renderNavigation(true)}
        </nav>
        <div className="admin-shell__sidebar-footer border-t p-4">
          <button
            type="button"
            onClick={handleLogout}
            className="admin-button admin-button--secondary admin-button--block"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <aside
        aria-label="Driver navigation"
        className="admin-shell__sidebar admin-shell__sidebar--desktop sticky top-0 hidden h-screen shrink-0 flex-col border-r p-4 lg:flex"
      >
        <div className="admin-shell__sidebar-brand border-b px-2 py-4">
          <p className="admin-shell__eyebrow">Le Charlot</p>
          <h2 className="admin-shell__brand text-2xl">Driver workspace</h2>
        </div>
        <nav className="admin-shell__navigation mt-5 flex-1 space-y-3 overflow-y-auto">
          {renderNavigation()}
        </nav>
        <div className="admin-shell__sidebar-footer border-t pt-4">
          <button
            type="button"
            onClick={handleLogout}
            className="admin-button admin-button--secondary admin-button--block"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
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
              aria-label="Open driver navigation"
              aria-expanded={sidebarOpen}
              aria-controls="mobile-driver-navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="admin-shell__eyebrow hidden sm:block">
                Le Charlot · Driver workspace
              </p>
              <p className="truncate text-base font-semibold text-[var(--admin-text)] sm:text-lg">
                {location.pathname === "/driver/dashboard" ? "Ride assignments" : "Driver workspace"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <AdminThemeSwitcher label="Driver theme" />
            <NotificationBell role="driver" />
          </div>
        </header>

        <div className="admin-shell__content min-h-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
