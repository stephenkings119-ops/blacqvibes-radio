import os from "node:os";

const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const AUDIO_MAX_BYTES = 200 * 1024 * 1024;

function required(value, name) {
  const normalized = value?.trim();
  if (!normalized) {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return normalized;
}

function positiveInteger(value, fallback, name) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

export function loadConfig(env = process.env) {
  const supabaseUrl = required(env.SUPABASE_URL, "SUPABASE_URL").replace(/\/+$/, "");
  const publishableKey = required(
    env.SUPABASE_PUBLISHABLE_KEY,
    "SUPABASE_PUBLISHABLE_KEY",
  );
  const serviceRoleKey = required(
    env.SUPABASE_SERVICE_ROLE_KEY,
    "SUPABASE_SERVICE_ROLE_KEY",
  );
  const allowedOrigins = required(env.ALLOWED_ORIGINS, "ALLOWED_ORIGINS")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length === 0) {
    throw new Error("ALLOWED_ORIGINS must contain at least one origin.");
  }

  const parsedSupabaseUrl = new URL(supabaseUrl);
  if (
    env.NODE_ENV === "production" &&
    parsedSupabaseUrl.protocol !== "https:"
  ) {
    throw new Error("SUPABASE_URL must use HTTPS in production.");
  }

  const azuraCastBaseUrl = env.AZURACAST_BASE_URL?.trim().replace(/\/+$/, "") || "";
  const azuraCastStationId = env.AZURACAST_STATION_ID?.trim() || "";
  const azuraCastApiKey = env.AZURACAST_API_KEY?.trim() || "";
  if (Boolean(azuraCastBaseUrl) !== Boolean(azuraCastStationId)) {
    throw new Error("AZURACAST_BASE_URL and AZURACAST_STATION_ID must be configured together.");
  }
  if (azuraCastBaseUrl) {
    let parsedAzuraCastUrl;
    try {
      parsedAzuraCastUrl = new URL(azuraCastBaseUrl);
    } catch {
      throw new Error("AZURACAST_BASE_URL must be a valid HTTP(S) URL.");
    }
    if (!["http:", "https:"].includes(parsedAzuraCastUrl.protocol) || parsedAzuraCastUrl.username || parsedAzuraCastUrl.password || parsedAzuraCastUrl.search || parsedAzuraCastUrl.hash) {
      throw new Error("AZURACAST_BASE_URL must be an HTTP(S) origin or base path without credentials, query, or fragment.");
    }
    if (env.NODE_ENV === "production" && parsedAzuraCastUrl.protocol !== "https:") {
      throw new Error("AZURACAST_BASE_URL must use HTTPS in production.");
    }
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(azuraCastStationId)) {
      throw new Error("AZURACAST_STATION_ID has an invalid format.");
    }
    if (!azuraCastApiKey) {
      throw new Error("AZURACAST_API_KEY is required when AzuraCast is configured.");
    }
  } else if (azuraCastApiKey) {
    throw new Error("AZURACAST_API_KEY requires AZURACAST_BASE_URL and AZURACAST_STATION_ID.");
  }

  const maxConcurrentUploads = positiveInteger(
    env.MAX_CONCURRENT_UPLOADS,
    2,
    "MAX_CONCURRENT_UPLOADS",
  );
  if (maxConcurrentUploads > 8) {
    throw new Error("MAX_CONCURRENT_UPLOADS cannot exceed 8.");
  }
  const contactRateLimitMax = positiveInteger(env.CONTACT_RATE_LIMIT_MAX, 5, "CONTACT_RATE_LIMIT_MAX");
  const contactRateLimitWindowSeconds = positiveInteger(
    env.CONTACT_RATE_LIMIT_WINDOW_SECONDS,
    3600,
    "CONTACT_RATE_LIMIT_WINDOW_SECONDS",
  );
  if (contactRateLimitMax > 1000 || contactRateLimitWindowSeconds > 86400) {
    throw new Error("Contact rate-limit settings exceed the database function limits.");
  }

  return {
    allowedOrigins,
    azuraCastApiKey,
    azuraCastBaseUrl,
    azuraCastStationId,
    audioMaxBytes: AUDIO_MAX_BYTES,
    contactRateLimitMax,
    contactRateLimitWindowSeconds,
    imageMaxBytes: IMAGE_MAX_BYTES,
    logLevel: env.LOG_LEVEL || "info",
    maxConcurrentUploads,
    requestTimeoutMs: positiveInteger(
      env.REQUEST_TIMEOUT_MS,
      15 * 60 * 1000,
      "REQUEST_TIMEOUT_MS",
    ),
    port: positiveInteger(env.PORT, 4010, "PORT"),
    rateLimitMax: positiveInteger(env.RATE_LIMIT_MAX, 8, "RATE_LIMIT_MAX"),
    rateLimitWindowMs: positiveInteger(
      env.RATE_LIMIT_WINDOW_MS,
      60 * 60 * 1000,
      "RATE_LIMIT_WINDOW_MS",
    ),
    storageUploadUrl: `${supabaseUrl}/storage/v1/upload/resumable`,
    supabaseUrl,
    publishableKey,
    serviceRoleKey,
    tempUploadDir: env.TEMP_UPLOAD_DIR?.trim() || os.tmpdir(),
  };
}
