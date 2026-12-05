import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { analyticsInternals, createRadioSnapshotCollector, registerAnalyticsRoutes } from "./analytics.js";

async function createFixture({ permissions = [], radio = {}, role = "normal_admin", fetchImpl } = {}) {
  const state = { events: new Map(), rpcCalls: [], counts: [] };
  const adminClient = {
    auth: {
      async getUser(token) {
        return token === "analytics-token" || token === "no-permission-token" || token === "master-token"
          ? { data: { user: { id: "admin-user" } }, error: null }
          : { data: { user: null }, error: new Error("invalid token") };
      },
    },
    from(table) {
      const query = {
        filters: [],
        select(column, options) { query.column = column; query.options = options; return query; },
        eq(column, value) { query.filters.push([column, value]); return query; },
        gt(column, value) { query.filters.push([column, value]); return query; },
        maybeSingle: async () => ({
          data: table === "admin_profiles"
            ? { user_id: "admin-user", role, is_active: true }
            : null,
          error: null,
        }),
        upsert(record) {
          query.record = record;
          query.wasDuplicate = state.events.has(record.event_id);
          if (!query.wasDuplicate) state.events.set(record.event_id, record);
          return query;
        },
        then(resolve, reject) {
          if (table === "admin_permissions") {
            return Promise.resolve({ data: permissions, error: null }).then(resolve, reject);
          }
          state.counts.push({ table, filters: query.filters });
          const filter = query.filters.find(([name]) => name === "status");
          const values = {
            shows: 12,
            podcasts: 4,
            podcast_episodes: 18,
            mixes: 3,
            news_articles: 9,
            presenters: 5,
            show_schedules: 2,
            media_assets: 40,
            contact_messages: 11,
            admin_profiles: 2,
          };
          const count = table === "contact_messages" && filter
            ? ({ new: 2, read: 3, replied: 4, archived: 2 })[filter[1]]
            : values[table] || 0;
          return Promise.resolve({ count, error: null }).then(resolve, reject);
        },
      };
      query.select = (column, options) => {
        query.column = column;
        query.options = options;
        return query;
      };
      query.maybeSingle = async () => {
        if (table === "analytics_page_views") {
          return { data: query.wasDuplicate ? null : { event_id: query.record.event_id }, error: null };
        }
        return {
          data: table === "admin_profiles"
            ? { user_id: "admin-user", role, is_active: true }
            : null,
          error: null,
        };
      };
      return query;
    },
    async rpc(name, params) {
      state.rpcCalls.push({ name, params });
      if (name === "get_radio_listener_stats") return { data: { peakConcurrentListeners: 11, listeningHours: 3.25, listenerTrends: [], lastSnapshotAt: "2026-12-05T11:00:00Z" }, error: null };
      return {
        data: {
          pageViews: 23,
          visitorSessions: 7,
          dailyTrend: [{ date: "2026-12-05", views: 23 }],
          popularPages: [{ path: "/shows", views: 8 }],
          referrers: [{ source: "example.org", views: 4 }],
          devices: [{ device: "mobile", views: 10 }],
        },
        error: null,
      };
    },
  };
  const app = Fastify({ logger: false });
  await app.register(rateLimit, { global: false });
  registerAnalyticsRoutes(app, {
    adminClient,
    config: { azuraCastBaseUrl: "", azuraCastStationId: "", azuraCastApiKey: "", ...radio },
    now: () => new Date("2026-12-05T12:00:00.000Z"),
    fetchImpl: fetchImpl || (async () => new Response(JSON.stringify({
      listeners: { current: 8 },
      now_playing: { song: { title: "Verified Song", artist: "Verified Artist", art: "https://radio.example/art.jpg" }, duration: 240, elapsed: 90 },
      live: { is_live: true },
      station: { is_online: true },
    }), { status: 200 })),
  });
  return { app, state };
}

const auth = { authorization: "Bearer analytics-token" };

test("analytics endpoint denies anonymous and Normal Admins without analytics permission", async () => {
  const { app } = await createFixture();
  try {
    const anonymous = await app.inject({ method: "GET", url: "/v1/analytics" });
    const unauthorized = await app.inject({ method: "GET", url: "/v1/analytics", headers: { authorization: "Bearer no-permission-token" } });
    assert.equal(anonymous.statusCode, 401);
    assert.equal(unauthorized.statusCode, 403);
  } finally {
    await app.close();
  }
});

test("Master Admin can read analytics without a granular permission row", async () => {
  const { app } = await createFixture({ role: "master_admin" });
  try {
    const response = await app.inject({ method: "GET", url: "/v1/analytics?range=30d", headers: { authorization: "Bearer master-token" } });
    assert.equal(response.statusCode, 200);
  } finally {
    await app.close();
  }
});

test("analytics endpoint returns aggregated counts and requested website range for authorized admins", async () => {
  const { app, state } = await createFixture({ permissions: [{ section: "analytics", action: "read" }] });
  try {
    const response = await app.inject({ method: "GET", url: "/v1/analytics?range=7d", headers: auth });
    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.content.publishedShows, 12);
    assert.equal(body.content.publishedEpisodes, 18);
    assert.equal(body.administration.administrators.active, 2);
    assert.equal(body.website.visitorSessions, 7);
    assert.equal(body.radio.status, "not_configured");
    assert.equal(body.radio.currentListeners, null);
    assert.equal(body.contentPopularity.available, false);
    assert.equal(state.rpcCalls[0].name, "get_analytics_page_view_stats");
    assert.equal(state.rpcCalls[0].params.p_since, "2026-11-28T12:00:00.000Z");
  } finally {
    await app.close();
  }
});

test("analytics endpoint rejects unsupported date ranges", async () => {
  const { app } = await createFixture({ permissions: [{ section: "analytics", action: "read" }] });
  try {
    const response = await app.inject({ method: "GET", url: "/v1/analytics?range=365d", headers: auth });
    assert.equal(response.statusCode, 400);
    assert.equal(response.json().code, "invalid_analytics_range");
  } finally {
    await app.close();
  }
});

test("page-view ingestion stores only coarse device and referrer data and deduplicates events", async () => {
  const { app, state } = await createFixture();
  const event = {
    eventId: "4d9a6e4d-d86c-4ed6-91b1-cc8c49de3401",
    sessionId: "91efb452-c94d-41ce-9b25-0318aac680a3",
    pagePath: "/shows/late-night",
  };
  try {
    const headers = {
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile",
      referer: "https://referrer.example/path?tracking=removed",
    };
    const first = await app.inject({ method: "POST", url: "/v1/analytics/page-views", headers, payload: event });
    const duplicate = await app.inject({ method: "POST", url: "/v1/analytics/page-views", headers, payload: event });
    assert.equal(first.statusCode, 202);
    assert.deepEqual(first.json(), { accepted: true, duplicate: false });
    assert.deepEqual(duplicate.json(), { accepted: false, duplicate: true });
    assert.equal(state.events.size, 1);
    const [stored] = state.events.values();
    assert.equal(stored.page_path, "/shows/late-night");
    assert.equal(stored.referrer_host, "referrer.example");
    assert.equal(stored.device_type, "mobile");
    assert.equal("ip" in stored, false);
    assert.equal("user_agent" in stored, false);
  } finally {
    await app.close();
  }
});

test("page-view ingestion rejects admin paths and ignores obvious automated traffic", async () => {
  const { app, state } = await createFixture();
  const event = {
    eventId: "4d9a6e4d-d86c-4ed6-91b1-cc8c49de3401",
    sessionId: "91efb452-c94d-41ce-9b25-0318aac680a3",
    pagePath: "/admin/analytics",
  };
  try {
    const invalidPath = await app.inject({ method: "POST", url: "/v1/analytics/page-views", payload: event });
    assert.equal(invalidPath.statusCode, 400);
    const bot = await app.inject({
      method: "POST",
      url: "/v1/analytics/page-views",
      headers: { "user-agent": "ExampleBot crawler" },
      payload: { ...event, pagePath: "/news" },
    });
    assert.deepEqual(bot.json(), { accepted: false, reason: "automated_traffic" });
    assert.equal(state.events.size, 0);
  } finally {
    await app.close();
  }
});

test("page-view ingestion is rate limited", async () => {
  const { app } = await createFixture();
  try {
    let lastResponse;
    for (let index = 0; index < 121; index += 1) {
      const hex = index.toString(16).padStart(12, "0");
      lastResponse = await app.inject({
        method: "POST",
        url: "/v1/analytics/page-views",
        payload: {
          eventId: `4d9a6e4d-d86c-4ed6-91b1-${hex}`,
          sessionId: "91efb452-c94d-41ce-9b25-0318aac680a3",
          pagePath: "/",
        },
      });
    }
    assert.equal(lastResponse.statusCode, 429);
  } finally {
    await app.close();
  }
});

test("AzuraCast live listener and now-playing values are read only when configured", async () => {
  const { app } = await createFixture({
    permissions: [{ section: "analytics", action: "read" }],
    radio: { azuraCastBaseUrl: "https://radio.example", azuraCastStationId: "station_1", azuraCastApiKey: "server-only-key" },
  });
  try {
    const response = await app.inject({ method: "GET", url: "/v1/analytics?range=30d", headers: auth });
    const body = response.json();
    assert.equal(body.radio.status, "connected");
    assert.equal(body.radio.currentListeners, 8);
    assert.equal(body.radio.currentTrack.title, "Verified Song");
    assert.equal(body.radio.isLive, true);
    assert.equal(body.radio.stationOnline, true);
    assert.equal(body.radio.durationSeconds, 240);
    assert.equal(body.radio.albumArtwork, "https://radio.example/art.jpg");
    assert.equal(JSON.stringify(body).includes("server-only-key"), false);
    assert.equal(body.radio.peakConcurrentListeners, 11);
    assert.equal(body.radio.listeningHours, 3.25);
  } finally {
    await app.close();
  }
});

test("radio endpoint requires analytics permission and returns live plus historical data", async () => {
  const { app } = await createFixture({ permissions: [{ section: "analytics", action: "read" }] });
  try {
    const denied = await app.inject({ method: "GET", url: "/v1/analytics/radio" });
    const allowed = await app.inject({ method: "GET", url: "/v1/analytics/radio", headers: auth });
    assert.equal(denied.statusCode, 401);
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.json().radio.currentListeners, null);
    assert.equal(allowed.json().radio.peakConcurrentListeners, 11);
  } finally { await app.close(); }
});

test("radio endpoint allows Master Admin and rejects a Normal Admin without analytics.read", async () => {
  const { app } = await createFixture({ role: "master_admin" });
  try {
    const master = await app.inject({ method: "GET", url: "/v1/analytics/radio", headers: { authorization: "Bearer master-token" } });
    assert.equal(master.statusCode, 200);
  } finally { await app.close(); }
  const normalFixture = await createFixture();
  try {
    const normal = await normalFixture.app.inject({ method: "GET", url: "/v1/analytics/radio", headers: { authorization: "Bearer no-permission-token" } });
    assert.equal(normal.statusCode, 403);
  } finally { await normalFixture.app.close(); }
});

test("snapshot collector records only connected listener samples and prevents overlap", async () => {
  const calls = [];
  const collector = createRadioSnapshotCollector({
    adminClient: { async rpc(name, params) { calls.push({ name, params }); return { error: null }; } },
    config: { azuraCastBaseUrl: "https://radio.example", azuraCastStationId: "main", azuraCastApiKey: "server-key" },
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Authorization, "Bearer server-key");
      return new Response(JSON.stringify({ listeners: { current: 6 } }), { status: 200 });
    },
  });
  await Promise.all([collector.tick(), collector.tick()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "record_radio_listener_snapshot");
  assert.deepEqual(calls[0].params, { p_station_id: "main", p_current_listeners: 6 });
});

test("radio unavailable and missing configuration never create false readings", async () => {
  let writes = 0;
  const collector = createRadioSnapshotCollector({
    adminClient: { async rpc() { writes += 1; return { error: null }; } },
    config: { azuraCastBaseUrl: "https://radio.example", azuraCastStationId: "station_1" },
    fetchImpl: async () => { throw new Error("network timeout"); },
  });
  await collector.tick();
  assert.equal(writes, 0);
  const missingConfig = createRadioSnapshotCollector({
    adminClient: { async rpc() { writes += 1; return { error: null }; } },
    config: { azuraCastBaseUrl: "", azuraCastStationId: "", azuraCastApiKey: "" },
  });
  await missingConfig.tick();
  assert.equal(writes, 0);
});

test("AzuraCast authentication, missing station, and timeout remain distinct states", async () => {
  for (const [status, name] of [[401, "unauthorized"], [404, "station_unavailable"]]) {
    const { app } = await createFixture({
      permissions: [{ section: "analytics", action: "read" }],
      radio: { azuraCastBaseUrl: "https://radio.example", azuraCastStationId: "main", azuraCastApiKey: "server-key" },
      fetchImpl: async (_url, options) => {
        assert.equal(options.headers.Authorization, "Bearer server-key");
        return new Response("{}", { status });
      },
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/analytics/radio", headers: auth });
      assert.equal(response.json().radio.status, name);
    } finally { await app.close(); }
  }
  const { app } = await createFixture({
    permissions: [{ section: "analytics", action: "read" }],
    radio: { azuraCastBaseUrl: "https://radio.example", azuraCastStationId: "main", azuraCastApiKey: "server-key" },
    fetchImpl: async () => { const error = new Error("timeout"); error.name = "TimeoutError"; throw error; },
  });
  try {
    const response = await app.inject({ method: "GET", url: "/v1/analytics/radio", headers: auth });
    assert.equal(response.json().radio.status, "timeout");
  } finally { await app.close(); }
});

test("analytics page-view validation rejects invalid identifiers and paths", () => {
  assert.throws(() => analyticsInternals.validatePageView({ eventId: "bad", sessionId: "bad", pagePath: "/" }), /valid anonymous analytics event/);
  assert.throws(() => analyticsInternals.validatePageView({
    eventId: "4d9a6e4d-d86c-4ed6-91b1-cc8c49de3401",
    sessionId: "91efb452-c94d-41ce-9b25-0318aac680a3",
    pagePath: "//example.org",
  }), /page path is invalid/);
});
