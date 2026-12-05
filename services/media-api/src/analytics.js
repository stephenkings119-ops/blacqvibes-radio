import { authenticateAdmin } from "./authorization.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RANGES = new Set(["7d", "30d", "90d", "all"]);
const CONTENT_TABLES = [
  ["publishedShows", "shows"],
  ["publishedPodcasts", "podcasts"],
  ["publishedEpisodes", "podcast_episodes"],
  ["publishedMixes", "mixes"],
  ["publishedNews", "news_articles"],
];

function apiError(message, statusCode, code) {
  return Object.assign(new Error(message), { statusCode, code });
}

function classifyDevice(userAgent = "") {
  if (/bot|crawler|spider|headless|curl|wget|python|scrapy/i.test(userAgent)) {
    return "bot";
  }
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return "mobile";
  if (!userAgent) return "unknown";
  return "desktop";
}

function safeReferrerHost(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.hostname.slice(0, 253).toLowerCase() : null;
  } catch {
    return null;
  }
}

function hasControlCharacter(value) {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code <= 31 || code === 127;
  });
}

function validatePageView(body) {
  const eventId = typeof body?.eventId === "string" ? body.eventId : "";
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
  const pagePath = typeof body?.pagePath === "string" ? body.pagePath.trim() : "";
  if (!UUID.test(eventId) || !UUID.test(sessionId)) {
    throw apiError("A valid anonymous analytics event is required.", 400, "invalid_analytics_event");
  }
  if (
    pagePath.length < 1 ||
    pagePath.length > 200 ||
    !pagePath.startsWith("/") ||
    pagePath.startsWith("//") ||
    pagePath.includes("?") ||
    pagePath.includes("#") ||
    hasControlCharacter(pagePath) ||
    pagePath.split("/")[1]?.toLowerCase() === "admin"
  ) {
    throw apiError("The page path is invalid.", 400, "invalid_analytics_path");
  }
  return { eventId, sessionId, pagePath: pagePath === "/" ? "/" : pagePath.replace(/\/+$/, "") };
}

async function countRecords(adminClient, table, status, now) {
  const key = table === "admin_profiles" ? "user_id" : "id";
  let query = adminClient.from(table).select(key, { count: "exact", head: true });
  if (status) query = query.eq("status", status);
  if (table === "contact_messages") query = query.gt("expires_at", now);
  const { count, error } = await query;
  if (error) throw error;
  if (!Number.isSafeInteger(count)) throw new Error(`The ${table} count was not returned.`);
  return count;
}

async function loadAdministrationStats(adminClient, now) {
  const counts = await Promise.all([
    ...CONTENT_TABLES.map(async ([key, table]) => [key, await countRecords(adminClient, table, "published", now)]),
    countRecords(adminClient, "presenters", null, now).then((count) => ["presenters", count]),
    countRecords(adminClient, "show_schedules", null, now).then((count) => ["schedules", count]),
    countRecords(adminClient, "media_assets", null, now).then((count) => ["mediaAssets", count]),
    ...["new", "read", "replied", "archived"].map(async (status) => [
      `contact_${status}`,
      await countRecords(adminClient, "contact_messages", status, now),
    ]),
    countRecords(adminClient, "contact_messages", null, now).then((count) => ["contact_total", count]),
    countRecords(adminClient, "admin_profiles", null, now).then((count) => ["admin_total", count]),
  ]);
  const result = Object.fromEntries(counts);
  const [{ count: activeAdmins, error: activeError }, { count: inactiveAdmins, error: inactiveError }] = await Promise.all([
    adminClient.from("admin_profiles").select("user_id", { count: "exact", head: true }).eq("is_active", true),
    adminClient.from("admin_profiles").select("user_id", { count: "exact", head: true }).eq("is_active", false),
  ]);
  if (activeError) throw activeError;
  if (inactiveError) throw inactiveError;
  result.admin_active = activeAdmins;
  result.admin_inactive = inactiveAdmins;
  return {
    content: {
      publishedShows: result.publishedShows,
      presenters: result.presenters,
      schedules: result.schedules,
      publishedPodcasts: result.publishedPodcasts,
      publishedEpisodes: result.publishedEpisodes,
      publishedMixes: result.publishedMixes,
      publishedNews: result.publishedNews,
    },
    administration: {
      mediaAssets: result.mediaAssets,
      contactMessages: {
        total: result.contact_total,
        new: result.contact_new,
        read: result.contact_read,
        replied: result.contact_replied,
        archived: result.contact_archived,
      },
      administrators: {
        total: result.admin_total,
        active: result.admin_active,
        inactive: result.admin_inactive,
      },
    },
  };
}

function unavailableRadio(status, lastSuccessfulUpdate = null) {
  return {
    status,
    lastSuccessfulUpdate,
    currentListeners: null,
    peakConcurrentListeners: null,
    listeningHours: null,
    listenerTrends: [],
    geography: [],
    devices: [],
    currentTrack: null,
    isLive: null,
    stationOnline: null,
    albumArtwork: null,
    durationSeconds: null,
    elapsedSeconds: null,
  };
}

function createAzuraCastReader(config, fetchImpl, now) {
  let lastSuccessfulUpdate = null;
  return async function getRadioAnalytics() {
    if (!config.azuraCastBaseUrl || !config.azuraCastStationId) {
      return unavailableRadio("not_configured");
    }
    const url = `${config.azuraCastBaseUrl}/api/nowplaying/${encodeURIComponent(config.azuraCastStationId)}`;
    try {
      const headers = { Authorization: `Bearer ${config.azuraCastApiKey}` };
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(5000) });
      if (response.status === 401 || response.status === 403) return unavailableRadio("unauthorized", lastSuccessfulUpdate);
      if (response.status === 404) return unavailableRadio("station_unavailable", lastSuccessfulUpdate);
      if (!response.ok) return unavailableRadio("unavailable", lastSuccessfulUpdate);
      const text = await response.text();
      if (text.length > 256 * 1024) return unavailableRadio("unavailable", lastSuccessfulUpdate);
      const station = JSON.parse(text);
      const current = Number(station?.listeners?.current);
      const song = station?.now_playing?.song;
      lastSuccessfulUpdate = now().toISOString();
      const safeArtwork = typeof song?.art === "string" && /^https:\/\//i.test(song.art) ? song.art.slice(0, 2048) : null;
      const duration = Number(station?.now_playing?.duration);
      const elapsed = Number(station?.now_playing?.elapsed);
      return {
        ...unavailableRadio("connected", lastSuccessfulUpdate),
        currentListeners: Number.isSafeInteger(current) && current >= 0 ? current : null,
        currentTrack: song && typeof song === "object"
          ? {
              artist: typeof song.artist === "string" ? song.artist.slice(0, 160) : "",
              title: typeof song.title === "string" ? song.title.slice(0, 160) : "",
            }
          : null,
        isLive: typeof station?.live?.is_live === "boolean" ? station.live.is_live : null,
        stationOnline: typeof station?.station?.is_online === "boolean" ? station.station.is_online : null,
        albumArtwork: safeArtwork,
        durationSeconds: Number.isFinite(duration) && duration >= 0 ? Math.floor(duration) : null,
        elapsedSeconds: Number.isFinite(elapsed) && elapsed >= 0 ? Math.floor(elapsed) : null,
      };
    } catch (error) {
      return unavailableRadio(error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "unavailable", lastSuccessfulUpdate);
    }
  };
}

function rangeStart(range, currentTime) {
  return range === "all" ? null : new Date(currentTime.getTime() - Number.parseInt(range, 10) * 86400000).toISOString();
}

async function loadRadioHistory(adminClient, since) {
  const { data, error } = await adminClient.rpc("get_radio_listener_stats", { p_since: since });
  if (error) throw error;
  return data || { peakConcurrentListeners: null, listeningHours: null, listenerTrends: [] };
}

export function createRadioSnapshotCollector({ adminClient, config, fetchImpl = fetch, now = () => new Date(), intervalMs = 60_000, log = { warn() {} } }) {
  let timer = null;
  let running = false;
  const getRadio = createAzuraCastReader(config, fetchImpl, now);
  async function tick() {
    if (running || !config.azuraCastBaseUrl || !config.azuraCastStationId) return;
    running = true;
    try {
      const radio = await getRadio();
      if (radio.status !== "connected" || !Number.isSafeInteger(radio.currentListeners)) return;
      const { error } = await adminClient.rpc("record_radio_listener_snapshot", {
        p_station_id: config.azuraCastStationId,
        p_current_listeners: radio.currentListeners,
      });
      if (error) throw error;
    } catch (error) {
      log.warn({ code: error.code || "radio_snapshot_failed" }, "Radio analytics snapshot failed");
    } finally {
      running = false;
    }
  }
  return {
    tick,
    start() {
      if (timer || !config.azuraCastBaseUrl || !config.azuraCastStationId) return;
      void tick();
      timer = setInterval(() => void tick(), intervalMs);
      timer.unref?.();
    },
    stop() { if (timer) clearInterval(timer); timer = null; },
  };
}

export function registerAnalyticsRoutes(app, { adminClient, config, fetchImpl = fetch, now = () => new Date() }) {
  const getRadioAnalytics = createAzuraCastReader(config, fetchImpl, now);

  app.post(
    "/v1/analytics/page-views",
    { bodyLimit: 4096, logLevel: "silent", config: { rateLimit: { max: 120, timeWindow: 60 * 60 * 1000 } } },
    async (request, reply) => {
      const event = validatePageView(request.body);
      const deviceType = classifyDevice(request.headers["user-agent"]);
      if (deviceType === "bot") return reply.code(202).send({ accepted: false, reason: "automated_traffic" });
      const { data, error } = await adminClient
        .from("analytics_page_views")
        .upsert({
          event_id: event.eventId,
          session_id: event.sessionId,
          page_path: event.pagePath,
          referrer_host: safeReferrerHost(request.headers.referer),
          device_type: deviceType,
        }, { onConflict: "event_id", ignoreDuplicates: true })
        .select("event_id")
        .maybeSingle();
      if (error) throw error;
      return reply.code(202).send({ accepted: Boolean(data), duplicate: !data });
    },
  );

  app.get("/v1/analytics", { config: { rateLimit: { max: 60, timeWindow: 60_000 } } }, async (request) => {
    await authenticateAdmin({
      authorization: request.headers.authorization,
      adminClient,
      action: "read",
      section: "analytics",
    });
    const range = request.query.range || "30d";
    if (!RANGES.has(range)) throw apiError("Choose a valid analytics date range.", 400, "invalid_analytics_range");
    const currentTime = now();
    const since = rangeStart(range, currentTime);
    const [{ data: website, error: websiteError }, administration, radio, radioHistory] = await Promise.all([
      adminClient.rpc("get_analytics_page_view_stats", { p_since: since }),
      loadAdministrationStats(adminClient, currentTime.toISOString()),
      getRadioAnalytics(),
      loadRadioHistory(adminClient, since),
    ]);
    if (websiteError) throw websiteError;
    const contentPopularity = {
      available: [website?.popularShows, website?.popularPodcasts, website?.popularEpisodes, website?.popularMixes, website?.popularNews]
        .some((items) => Array.isArray(items) && items.length > 0),
      message: "Published content popularity is based on anonymous detail-page views.",
      shows: website?.popularShows || [],
      podcasts: website?.popularPodcasts || [],
      episodes: website?.popularEpisodes || [],
      mixes: website?.popularMixes || [],
      news: website?.popularNews || [],
      publicationTrends: website?.publicationTrends || [],
    };
    if (!contentPopularity.available) {
      contentPopularity.message = "No published content detail-page views have been recorded for this period yet.";
    }
    return {
      generatedAt: currentTime.toISOString(),
      range,
      website: website || { pageViews: 0, visitorSessions: 0, dailyTrend: [], popularPages: [], referrers: [], devices: [] },
      ...administration,
      radio: { ...radio, ...radioHistory },
      contentPopularity,
    };
  });

  app.get("/v1/analytics/radio", { config: { rateLimit: { max: 60, timeWindow: 60_000 } } }, async (request) => {
    await authenticateAdmin({ authorization: request.headers.authorization, adminClient, action: "read", section: "analytics" });
    const range = request.query.range || "30d";
    if (!RANGES.has(range)) throw apiError("Choose a valid analytics date range.", 400, "invalid_analytics_range");
    const [radio, history] = await Promise.all([getRadioAnalytics(), loadRadioHistory(adminClient, rangeStart(range, now()))]);
    return { radio: { ...radio, ...history } };
  });
}

export const analyticsInternals = { classifyDevice, safeReferrerHost, validatePageView, rangeStart };
