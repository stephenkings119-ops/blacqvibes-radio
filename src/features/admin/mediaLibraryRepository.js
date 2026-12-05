import { getSupabaseClient } from "../../lib/supabaseClient.js";

export const MEDIA_PAGE_SIZE = 15;
const ASSET_COLUMNS = "id,bucket_id,object_path,media_kind,mime_type,size_bytes,alt_text,status,published_at,archived_at,created_at,updated_at";

export function hasMediaPermission(profile, permissions, action) {
  if (profile?.role === "master_admin" && profile.is_active) return true;
  if (!profile?.is_active) return false;
  return permissions.some((permission) => permission.section === "media" &&
    (permission.action === action || permission.action === "manage"));
}

export function getMediaFilename(objectPath) {
  return String(objectPath || "").split("/").filter(Boolean).at(-1) || "Unknown filename";
}

export function canPublishMediaAsset(asset) {
  if (!asset || asset.status !== "draft") return false;
  if (asset.media_kind === "image") {
    return asset.bucket_id === "draft-images" && asset.size_bytes > 0 && asset.size_bytes <= 10 * 1024 * 1024 &&
      ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(asset.mime_type);
  }
  if (asset.media_kind === "audio") {
    return asset.bucket_id === "draft-audio" && asset.size_bytes > 0 && asset.size_bytes <= 200 * 1024 * 1024 &&
      ["audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav"].includes(asset.mime_type);
  }
  return false;
}

export function getPublishedMediaUrl(client, asset) {
  if (!["image", "audio"].includes(asset?.media_kind)) return null;
  const bucket = asset.media_kind === "image" ? "published-images" : "published-audio";
  if (asset?.status !== "published" || asset.bucket_id !== bucket || !asset.object_path) return null;
  return client.storage.from(bucket).getPublicUrl(asset.object_path).data?.publicUrl || null;
}

export async function listMediaAssets({
  page = 1,
  pageSize = MEDIA_PAGE_SIZE,
  search = "",
  kind = "all",
  status = "all",
  client = getSupabaseClient(),
} = {}) {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("Choose a valid media library page.");
  }
  if (!["all", "image", "audio"].includes(kind) || !["all", "draft", "published", "archived"].includes(status)) {
    throw new Error("Choose a valid media filter.");
  }

  const term = sanitizeSearch(search);
  let query = client.from("media_assets")
    .select(ASSET_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false });
  if (kind !== "all") query = query.eq("media_kind", kind);
  if (status !== "all") query = query.eq("status", status);
  if (term) query = query.or(`object_path.ilike.%${term}%,mime_type.ilike.%${term}%,alt_text.ilike.%${term}%`);
  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) throw new Error("The media asset count was not returned.");

  const assets = data || [];
  const references = await getMediaReferences(client, assets.map((asset) => asset.id));
  return {
    items: assets.map((asset) => ({
      ...asset,
      size_bytes: Number(asset.size_bytes),
      filename: getMediaFilename(asset.object_path),
      references: references.get(asset.id) || [],
      public_url: getPublishedMediaUrl(client, asset),
    })),
    totalCount: count,
  };
}

async function getMediaReferences(client, assetIds) {
  const result = new Map(assetIds.map((id) => [id, []]));
  if (assetIds.length === 0) return result;
  const definitions = [
    { table: "presenters", field: "artwork_asset_id", select: "id,name,status", label: "Presenter", title: (row) => row.name },
    { table: "shows", field: "artwork_asset_id", select: "id,title,status", label: "Show", title: (row) => row.title },
    { table: "podcasts", field: "artwork_asset_id", select: "id,title,status", label: "Podcast", title: (row) => row.title },
    { table: "podcast_episodes", field: "artwork_asset_id", select: "id,title,status,podcast:podcasts!podcast_episodes_podcast_id_fkey(title)", label: "Episode artwork", title: (row) => `${row.title}${row.podcast?.title ? ` · ${row.podcast.title}` : ""}` },
    { table: "podcast_episodes", field: "audio_asset_id", select: "id,title,status,podcast:podcasts!podcast_episodes_podcast_id_fkey(title)", label: "Episode audio", title: (row) => `${row.title}${row.podcast?.title ? ` · ${row.podcast.title}` : ""}` },
    { table: "mixes", field: "artwork_asset_id", select: "id,title,status", label: "Mix artwork", title: (row) => row.title },
    { table: "mixes", field: "audio_asset_id", select: "id,title,status", label: "Mix audio", title: (row) => row.title },
    { table: "news_articles", field: "image_asset_id", select: "id,title,status", label: "News image", title: (row) => row.title },
  ];

  const groups = await Promise.all(definitions.map(async (definition) => {
    const { data, error } = await client.from(definition.table)
      .select(`${definition.select},${definition.field}`)
      .in(definition.field, assetIds);
    if (error) throw error;
    return (data || []).map((row) => ({
      assetId: row[definition.field],
      section: definition.label,
      recordId: row.id,
      title: definition.title(row) || "Untitled record",
      status: row.status,
    }));
  }));
  groups.flat().forEach((reference) => result.get(reference.assetId)?.push(reference));
  return result;
}

function sanitizeSearch(value) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/[%,_()]/g, " ").replace(/\s+/g, " ").slice(0, 120);
}
