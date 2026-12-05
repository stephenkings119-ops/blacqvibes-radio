import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.js";

const validEnv = {
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "local-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "local-service-role-key",
  ALLOWED_ORIGINS: "http://localhost:5173",
};

test("loadConfig requires server-side Supabase keys and allowed origins", () => {
  assert.throws(
    () => loadConfig({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: "" }),
    /SUPABASE_SERVICE_ROLE_KEY/,
  );
  assert.throws(
    () => loadConfig({ ...validEnv, ALLOWED_ORIGINS: "" }),
    /ALLOWED_ORIGINS/,
  );
});

test("loadConfig uses exact image and audio byte limits", () => {
  const config = loadConfig(validEnv);
  assert.equal(config.imageMaxBytes, 10 * 1024 * 1024);
  assert.equal(config.audioMaxBytes, 200 * 1024 * 1024);
  assert.equal(config.requestTimeoutMs, 15 * 60 * 1000);
});

test("loadConfig rejects unsafe production Supabase URLs", () => {
  assert.throws(
    () => loadConfig({ ...validEnv, NODE_ENV: "production" }),
    /must use HTTPS/,
  );
});

test("AzuraCast configuration is optional and remains server-only", () => {
  const config = loadConfig(validEnv);
  assert.equal(config.azuraCastBaseUrl, "");
  assert.equal(config.azuraCastStationId, "");
  assert.equal(config.azuraCastApiKey, "");
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_BASE_URL: "https://radio.example" }), /must be configured together/);
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_API_KEY: "secret" }), /requires AZURACAST_BASE_URL/);
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_BASE_URL: "https://radio.example", AZURACAST_STATION_ID: "main" }), /AZURACAST_API_KEY is required/);
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_BASE_URL: "https://user:pass@radio.example", AZURACAST_STATION_ID: "main" }), /without credentials/);
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_BASE_URL: "https://radio.example", AZURACAST_STATION_ID: "../admin" }), /invalid format/);
  assert.throws(() => loadConfig({ ...validEnv, AZURACAST_BASE_URL: "http://radio.example", AZURACAST_STATION_ID: "main", NODE_ENV: "production" }), /must use HTTPS/);
  const configured = loadConfig({ ...validEnv, AZURACAST_BASE_URL: "https://radio.example/base", AZURACAST_STATION_ID: "main", AZURACAST_API_KEY: "server-key" });
  assert.equal(configured.azuraCastBaseUrl, "https://radio.example/base");
  assert.equal(configured.azuraCastStationId, "main");
  assert.equal(configured.azuraCastApiKey, "server-key");
});
