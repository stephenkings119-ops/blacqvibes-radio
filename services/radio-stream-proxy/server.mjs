import { createServer } from "node:http";
import { Readable } from "node:stream";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const STREAM_PATH = "/listen/blacqvibes-radio/radio.mp3";
export const PROXY_PORT = 4179;
const UPSTREAM_URL = `http://127.0.0.1${STREAM_PATH}`;

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(message),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(message);
}

function validRange(value) {
  if (value === undefined) return true;
  return typeof value === "string" && value.length <= 128 && /^bytes=\d*-\d*$/.test(value) && value !== "bytes=-";
}

export function createStreamProxyServer({ fetchImpl = fetch } = {}) {
  return createServer(async (request, response) => {
    if (request.url !== STREAM_PATH) {
      sendText(response, 404, "Not found\n");
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      sendText(response, 405, "Method not allowed\n");
      return;
    }
    if ((request.headers["content-length"] && request.headers["content-length"] !== "0") || request.headers["transfer-encoding"]) {
      sendText(response, 400, "Request body not allowed\n");
      return;
    }
    if (!validRange(request.headers.range) || (request.headers["if-range"] && request.headers["if-range"].length > 256)) {
      sendText(response, 400, "Invalid range\n");
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    response.on("close", () => {
      if (!response.writableEnded) controller.abort();
    });
    try {
      const headers = {};
      if (request.headers.range) headers.Range = request.headers.range;
      if (request.headers["if-range"]) headers["If-Range"] = request.headers["if-range"];
      const upstream = await fetchImpl(UPSTREAM_URL, {
        method: request.method,
        headers,
        redirect: "manual",
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (upstream.status >= 300 && upstream.status < 400) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 502, "Stream upstream returned an unsupported redirect\n");
        return;
      }
      if (upstream.status === 404 || upstream.status === 416) {
        if (upstream.status === 416 && upstream.headers.get("content-range")) {
          response.setHeader("Content-Range", upstream.headers.get("content-range"));
        }
        await upstream.body?.cancel().catch(() => {});
        sendText(response, upstream.status, upstream.status === 404 ? "Stream unavailable\n" : "Range not satisfiable\n");
        return;
      }
      if (upstream.status !== 200 && upstream.status !== 206) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 503, "Stream unavailable\n");
        return;
      }
      if (!upstream.headers.get("content-type")?.toLowerCase().startsWith("audio/")) {
        await upstream.body?.cancel().catch(() => {});
        sendText(response, 502, "Stream upstream did not return audio\n");
        return;
      }

      const responseHeaders = {
        "Content-Type": upstream.headers.get("content-type"),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      };
      for (const name of ["accept-ranges", "content-length", "content-range"]) {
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
      if (!response.headersSent) sendText(response, 503, "Stream unavailable\n");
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
