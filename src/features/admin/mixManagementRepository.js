import { getSupabaseClient } from "../../lib/supabaseClient";
import { getShowArtworkUrl } from "./showMediaApi";

const MIX_COLUMNS = `
  id,title,slug,dj_name,description,genre,released_at,duration_seconds,
  artwork_asset_id,audio_asset_id,status,featured_rank,published_at,
  archived_at,created_at,updated_at,
  artwork:media_assets!mixes_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  ),
  audio:media_assets!mixes_audio_asset_id_fkey(
    id,bucket_id,object_path,media_kind,mime_type,size_bytes,status
  )
`;

export async function listMixes({
  page = 1,
  pageSize = 15,
  search = "",
  status = "all",
  genre = "all",
}) {
  const client = getSupabaseClient();
  let query = client
    .from("mixes")
    .select(MIX_COLUMNS, { count: "exact" })
    .order("updated_at", { ascending: false });

  if (status !== "all") query = query.eq("status", status);
  if (genre !== "all") query = query.eq("genre", genre);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) throw new Error("The mix count was not returned.");

  return {
    items: (data ?? []).map(mapMixRecord),
    totalCount: count,
  };
}

export async function listMixGenres() {
  const { data, error } = await getSupabaseClient()
    .from("mixes")
    .select("genre")
    .not("genre", "is", null)
    .order("genre", { ascending: true });
  if (error) throw error;
  return [...new Set((data ?? []).map(({ genre }) => genre).filter(Boolean))];
}

export async function mixSlugExists(slug, excludeId = null) {
  let query = getSupabaseClient().from("mixes").select("id").eq("slug", slug).limit(1);
  if (excludeId) query = query.neq("id", excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createMix(values) {
  const { data, error } = await getSupabaseClient()
    .from("mixes")
    .insert(values)
    .select(MIX_COLUMNS)
    .single();
  if (error) throw error;
  return mapMixRecord(data);
}

export async function updateMix(mixId, values) {
  const { data, error } = await getSupabaseClient()
    .from("mixes")
    .update(values)
    .eq("id", mixId)
    .select(MIX_COLUMNS)
    .single();
  if (error) throw error;
  return mapMixRecord(data);
}

export async function transitionMixStatus(mixId, status) {
  const { data, error } = await getSupabaseClient()
    .from("mixes")
    .update({ status })
    .eq("id", mixId)
    .select(MIX_COLUMNS)
    .single();
  if (error) throw error;
  return mapMixRecord(data);
}

function mapMixRecord(row) {
  const audioIsPublic =
    row.audio?.status === "published" &&
    row.audio.bucket_id === "published-audio" &&
    row.audio.media_kind === "audio";
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    djName: row.dj_name,
    description: row.description ?? "",
    genre: row.genre ?? "",
    releasedAt: row.released_at,
    durationSeconds: row.duration_seconds,
    artworkAssetId: row.artwork_asset_id,
    audioAssetId: row.audio_asset_id,
    artworkStatus: row.artwork?.status ?? null,
    artworkUrl: getShowArtworkUrl(row.artwork
      ? {
          id: row.artwork.id,
          path: row.artwork.object_path,
          bucket: row.artwork.bucket_id,
          kind: row.artwork.media_kind,
          status: row.artwork.status,
        }
      : null),
    audioStatus: row.audio?.status ?? null,
    audioBucket: row.audio?.bucket_id ?? null,
    audioMimeType: row.audio?.mime_type ?? null,
    audioSizeBytes: row.audio?.size_bytes === undefined
      ? null
      : Number(row.audio.size_bytes),
    audioUrl: audioIsPublic
      ? getSupabaseClient().storage
          .from("published-audio")
          .getPublicUrl(row.audio.object_path).data?.publicUrl ?? null
      : null,
    status: row.status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
  };
}

export async function deleteMix(mixId) {
  const supabase = getSupabaseClient();

  const { data: mix, error: fetchError } = await supabase
    .from("mixes")
    .select("artwork_asset_id,audio_asset_id")
    .eq("id", mixId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!mix) throw new Error("Mix not found.");

  const { error } = await supabase.from("mixes").delete().eq("id", mixId);

  if (error) throw error;

  const assetIds = [mix.artwork_asset_id, mix.audio_asset_id].filter(Boolean);

  if (assetIds.length > 0) {
    await supabase.from("media_assets").delete().in("id", assetIds);
  }

  return { deletedId: mixId };
}
