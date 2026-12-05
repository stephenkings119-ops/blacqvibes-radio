import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { RequestLimiter } from "./limiter.js";

function createFakeAdminClient({ permissions = [], active = true } = {}) {
  return {
    auth: {
      async getUser(token) {
        return token === "valid-token"
          ? { data: { user: { id: "admin-1" } }, error: null }
          : { data: { user: null }, error: new Error("invalid token") };
      },
    },
    from(table) {
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        async maybeSingle() {
          return {
            data:
              table === "admin_profiles"
                ? {
                    user_id: "admin-1",
                    role: "admin",
                    is_active: active,
                  }
                : null,
            error: null,
          };
        },
        then(resolve, reject) {
          return Promise.resolve({
            data:
              table === "admin_permissions"
                ? permissions
                : [],
            error: null,
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test("upload route rejects unauthenticated users before any Storage operation", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "blacq-media-app-test-"));
  const config = {
    supabaseUrl: "http://127.0.0.1:54321",
    publishableKey: "local-publishable-key",
    serviceRoleKey: "local-service-role-key",
    allowedOrigins: ["http://localhost:5173"],
    imageMaxBytes: 10 * 1024 * 1024,
    audioMaxBytes: 200 * 1024 * 1024,
    logLevel: "silent",
    maxConcurrentUploads: 1,
    requestTimeoutMs: 900_000,
    rateLimitMax: 2,
    rateLimitWindowMs: 60_000,
    tempUploadDir: tempRoot,
    storageUploadUrl: "http://127.0.0.1:54321/storage/v1/upload/resumable",
  };
  const app = await createApp({
    config,
    adminClient: createFakeAdminClient(),
    limiter: new RequestLimiter({
      limit: 2,
      windowMs: 60_000,
      maxConcurrent: 1,
    }),
  });

  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/media/uploads",
      headers: {
        "content-type": "application/octet-stream",
        "idempotency-key": "test-key-00000001",
        "x-media-kind": "image",
      },
      payload: "",
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().code, "missing_bearer_token");
  } finally {
    await app.close();
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("upload route rejects admins without media.create permission", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "blacq-media-app-test-"));
  const config = {
    supabaseUrl: "http://127.0.0.1:54321",
    publishableKey: "local-publishable-key",
    serviceRoleKey: "local-service-role-key",
    allowedOrigins: ["http://localhost:5173"],
    imageMaxBytes: 10 * 1024 * 1024,
    audioMaxBytes: 200 * 1024 * 1024,
    logLevel: "silent",
    maxConcurrentUploads: 1,
    requestTimeoutMs: 900_000,
    rateLimitMax: 2,
    rateLimitWindowMs: 60_000,
    tempUploadDir: tempRoot,
    storageUploadUrl: "http://127.0.0.1:54321/storage/v1/upload/resumable",
  };
  const app = await createApp({
    config,
    adminClient: createFakeAdminClient(),
    limiter: new RequestLimiter({
      limit: 2,
      windowMs: 60_000,
      maxConcurrent: 1,
    }),
  });

  try {
    const response = await app.inject({
      method: "POST",
      url: "/v1/media/uploads",
      headers: {
        authorization: "Bearer valid-token",
        "content-type": "application/octet-stream",
        "idempotency-key": "test-key-00000002",
        "x-media-kind": "image",
      },
      payload: "",
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().code, "missing_media_create_permission");
  } finally {
    await app.close();
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("media publication route rejects unauthenticated requests", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "blacq-media-publish-test-"));
  const config = {
    supabaseUrl: "http://127.0.0.1:54321", publishableKey: "local-publishable-key",
    serviceRoleKey: "local-service-role-key", allowedOrigins: ["http://localhost:5173"],
    imageMaxBytes: 10 * 1024 * 1024, audioMaxBytes: 200 * 1024 * 1024,
    logLevel: "silent", maxConcurrentUploads: 1, requestTimeoutMs: 900_000,
    rateLimitMax: 2, rateLimitWindowMs: 60_000, tempUploadDir: tempRoot,
    storageUploadUrl: "http://127.0.0.1:54321/storage/v1/upload/resumable",
  };
  const app = await createApp({ config, adminClient: createFakeAdminClient() });
  try {
    const response = await app.inject({ method: "POST", url: "/v1/media/84f03e70-f2f9-464b-8676-5d33ea860b74/publish" });
    assert.equal(response.statusCode, 401);
    assert.equal(response.json().code, "missing_bearer_token");
  } finally {
    await app.close();
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("media publication route requires media.publish permission before publication work", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "blacq-media-publish-test-"));
  const config = {
    supabaseUrl: "http://127.0.0.1:54321", publishableKey: "local-publishable-key",
    serviceRoleKey: "local-service-role-key", allowedOrigins: ["http://localhost:5173"],
    imageMaxBytes: 10 * 1024 * 1024, audioMaxBytes: 200 * 1024 * 1024,
    logLevel: "silent", maxConcurrentUploads: 1, requestTimeoutMs: 900_000,
    rateLimitMax: 2, rateLimitWindowMs: 60_000, tempUploadDir: tempRoot,
    storageUploadUrl: "http://127.0.0.1:54321/storage/v1/upload/resumable",
  };
  const app = await createApp({ config, adminClient: createFakeAdminClient({ permissions: [{ section: "media", action: "create" }] }) });
  try {
    const response = await app.inject({ method: "POST", url: "/v1/media/84f03e70-f2f9-464b-8676-5d33ea860b74/publish", headers: { authorization: "Bearer valid-token" } });
    assert.equal(response.statusCode, 403);
    assert.equal(response.json().code, "missing_media_publish_permission");
  } finally {
    await app.close();
    await rm(tempRoot, { recursive: true, force: true });
  }
});
