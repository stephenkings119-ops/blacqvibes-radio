import { getSupabaseClient } from "../../lib/supabaseClient";

const PRESENTER_COLUMNS = `
  id,name,slug,bio,artwork_asset_id,featured_rank,status,published_at,
  archived_at,created_at,updated_at,
  artwork:media_assets!presenters_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  ),
  shows:shows!shows_presenter_id_fkey(
    id,title,slug,status,published_at,archived_at
  )
`;

export async function listPresenters({
  page = 1,
  pageSize = 15,
  search = "",
  status = "all",
}) {
  let query = getSupabaseClient()
    .from("presenters")
    .select(PRESENTER_COLUMNS, { count: "exact" })
    .order("name", { ascending: true });

  if (status !== "all") query = query.eq("status", status);
  if (search.trim()) query = query.ilike("name", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) {
    throw new Error("The presenter directory count was not returned.");
  }

  return {
    items: (data ?? []).map(mapPresenterRecord),
    totalCount: count,
  };
}

export async function getPresenterShowChoices() {
  const { data, error } = await getSupabaseClient()
    .from("shows")
    .select("id,title,slug,status,presenter_id")
    .order("title", { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function presenterSlugExists(slug, excludeId = null) {
  let query = getSupabaseClient()
    .from("presenters")
    .select("id")
    .eq("slug", slug)
    .limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createPresenter(values) {
  const { data, error } = await getSupabaseClient()
    .from("presenters")
    .insert(values)
    .select(PRESENTER_COLUMNS)
    .single();

  if (error) throw error;
  return mapPresenterRecord(data);
}

export async function updatePresenter(presenterId, values) {
  const { data, error } = await getSupabaseClient()
    .from("presenters")
    .update(values)
    .eq("id", presenterId)
    .select(PRESENTER_COLUMNS)
    .single();

  if (error) throw error;
  return mapPresenterRecord(data);
}

export async function transitionPresenterStatus(presenterId, status) {
  const { data, error } = await getSupabaseClient()
    .from("presenters")
    .update({ status })
    .eq("id", presenterId)
    .select(PRESENTER_COLUMNS)
    .single();

  if (error) throw error;
  return mapPresenterRecord(data);
}

export async function savePresenterShowAssignments({
  presenterId,
  showChoices,
  selectedShowIds,
}) {
  const selectedIds = new Set(selectedShowIds);
  const changes = showChoices.filter(
    (show) =>
      (show.presenter_id === presenterId && !selectedIds.has(show.id)) ||
      (show.presenter_id !== presenterId && selectedIds.has(show.id)),
  );
  const failures = [];
  let updatedCount = 0;

  for (const show of changes) {
    let query = getSupabaseClient()
      .from("shows")
      .update({
        presenter_id: selectedIds.has(show.id) ? presenterId : null,
      })
      .eq("id", show.id);

    query =
      show.presenter_id === null
        ? query.is("presenter_id", null)
        : query.eq("presenter_id", show.presenter_id);

    const { data, error } = await query.select("id").maybeSingle();
    if (error) {
      failures.push({ showTitle: show.title, message: error.message });
    } else if (!data) {
      failures.push({
        showTitle: show.title,
        message: "The assignment changed since the list was loaded.",
      });
    } else {
      updatedCount += 1;
    }
  }

  return { failures, updatedCount };
}

function mapPresenterRecord(row) {
  const artwork = row.artwork;
  const artworkUrl =
    artwork?.status === "published" &&
    artwork.bucket_id === "published-images" &&
    artwork.media_kind === "image"
      ? getSupabaseClient().storage
          .from("published-images")
          .getPublicUrl(artwork.object_path).data?.publicUrl ?? null
      : null;

  const shows = (row.shows ?? [])
    .map((show) => ({
      id: show.id,
      title: show.title,
      slug: show.slug,
      status: show.status,
      publishedAt: show.published_at,
      archivedAt: show.archived_at,
    }))
    .sort((left, right) => left.title.localeCompare(right.title));

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    bio: row.bio ?? "",
    artworkAssetId: row.artwork_asset_id,
    artworkStatus: artwork?.status ?? null,
    artworkUrl,
    artworkAlt: artwork?.alt_text ?? "",
    featuredRank: row.featured_rank,
    status: row.status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    shows,
  };
}

export async function deletePresenter(presenterId) {
  const supabase = getSupabaseClient();

  const { data: presenter, error: fetchError } = await supabase
    .from("presenters")
    .select("artwork_asset_id")
    .eq("id", presenterId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!presenter) throw new Error("Presenter not found.");

  const { error } = await supabase
    .from("presenters")
    .delete()
    .eq("id", presenterId);

  if (error) throw error;

  if (presenter.artwork_asset_id) {
    await supabase
      .from("media_assets")
      .delete()
      .eq("id", presenter.artwork_asset_id);
  }

  return { deletedId: presenterId };
}
