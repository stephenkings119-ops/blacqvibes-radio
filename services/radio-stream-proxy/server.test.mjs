import test from "node:test";
import assert from "node:assert/strict";
import { createStreamProxyServer, NOWPLAYING_PATH, PROXY_PORT, STREAM_PATH } from "./server.mjs";

async function withServer(fetchImpl, run) {
  const server = createStreamProxyServer({ fetchImpl });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try { await run(`http://127.0.0.1:${port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test("only the exact stream path proxies audio and preserves byte ranges", async () => {
  let observedUrl;
  let observedRange;
  await withServer(async (url, options) => {
    observedUrl = url;
    observedRange = options.headers.Range;
    return new Response(Buffer.from([0x49, 0x44, 0x33]), {
      status: 206,
      headers: { "content-type": "audio/mpeg", "content-range": "bytes 0-2/3", "accept-ranges": "bytes" },
    });
  }, async (base) => {
    const response = await fetch(`${base}${STREAM_PATH}`, { headers: { Range: "bytes=0-2" } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-type"), "audio/mpeg");
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.equal(response.headers.get("access-control-allow-private-network"), "true");
    assert.equal(response.headers.get("content-range"), "bytes 0-2/3");
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0x49, 0x44, 0x33]);
    assert.equal(observedUrl, `http://127.0.0.1${STREAM_PATH}`);
    assert.equal(observedRange, "bytes=0-2");
    assert.equal(PROXY_PORT, 4179);
  });
});

test("all other paths, query variants, and methods are denied before upstream access", async () => {
  let upstreamCalls = 0;
  await withServer(async () => { upstreamCalls += 1; return new Response("audio", { headers: { "content-type": "audio/mpeg" } }); }, async (base) => {
    for (const path of ["/", "/admin", "/api/nowplaying/1", "/listen/blacqvibes-radio/other.mp3", `${STREAM_PATH}?download=1`]) {
      assert.equal((await fetch(`${base}${path}`)).status, 404);
    }
    assert.equal((await fetch(`${base}${STREAM_PATH}`, { method: "POST" })).status, 405);
    assert.equal((await fetch(`${base}${STREAM_PATH}`, { headers: { Range: "bytes=0-1,3-4" } })).status, 400);
    assert.equal(upstreamCalls, 0);
  });
});

test("stream answers CORS preflight without touching the upstream", async () => {
  let upstreamCalls = 0;
  await withServer(async () => { upstreamCalls += 1; return new Response("audio", { headers: { "content-type": "audio/mpeg" } }); }, async (base) => {
    const preflight = await fetch(`${base}${STREAM_PATH}`, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.equal(preflight.headers.get("access-control-allow-private-network"), "true");
    assert.match(preflight.headers.get("access-control-allow-methods"), /GET/);
    assert.match(preflight.headers.get("access-control-allow-headers"), /Range/);
    assert.equal(upstreamCalls, 0);
  });
});

test("redirects, non-audio upstreams, and connection failures fail closed", async () => {
  for (const [fetchImpl, expectedStatus] of [
    [async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } }), 502],
    [async () => new Response("dashboard", { status: 200, headers: { "content-type": "text/html" } }), 502],
    [async () => { throw new Error("upstream down"); }, 503],
  ]) {
    await withServer(fetchImpl, async (base) => {
      const response = await fetch(`${base}${STREAM_PATH}`);
      assert.equal(response.status, expectedStatus);
      assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
    });
  }
});

test("only the exact public nowplaying path proxies JSON with CORS", async () => {
  let observedUrl;
  let upstreamCalls = 0;
  const payload = { is_online: true, now_playing: { song: { title: "Song", artist: "Artist" } } };
  await withServer(async (url) => {
    upstreamCalls += 1;
    observedUrl = url;
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  }, async (base) => {
    const response = await fetch(`${base}${NOWPLAYING_PATH}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.equal(response.headers.get("access-control-allow-private-network"), "true");
    assert.deepEqual(await response.json(), payload);
    assert.equal(observedUrl, `http://127.0.0.1${NOWPLAYING_PATH}`);

    assert.equal((await fetch(`${base}${NOWPLAYING_PATH}`, { method: "POST" })).status, 405);
    assert.equal((await fetch(`${base}${NOWPLAYING_PATH}?x=1`)).status, 404);
    const preflight = await fetch(`${base}${NOWPLAYING_PATH}`, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.equal(upstreamCalls, 1);
  });
});

test("nowplaying fails closed on non-JSON or oversized upstream bodies", async () => {
  await withServer(async () => new Response("dashboard", { status: 200, headers: { "content-type": "text/html" } }), async (base) => {
    assert.equal((await fetch(`${base}${NOWPLAYING_PATH}`)).status, 502);
  });
  await withServer(async () => new Response("x".repeat(256 * 1024 + 1), { status: 200, headers: { "content-type": "application/json" } }), async (base) => {
    assert.equal((await fetch(`${base}${NOWPLAYING_PATH}`)).status, 502);
  });
});

test("only station artwork images proxy; other art-like paths stay denied", async () => {
  let upstreamCalls = 0;
  const artPath = "/api/station/blacqvibes-radio/art/abc123-1797110884.jpg";
  await withServer(async () => {
    upstreamCalls += 1;
    return new Response(Buffer.from([0xff, 0xd8, 0xff]), { status: 200, headers: { "content-type": "image/jpeg" } });
  }, async (base) => {
    const response = await fetch(`${base}${artPath}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0xff, 0xd8, 0xff]);

    for (const path of [
      "/api/station/other-station/art/abc123.jpg",
      "/api/station/blacqvibes-radio/art/abc123.html",
      "/api/station/blacqvibes-radio/art/../config",
      "/api/station/blacqvibes-radio/request/1",
    ]) {
      assert.equal((await fetch(`${base}${path}`)).status, 404, path);
    }
    assert.equal(upstreamCalls, 1);
  });
});
