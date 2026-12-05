import { useEffect, useState } from "react";
import { getAdminAnalytics, getAdminRadioAnalytics } from "../analytics/analyticsApi";
import { useAdminAuth } from "./adminAuthContext";
import "./admin-analytics.css";

const ranges = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["90d", "90 days"],
  ["all", "All retained (90 days)"],
];

function displayCount(value) {
  return Number.isSafeInteger(value) ? value.toLocaleString() : "No data yet";
}

function displayHours(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} hrs` : "No data yet";
}

function SummaryCard({ label, value, note }) {
  return (
    <article className="analytics-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </article>
  );
}

function DataList({ rows, label, nameKey, valueKey }) {
  if (!rows?.length) return <p className="analytics-empty">No data yet for this range.</p>;
  return (
    <ul className="analytics-data-list" aria-label={label}>
      {rows.map((row, index) => (
        <li key={`${row[nameKey]}-${index}`}>
          <span>{row[nameKey]}</span>
          <strong>{displayCount(row[valueKey])}</strong>
        </li>
      ))}
    </ul>
  );
}

function DailyTrend({ rows, granularity }) {
  if (!rows?.length) return <p className="analytics-empty">No page-view trend data yet.</p>;
  const maximum = Math.max(...rows.map((row) => row.views), 1);
  return (
    <div className="analytics-trend" role="img" aria-label="Daily website page views">
      {rows.map((row) => (
        <div className="analytics-trend__column" key={row.date}>
          <span className="analytics-trend__value">{row.views}</span>
          <span className="analytics-trend__bar-wrap">
            <span className="analytics-trend__bar" style={{ height: `${Math.max((row.views / maximum) * 100, 2)}%` }} />
          </span>
          <span className="analytics-trend__date">{granularity === "monthly" ? row.date.slice(2) : row.date.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

function groupTrend(rows, granularity) {
  const grouped = new Map();
  for (const row of rows || []) {
    let label = row.date;
    if (granularity === "weekly") {
      const date = new Date(`${row.date}T00:00:00.000Z`);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      label = date.toISOString().slice(0, 10);
    } else if (granularity === "monthly") {
      label = row.date.slice(0, 7);
    }
    grouped.set(label, (grouped.get(label) || 0) + row.views);
  }
  return [...grouped].map(([date, views]) => ({ date, views }));
}

function groupRadioTrend(rows, granularity) {
  const grouped = new Map();
  for (const row of rows || []) {
    let label = row.date;
    if (granularity === "weekly") {
      const date = new Date(`${row.date}T00:00:00.000Z`);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      label = date.toISOString().slice(0, 10);
    } else if (granularity === "monthly") label = row.date.slice(0, 7);
    const entry = grouped.get(label) || { date: label, views: 0, hours: 0, days: 0 };
    entry.views += Number(row.averageConcurrentListeners) || 0;
    entry.hours += Number(row.estimatedListeningHours) || 0;
    entry.days += 1;
    grouped.set(label, entry);
  }
  return [...grouped.values()].map(({ days, ...row }) => ({ ...row, views: Math.round(row.views / days) }));
}

function PublicationTrend({ rows }) {
  if (!rows?.length) return <p className="analytics-empty">No publication trend data yet.</p>;
  return (
    <ul className="analytics-data-list" aria-label="Content publication trend">
      {rows.slice(-12).reverse().map((row) => (
        <li key={`${row.date}-${row.section}`}><span>{row.date} · {row.section}</span><strong>{displayCount(row.count)}</strong></li>
      ))}
    </ul>
  );
}

export default function AdminAnalyticsPage() {
  const { profile } = useAdminAuth();
  const [range, setRange] = useState("30d");
  const [granularity, setGranularity] = useState("daily");
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [radioRefreshError, setRadioRefreshError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await getAdminAnalytics(range);
        if (active) setAnalytics(result);
      } catch (loadError) {
        if (active) setError(loadError.message || "Analytics could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [range, reloadKey]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const radio = await getAdminRadioAnalytics(range);
        if (active) {
          setAnalytics((current) => current ? { ...current, radio } : current);
          setRadioRefreshError("");
        }
      } catch (refreshError) {
        if (active) setRadioRefreshError(refreshError.message || "Live radio status could not be refreshed.");
      }
    };
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [range]);

  const content = analytics?.content || {};
  const administration = analytics?.administration || {};
  const radio = analytics?.radio || {};
  const website = analytics?.website || {};
  const contentPopularity = analytics?.contentPopularity || {};
  const radioConnected = radio.status === "connected";
  const radioStatusLabel = {
    connected: "AZURACAST CONNECTED",
    not_configured: "AZURACAST NOT CONFIGURED",
    unauthorized: "AZURACAST AUTHENTICATION FAILED",
    station_unavailable: "AZURACAST STATION NOT FOUND",
    timeout: "AZURACAST TIMED OUT",
    unavailable: "AZURACAST UNAVAILABLE",
  }[radio.status] || "AZURACAST STATUS UNKNOWN";

  return (
    <div className="admin-page admin-analytics">
      <header className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">OVERVIEW / PERFORMANCE</span>
          <h1>Analytics</h1>
          <p>Verified station, website, content and administration statistics.</p>
        </div>
        <label className="analytics-range">
          <span>DATE RANGE</span>
          <select disabled={loading} onChange={(event) => setRange(event.target.value)} value={range}>
            {ranges.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </header>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={() => setReloadKey((key) => key + 1)} type="button">Retry</button>
        </div>
      )}

      {loading && <p className="analytics-loading" aria-live="polite">Loading analytics…</p>}

      {!loading && analytics && (
        <>
          <section className="analytics-section" aria-labelledby="analytics-summary-title">
            <div className="analytics-section__heading">
              <div><span className="admin-eyebrow">LIVE AND RECENT</span><h2 id="analytics-summary-title">Station overview</h2></div>
              <span className={`analytics-status analytics-status--${radio.status}`}>{radioStatusLabel}</span>
            </div>
            <div className="analytics-stat-grid">
              <SummaryCard label="Current listeners" value={radioConnected ? displayCount(radio.currentListeners) : "Not connected"} />
              <SummaryCard label="Peak observed concurrent listeners" value={displayCount(radio.peakConcurrentListeners)} note="Observed in one-minute snapshots." />
              <SummaryCard label="Estimated listening hours" value={displayHours(radio.listeningHours)} note="Trapezoid estimate from listener snapshots." />
              <SummaryCard label="Visitor sessions" value={displayCount(website.visitorSessions)} note="90 days retained; anonymous per-tab sessions, not unique people." />
              <SummaryCard label="Page views" value={displayCount(website.pageViews)} />
            </div>
            {radioConnected && (
              <div className="analytics-radio-detail">
                <div><span>NOW PLAYING</span><strong>{radio.currentTrack?.title || "Track unavailable"}</strong><small>{radio.currentTrack?.artist || "Artist unavailable"}</small></div>
                <div><span>PLAYBACK STATUS</span><strong>{radio.isLive === true ? "Live broadcast" : radio.isLive === false ? "AutoDJ / scheduled" : "Status unavailable"}</strong></div>
                <div><span>LAST SUCCESSFUL UPDATE</span><strong>{radio.lastSuccessfulUpdate ? new Date(radio.lastSuccessfulUpdate).toLocaleString() : "No update yet"}</strong></div>
                <div><span>STATION / STREAM STATUS</span><strong>{radio.stationOnline === true ? "Online" : radio.stationOnline === false ? "Offline" : "Unavailable"}</strong></div>
                <div><span>TRACK TIME</span><strong>{radio.elapsedSeconds == null ? "Unavailable" : `${Math.floor(radio.elapsedSeconds / 60)}:${String(radio.elapsedSeconds % 60).padStart(2, "0")}${radio.durationSeconds == null ? "" : ` / ${Math.floor(radio.durationSeconds / 60)}:${String(radio.durationSeconds % 60).padStart(2, "0")}`}`}</strong></div>
                {radio.albumArtwork && <img className="analytics-radio-artwork" src={radio.albumArtwork} alt="Current track artwork" referrerPolicy="no-referrer" />}
              </div>
            )}
            {!radioConnected && <p className="analytics-note">{radio.status === "not_configured" ? "Configure the AzuraCast server variables to enable live radio statistics." : `AzuraCast is temporarily unavailable. Last successful sync: ${radio.lastSuccessfulUpdate || radio.lastSnapshotAt || "none yet"}.`}</p>}
            {radioRefreshError && <p className="analytics-note" role="status">{radioRefreshError}</p>}
            <div className="analytics-panel-grid">
              <article className="analytics-panel analytics-panel--wide">
                <div className="analytics-panel__heading"><h3>Average concurrent listeners by {granularity === "daily" ? "day" : granularity === "weekly" ? "week" : "month"}</h3></div>
                <DailyTrend granularity={granularity} rows={groupRadioTrend(radio.listenerTrends, granularity)} />
              </article>
              <article className="analytics-panel"><h3>Historical peak periods</h3><DataList rows={[...(radio.listenerTrends || [])].sort((a, b) => b.peakConcurrentListeners - a.peakConcurrentListeners).slice(0, 7)} label="Peak listener periods" nameKey="date" valueKey="peakConcurrentListeners" /></article>
            </div>
            <p className="analytics-note">Daily, weekly and monthly values use one-minute concurrent-listener snapshots. Listening hours are estimated by trapezoid integration between adjacent snapshots (maximum 3 minute gap); longer gaps contribute zero. Peak is observed, not guaranteed to capture unsampled spikes. These are not unique listeners. {radio.lastSnapshotAt ? `Last snapshot: ${new Date(radio.lastSnapshotAt).toLocaleString()}.` : "No snapshots recorded yet."}</p>
          </section>

          <section className="analytics-section" aria-labelledby="analytics-website-title">
            <div className="analytics-section__heading"><div><span className="admin-eyebrow">PRIVACY-CONSCIOUS WEBSITE ANALYTICS</span><h2 id="analytics-website-title">Website activity</h2></div></div>
            <div className="analytics-panel-grid">
              <article className="analytics-panel analytics-panel--wide">
                <div className="analytics-panel__heading"><h3>Page views by {granularity === "daily" ? "day" : granularity === "weekly" ? "week" : "month"}</h3><label><span>GROUP BY</span><select onChange={(event) => setGranularity(event.target.value)} value={granularity}><option value="daily">Day</option><option value="weekly">Week</option><option value="monthly">Month</option></select></label></div>
                <DailyTrend granularity={granularity} rows={groupTrend(website.dailyTrend, granularity)} />
              </article>
              <article className="analytics-panel"><h3>Popular pages</h3><DataList rows={website.popularPages} label="Popular pages" nameKey="path" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Referring sites</h3><DataList rows={website.referrers} label="Referring sites" nameKey="source" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Devices</h3><DataList rows={website.devices} label="Device categories" nameKey="device" valueKey="views" /></article>
            </div>
          </section>

          <section className="analytics-section" aria-labelledby="analytics-content-title">
            <div className="analytics-section__heading"><div><span className="admin-eyebrow">PUBLISHED CONTENT</span><h2 id="analytics-content-title">Content totals</h2></div></div>
            <div className="analytics-stat-grid">
              <SummaryCard label="Published shows" value={displayCount(content.publishedShows)} />
              <SummaryCard label="Presenters" value={displayCount(content.presenters)} />
              <SummaryCard label="Published podcasts" value={displayCount(content.publishedPodcasts)} />
              <SummaryCard label="Published episodes" value={displayCount(content.publishedEpisodes)} />
              <SummaryCard label="Published mixes" value={displayCount(content.publishedMixes)} />
              <SummaryCard label="Published news" value={displayCount(content.publishedNews)} />
              <SummaryCard label="Schedules" value={displayCount(content.schedules)} />
            </div>
            <div className="analytics-panel-grid">
              <article className="analytics-panel"><h3>Most viewed shows</h3><DataList rows={contentPopularity.shows} label="Most viewed shows" nameKey="title" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Most viewed podcasts</h3><DataList rows={contentPopularity.podcasts} label="Most viewed podcasts" nameKey="title" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Most viewed episodes</h3><DataList rows={contentPopularity.episodes} label="Most viewed episodes" nameKey="title" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Most viewed mixes</h3><DataList rows={contentPopularity.mixes} label="Most viewed mixes" nameKey="title" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Most viewed news</h3><DataList rows={contentPopularity.news} label="Most viewed news" nameKey="title" valueKey="views" /></article>
              <article className="analytics-panel"><h3>Publication activity</h3><PublicationTrend rows={contentPopularity.publicationTrends} /></article>
            </div>
            {!contentPopularity.available && <p className="analytics-note">{contentPopularity.message}</p>}
          </section>

          <section className="analytics-section" aria-labelledby="analytics-admin-title">
            <div className="analytics-section__heading"><div><span className="admin-eyebrow">ADMINISTRATION</span><h2 id="analytics-admin-title">Workspace totals</h2></div></div>
            <div className="analytics-stat-grid">
              <SummaryCard label="Media assets" value={displayCount(administration.mediaAssets)} />
              <SummaryCard label="Contact messages" value={displayCount(administration.contactMessages?.total)} note={`New ${displayCount(administration.contactMessages?.new)} · Read ${displayCount(administration.contactMessages?.read)} · Replied ${displayCount(administration.contactMessages?.replied)} · Archived ${displayCount(administration.contactMessages?.archived)}`} />
              <SummaryCard label="Admin users" value={displayCount(administration.administrators?.total)} note={`Active ${displayCount(administration.administrators?.active)} · Inactive ${displayCount(administration.administrators?.inactive)}`} />
            </div>
          </section>

          <footer className="analytics-footer"><span>BLACQVIBES RADIO / ANALYTICS</span><span>{profile?.role === "master_admin" ? "MASTER ADMIN ACCESS" : "ANALYTICS READ ACCESS"}</span></footer>
        </>
      )}
    </div>
  );
}
