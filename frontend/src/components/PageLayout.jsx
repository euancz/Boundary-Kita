
import { useState } from "react";
import { NavLink, useOutletContext } from "react-router-dom";
import { useAction } from "../hooks";
import Brand from "./Brand";
import ThemeToggle from "./ThemeToggle";
import {
  LayoutDashboard,
  Users,
  BusFront,
  Route,
  Wallet,
  ClipboardCheck,
  ClipboardList,
  MapPinned,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const navigation = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
  { label: "Driver Profiles", path: "/drivers", icon: Users },
  { label: "Jeepney Units", path: "/jeepneys", icon: BusFront },
  { label: "Jeepney Routes", path: "/jeepney-routes", icon: Route },
  { label: "Daily closeout", path: "/closeout", icon: ClipboardCheck },
  { label: "Boundary Records", path: "/boundaries", icon: Wallet },
  { label: "Borrow Requests", path: "/requests", icon: ClipboardList },
  { label: "Live GPS Map", path: "/tracking", icon: MapPinned },
];

const driverNavigation = [
  { label: "Dashboard", path: "/driver", icon: LayoutDashboard },
  { label: "Boundary balance", path: "/driver/boundaries", icon: Wallet },
  { label: "Available jeepneys", path: "/driver/jeepneys", icon: BusFront },
  { label: "Live GPS Map", path: "/driver/map", icon: MapPinned },
];

export default function PageLayout({ title, description, primaryAction, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { username, signOut, role } = useOutletContext();
  const action = useAction();

  return (
    <div className="app-shell">
      {menuOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside id="workspace-navigation" className={`app-sidebar ${menuOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            className="mobile-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {(role === "driver" ? driverNavigation : navigation).map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/driver" || path === "/dashboard"}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="sidebar-link logout-button"
            onClick={() => action.run(signOut, "Signed out.")} disabled={action.busy}>
            <LogOut size={19} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <button
            className="menu-toggle"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            aria-controls="workspace-navigation"
          >
            <Menu size={23} />
          </button>

          <div className="topbar-title">
            <h1>{title}</h1>
            {description && <p>{description}</p>}
          </div>

          <div className="topbar-tools">
            <ThemeToggle />
            <NavLink className="topbar-account" to={role === "driver" ? "/driver/profile" : "/profile"}
              title="Edit my profile" aria-label={`Edit profile for ${username}`}>
            <span className="topbar-avatar" aria-hidden="true">{username.slice(0, 2).toUpperCase()}</span>
            <span className="topbar-username">{username}</span>
            </NavLink>
          </div>
        </header>

        <main className="app-content">
          {primaryAction && <div className="toolbar toolbar-end">{primaryAction}</div>}
          {children}
        </main>
      </div>
    </div>
  );
}
