import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAdminAuth } from "./adminAuthContext";
import { getAdminNavigation } from "./adminNavigation";
import "./admin-dashboard.css";

export default function AdminLayout() {
  const { permissions, profile, signOut, user } = useAdminAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const navigate = useNavigate();
  const navigation = getAdminNavigation(profile, permissions);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
      navigate("/admin/login", { replace: true });
    } catch (error) {
      setSignOutError(error.message || "Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="admin-app">
      {navigationOpen && (
        <button
          aria-label="Close admin navigation"
          className="admin-sidebar__backdrop"
          onClick={() => setNavigationOpen(false)}
          type="button"
        />
      )}
      <aside
        aria-label="Admin navigation"
        className={`admin-sidebar${navigationOpen ? " is-open" : ""}`}
      >
        <NavLink
          aria-label="BlacqVibes Radio admin dashboard"
          className="admin-brand"
          onClick={() => setNavigationOpen(false)}
          to="/admin/dashboard"
        >
          <span className="admin-brand__mark" aria-hidden="true">B</span>
          <span className="admin-brand__text">
            <strong>BLACQVIBES</strong>
            <small>RADIO ADMIN</small>
          </span>
        </NavLink>

        <div className="admin-sidebar__label">WORKSPACE</div>
        <nav className="admin-sidebar__nav" id="admin-sidebar-navigation">
          {navigation.map((item) => (
            <NavLink
              className={({ isActive }) =>
                `admin-nav-link${isActive ? " is-active" : ""}`
              }
              key={item.to}
              onClick={() => setNavigationOpen(false)}
              to={item.to}
            >
              <span className="admin-nav-link__index" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar__bottom">
          <div className="admin-user">
            <span className="admin-user__avatar" aria-hidden="true">
              {(profile?.display_name || user?.email || "A")
                .slice(0, 1)
                .toUpperCase()}
            </span>
            <span className="admin-user__details">
              <strong>{profile?.display_name || user?.email}</strong>
              <small>
                {profile?.role === "master_admin" ? "MASTER ADMIN" : "ADMIN"}
              </small>
            </span>
          </div>
          <button
            className="admin-signout"
            disabled={signingOut}
            onClick={handleSignOut}
            type="button"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button
            aria-expanded={navigationOpen}
            aria-controls="admin-sidebar-navigation"
            aria-label={navigationOpen ? "Close menu" : "Open menu"}
            className="admin-menu-toggle"
            onClick={() => setNavigationOpen((open) => !open)}
            type="button"
          >
            <span />
            <span />
          </button>
          <div className="admin-topbar__crumb">
            <span>BLACQVIBES RADIO</span>
            <span aria-hidden="true">/</span>
            <strong>ADMIN WORKSPACE</strong>
          </div>
          <span className="admin-topbar__role">
            {profile?.role === "master_admin" ? "MASTER ADMIN" : "ADMIN"}
          </span>
        </header>

        <main className="admin-content" id="admin-main-content">
          {signOutError && (
            <p className="admin-alert admin-alert--top" role="alert">
              {signOutError}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
