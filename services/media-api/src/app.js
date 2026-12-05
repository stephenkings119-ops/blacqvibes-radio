import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { authenticateAdmin, hasPermission } from "./authorization.js";
import { registerAdminUserRoutes } from "./adminUsers.js";
import { registerAnalyticsRoutes } from "./analytics.js";
import { keyedContactHash, validateContactSubmission } from "./contact.js";
import { RequestLimiter } from "./limiter.js";
import {
  cleanStaleTempDirectories,
  receiveUpload,
  sha256File,
  validateStagedMedia,
} from "./mediaValidation.js";
import { cancelTusUpload, objectExists, uploadToDraftStorage } from "./storage.js";

const imageBuckets = {
  draft: "draft-images",
  published: "published-images",
};
const audioBuckets = {
  draft: "draft-audio",
  published: "published-audio",
};

function mediaBuckets(kind) {
  return kind === "image" ? imageBuckets : audioBuckets;
}

function apiError(message, statusCode, code) {
  return Object.assign(new Error(message), { statusCode, code });
}

function containsUnsafeControlCharacter(value) {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31);
  });
}

function safeError(error) {
  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  return {
    statusCode,
    body: {
      error:
        statusCode < 500
          ? error.message
          : (typeof error.safeMessage === "string" ? error.safeMessage : "The request could not be completed."),
      code: error.code || "media_request_failed",
    },
  };
}

function createUserClient(config, accessToken) {
  return createClient(config.supabaseUrl, config.publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}

async function lookupOperation(adminClient, userId, idempotencyKey) {
  const { data, error } = await adminClient
    .from("media_upload_operations")
    .select("*")
    .eq("user_id", userId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function lookupAsset(adminClient, assetId) {
  const { data, error } = await adminClient
    .from("media_assets")
    .select("id, bucket_id, object_path, media_kind, mime_type, size_bytes, status, uploaded_by")
    .eq("id", assetId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function completeUploadWithUserToken({
  accessToken,
  adminClient,
  assetId,
  config,
  operationId,
}) {
  const userClient = createUserClient(config, accessToken);
  const { data, error } = await userClient.rpc("complete_media_upload", {
    p_operation_id: operationId,
  });

  if (!error) return data;

  const { data: operation, error: operationError } = await adminClient
    .from("media_upload_operations")
    .select("user_id, draft_bucket_id, draft_object_path, media_kind, mime_type, size_bytes")
    .eq("id", operationId)
    .maybeSingle();
  if (operationError) throw operationError;
  const asset = await lookupAsset(adminClient, assetId);
  if (
    operation &&
    asset?.id === assetId &&
    asset.status === "draft" &&
    asset.bucket_id === operation.draft_bucket_id &&
    asset.object_path === operation.draft_object_path &&
    asset.media_kind === operation.media_kind &&
    asset.mime_type === operation.mime_type &&
    Number(asset.size_bytes) === Number(operation.size_bytes) &&
    asset.uploaded_by === operation.user_id
  ) {
    return asset.id;
  }

  throw error;
}

async function updateOperation(adminClient, operationId, changes) {
  const { data, error } = await adminClient
    .from("media_upload_operations")
    .update(changes)
    .eq("id", operationId)
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

async function removeObject(adminClient, bucket, objectPath) {
  const { error } = await adminClient.storage.from(bucket).remove([objectPath]);
  if (error) throw error;
}

async function reconcileStaleOperations({ adminClient, config, log, staleAfterMs }) {
  const staleBefore = new Date(Date.now() - staleAfterMs).toISOString();
  const publishStaleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const [regularResult, publishResult] = await Promise.all([
    adminClient
      .from("media_upload_operations")
      .select("*")
      .in("status", [
        "receiving",
        "storage_uploaded",
        "cleanup_pending",
        "published",
      ])
      .lt("updated_at", staleBefore)
      .limit(100),
    adminClient
      .from("media_upload_operations")
      .select("*")
      .in("status", [
        "publishing",
        "publish_storage_copied",
        "cleanup_pending",
      ])
      .lt("updated_at", publishStaleBefore)
      .limit(100),
  ]);
  if (regularResult.error) throw regularResult.error;
  if (publishResult.error) throw publishResult.error;
  const operations = [
    ...new Map(
      [...(regularResult.data || []), ...(publishResult.data || [])].map(
        (operation) => [operation.id, operation],
      ),
    ).values(),
  ];

  for (const operation of operations) {
    try {
      const asset = await lookupAsset(adminClient, operation.media_asset_id);
      const assetIsPublished =
        asset?.status === "published" &&
        asset.bucket_id === operation.published_bucket_id &&
        asset.object_path === operation.published_object_path;
      if (assetIsPublished) {
        await removeObject(
          adminClient,
          operation.draft_bucket_id,
          operation.draft_object_path,
        );
        await updateOperation(adminClient, operation.id, {
          failure_code: null,
          tus_upload_url: null,
        });
        continue;
      }
      if (operation.status === "published") {
        throw apiError(
          "A published operation does not match its media asset.",
          409,
          "published_operation_mismatch",
        );
      }

      if (
        asset?.status === "draft" &&
        operation.published_bucket_id &&
        operation.published_object_path
      ) {
        await removeObject(
          adminClient,
          operation.published_bucket_id,
          operation.published_object_path,
        );
        await updateOperation(adminClient, operation.id, {
          status: "metadata_created",
          failure_code: null,
          published_bucket_id: null,
          published_object_path: null,
          tus_upload_url: null,
        });
        continue;
      }

      if (operation.published_bucket_id && operation.published_object_path) {
        await removeObject(
          adminClient,
          operation.published_bucket_id,
          operation.published_object_path,
        );
      }
      if (operation.tus_upload_url) {
        await cancelTusUpload({
          accessKey: config.serviceRoleKey,
          uploadUrl: operation.tus_upload_url,
        });
      }
      await removeObject(
        adminClient,
        operation.draft_bucket_id,
        operation.draft_object_path,
      );
      await updateOperation(adminClient, operation.id, {
        status:
          operation.status === "publish_storage_copied"
            ? "metadata_created"
            : "failed",
        failure_code: "stale_operation_cleaned",
        published_bucket_id: null,
        published_object_path: null,
        tus_upload_url: null,
      });
    } catch (cleanupError) {
      log.error(
        {
          operationId: operation.id,
          code: cleanupError.code || "operation_cleanup_failed",
        },
        "Stale media operation cleanup failed",
      );
      await updateOperation(adminClient, operation.id, {
        status: "cleanup_pending",
        failure_code: cleanupError.code || "operation_cleanup_failed",
      });
    }
  }
}

function publicMediaResponse(asset) {
  return {
    id: asset.id,
    bucket: asset.bucket_id,
    path: asset.object_path,
    kind: asset.media_kind,
    mimeType: asset.mime_type,
    sizeBytes: Number(asset.size_bytes),
    status: asset.status,
  };
}

function requestHasBody(request) {
  const contentLength = Number(request.headers["content-length"] || 0);
  return contentLength > 0 || Boolean(request.headers["transfer-encoding"]);
}

async function processUpload({
  adminClient,
  config,
  limiter,
  request,
}) {
  const { accessToken, userId } = request.admin;
  const idempotencyKey = request.headers["idempotency-key"];
  const requestedKind = request.headers["x-media-kind"];
  const altText = request.headers["x-alt-text"] || null;

  if (!/^[a-zA-Z0-9._:-]{16,128}$/.test(idempotencyKey || "")) {
    throw apiError(
      "Provide an Idempotency-Key between 16 and 128 safe characters.",
      400,
      "invalid_idempotency_key",
    );
  }
  if (!["image", "audio"].includes(requestedKind)) {
    throw apiError("X-Media-Kind must be image or audio.", 400, "invalid_media_kind");
  }
  if (altText && (altText.length > 500 || containsUnsafeControlCharacter(altText))) {
    throw apiError("Alt text must be at most 500 safe characters.", 400, "invalid_alt_text");
  }
  if (request.headers["content-type"]?.split(";")[0].trim() !== "application/octet-stream") {
    throw apiError(
      "Upload the file body as application/octet-stream.",
      415,
      "invalid_request_content_type",
    );
  }
  if (!limiter.consumeRequest(userId)) {
    throw apiError("Upload request rate limit exceeded.", 429, "rate_limited");
  }

  const existing = await lookupOperation(adminClient, userId, idempotencyKey);
  if (existing?.status === "metadata_created" || existing?.status === "published") {
    request.closeConnection = true;
    const asset = await lookupAsset(adminClient, existing.media_asset_id);
    if (!asset) {
      throw apiError("The completed upload metadata is unavailable.", 503, "asset_lookup_failed");
    }
    return publicMediaResponse(asset);
  }
  if (existing?.status === "storage_uploaded") {
    request.closeConnection = true;
    await completeUploadWithUserToken({
      accessToken,
      adminClient,
      assetId: existing.media_asset_id,
      config,
      operationId: existing.id,
    });
    const asset = await lookupAsset(adminClient, existing.media_asset_id);
    if (!asset) {
      throw apiError("The completed upload metadata is unavailable.", 503, "asset_lookup_failed");
    }
    return publicMediaResponse(asset);
  }
  if (existing) {
    throw apiError(
      "This upload key is already active or was rejected; use a new key to retry.",
      409,
      "idempotency_key_in_use",
    );
  }

  if (!limiter.beginUpload(userId)) {
    throw apiError("Too many concurrent uploads for this admin.", 429, "upload_concurrency_limit");
  }

  const buckets = mediaBuckets(requestedKind);
  const assetId = randomUUID();
  const operationId = randomUUID();
  const initialObjectPath = `${userId}/${assetId}`;
  const { data: operation, error: operationError } = await adminClient
    .from("media_upload_operations")
    .insert({
      id: operationId,
      user_id: userId,
      idempotency_key: idempotencyKey,
      media_asset_id: assetId,
      media_kind: requestedKind,
      status: "receiving",
      draft_bucket_id: buckets.draft,
      draft_object_path: initialObjectPath,
      alt_text: altText,
    })
    .select("*")
    .single();

  if (operationError) {
    limiter.endUpload(userId);
    if (operationError.code === "23505") {
      throw apiError("This upload key has already been used.", 409, "idempotency_key_in_use");
    }
    throw operationError;
  }

  let received;
  let staged;
  let objectWasStored = false;
  let tusUploadUrl;
  let objectPath;
  try {
    received = await receiveUpload({
      readable: request.body,
      expectedKind: requestedKind,
      tempRoot: config.tempUploadDir,
      imageMaxBytes: config.imageMaxBytes,
      audioMaxBytes: config.audioMaxBytes,
    });
    staged = await validateStagedMedia({
      sourcePath: received.sourcePath,
      detected: received.detected,
      imageMaxBytes: config.imageMaxBytes,
      audioMaxBytes: config.audioMaxBytes,
    });

    objectPath = `${userId}/${assetId}.${staged.extension}`;
    const digest = await sha256File(staged.path);
    const { error: preparedError } = await adminClient
      .from("media_upload_operations")
      .update({
        draft_object_path: objectPath,
        mime_type: staged.mimeType,
        size_bytes: staged.sizeBytes,
        sha256: digest,
      })
      .eq("id", operation.id);
    if (preparedError) throw preparedError;

    try {
      tusUploadUrl = await uploadToDraftStorage({
        accessKey: config.serviceRoleKey,
        bucket: buckets.draft,
        contentType: staged.mimeType,
        endpoint: config.storageUploadUrl,
        filePath: staged.path,
        onUploadUrl: async (uploadUrl) => {
          const { error } = await adminClient
            .from("media_upload_operations")
            .update({ tus_upload_url: uploadUrl })
            .eq("id", operation.id);
          if (error) throw error;
        },
        objectPath,
        sizeBytes: staged.sizeBytes,
      });
    } catch (error) {
      objectWasStored = await objectExists({
        adminClient,
        bucket: buckets.draft,
        objectPath,
        sizeBytes: staged.sizeBytes,
      });
      if (!objectWasStored) throw error;
    }
    objectWasStored = true;

    const { error: storedError } = await adminClient
      .from("media_upload_operations")
      .update({ status: "storage_uploaded", tus_upload_url: null })
      .eq("id", operation.id);
    if (storedError) throw storedError;

    await completeUploadWithUserToken({
      accessToken,
      adminClient,
      assetId,
      config,
      operationId: operation.id,
    });

    const asset = await lookupAsset(adminClient, assetId);
    if (!asset) {
      throw apiError("The completed upload metadata is unavailable.", 503, "asset_lookup_failed");
    }
    return publicMediaResponse(asset);
  } catch (error) {
    if (tusUploadUrl && !objectWasStored) {
      await cancelTusUpload({
        accessKey: config.serviceRoleKey,
        uploadUrl: tusUploadUrl,
      });
    }

    if (objectWasStored && error.statusCode !== 500) {
      try {
        await removeObject(adminClient, buckets.draft, operation.draft_object_path);
        await updateOperation(adminClient, operation.id, {
          status: "failed",
          failure_code: error.code || "upload_finalize_failed",
        });
      } catch (cleanupError) {
        request.log.error(
          { operationId, code: cleanupError.code || "storage_cleanup_failed" },
          "Media upload cleanup failed",
        );
        await updateOperation(adminClient, operation.id, {
          status: "cleanup_pending",
          failure_code: "draft_object_cleanup_failed",
        });
      }
    } else if (!objectWasStored) {
      if (error.cleanupPending) {
        request.log.error(
          { operationId, code: error.cleanupErrorCode || "tus_cleanup_failed" },
          "Incomplete resumable upload cleanup failed",
        );
      }
      await updateOperation(adminClient, operation.id, {
        status: error.cleanupPending ? "cleanup_pending" : "failed",
        tus_upload_url: error.cleanupPending ? error.uploadUrl || null : null,
        failure_code:
          (error.cleanupPending && error.cleanupErrorCode) ||
          error.code ||
          "upload_rejected",
      });
    }

    throw error;
  } finally {
    limiter.endUpload(userId);
    if (received?.directory) {
      await rm(received.directory, { recursive: true, force: true });
    }
  }
}

async function publishAsset({ accessToken, adminClient, assetId, config, request }) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
    throw apiError("A valid media asset ID is required.", 400, "invalid_asset_id");
  }

  const { data: asset, error: assetError } = await adminClient
    .from("media_assets")
    .select("id, bucket_id, object_path, media_kind, mime_type, size_bytes, status")
    .eq("id", assetId)
    .maybeSingle();
  if (assetError) throw assetError;
  if (!asset) throw apiError("Media asset not found.", 404, "media_asset_not_found");

  if (asset.status === "published") {
    const operation = await adminClient
      .from("media_upload_operations")
      .select("draft_bucket_id, draft_object_path")
      .eq("media_asset_id", assetId)
      .maybeSingle();
    if (operation.error) throw operation.error;
    if (operation.data && operation.data.draft_object_path !== asset.object_path) {
      try {
        await removeObject(
          adminClient,
          operation.data.draft_bucket_id,
          operation.data.draft_object_path,
        );
        const { error: updateError } = await adminClient
          .from("media_upload_operations")
          .update({ failure_code: null })
          .eq("media_asset_id", assetId);
        if (updateError) throw updateError;
      } catch (cleanupError) {
        request.log.error(
          { assetId, code: cleanupError.code || "draft_cleanup_failed" },
          "Published draft source cleanup failed",
        );
      }
    }
    return publicMediaResponse(asset);
  }
  if (asset.status !== "draft") {
    throw apiError("Only draft media can be published.", 409, "media_not_draft");
  }

  const { data: operation, error: operationError } = await adminClient
    .from("media_upload_operations")
    .select("*")
    .eq("media_asset_id", assetId)
    .maybeSingle();
  if (operationError) throw operationError;
  if (
    !operation ||
    !["metadata_created", "publishing", "publish_storage_copied"].includes(
      operation.status,
    )
  ) {
    throw apiError("The media upload is not ready to publish.", 409, "upload_not_ready");
  }

  const buckets = mediaBuckets(asset.media_kind);
  if (asset.bucket_id !== buckets.draft) {
    throw apiError("The draft media bucket does not match its type.", 409, "invalid_draft_bucket");
  }

  const destinationPath =
    operation.published_object_path || `published/${asset.id}.${asset.object_path.split(".").pop()}`;
  if (operation.status === "metadata_created") {
    await updateOperation(adminClient, operation.id, {
      status: "publishing",
      published_bucket_id: buckets.published,
      published_object_path: destinationPath,
      failure_code: null,
    });
  }

  const alreadyCopied = await objectExists({
    adminClient,
    bucket: buckets.published,
    objectPath: destinationPath,
    sizeBytes: Number(asset.size_bytes),
  });

  if (!alreadyCopied) {
    const { error: copyError } = await adminClient.storage
      .from(buckets.draft)
      .copy(asset.object_path, destinationPath, {
        destinationBucket: buckets.published,
      });
    if (copyError) {
      const existsAfterCopyError = await objectExists({
        adminClient,
        bucket: buckets.published,
        objectPath: destinationPath,
        sizeBytes: Number(asset.size_bytes),
      });
      if (!existsAfterCopyError) {
        try {
          await removeObject(adminClient, buckets.published, destinationPath);
          await updateOperation(adminClient, operation.id, {
            status: "metadata_created",
            published_bucket_id: null,
            published_object_path: null,
            failure_code: null,
          });
        } catch (cleanupError) {
          request.log.error(
            { assetId, code: cleanupError.code || "published_cleanup_failed" },
            "Failed media promotion cleanup failed",
          );
          await updateOperation(adminClient, operation.id, {
            status: "cleanup_pending",
            failure_code: "published_object_cleanup_failed",
          });
        }
        throw copyError;
      }
    }
  }

  const { error: updateOperationError } = await adminClient
    .from("media_upload_operations")
    .update({
      status: "publish_storage_copied",
      published_bucket_id: buckets.published,
      published_object_path: destinationPath,
      failure_code: null,
    })
    .eq("id", operation.id);
  if (updateOperationError) throw updateOperationError;

  const userClient = createUserClient(config, accessToken);
  const { error: publishError } = await userClient.rpc("complete_media_publish", {
    p_operation_id: operation.id,
  });
  if (publishError) {
    const currentAsset = await lookupAsset(adminClient, assetId);
    if (
      currentAsset?.status !== "published" ||
      currentAsset.bucket_id !== buckets.published ||
      currentAsset.object_path !== destinationPath
    ) {
      try {
        await removeObject(adminClient, buckets.published, destinationPath);
        await updateOperation(adminClient, operation.id, {
          status: "metadata_created",
          published_bucket_id: null,
          published_object_path: null,
          failure_code: null,
        });
      } catch (cleanupError) {
        request.log.error(
          { assetId, code: cleanupError.code || "published_cleanup_failed" },
          "Uncommitted published object cleanup failed",
        );
        await updateOperation(adminClient, operation.id, {
          status: "cleanup_pending",
          failure_code: "published_object_cleanup_failed",
        });
      }
      throw publishError;
    }
  }

  try {
    await removeObject(adminClient, buckets.draft, asset.object_path);
    await updateOperation(adminClient, operation.id, { failure_code: null });
  } catch (cleanupError) {
    request.log.error(
      { assetId, code: cleanupError.code || "draft_cleanup_failed" },
      "Published draft source cleanup failed",
    );
    await updateOperation(adminClient, operation.id, {
      failure_code: "draft_cleanup_failed",
    });
  }

  const publishedAsset = await lookupAsset(adminClient, assetId);
  if (!publishedAsset) {
    throw apiError("Published media metadata is unavailable.", 503, "asset_lookup_failed");
  }
  return publicMediaResponse(publishedAsset);
}

export async function createApp({
  config,
  userClientFactory = (accessToken) => createUserClient(config, accessToken),
  adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  }),
  limiter = new RequestLimiter({
    limit: config.rateLimitMax,
    windowMs: config.rateLimitWindowMs,
    maxConcurrent: config.maxConcurrentUploads,
  }),
}) {
  await mkdir(config.tempUploadDir, { recursive: true });
  await cleanStaleTempDirectories({
    tempRoot: config.tempUploadDir,
    staleAfterMs: 6 * 60 * 60 * 1000,
  });

  const app = Fastify({
    bodyLimit: config.audioMaxBytes,
    requestTimeout: config.requestTimeoutMs,
    logger: {
      level: config.logLevel,
      redact: {
        paths: ["req.headers.authorization", "req.headers.apikey"],
        remove: true,
      },
    },
  });

  app.addContentTypeParser("application/octet-stream", (request, payload, done) => {
    done(null, payload);
  });

  await app.register(cors, {
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "authorization",
      "content-type",
      "idempotency-key",
      "x-media-kind",
      "x-alt-text",
      "idempotency-key",
    ],
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin is not allowed."));
    },
  });

  await app.register(rateLimit, { global: false });

  app.setErrorHandler((error, request, reply) => {
    const { statusCode, body } = safeError(error);
    reply.header("Connection", "close");
    if (statusCode >= 500) {
      request.log.error(
        { code: error.code || "media_request_failed" },
        "Media request failed",
      );
    }
    reply.code(statusCode).send(body);
  });

  app.get("/healthz", async () => ({ status: "ok" }));

  await registerAdminUserRoutes(app, { adminClient, userClientFactory });
  registerAnalyticsRoutes(app, { adminClient, config });

  const contactRequests = new Map();

  app.post(
    "/v1/contact-messages",
    { bodyLimit: 100 * 1024, config: { rateLimit: { max: 30, timeWindow: 60 * 60 * 1000 } } },
    async (request, reply) => {
      const validation = validateContactSubmission(request.body);
      if (validation.error) throw apiError(validation.error, 400, "invalid_contact_message");
      const key = request.headers["idempotency-key"];
      if (!/^[a-zA-Z0-9._:-]{16,128}$/.test(key || "")) {
        throw apiError("A valid submission key is required. Please try again.", 400, "invalid_idempotency_key");
      }

      const payload = validation.value;
      const payloadHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
      const cacheKey = keyedContactHash(config.serviceRoleKey, `${request.ip}:${key}`).toString("hex");
      const previous = contactRequests.get(cacheKey);
      if (previous && previous.payloadHash !== payloadHash) {
        throw apiError("This submission key was already used. Please refresh and try again.", 409, "duplicate_submission_key");
      }
      if (previous) {
        const result = await previous.promise;
        return reply.code(result.statusCode).send(result.body);
      }

      const promise = (async () => {
        const ipHash = keyedContactHash(config.serviceRoleKey, `ip:${request.ip}`);
        const emailHash = keyedContactHash(config.serviceRoleKey, `email:${payload.sender_email}`);
        for (const hash of [ipHash, emailHash]) {
          const { data: allowed, error } = await adminClient.rpc("consume_contact_submission_limit", {
            p_key_hash: `\\x${hash.toString("hex")}`,
            p_max_requests: config.contactRateLimitMax || 5,
            p_window_seconds: config.contactRateLimitWindowSeconds || 3600,
          });
          if (error) throw error;
          if (allowed !== true) return { statusCode: 429, body: { error: "Too many messages have been sent. Please try again later.", code: "contact_rate_limited" } };
        }

        const { error } = await adminClient.from("contact_messages").insert(payload);
        if (error) throw error;
        return { statusCode: 201, body: { message: "Your message has been received." } };
      })();
      contactRequests.set(cacheKey, { payloadHash, promise, createdAt: Date.now() });
      for (const [entryKey, entry] of contactRequests) {
        if (entry.createdAt < Date.now() - 24 * 60 * 60 * 1000) contactRequests.delete(entryKey);
      }
      while (contactRequests.size > 10000) {
        contactRequests.delete(contactRequests.keys().next().value);
      }
      try {
        const result = await promise;
        if (result.statusCode !== 201) contactRequests.delete(cacheKey);
        return reply.code(result.statusCode).send(result.body);
      } catch (error) {
        contactRequests.delete(cacheKey);
        throw error;
      }
    },
  );

  app.get("/v1/contact-messages", async (request) => {
    const admin = await authenticateAdmin({
      authorization: request.headers.authorization,
      adminClient,
      action: ["read", "edit", "archive"],
      section: "contact_messages",
    });
    const page = Number(request.query.page || 1);
    const pageSize = Number(request.query.pageSize || 20);
    const status = request.query.status || "all";
    const search = typeof request.query.search === "string"
      ? request.query.search.trim().replace(/[^\p{L}\p{N}\s@.'+-]/gu, " ").replace(/\s+/g, " ").slice(0, 120)
      : "";
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw apiError("Choose a valid inbox page.", 400, "invalid_pagination");
    }
    if (!(["all", "new", "read", "replied", "archived"].includes(status))) {
      throw apiError("Choose a valid message status.", 400, "invalid_status_filter");
    }

    const client = userClientFactory(admin.accessToken);
    let query = client.from("contact_messages")
      .select("id,sender_name,sender_email,enquiry_type,message,status,assigned_to,submitted_at,expires_at,read_at,replied_at,archived_at,updated_at", { count: "exact" })
      .order("submitted_at", { ascending: false });
    if (status !== "all") query = query.eq("status", status);
    if (search) query = query.or(`sender_name.ilike.%${search}%,sender_email.ilike.%${search}%,message.ilike.%${search}%`);
    const start = (page - 1) * pageSize;
    const { data, count, error } = await query.range(start, start + pageSize - 1);
    if (error) throw error;
    return { items: data || [], totalCount: count || 0 };
  });

  app.patch("/v1/contact-messages/:messageId", async (request) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.messageId || "")) {
      throw apiError("Choose a valid message.", 400, "invalid_message_id");
    }
    const status = request.body?.status;
    if (!["new", "read", "replied", "archived"].includes(status)) {
      throw apiError("Choose a valid message status.", 400, "invalid_status");
    }
    const admin = await authenticateAdmin({
      authorization: request.headers.authorization,
      adminClient,
      action: ["edit", "archive"],
      section: "contact_messages",
    });
    const client = userClientFactory(admin.accessToken);
    const { data: current, error: readError } = await client.from("contact_messages")
      .select("id,status")
      .eq("id", request.params.messageId)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) throw apiError("That message is unavailable or has expired.", 404, "contact_message_not_found");
    const action = status === "archived" || current.status === "archived" ? "archive" : "edit";
    if (!hasPermission(admin.profile, admin.permissions, action, "contact_messages")) {
      throw apiError(`The contact_messages.${action} permission is required.`, 403, `missing_contact_messages_${action}_permission`);
    }
    const { data, error } = await client.from("contact_messages")
      .update({ status })
      .eq("id", request.params.messageId)
      .select("id,sender_name,sender_email,enquiry_type,message,status,assigned_to,submitted_at,expires_at,read_at,replied_at,archived_at,updated_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw apiError("That message is unavailable or has expired.", 404, "contact_message_not_found");
    return { item: data };
  });

  const recoveryTimer = setInterval(() => {
    reconcileStaleOperations({
      adminClient,
      config,
      log: app.log,
      staleAfterMs: 6 * 60 * 60 * 1000,
    }).catch((error) => {
      app.log.error(
        { code: error.code || "operation_reconciliation_failed" },
        "Media operation reconciliation failed",
      );
    });
  }, 15 * 60 * 1000);
  recoveryTimer.unref();
  app.addHook("onClose", async () => clearInterval(recoveryTimer));

  app.post(
    "/v1/media/uploads",
    {
      config: {
        rateLimit: {
          max: config.rateLimitMax * 3,
          timeWindow: config.rateLimitWindowMs,
        },
      },
      preHandler: async (request) => {
        request.admin = await authenticateAdmin({
          authorization: request.headers.authorization,
          adminClient,
          action: "create",
        });
      },
    },
    async (request, reply) => {
      const result = await processUpload({
        adminClient,
        config,
        limiter,
        request,
      });
      if (request.closeConnection) reply.header("Connection", "close");
      return reply.code(201).send(result);
    },
  );

  app.post(
    "/v1/media/:assetId/publish",
    {
      config: {
        rateLimit: {
          max: config.rateLimitMax * 3,
          timeWindow: config.rateLimitWindowMs,
        },
      },
      preHandler: async (request) => {
        if (requestHasBody(request)) {
          throw apiError(
            "The publish endpoint does not accept a request body.",
            400,
            "unexpected_request_body",
          );
        }
        request.admin = await authenticateAdmin({
          authorization: request.headers.authorization,
          adminClient,
          action: "publish",
        });
      },
    },
    async (request, reply) => {
      const result = await publishAsset({
        accessToken: request.admin.accessToken,
        adminClient,
        assetId: request.params.assetId,
        config,
        request,
      });
      return reply.send(result);
    },
  );

  return app;
}
