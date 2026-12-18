import { getSupabaseClient } from "../../lib/supabaseClient";

const SHOW_COLUMNS = `
  id,title,slug,description,broadcast_type,azuracast_playlist,presenter_id,artwork_asset_id,video_asset_id,featured_rank,
  status,published_at,archived_at,updated_at,
  presenter:presenters!shows_presenter_id_fkey(name,status,published_at,archived_at),
  artwork:media_assets!shows_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  ),
  video:media_assets!shows_video_asset_id_fkey(
    id,bucket_id,object_path,media_kind,mime_type,size_bytes,status
  ),
  schedules:show_schedules!show_schedules_show_id_fkey(
    id,slot_order,days,start_time,end_time,timezone,is_active
  )
`;

const LEGACY_SHOW_COLUMNS = `
  id,title,slug,description,presenter_id,artwork_asset_id,featured_rank,
  status,published_at,archived_at,updated_at,
  presenter:presenters!shows_presenter_id_fkey(name,status,published_at,archived_at),
  artwork:media_assets!shows_artwork_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  ),
  schedules:show_schedules!show_schedules_show_id_fkey(
    id,slot_order,days,start_time,end_time,timezone,is_active
  )
`;

let broadcastColumnsPromise = null;

async function broadcastColumnsAvailable() {
  broadcastColumnsPromise ??= (async () => {
    const { error } = await getSupabaseClient()
      .from("shows")
      .select("azuracast_playlist")
      .limit(1);
    return !error;
  })();
  return broadcastColumnsPromise;
}

function showColumns(hasBroadcastColumns) {
  return hasBroadcastColumns ? SHOW_COLUMNS : LEGACY_SHOW_COLUMNS;
}

function showValuesForDatabase(values, hasBroadcastColumns) {
  if (hasBroadcastColumns) return values;
  const legacyValues = { ...values };
  delete legacyValues.broadcast_type;
  delete legacyValues.azuracast_playlist;
  delete legacyValues.video_asset_id;
  return legacyValues;
}

export async function listShows({
  page = 1,
  pageSize = 15,
  search = "",
  status = "all",
}) {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("shows")
    .select(showColumns(await broadcastColumnsAvailable()), { count: "exact" })
    .order("updated_at", { ascending: false });

  if (status !== "all") query = query.eq("status", status);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) {
    throw new Error("The show directory count was not returned.");
  }

  return {
    items: (data ?? []).map(mapShowRecord),
    totalCount: count,
  };
}

export async function getAvailablePresenters() {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("presenters")
    .select("id,name,status,published_at,archived_at")
    .eq("status", "published")
    .not("published_at", "is", null)
    .lte("published_at", now)
    .is("archived_at", null)
    .order("name", { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function showSlugExists(slug, excludeId = null) {
  const supabase = getSupabaseClient();
  let query = supabase.from("shows").select("id").eq("slug", slug).limit(1);
  if (excludeId) query = query.neq("id", excludeId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createShow(values) {
  const hasBroadcastColumns = await broadcastColumnsAvailable();
  const { data, error } = await getSupabaseClient()
    .from("shows")
    .insert(showValuesForDatabase(values, hasBroadcastColumns))
    .select(showColumns(hasBroadcastColumns))
    .single();

  if (error) throw error;
  return mapShowRecord(data);
}

export async function updateShow(showId, values) {
  const hasBroadcastColumns = await broadcastColumnsAvailable();
  const { data, error } = await getSupabaseClient()
    .from("shows")
    .update(showValuesForDatabase(values, hasBroadcastColumns))
    .eq("id", showId)
    .select(showColumns(hasBroadcastColumns))
    .single();

  if (error) throw error;
  return mapShowRecord(data);
}

export async function transitionShowStatus(showId, status) {
  const { data, error } = await getSupabaseClient()
    .from("shows")
    .update({ status })
    .eq("id", showId)
    .select(SHOW_COLUMNS)
    .single();

  if (error) throw error;
  return mapShowRecord(data);
}

export async function saveShowSchedules(showId, schedules) {
  const supabase = getSupabaseClient();

  for (const schedule of schedules) {
    const targetShowId = schedule.showId || showId;
    let slotOrder = schedule.slotOrder;

    if (schedule.id && targetShowId !== showId) {
      const { data: lastSlot, error: slotError } = await supabase
        .from("show_schedules")
        .select("slot_order")
        .eq("show_id", targetShowId)
        .order("slot_order", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (slotError) throw slotError;
      slotOrder = (lastSlot?.slot_order ?? -1) + 1;
      if (slotOrder > 32767) {
        throw new Error("The selected show has reached its schedule slot limit.");
      }
    }

    const values = {
      show_id: targetShowId,
      slot_order: slotOrder,
      days: schedule.days,
      start_time: schedule.startTime,
      end_time: schedule.endTime || null,
      timezone: schedule.timezone.trim(),
      is_active: schedule.isActive,
    };

    if (schedule.id) {
      if (!scheduleChanged(schedule, values, showId, targetShowId)) continue;

      const { data, error } = await supabase
        .from("show_schedules")
        .update(values)
        .eq("id", schedule.id)
        .eq("show_id", showId)
        .select("id")
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        throw new Error(
          "A schedule could not be updated. Refresh the show and try again.",
        );
      }
      continue;
    }

    if (!schedule.isActive) continue;

    const { error } = await supabase.from("show_schedules").insert({
      ...values,
    });
    if (error) throw error;
  }
}

export async function listSchedules() {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows((start, end) =>
    supabase
      .from("show_schedules")
      .select(
        `
          id,show_id,slot_order,days,start_time,end_time,timezone,is_active,
          show:shows!show_schedules_show_id_fkey(
            id,title,slug,status,
            presenter:presenters!shows_presenter_id_fkey(name)
          )
        `,
        { count: "exact" },
      )
      .order("show_id", { ascending: true })
      .order("slot_order", { ascending: true })
      .range(start, end),
  );

  return rows.map((row) => ({
    id: row.id,
    showId: row.show_id,
    slotOrder: row.slot_order,
    days: row.days ?? [],
    startTime: formatTime(row.start_time),
    endTime: row.end_time ? formatTime(row.end_time) : "",
    timezone: row.timezone,
    isActive: row.is_active,
    show: row.show
      ? {
          id: row.show.id,
          title: row.show.title,
          slug: row.show.slug,
          status: row.show.status,
          presenterName: row.show.presenter?.name ?? null,
        }
      : null,
  }));
}

export async function listScheduleShows() {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows((start, end) =>
    supabase
      .from("shows")
      .select(
        `
          id,title,slug,status,
          presenter:presenters!shows_presenter_id_fkey(name)
        `,
        { count: "exact" },
      )
      .order("title", { ascending: true })
      .range(start, end),
  );

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    presenterName: row.presenter?.name ?? null,
  }));
}

function mapShowRecord(row) {
  const schedules = (row.schedules ?? [])
    .map((schedule) => ({
      id: schedule.id,
      slotOrder: schedule.slot_order,
      days: schedule.days ?? [],
      startTime: formatTime(schedule.start_time),
      endTime: schedule.end_time ? formatTime(schedule.end_time) : "",
      timezone: schedule.timezone,
      isActive: schedule.is_active,
    }))
    .sort((left, right) => left.slotOrder - right.slotOrder);
  const artwork = row.artwork;
  const artworkUrl =
    artwork?.status === "published" &&
    artwork.bucket_id === "published-images" &&
    artwork.media_kind === "image"
      ? getSupabaseClient().storage
          .from("published-images")
          .getPublicUrl(artwork.object_path).data?.publicUrl ?? null
      : null;
  const video = row.video;
  const videoUrl =
    video?.status === "published" &&
    video.bucket_id === "published-videos" &&
    video.media_kind === "video"
      ? getSupabaseClient().storage
          .from("published-videos")
          .getPublicUrl(video.object_path).data?.publicUrl ?? null
      : null;

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description ?? "",
    broadcastType: row.broadcast_type ?? "",
    azuracastPlaylist: row.azuracast_playlist ?? "",
    presenterId: row.presenter_id,
    artworkAssetId: row.artwork_asset_id,
    videoAssetId: row.video_asset_id,
    artworkStatus: artwork?.status ?? null,
    artworkUrl,
    artworkAlt: artwork?.alt_text ?? "",
    videoStatus: video?.status ?? null,
    videoUrl,
    featuredRank: row.featured_rank,
    status: row.status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
    schedules,
  };
}

function formatTime(value) {
  return typeof value === "string" ? value.slice(0, 5) : "";
}

function scheduleChanged(schedule, values, originalShowId, targetShowId) {
  return (
    originalShowId !== targetShowId ||
    schedule.slotOrder !== values.slot_order ||
    schedule.startTime !== values.start_time ||
    schedule.endTime !== (values.end_time ?? "") ||
    schedule.timezone !== values.timezone ||
    schedule.isActive !== values.is_active ||
    schedule.days.length !== values.days.length ||
    schedule.days.some((day, index) => day !== values.days[index])
  );
}

async function fetchAllRows(createQuery) {
  const pageSize = 500;
  const rows = [];

  for (let start = 0; ; start += pageSize) {
    const { data, count, error } = await createQuery(
      start,
      start + pageSize - 1,
    );
    if (error) throw error;
    if (count === null) {
      throw new Error("The database did not return the record count.");
    }

    rows.push(...(data ?? []));
    if (rows.length >= count || (data ?? []).length < pageSize) return rows;
  }
}

export async function deleteShow(showId) {
  const supabase = getSupabaseClient();

  const { data: show, error: fetchError } = await supabase
    .from("shows")
    .select("artwork_asset_id,video_asset_id")
    .eq("id", showId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!show) throw new Error("Show not found.");

  const { error } = await supabase.from("shows").delete().eq("id", showId);

  if (error) throw error;

  const assetIds = [
    show.artwork_asset_id,
    show.video_asset_id,
  ].filter(Boolean);

  if (assetIds.length > 0) {
    await supabase.from("media_assets").delete().in("id", assetIds);
  }

  return { deletedId: showId };
}
