import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAdminAuth } from "./adminAuthContext";
import { getDashboardSummary } from "./adminDashboardRepository";
import { getAdminNavigation } from "./adminNavigation";
import { getAdminAnalytics } from "../analytics/analyticsApi";

export default function AdminDashboardPage() {
  const { permissions, profile, user } = useAdminAuth();
  const [summary, setSummary] = useState([
    { label: "Shows", count: null },
    { label: "Podcast episodes", count: null },
    { label: "Mixes", count: null },
    { label: "News articles", count: null },
  ]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const isMaster = profile?.role === "master_admin";
  const canViewAnalytics = isMaster || permissions.some(
    (permission) => permission.section === "analytics" && ["read", "manage"].includes(permission.action),
  );
  const navigation = getAdminNavigation(profile, permissions).filter(
    (item) => item.to !== "/admin/dashboard",
  );
  const hasVisibleCounts = summary.some((item) => item.count !== null);
  const hasContentRecords = summary.some(
    (item) => typeof item.count === "number" && item.count > 0,
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await getDashboardSummary({ isMaster, permissions });
        if (active) setSummary(result);
      } catch (loadError) {
        if (active) {
          setError(loadError.message || "Could not load the dashboard summary.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [isMaster, permissions, reloadKey]);

  useEffect(() => {
    if (!canViewAnalytics) return undefined;
    let active = true;
    async function loadAnalytics() {
      setAnalyticsLoading(true);
      setAnalyticsError("");
      try {
        const result = await getAdminAnalytics("all");
        if (active) setAnalytics(result);
      } catch (loadError) {
        if (active) setAnalyticsError(loadError.message || "Analytics are unavailable.");
      } finally {
        if (active) setAnalyticsLoading(false);
      }
    }
    void loadAnalytics();
    return () => { active = false; };
  }, [canViewAnalytics, reloadKey]);

  const analyticsCards = analytics ? [
    { label: "Current live listeners", count: analytics.radio.status === "connected" ? analytics.radio.currentListeners ?? "No data yet" : "Not connected" },
    { label: "Peak concurrent listeners", count: "No data yet" },
    { label: "Listening hours", count: "No data yet" },
    { label: "Website visitor sessions (90 days)", count: analytics.website.visitorSessions },
    { label: "Website page views (90 days)", count: analytics.website.pageViews },
    { label: "Published shows", count: analytics.content.publishedShows },
    { label: "Presenters", count: analytics.content.presenters },
    { label: "Published podcasts", count: analytics.content.publishedPodcasts },
    { label: "Published episodes", count: analytics.content.publishedEpisodes },
    { label: "Published mixes", count: analytics.content.publishedMixes },
    { label: "Published news", count: analytics.content.publishedNews },
    { label: "Media assets", count: analytics.administration.mediaAssets },
    { label: "Contact messages", count: analytics.administration.contactMessages.total },
    { label: "Admin users", count: analytics.administration.administrators.total },
  ] : [];

  return (
    <div className="admin-page">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">OVERVIEW / YOUR STATION</span>
          <h1>Dashboard</h1>
          <p>
            Welcome back, {profile?.display_name || user?.email}. Here’s your
            content overview.
          </p>
        </div>
        <span className="admin-live-badge">
          <i aria-hidden="true" />
          ADMIN SESSION ACTIVE
        </span>
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button
            className="admin-text-button"
            onClick={() => setReloadKey((key) => key + 1)}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      <section aria-label="Content totals" className="admin-stat-grid">
        {summary.map((item, index) => (
          <article className="admin-stat-card" key={item.label}>
            <span className="admin-stat-card__index">
              0{index + 1} / CONTENT
            </span>
            <strong className="admin-stat-card__value">
              {loading ? "…" : item.count === null ? "Restricted" : item.count}
            </strong>
            <span className="admin-stat-card__label">{item.label}</span>
          </article>
        ))}
      </section>

      {canViewAnalytics && (
        <section aria-label="Analytics overview" className="admin-dashboard-analytics">
          <div className="admin-dashboard-analytics__heading">
            <div><span className="admin-eyebrow">STATION STATISTICS</span><h2>Analytics overview</h2></div>
            <Link to="/admin/analytics">OPEN ANALYTICS <span aria-hidden="true">â†—</span></Link>
          </div>
          {analyticsError && <p className="admin-alert" role="alert">{analyticsError}</p>}
          <div className="admin-stat-grid">
            {analyticsCards.map((item) => (
              <article className="admin-stat-card" key={item.label}>
                <span className="admin-stat-card__index">STATION / ANALYTICS</span>
                <strong className="admin-stat-card__value">
                  {analyticsLoading ? "â€¦" : typeof item.count === "number" ? item.count.toLocaleString() : item.count}
                </strong>
                <span className="admin-stat-card__label">{item.label}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {!loading && !error && hasVisibleCounts && !hasContentRecords && (
        <div className="admin-card admin-card--notice" role="status">
          <span className="admin-eyebrow">EMPTY WORKSPACE</span>
          <h2>No records are available in the sections summarized here.</h2>
          <p>
            Counts reflect records visible to your account. Content tools are
            available only in sections enabled by your permissions.
          </p>
        </div>
      )}

      <section className="admin-dashboard-grid">
        <div className="admin-card admin-card--welcome">
          <div>
            <span className="admin-eyebrow">CONTENT WORKSPACE</span>
            <h2>Manage the station, one story at a time.</h2>
            <p>
              Use the sections available to your account. Access to content and
              actions is enforced by Supabase permissions.
            </p>
          </div>
          <span className="admin-card__watermark" aria-hidden="true">B</span>
        </div>
        <div className="admin-card admin-card--quicklinks">
          <span className="admin-eyebrow">QUICK ACCESS</span>
          <h2>Your sections</h2>
          {navigation.length > 0 ? (
            <ul>
              {navigation.slice(0, 5).map((item) => (
                <li key={item.to}>
                  <Link to={item.to}>
                    <span>{item.label}</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-muted">
              No content sections are assigned to this account yet.
            </p>
          )}
        </div>
      </section>

      <div className="admin-page__footer">
        <span>BLACQVIBES RADIO</span>
        <span>Secure content administration</span>
      </div>
    </div>
  );
}
