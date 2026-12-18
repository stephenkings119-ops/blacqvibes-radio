import { getSupabaseClient } from "../../lib/supabaseClient";

const PODCAST_COLUMNS = `
  id,title,slug,description,presenter_id,artwork_asset_id,status,published_at,
  archived_at,created_at,updated_at,
  presenter:presenters!podcasts_presenter_id_fkey(
    id,name,status,published_at,archived_at
  ),
  artwork:media_assets!podcasts_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  )
`;

export async function listPodcasts({ page = 1, pageSize = 15, search = "", status = "all" }) {
  let query = getSupabaseClient()
    .from("podcasts")
    .select(PODCAST_COLUMNS, { count: "exact" })
    .order("updated_at", { ascending: false });

  if (status !== "all") query = query.eq("status", status);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) throw new Error("The podcast count was not returned.");

  return { items: (data ?? []).map(mapPodcastRecord), totalCount: count };
}

export async function podcastSlugExists(slug, excludeId = null) {
  let query = getSupabaseClient().from("podcasts").select("id").eq("slug", slug).limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createPodcast(values) {
  const { data, error } = await getSupabaseClient()
    .from("podcasts")
    .insert(values)
    .select(PODCAST_COLUMNS)
    .single();

  if (error) throw error;
  return mapPodcastRecord(data);
}

export async function updatePodcast(podcastId, values) {
  const { data, error } = await getSupabaseClient()
    .from("podcasts")
    .update(values)
    .eq("id", podcastId)
    .select(PODCAST_COLUMNS)
    .single();

  if (error) throw error;
  return mapPodcastRecord(data);
}

export async function transitionPodcastStatus(podcastId, status) {
  const { data, error } = await getSupabaseClient()
    .from("podcasts")
    .update({ status })
    .eq("id", podcastId)
    .select(PODCAST_COLUMNS)
    .single();

  if (error) throw error;
  return mapPodcastRecord(data);
}

function mapPodcastRecord(row) {
  const asset = row.artwork;
  const artworkIsPublic =
    asset?.status === "published" &&
    asset.bucket_id === "published-images" &&
    asset.media_kind === "image";

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description ?? "",
    presenterId: row.presenter_id,
    presenter: row.presenter
      ? {
          id: row.presenter.id,
          name: row.presenter.name,
          status: row.presenter.status,
          publishedAt: row.presenter.published_at,
          archivedAt: row.presenter.archived_at,
        }
      : null,
    artworkAssetId: row.artwork_asset_id,
    artworkStatus: asset?.status ?? null,
    artworkAlt: asset?.alt_text ?? "",
    artworkUrl: artworkIsPublic
      ? getSupabaseClient().storage
          .from("published-images")
          .getPublicUrl(asset.object_path).data?.publicUrl ?? null
      : null,
    status: row.status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function deletePodcast(podcastId) {
  const supabase = getSupabaseClient();

  const { data: podcast, error: fetchError } = await supabase
    .from("podcasts")
    .select("artwork_asset_id")
    .eq("id", podcastId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!podcast) throw new Error("Podcast not found.");

  const { error } = await supabase.from("podcasts").delete().eq("id", podcastId);

  if (error) throw error;

  if (podcast.artwork_asset_id) {
    await supabase.from("media_assets").delete().eq("id", podcast.artwork_asset_id);
  }

  return { deletedId: podcastId };
}
