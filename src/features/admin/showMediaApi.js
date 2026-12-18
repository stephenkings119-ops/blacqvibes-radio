import { getSupabaseClient } from "../../lib/supabaseClient";

const imageMaxBytes = 10 * 1024 * 1024;
const allowedImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const videoMaxBytes = 500 * 1024 * 1024;
const allowedVideoTypes = new Set([
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
]);

export function validateShowArtwork(file) {
  if (!file) return "Choose an image to upload.";
  if (!allowedImageTypes.has(file.type)) {
    return "Choose a JPEG, PNG, WebP or AVIF image.";
  }
  if (file.size < 1 || file.size > imageMaxBytes) {
    return "Artwork must be larger than 0 bytes and no more than 10 MiB.";
  }
  return "";
}

export function validateShowVideo(file) {
  if (!file) return "Choose a video file to upload.";
  if (!allowedVideoTypes.has(file.type)) {
    return "Choose an MP4, WebM, OGG or QuickTime video file.";
  }
  if (file.size < 1 || file.size > videoMaxBytes) {
    return "Video must be larger than 0 bytes and no more than 500 MiB.";
  }
  return "";
}

export async function uploadShowArtwork(file, altText, idempotencyKey) {
  const session = await getCurrentSession();
  const response = await fetch(mediaApiUrl("/v1/media/uploads"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/octet-stream",
      "Idempotency-Key": idempotencyKey,
      "X-Alt-Text": altText.trim().slice(0, 500),
      "X-Media-Kind": "image",
    },
    body: file,
  });
  const asset = await parseMediaResponse(response);
  if (
    asset.kind !== "image" ||
    !["draft-images", "published-images"].includes(asset.bucket) ||
    asset.sizeBytes > imageMaxBytes
  ) {
    throw new Error("The media service returned an invalid image asset.");
  }
  return asset;
}

export async function uploadShowVideo(file, idempotencyKey) {
  const session = await getCurrentSession();
  const response = await fetch(mediaApiUrl("/v1/media/uploads"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/octet-stream",
      "Idempotency-Key": idempotencyKey,
      "X-Media-Kind": "video",
    },
    body: file,
  });
  const asset = await parseMediaResponse(response);
  if (
    asset.kind !== "video" ||
    !["draft-videos", "published-videos"].includes(asset.bucket) ||
    asset.sizeBytes > videoMaxBytes ||
    !allowedVideoTypes.has(asset.mimeType)
  ) {
    throw new Error("The media service returned an invalid video asset.");
  }
  return asset;
}

export async function publishShowArtwork(assetId) {
  const session = await getCurrentSession();
  const response = await fetch(
    mediaApiUrl(`/v1/media/${encodeURIComponent(assetId)}/publish`),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` },
    },
  );
  const asset = await parseMediaResponse(response);
  if (
    asset.kind !== "image" ||
    asset.status !== "published" ||
    asset.bucket !== "published-images"
  ) {
    throw new Error("The media service did not publish the image.");
  }
  return asset;
}

export async function publishShowVideo(assetId) {
  const session = await getCurrentSession();
  const response = await fetch(
    mediaApiUrl(`/v1/media/${encodeURIComponent(assetId)}/publish`),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` },
    },
  );
  const asset = await parseMediaResponse(response);
  if (
    asset.kind !== "video" ||
    asset.status !== "published" ||
    asset.bucket !== "published-videos" ||
    !allowedVideoTypes.has(asset.mimeType)
  ) {
    throw new Error("The media service did not publish the video.");
  }
  return asset;
}

export function getShowArtworkUrl(asset) {
  if (
    asset?.status !== "published" ||
    asset.bucket !== "published-images" ||
    asset.kind !== "image" ||
    !asset.path
  ) {
    return null;
  }

  return getSupabaseClient().storage
    .from("published-images")
    .getPublicUrl(asset.path).data?.publicUrl ?? null;
}

export function getShowVideoUrl(asset) {
  if (
    asset?.status !== "published" ||
    asset.bucket !== "published-videos" ||
    asset.kind !== "video" ||
    !asset.path
  ) {
    return null;
  }

  return getSupabaseClient().storage
    .from("published-videos")
    .getPublicUrl(asset.path).data?.publicUrl ?? null;
}

async function getCurrentSession() {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token) {
    throw new Error("Your administrator session has expired. Sign in again.");
  }
  return data.session;
}

function mediaApiUrl(path) {
  const configuredUrl = import.meta.env.VITE_MEDIA_API_URL?.trim();
  const baseUrl =
    configuredUrl || (import.meta.env.DEV ? "http://127.0.0.1:4010" : "");

  if (!baseUrl) {
    throw new Error(
      "Media uploads are not configured. Set VITE_MEDIA_API_URL for this deployment.",
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error("The configured media service URL is invalid.");
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("The configured media service URL must not contain credentials.");
  }
  if (import.meta.env.PROD && parsedUrl.protocol !== "https:") {
    throw new Error("The media service must use HTTPS in production.");
  }

  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

async function parseMediaResponse(response) {
  const body = await response.json();
  if (!response.ok) {
    throw new Error(
      (body && typeof body.error === "string" && body.error) ||
        "The media service rejected the request.",
    );
  }
  if (
    !body ||
    typeof body !== "object" ||
    typeof body.id !== "string" ||
    typeof body.status !== "string" ||
    typeof body.bucket !== "string" ||
    typeof body.path !== "string" ||
    typeof body.kind !== "string" ||
    typeof body.mimeType !== "string" ||
    !Number.isFinite(body.sizeBytes)
  ) {
    throw new Error("The media service returned an invalid asset response.");
  }
  return body;
}
