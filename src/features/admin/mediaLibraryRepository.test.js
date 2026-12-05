import test from "node:test";
import assert from "node:assert/strict";
import {
  canPublishMediaAsset,
  getMediaFilename,
  getPublishedMediaUrl,
  hasMediaPermission,
  listMediaAssets,
} from "./mediaLibraryRepository.js";

test("media permissions require an active Master Admin or a matching media action", () => {
  assert.equal(hasMediaPermission({ role: "master_admin", is_active: true }, [], "publish"), true);
  assert.equal(hasMediaPermission({ role: "master_admin", is_active: false }, [], "publish"), false);
  assert.equal(hasMediaPermission({ role: "normal_admin", is_active: true }, [{ section: "media", action: "manage" }], "create"), true);
  assert.equal(hasMediaPermission({ role: "normal_admin", is_active: true }, [{ section: "shows", action: "publish" }], "publish"), false);
});

test("publication eligibility requires matching draft bucket, supported MIME and size", () => {
  assert.equal(canPublishMediaAsset({ status: "draft", media_kind: "image", bucket_id: "draft-images", mime_type: "image/png", size_bytes: 1024 }), true);
  assert.equal(canPublishMediaAsset({ status: "draft", media_kind: "audio", bucket_id: "draft-audio", mime_type: "audio/mpeg", size_bytes: 1024 }), true);
  assert.equal(canPublishMediaAsset({ status: "draft", media_kind: "image", bucket_id: "published-images", mime_type: "image/png", size_bytes: 1024 }), false);
  assert.equal(canPublishMediaAsset({ status: "draft", media_kind: "image", bucket_id: "draft-images", mime_type: "text/html", size_bytes: 1024 }), false);
  assert.equal(canPublishMediaAsset({ status: "published", media_kind: "audio", bucket_id: "published-audio", mime_type: "audio/mpeg", size_bytes: 1024 }), false);
});

test("published URLs are never generated for draft or mismatched buckets", () => {
  const requests = [];
  const client = { storage: { from(bucket) { requests.push(bucket); return { getPublicUrl(path) { return { data: { publicUrl: `https://public.test/${bucket}/${path}` } }; } }; } } };
  assert.equal(getPublishedMediaUrl(client, { status: "draft", media_kind: "image", bucket_id: "draft-images", object_path: "draft/image.png" }), null);
  assert.equal(getPublishedMediaUrl(client, { status: "published", media_kind: "image", bucket_id: "draft-images", object_path: "draft/image.png" }), null);
  assert.equal(getPublishedMediaUrl(client, { status: "published", media_kind: "image", bucket_id: "published-images", object_path: "published/image.png" }), "https://public.test/published-images/published/image.png");
  assert.deepEqual(requests, ["published-images"]);
});

test("asset filename is derived from object path without inventing metadata", () => {
  assert.equal(getMediaFilename("published/asset-123.mp3"), "asset-123.mp3");
  assert.equal(getMediaFilename(""), "Unknown filename");
});

test("list query paginates and returns visible relationship references under caller RLS", async () => {
  const filters = [];
  const publicUrlRequests = [];
  const assets = [
    { id: "image-id", bucket_id: "published-images", object_path: "published/show.png", media_kind: "image", mime_type: "image/png", size_bytes: "1500", alt_text: "Show artwork", status: "published", created_at: "2026-06-01T00:00:00Z" },
    { id: "audio-id", bucket_id: "draft-audio", object_path: "draft/episode.mp3", media_kind: "audio", mime_type: "audio/mpeg", size_bytes: "8000", alt_text: null, status: "draft", created_at: "2026-05-01T00:00:00Z" },
  ];
  const references = { shows: [{ id: "show-id", title: "Morning Drive", status: "published", artwork_asset_id: "image-id" }] };
  const client = {
    from(table) {
      const query = {
        select(...args) { filters.push([table, "select", ...args]); return query; },
        order(...args) { filters.push([table, "order", ...args]); return query; },
        eq(...args) { filters.push([table, "eq", ...args]); return query; },
        or(...args) { filters.push([table, "or", ...args]); return query; },
        range(...args) { filters.push([table, "range", ...args]); return query; },
        in(...args) { filters.push([table, "in", ...args]); return query; },
        then(resolve, reject) {
          const result = table === "media_assets"
            ? { data: assets, count: 17, error: null }
            : { data: references[table] || [], error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
    storage: { from(bucket) { publicUrlRequests.push(bucket); return { getPublicUrl(path) { return { data: { publicUrl: `${bucket}/${path}` } }; } }; } },
  };

  const result = await listMediaAssets({ client, page: 2, pageSize: 10, search: "show.png", kind: "image", status: "published" });
  assert.equal(result.totalCount, 17);
  assert.equal(result.items[0].filename, "show.png");
  assert.equal(result.items[0].references[0].title, "Morning Drive");
  assert.equal(result.items[0].public_url, "published-images/published/show.png");
  assert.equal(result.items[1].public_url, null);
  assert.deepEqual(publicUrlRequests, ["published-images"]);
  assert.ok(filters.some((filter) => filter[0] === "media_assets" && filter[1] === "range" && filter[2] === 10 && filter[3] === 19));
  assert.ok(filters.some((filter) => filter[0] === "media_assets" && filter[1] === "eq" && filter[2] === "media_kind" && filter[3] === "image"));
  assert.ok(filters.some((filter) => filter[0] === "media_assets" && filter[1] === "eq" && filter[2] === "status" && filter[3] === "published"));
});
