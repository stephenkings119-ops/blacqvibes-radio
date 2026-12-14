import { createServer } from "node:http";
import { Readable } from "node:stream";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const STREAM_PATH = "/listen/blacqvibes-radio/radio.mp3";
export const NOWPLAYING_PATH = "/api/nowplaying/blacqvibes-radio";
export const PROXY_PORT = 4179;
const UPSTREAM_ORIGIN = "http://127.0.0.1";
const UPSTREAM_URL = `${UPSTREAM_ORIGIN}${STREAM_PATH}`;
const ART_PATH_PATTERN = /^\/api\/station\/blacqvibes-radio\/art\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/;
const MAX_METADATA_BYTES = 256 * 1024;

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(message),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(message);
}

function sendCorsPreflight(response, allowedMethods, allowHeaders = "Content-Type") {
  response.writeHead(204, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": allowedMethods.join(", "),
    "Access-Control-Allow-Headers": allowHeaders,
    // Chrome Private Network Access: the public *.ts.net name resolves to a
    // local/Tailscale address for tailnet visitors, so browsers require this
    // opt-in before a public page may load the stream/metadata at all.
    "Access-Control-Allow-Private-Network": "true",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Content-Length": "0",
  });
  response.end();
}

function validRange(value) {
  if (value === undefined) return true;
  return typeof value === "string" && value.length <= 128 && /^bytes=\d*-\d*$/.test(value) && value !== "bytes=-";
}

function requestHasBody(request) {
  return Boolean(
    (request.headers["content-length"] && request.headers["content-length"] !== "0")
    || request.headers["transfer-encoding"],
  );
}

async function readBoundedBody(upstream, maxBytes) {
  if (!upstream.body) return Buffer.alloc(0);
  const reader = upstream.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw Object.assign(new Error("Metadata upstream response is too large."), { code: "metadata_too_large" });
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export function createStreamProxyServer({ fetchImpl = fetch } = {}) {
  return createServer(async (request, response) => {
    const path = request.url || "";
    const isStream = path === STREAM_PATH;
    const isNowPlaying = path === NOWPLAYING_PATH;
    const isArtwork = ART_PATH_PATTERN.test(path);

    if (!isStream && !isNowPlaying && !isArtwork) {
      sendText(response, 404, "Not found\n");
      return;
    }

    const allowedMethods = isNowPlaying ? ["GET", "OPTIONS"] : ["GET", "HEAD", "OPTIONS"];
    if (request.method === "OPTIONS") {
      sendCorsPreflight(response, allowedMethods, isStream ? "Range, If-Range, Content-Type" : "Content-Type");
      return;
    }
    if (!allowedMethods.includes(request.method)) {
      response.setHeader("Allow", allowedMethods.join(", "));
      sendText(response, 405, "Method not allowed\n");
      return;
    }
    if (requestHasBody(request)) {
      sendText(response, 400, "Request body not allowed\n");
      return;
    }
    if (isStream && (!validRange(request.headers.range) || (request.headers["if-range"] && request.headers["if-range"].length > 256))) {
      sendText(response, 400, "Invalid range\n");
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    response.on("close", () => {
      if (!response.writableEnded) controller.abort();
    });

    try {
      if (isNowPlaying) {
        const upstream = await fetchImpl(`${UPSTREAM_ORIGIN}${NOWPLAYING_PATH}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          redirect: "manual",
          signal: controller.signal,
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          await upstream.body?.cancel().catch(() => {});
          clearTimeout(timeout);
          sendText(response, 502, "Metadata upstream returned an unsupported redirect\n");
          return;
        }
        if (upstream.status !== 200) {
          await upstream.body?.cancel().catch(() => {});
          clearTimeout(timeout);
          sendText(response, 503, "Metadata unavailable\n");
          return;
        }
        if (!upstream.headers.get("content-type")?.toLowerCase().includes("application/json")) {
          await upstream.body?.cancel().catch(() => {});
          clearTimeout(timeout);
          sendText(response, 502, "Metadata upstream did not return JSON\n");
          return;
        }

        let body;
        try {
          body = await readBoundedBody(upstream, MAX_METADATA_BYTES);
        } catch (error) {
          clearTimeout(timeout);
          if (!response.headersSent) {
            sendText(response, error.code === "metadata_too_large" ? 502 : 503, error.code === "metadata_too_large" ? "Metadata upstream response is too large\n" : "Metadata unavailable\n");
          }
          return;
        }
        clearTimeout(timeout);

        response.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": body.byteLength,
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Private-Network": "true",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        });
        response.end(body);
        return;
      }

      const headers = {};
      if (isStream && request.headers.range) headers.Range = request.headers.range;
      if (isStream && request.headers["if-range"]) headers["If-Range"] = request.headers["if-range"];
      const upstream = await fetchImpl(isStream ? UPSTREAM_URL : `${UPSTREAM_ORIGIN}${path}`, {
        method: request.method,
        headers,
        redirect: "manual",
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (upstream.status >= 300 && upstream.status < 400) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 502, isStream ? "Stream upstream returned an unsupported redirect\n" : "Artwork upstream returned an unsupported redirect\n");
        return;
      }
      if (upstream.status === 404 || upstream.status === 416) {
        if (upstream.status === 416 && upstream.headers.get("content-range")) {
          response.setHeader("Content-Range", upstream.headers.get("content-range"));
        }
        await upstream.body?.cancel().catch(() => {});
        sendText(response, upstream.status, upstream.status === 404 ? (isStream ? "Stream unavailable\n" : "Artwork unavailable\n") : "Range not satisfiable\n");
        return;
      }
      if (upstream.status !== 200 && upstream.status !== 206) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 503, isStream ? "Stream unavailable\n" : "Artwork unavailable\n");
        return;
      }
      const upstreamContentType = upstream.headers.get("content-type")?.toLowerCase() || "";
      if (isStream && !upstreamContentType.startsWith("audio/")) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 502, "Stream upstream did not return audio\n");
        return;
      }
      if (isArtwork && !/^image\/(jpeg|png|webp|gif)(;|$)/.test(upstreamContentType)) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 502, "Artwork upstream did not return an image\n");
        return;
      }

      const responseHeaders = {
        "Content-Type": upstream.headers.get("content-type"),
        "Cache-Control": isStream ? "no-store" : "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      };
      if (isArtwork || isStream) {
        responseHeaders["Access-Control-Allow-Origin"] = "*";
        responseHeaders["Access-Control-Allow-Private-Network"] = "true";
      }
      for (const name of isStream ? ["accept-ranges", "content-length", "content-range"] : ["content-length"]) {
        const value = upstream.headers.get(name);
        if (value) responseHeaders[name] = value;
      }
      response.writeHead(upstream.status, responseHeaders);
      if (request.method === "HEAD" || !upstream.body) {
        response.end();
        await upstream.body?.cancel().catch(() => {});
        return;
      }
      Readable.fromWeb(upstream.body).on("error", () => response.destroy()).pipe(response);
    } catch {
      clearTimeout(timeout);
      if (!response.headersSent) sendText(response, 503, isNowPlaying ? "Metadata unavailable\n" : isStream ? "Stream unavailable\n" : "Artwork unavailable\n");
      else response.destroy();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = createStreamProxyServer();
  server.listen(PROXY_PORT, "127.0.0.1", () => {
    process.stdout.write(`Radio stream proxy listening on 127.0.0.1:${PROXY_PORT}\n`);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
