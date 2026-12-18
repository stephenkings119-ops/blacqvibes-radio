import { getSupabaseClient } from "../../lib/supabaseClient";

const EPISODE_COLUMNS = `
  id,podcast_id,title,slug,description,category,episode_number,published_at,
  duration_seconds,artwork_asset_id,audio_asset_id,video_asset_id,status,featured_rank,
  archived_at,created_at,updated_at,
  podcast:podcasts!podcast_episodes_podcast_id_fkey(
    id,title,status,published_at,archived_at,
    presenter:presenters!podcasts_presenter_id_fkey(name)
  ),
  artwork:media_assets!podcast_episodes_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,mime_type,size_bytes,alt_text,status
  ),
  audio:media_assets!podcast_episodes_audio_asset_id_fkey(
    id,bucket_id,object_path,media_kind,mime_type,size_bytes,status
  ),
  video:media_assets!podcast_episodes_video_asset_id_fkey(
    id,bucket_id,object_path,media_kind,mime_type,size_bytes,status
  )
`;

export async function listPodcastEpisodes({
  page = 1,
  pageSize = 15,
  search = "",
  status = "all",
  podcastId = "all",
}) {
  let query = getSupabaseClient()
    .from("podcast_episodes")
    .select(EPISODE_COLUMNS, { count: "exact" })
    .order("updated_at", { ascending: false });

  if (status !== "all") query = query.eq("status", status);
  if (podcastId !== "all") query = query.eq("podcast_id", podcastId);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(
    start,
    start + pageSize - 1,
  );
  if (error) throw error;
  if (count === null) {
    throw new Error("The podcast episode count was not returned.");
  }

  return {
    items: (data ?? []).map(mapEpisodeRecord),
    totalCount: count,
  };
}

export async function listEpisodePodcasts() {
  const { data, error } = await getSupabaseClient()
    .from("podcasts")
    .select(
      `
        id,title,slug,status,published_at,archived_at,
        presenter:presenters!podcasts_presenter_id_fkey(name)
      `,
    )
    .order("title", { ascending: true });

  if (error) throw error;
  return (data ?? []).map((podcast) => ({
    id: podcast.id,
    title: podcast.title,
    slug: podcast.slug,
    status: podcast.status,
    publishedAt: podcast.published_at,
    archivedAt: podcast.archived_at,
    presenterName: podcast.presenter?.name ?? null,
  }));
}

export async function episodeSlugExists(slug, excludeId = null) {
  let query = getSupabaseClient()
    .from("podcast_episodes")
    .select("id")
    .eq("slug", slug)
    .limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createPodcastEpisode(values) {
  const { data, error } = await getSupabaseClient()
    .from("podcast_episodes")
    .insert(values)
    .select(EPISODE_COLUMNS)
    .single();

  if (error) throw error;
  return mapEpisodeRecord(data);
}

export async function updatePodcastEpisode(episodeId, values) {
  const { data, error } = await getSupabaseClient()
    .from("podcast_episodes")
    .update(values)
    .eq("id", episodeId)
    .select(EPISODE_COLUMNS)
    .single();

  if (error) throw error;
  return mapEpisodeRecord(data);
}

export async function transitionPodcastEpisodeStatus(episodeId, status) {
  const { data, error } = await getSupabaseClient()
    .from("podcast_episodes")
    .update({ status })
    .eq("id", episodeId)
    .select(EPISODE_COLUMNS)
    .single();

  if (error) throw error;
  return mapEpisodeRecord(data);
}

function mapEpisodeRecord(row) {
  return {
    id: row.id,
    podcastId: row.podcast_id,
    title: row.title,
    slug: row.slug,
    description: row.description ?? "",
    category: row.category ?? "",
    episodeNumber: row.episode_number,
    publishedAt: row.published_at,
    durationSeconds: row.duration_seconds,
    artworkAssetId: row.artwork_asset_id,
    audioAssetId: row.audio_asset_id,
    videoAssetId: row.video_asset_id,
    status: row.status,
    featuredRank: row.featured_rank,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    podcast: row.podcast
      ? {
          id: row.podcast.id,
          title: row.podcast.title,
          status: row.podcast.status,
          publishedAt: row.podcast.published_at,
          archivedAt: row.podcast.archived_at,
          presenterName: row.podcast.presenter?.name ?? null,
        }
      : null,
    artwork: mapMediaAsset(row.artwork, "image"),
    audio: mapMediaAsset(row.audio, "audio"),
    video: mapMediaAsset(row.video, "video"),
  };
}

function mapMediaAsset(asset, expectedKind) {
  if (!asset || asset.media_kind !== expectedKind) return null;

  const publishedBucket =
    expectedKind === "image" ? "published-images" : expectedKind === "audio" ? "published-audio" : "published-videos";
  const isPublic =
    asset.status === "published" && asset.bucket_id === publishedBucket;

  return {
    id: asset.id,
    bucketId: asset.bucket_id,
    path: asset.object_path,
    kind: asset.media_kind,
    mimeType: asset.mime_type,
    sizeBytes: Number(asset.size_bytes),
    altText: asset.alt_text ?? "",
    status: asset.status,
    publicUrl: isPublic
      ? getSupabaseClient().storage
          .from(publishedBucket)
          .getPublicUrl(asset.object_path).data?.publicUrl ?? null
      : null,
  };
}

export async function deletePodcastEpisode(episodeId) {
  const supabase = getSupabaseClient();

  const { data: episode, error: fetchError } = await supabase
    .from("podcast_episodes")
    .select("artwork_asset_id,audio_asset_id,video_asset_id")
    .eq("id", episodeId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!episode) throw new Error("Podcast episode not found.");

  const { error } = await supabase
    .from("podcast_episodes")
    .delete()
    .eq("id", episodeId);

  if (error) throw error;

  const assetIds = [
    episode.artwork_asset_id,
    episode.audio_asset_id,
    episode.video_asset_id,
  ].filter(Boolean);

  if (assetIds.length > 0) {
    await supabase.from("media_assets").delete().in("id", assetIds);
  }

  return { deletedId: episodeId };
}
