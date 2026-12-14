import { getSupabaseClient } from "../../lib/supabaseClient.js";
import { safeHomepageDestination } from "../../data/homepageSettingsMapping.js";

export const HOMEPAGE_SLOTS = [
  { value: "featured_shows", label: "Featured Shows", field: "show_id", table: "shows" },
  { value: "featured_presenters", label: "Featured Presenters", field: "presenter_id", table: "presenters" },
  { value: "latest_podcasts", label: "Latest Podcasts", field: "episode_id", table: "podcast_episodes" },
  { value: "featured_mixes", label: "Featured Mixes", field: "mix_id", table: "mixes" },
  { value: "latest_news", label: "Latest News", field: "article_id", table: "news_articles" },
];

const PLACEMENT_COLUMNS_BASE = `
  id,slot,position,show_id,episode_id,mix_id,article_id,is_active,created_at,updated_at,
  show:shows!homepage_featured_items_show_id_fkey(id,title,slug,status,published_at,archived_at),
  episode:podcast_episodes!homepage_featured_items_episode_id_fkey(
    id,title,slug,status,published_at,archived_at,
    podcast:podcasts!podcast_episodes_podcast_id_fkey(id,title,status,published_at,archived_at)
  ),
  mix:mixes!homepage_featured_items_mix_id_fkey(id,title,slug,status,published_at,archived_at,released_at),
  article:news_articles!homepage_featured_items_article_id_fkey(id,title,slug,status,published_at,archived_at)
`;
const PLACEMENT_COLUMNS = `
  id,slot,position,show_id,episode_id,mix_id,article_id,presenter_id,is_active,created_at,updated_at,
  show:shows!homepage_featured_items_show_id_fkey(id,title,slug,status,published_at,archived_at),
  episode:podcast_episodes!homepage_featured_items_episode_id_fkey(
    id,title,slug,status,published_at,archived_at,
    podcast:podcasts!podcast_episodes_podcast_id_fkey(id,title,status,published_at,archived_at)
  ),
  mix:mixes!homepage_featured_items_mix_id_fkey(id,title,slug,status,published_at,archived_at,released_at),
  article:news_articles!homepage_featured_items_article_id_fkey(id,title,slug,status,published_at,archived_at),
  presenter:presenters!homepage_featured_items_presenter_id_fkey(id,name,slug,status,published_at,archived_at)
`;

async function withPlacementColumns(run) {
  const full = await run(PLACEMENT_COLUMNS);
  if (!full.error) return full;
  // Pre-migration databases have no presenter_id column yet; the failed
  // read/write is atomic, so retrying with the legacy columns is safe.
  return run(PLACEMENT_COLUMNS_BASE);
}

export function hasHomepagePermission(profile, permissions, action) {
  if (profile?.role === "master_admin" && profile.is_active) return true;
  return Boolean(profile?.is_active) && permissions.some((item) =>
    item.section === "homepage" && [action, "manage"].includes(item.action),
  );
}

export function isEligibleHomepageItem(item, slot, now = Date.now(), nairobiDate = getNairobiDate()) {
  if (!item || item.status !== "published" || !item.published_at ||
    new Date(item.published_at).getTime() > now || item.archived_at !== null) return false;
  if (slot === "latest_podcasts") {
    const podcast = item.podcast;
    return Boolean(podcast && podcast.status === "published" && podcast.published_at &&
      new Date(podcast.published_at).getTime() <= now && podcast.archived_at === null);
  }
  if (slot === "featured_mixes" && item.released_at && item.released_at > nairobiDate) return false;
  return HOMEPAGE_SLOTS.some((entry) => entry.value === slot);
}

export function getNextHomepagePosition(placements) {
  const used = new Set(placements.filter((item) => item.isActive ?? item.is_active).map((item) => item.position));
  for (let position = 0; position <= 32767; position += 1) {
    if (!used.has(position)) return position;
  }
  throw new Error("This homepage slot has reached its position limit.");
}

export async function listHomepagePlacements({ client = getSupabaseClient() } = {}) {
  const { data, error } = await withPlacementColumns((columns) =>
    client.from("homepage_featured_items")
      .select(columns)
      .order("slot", { ascending: true })
      .order("is_active", { ascending: false })
      .order("position", { ascending: true }));
  if (error) throw error;
  return (data || []).map(mapPlacement);
}

export async function listHomepageCandidates(slot, { client = getSupabaseClient(), now = new Date() } = {}) {
  const definition = HOMEPAGE_SLOTS.find((item) => item.value === slot);
  if (!definition) throw new Error("Choose a valid homepage placement slot.");
  const publishedAt = now.toISOString();
  const baseSelect = "id,title,slug,status,published_at,archived_at";
  let query;

  if (slot === "featured_shows") {
    query = client.from("shows").select(baseSelect).eq("status", "published").not("published_at", "is", null).lte("published_at", publishedAt).is("archived_at", null).order("title", { ascending: true });
  } else if (slot === "featured_presenters") {
    query = client.from("presenters").select("id,name,slug,status,published_at,archived_at").eq("status", "published").not("published_at", "is", null).lte("published_at", publishedAt).is("archived_at", null).order("name", { ascending: true });
  } else if (slot === "latest_podcasts") {
    query = client.from("podcast_episodes").select(`${baseSelect},podcast:podcasts!podcast_episodes_podcast_id_fkey(id,title,status,published_at,archived_at)`).eq("status", "published").not("published_at", "is", null).lte("published_at", publishedAt).is("archived_at", null).order("published_at", { ascending: false });
  } else if (slot === "featured_mixes") {
    query = client.from("mixes").select(`${baseSelect},released_at`).eq("status", "published").not("published_at", "is", null).lte("published_at", publishedAt).is("archived_at", null).order("title", { ascending: true });
  } else {
    query = client.from("news_articles").select(baseSelect).eq("status", "published").not("published_at", "is", null).lte("published_at", publishedAt).is("archived_at", null).order("title", { ascending: true });
  }

  const { data, error } = await query;
  if (error) throw error;
  const nairobiDate = getNairobiDate(now);
  return (data || [])
    .filter((item) => isEligibleHomepageItem(item, slot, now.getTime(), nairobiDate))
    .map((item) => ({ id: item.id, title: item.title || item.name, slug: item.slug, podcastTitle: item.podcast?.title || "" }));
}

export async function createHomepagePlacement(slot, contentId, { client = getSupabaseClient(), placements } = {}) {
  const definition = requireSlot(slot);
  await requireEligibleContent(slot, contentId, client);
  const current = placements || await listHomepagePlacements({ client });
  const position = getNextHomepagePosition(current.filter((item) => item.slot === slot));
  const values = { slot, position, is_active: true, [definition.field]: contentId };
  const { data, error } = await withPlacementColumns((columns) =>
    client.from("homepage_featured_items").insert(values).select(columns).single());
  if (error) throw error;
  return mapPlacement(data);
}

export async function updateHomepagePlacement(id, slot, contentId, { client = getSupabaseClient() } = {}) {
  const definition = requireSlot(slot);
  await requireEligibleContent(slot, contentId, client);
  const { data, error } = await withPlacementColumns((columns) =>
    client.from("homepage_featured_items")
      .update({ [definition.field]: contentId })
      .eq("id", id)
      .select(columns)
      .single());
  if (error) throw error;
  return mapPlacement(data);
}

async function requireEligibleContent(slot, contentId, client) {
  const candidates = await listHomepageCandidates(slot, { client });
  if (!candidates.some((candidate) => candidate.id === contentId)) {
    throw new Error("Choose currently published content that is eligible for this homepage section.");
  }
}

export async function setHomepagePlacementActive(placement, isActive, { client = getSupabaseClient(), placements } = {}) {
  let position = placement.position;
  if (isActive) {
    const current = placements || await listHomepagePlacements({ client });
    const activeInSlot = current.filter((item) => item.slot === placement.slot && item.id !== placement.id);
    if (activeInSlot.some((item) => item.isActive && item.position === position)) {
      position = getNextHomepagePosition(activeInSlot);
    }
  }
  const { data, error } = await withPlacementColumns((columns) =>
    client.from("homepage_featured_items")
      .update({ is_active: isActive, position })
      .eq("id", placement.id)
      .select(columns)
      .single());
  if (error) throw error;
  return mapPlacement(data);
}

const HOMEPAGE_SETTINGS_COLUMNS = `
  singleton,hero_headline,hero_description,hero_image_asset_id,
  hero_primary_label,hero_primary_destination,
  hero_secondary_label,hero_secondary_destination,sections,updated_at
`;

export async function getHomepageSettingsForAdmin({ client = getSupabaseClient() } = {}) {
  const { data, error } = await client.from("homepage_settings")
    .select(HOMEPAGE_SETTINGS_COLUMNS)
    .eq("singleton", true)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function saveHomepageSettings(values, { client = getSupabaseClient() } = {}) {
  const allowed = [
    "hero_headline",
    "hero_description",
    "hero_image_asset_id",
    "hero_primary_label",
    "hero_primary_destination",
    "hero_secondary_label",
    "hero_secondary_destination",
    "sections",
  ];
  const row = { singleton: true, updated_at: new Date().toISOString() };
  allowed.forEach((field) => {
    row[field] = values?.[field] ?? null;
  });
  if (!Array.isArray(row.sections)) row.sections = [];
  if (row.hero_primary_destination) {
    row.hero_primary_destination = safeHomepageDestination(row.hero_primary_destination, "/live");
  }
  if (row.hero_secondary_destination) {
    row.hero_secondary_destination = safeHomepageDestination(row.hero_secondary_destination, "/shows");
  }
  row.sections = row.sections.map((section) => (
    section && typeof section === "object"
      ? { ...section, actionTo: safeHomepageDestination(section.actionTo, "/") }
      : section
  ));
  const { data, error } = await client.from("homepage_settings")
    .upsert(row, { onConflict: "singleton" })
    .select(HOMEPAGE_SETTINGS_COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function moveHomepagePlacement(placement, direction, { client = getSupabaseClient(), placements } = {}) {
  if (!placement.isActive || !["up", "down"].includes(direction)) return false;
  const current = placements || await listHomepagePlacements({ client });
  const active = current.filter((item) => item.slot === placement.slot && item.isActive).sort((a, b) => a.position - b.position);
  const index = active.findIndex((item) => item.id === placement.id);
  const neighbor = active[index + (direction === "up" ? -1 : 1)];
  if (!neighbor) return false;
  const temporaryPosition = getNextHomepagePosition(active);
  let phase = 0;
  try {
    await updatePosition(client, placement.id, temporaryPosition); phase = 1;
    await updatePosition(client, neighbor.id, placement.position); phase = 2;
    await updatePosition(client, placement.id, neighbor.position);
  } catch (error) {
    try {
      if (phase === 1) await updatePosition(client, placement.id, placement.position);
      if (phase === 2) {
        await updatePosition(client, neighbor.id, neighbor.position);
        await updatePosition(client, placement.id, placement.position);
      }
    } catch {
      throw new Error("Ordering failed and automatic recovery was incomplete. Reload the placements before continuing.");
    }
    throw error;
  }
  return true;
}

function requireSlot(slot) {
  const definition = HOMEPAGE_SLOTS.find((item) => item.value === slot);
  if (!definition) throw new Error("Choose a valid homepage placement slot.");
  return definition;
}

async function updatePosition(client, id, position) {
  const { error } = await client.from("homepage_featured_items").update({ position }).eq("id", id);
  if (error) throw error;
}

function mapPlacement(row) {
  const definition = requireSlot(row.slot);
  const content = row.show || row.episode || row.mix || row.article || row.presenter;
  return {
    id: row.id,
    slot: row.slot,
    position: row.position,
    isActive: row.is_active,
    contentId: row[definition.field],
    contentTitle: row.episode ? `${row.episode.title} — ${row.episode.podcast?.title || "Podcast"}` : content?.title || content?.name || "Unavailable content",
    contentStatus: content?.status || "unavailable",
    content,
    isEligible: isEligibleHomepageItem(content, row.slot),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getNairobiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "2-digit", timeZone: "Africa/Nairobi", year: "numeric",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
