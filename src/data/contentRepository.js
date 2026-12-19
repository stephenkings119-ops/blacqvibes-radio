import { siteConfig } from "../config/site";
import { getPublicSupabaseClient } from "../lib/supabaseClient";
import { formatContentDate } from "../utils/contentFormatters";
import { getHomepageSettings } from "./homepageSettingsRepository";
import { mixContent } from "./local/mixContent";
import { podcastContent } from "./local/podcastContent";
import { showContent } from "./local/showContent";
import { newsContent } from "./local/newsContent";
import { contactPageContent } from "./local/contactPageContent";

const MEDIA_ASSET_COLUMNS =
  "id,bucket_id,object_path,media_kind,alt_text,status";
const SHOW_COLUMNS = `
  id,title,slug,description,featured_rank,status,published_at,archived_at,
  presenter:presenters!shows_presenter_id_fkey(
    name,bio,status,published_at,archived_at,
    artwork:media_assets!presenters_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
  ),
  artwork:media_assets!shows_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS}),
  schedules:show_schedules!show_schedules_show_id_fkey(
    days,start_time,end_time,timezone,slot_order,is_active
  )
`;
const SHOW_BROADCAST_COLUMNS = SHOW_COLUMNS.replace(
  "description,featured_rank",
  "description,broadcast_type,azuracast_playlist,featured_rank",
);
const PODCAST_EPISODE_COLUMNS = `
  id,title,slug,description,category,published_at,duration_seconds,
  featured_rank,status,archived_at,
  podcast:podcasts!podcast_episodes_podcast_id_fkey(
    id,title,status,published_at,archived_at,
    artwork:media_assets!podcasts_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
  ),
  artwork:media_assets!podcast_episodes_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS}),
  audio:media_assets!podcast_episodes_audio_asset_id_fkey(${MEDIA_ASSET_COLUMNS}),
  video:media_assets!podcast_episodes_video_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
`;

// Fallback column set for databases where the video_asset_id column
// (migration 20261218100001_shows_and_episodes_video_asset.sql) has not
// been applied yet. The video FK relationship does not exist until then.
const PODCAST_EPISODE_COLUMNS_WITHOUT_VIDEO = `
  id,title,slug,description,category,published_at,duration_seconds,
  featured_rank,status,archived_at,
  podcast:podcasts!podcast_episodes_podcast_id_fkey(
    id,title,status,published_at,archived_at,
    artwork:media_assets!podcasts_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
  ),
  artwork:media_assets!podcast_episodes_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS}),
  audio:media_assets!podcast_episodes_audio_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
`;
const MIX_COLUMNS = `
  id,title,slug,dj_name,description,genre,released_at,duration_seconds,
  featured_rank,status,published_at,archived_at,
  artwork:media_assets!mixes_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS}),
  audio:media_assets!mixes_audio_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
`;
const PRESENTER_COLUMNS = `
  id,name,slug,bio,status,published_at,archived_at,
  artwork:media_assets!presenters_artwork_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
`;
const NEWS_ARTICLE_COLUMNS = `
  id,title,slug,excerpt,body,author_name,featured_rank,status,published_at,archived_at,
  category:news_categories!news_articles_category_id_fkey(name,is_active),
  image:media_assets!news_articles_image_asset_id_fkey(${MEDIA_ASSET_COLUMNS})
`;

export async function getHomePageContent() {
  const client = getPublicSupabaseClient();
  const featuredSelect = (withPresenter) => `
          slot,position,
          show:shows!homepage_featured_items_show_id_fkey(${SHOW_COLUMNS}),
          episode:podcast_episodes!homepage_featured_items_episode_id_fkey(${PODCAST_EPISODE_COLUMNS}),
          mix:mixes!homepage_featured_items_mix_id_fkey(${MIX_COLUMNS}),
          article:news_articles!homepage_featured_items_article_id_fkey(${NEWS_ARTICLE_COLUMNS})${
            withPresenter
              ? `,\n          presenter:presenters!homepage_featured_items_presenter_id_fkey(${PRESENTER_COLUMNS})`
              : ""
          }
        `;

  const loadRows = async (withPresenter) =>
    executeRows(
      client
        .from("homepage_featured_items")
        .select(featuredSelect(withPresenter))
        .eq("is_active", true)
        .order("slot", { ascending: true })
        .order("position", { ascending: true }),
    );

  let rows;
  try {
    rows = await loadRows(true);
  } catch {
    // Pre-migration databases have no presenter placement column yet.
    try {
      rows = await loadRows(false);
    } catch {
      // homepage_featured_items table may not exist yet.
      rows = [];
    }
  }

  const featured = {
    featuredShows: [],
    featuredPresenters: [],
    latestPodcasts: [],
    featuredMixes: [],
    latestNews: [],
  };

  try {
    rows.forEach((row) => {
      const item = mapHomepageFeaturedItem(row);
      if (item) featured[item.key].push(item.value);
    });
  } catch {
    // A malformed row must not blank the entire homepage.
  }

  let settings;
  try {
    settings = await getHomepageSettings({ client });
  } catch {
    settings = mapHomepageSettings(null);
  }

  return {
    hero: settings?.hero ?? mapHomepageSettings(null).hero,
    sections: settings?.sections ?? mapHomepageSettings(null).sections,
    ...featured,
  };
}

export async function getShowDirectory() {
  const rows = await getPublishedRows(
    "shows",
    SHOW_COLUMNS,
    (query, now) => addPublishedFilters(query, now),
    (query) =>
      query
        .order("featured_rank", { ascending: true, nullsFirst: false })
        .order("published_at", { ascending: false }),
  );
  const items = rows.map(mapShow);

  return {
    ...withStationName(showContent),
    featuredSlug: getFeaturedSlug(rows),
    items,
  };
}

export async function getBroadcastShowDirectory() {
  const client = getPublicSupabaseClient();
  const now = new Date().toISOString();
  const loadRows = async (columns) => {
    let query = client.from("shows").select(columns);
    query = addPublishedFilters(query, now);
    return executeRows(query.order("title", { ascending: true }));
  };

  let rows;
  try {
    rows = await loadRows(SHOW_BROADCAST_COLUMNS);
  } catch {
    // Pre-migration databases do not have the broadcast columns yet.
    rows = await loadRows(SHOW_COLUMNS);
  }
  return rows.map(mapShow);
}

export async function getShowBySlug(slug) {
  const row = await getPublishedRowBySlug(
    "shows",
    SHOW_COLUMNS,
    slug,
    (query, now) => addPublishedFilters(query, now),
  );
  return row ? mapShow(row) : null;
}

export async function getPodcastDirectory() {
  const rows = await fetchPodcastEpisodeRows(
    addPodcastEpisodeFilters,
    (query) =>
      query
        .order("featured_rank", { ascending: true, nullsFirst: false })
        .order("published_at", { ascending: false }),
  );
  const items = rows.filter(isEligibleEpisode).map(mapPodcastEpisode);

  return {
    ...withStationName(podcastContent),
    featuredSlug: getFeaturedSlug(
      rows.filter(isEligibleEpisode),
      (episode) => episode.slug,
    ),
    items,
  };
}

export async function getPodcastEpisodeBySlug(slug) {
  const row = await fetchPodcastEpisodeRowBySlug(
    slug,
    addPodcastEpisodeFilters,
  );
  return row && isEligibleEpisode(row) ? mapPodcastEpisode(row) : null;
}

async function fetchPodcastEpisodeRows(filter, order) {
  try {
    return await getPublishedRows(
      "podcast_episodes",
      PODCAST_EPISODE_COLUMNS,
      filter,
      order,
    );
  } catch {
    // video_asset_id column may not exist yet (migration 20261218100001 not applied).
    return await getPublishedRows(
      "podcast_episodes",
      PODCAST_EPISODE_COLUMNS_WITHOUT_VIDEO,
      filter,
      order,
    );
  }
}

async function fetchPodcastEpisodeRowBySlug(slug, filter) {
  try {
    return await getPublishedRowBySlug(
      "podcast_episodes",
      PODCAST_EPISODE_COLUMNS,
      slug,
      filter,
    );
  } catch {
    // video_asset_id column may not exist yet (migration 20261218100001 not applied).
    return await getPublishedRowBySlug(
      "podcast_episodes",
      PODCAST_EPISODE_COLUMNS_WITHOUT_VIDEO,
      slug,
      filter,
    );
  }
}

export async function getMixDirectory() {
  const rows = await getPublishedRows(
    "mixes",
    MIX_COLUMNS,
    (query, now) =>
      addMixReleaseFilter(addPublishedFilters(query, now)),
    (query) =>
      query
        .order("featured_rank", { ascending: true, nullsFirst: false })
        .order("published_at", { ascending: false }),
  );
  const items = rows.map(mapMix);

  return {
    ...withStationName(mixContent),
    featuredSlug: getFeaturedSlug(rows),
    items,
  };
}

export async function getMixBySlug(slug) {
  const row = await getPublishedRowBySlug(
    "mixes",
    MIX_COLUMNS,
    slug,
    (query, now) =>
      addMixReleaseFilter(addPublishedFilters(query, now)),
  );
  return row ? mapMix(row) : null;
}

export async function getNewsDirectory() {
  const rows = await getPublishedRows(
    "news_articles",
    NEWS_ARTICLE_COLUMNS,
    (query, now) => addPublishedFilters(query, now),
    (query) =>
      query
        .order("featured_rank", { ascending: true, nullsFirst: false })
        .order("published_at", { ascending: false }),
  );
  const items = rows.map(mapNewsArticle);

  return {
    ...withStationName(newsContent),
    featuredSlug: getFeaturedSlug(rows),
    items,
  };
}

export async function getContactPageContent() {
  return contactPageContent;
}

export async function getNewsArticleBySlug(slug) {
  const row = await getPublishedRowBySlug(
    "news_articles",
    NEWS_ARTICLE_COLUMNS,
    slug,
    (query, now) => addPublishedFilters(query, now),
  );
  return row ? mapNewsArticle(row) : null;
}

export async function getNewsArticlePageBySlug(slug) {
  const row = await getPublishedRowBySlug(
    "news_articles",
    NEWS_ARTICLE_COLUMNS,
    slug,
    (query, now) => addPublishedFilters(query, now),
  );
  if (!row) return null;

  const article = mapNewsArticle(row);
  const client = getPublicSupabaseClient();
  const relationRows = await executeRows(
    client
      .from("news_article_relations")
      .select(
        `position,relatedArticle:news_articles!news_article_relations_related_article_id_fkey(${NEWS_ARTICLE_COLUMNS})`,
      )
      .eq("article_id", row.id)
      .eq("is_active", true)
      .order("position", { ascending: true }),
  );
  const relatedArticles = relationRows
    .map((relation) => relation.relatedArticle)
    .filter(isEligibleNewsArticle)
    .filter((related) => related.slug !== article.slug)
    .slice(0, 3)
    .map(mapNewsArticle);

  return { article, relatedArticles };
}

async function getPublishedRows(table, columns, filter, order) {
  const client = getPublicSupabaseClient();
  const now = new Date().toISOString();
  let query = client.from(table).select(columns);
  query = filter(query, now);
  if (order) query = order(query);
  return executeRows(query);
}

async function getPublishedRowBySlug(table, columns, slug, filter) {
  const client = getPublicSupabaseClient();
  const now = new Date().toISOString();
  let query = client.from(table).select(columns).eq("slug", slug);
  query = filter(query, now);
  return executeMaybeSingle(query);
}

function addPublishedFilters(query, now, prefix = "") {
  const field = (name) => (prefix ? `${prefix}.${name}` : name);
  return query
    .eq(field("status"), "published")
    .not(field("published_at"), "is", null)
    .lte(field("published_at"), now)
    .is(field("archived_at"), null);
}

function addPodcastEpisodeFilters(query, now) {
  return addPublishedFilters(
    addPublishedFilters(query, now, "podcast"),
    now,
  );
}

function addMixReleaseFilter(query) {
  return query.or(`released_at.is.null,released_at.lte.${getNairobiDate()}`);
}

async function executeRows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

async function executeMaybeSingle(query) {
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data ?? null;
}

function isEligiblePublished(item) {
  return Boolean(
    item &&
      item.status === "published" &&
      item.published_at &&
      new Date(item.published_at).getTime() <= Date.now() &&
      item.archived_at === null,
  );
}

function isEligibleEpisode(episode) {
  return (
    isEligiblePublished(episode) &&
    isEligiblePublished(episode.podcast)
  );
}

function isEligibleNewsArticle(article) {
  return isEligiblePublished(article);
}

function mapShow(row) {
  const schedules = (row.schedules ?? [])
    .filter((schedule) => schedule.is_active)
    .sort((left, right) => left.slot_order - right.slot_order)
    .map((schedule) => ({
      days: (schedule.days ?? []).map(getWeekdayName),
      startTime: formatTime(schedule.start_time),
      endTime: schedule.end_time ? formatTime(schedule.end_time) : null,
      timezone: schedule.timezone,
    }));
  const presenterName = isEligiblePublished(row.presenter)
    ? row.presenter.name
    : null;
  const presenterArtworkUrl = isEligiblePublished(row.presenter)
    ? getPublicMediaUrl(row.presenter.artwork, "image")
    : null;
  const artworkUrl = getPublicMediaUrl(row.artwork, "image");

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    broadcastType: row.broadcast_type ?? null,
    azuracastPlaylist: row.azuracast_playlist ?? null,
    presenterName,
    presenterBio: isEligiblePublished(row.presenter) ? row.presenter.bio : null,
    presenterArtworkUrl,
    presenterArtworkAlt: presenterArtworkUrl
      ? row.presenter.artwork.alt_text
      : null,
    schedule: schedules[0] ?? null,
    schedules,
    artworkUrl,
    artworkAlt: artworkUrl ? row.artwork.alt_text : null,
  };
}

function mapPodcastEpisode(row) {
  const episodeArtwork = getPublicMediaUrl(row.artwork, "image");
  const podcastArtwork = getPublicMediaUrl(row.podcast?.artwork, "image");
  const artworkUrl = episodeArtwork || podcastArtwork;
  const artwork = episodeArtwork ? row.artwork : row.podcast?.artwork;
  const videoUrl = getPublicMediaUrl(row.video ?? null, "video");

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    podcastName: row.podcast.title,
    category: row.category,
    publishedAt: row.published_at,
    duration: formatDuration(row.duration_seconds),
    artworkUrl,
    artworkAlt: artworkUrl ? artwork?.alt_text : null,
    audioUrl: getPublicMediaUrl(row.audio, "audio"),
    videoUrl,
    hasVideo: Boolean(videoUrl),
  };
}

function mapMix(row) {
  const artworkUrl = getPublicMediaUrl(row.artwork, "image");
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    djName: row.dj_name,
    description: row.description,
    genre: row.genre,
    releasedAt: row.released_at,
    duration: formatDuration(row.duration_seconds),
    artworkUrl,
    artworkAlt: artworkUrl ? row.artwork.alt_text : null,
    audioUrl: getPublicMediaUrl(row.audio, "audio"),
  };
}

function mapNewsArticle(row) {
  const imageUrl = getPublicMediaUrl(row.image, "image");
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    body: Array.isArray(row.body) ? row.body : [],
    category: row.category?.is_active ? row.category.name : null,
    author: row.author_name,
    publishedAt: row.published_at,
    imageUrl,
    imageAlt: imageUrl ? row.image.alt_text : null,
  };
}

function mapHomepageFeaturedItem(row) {
  const now = Date.now();
  let key;
  let content;
  let value;

  if (row.slot === "featured_shows" && isEligiblePublished(row.show)) {
    key = "featuredShows";
    content = mapShow(row.show);
    value = {
      ...mapHomeCard(content, "SHOW"),
      presenterName: content.presenterName,
      schedules: content.schedules,
      href: `/shows/${content.slug}`,
    };
  } else if (row.slot === "latest_podcasts" && isEligibleEpisode(row.episode)) {
    key = "latestPodcasts";
    content = mapPodcastEpisode(row.episode);
    value = {
      ...mapHomeCard(content, content.podcastName),
      meta: formatContentDate(content.publishedAt),
      href: `/podcasts/${content.slug}`,
    };
  } else if (row.slot === "featured_mixes" && isEligiblePublished(row.mix)) {
    if (row.mix.released_at && row.mix.released_at > getNairobiDate()) return null;
    key = "featuredMixes";
    content = mapMix(row.mix);
    value = {
      ...mapHomeCard(content, content.djName),
      meta: content.genre,
      href: `/mixes/${content.slug}`,
    };
  } else if (row.slot === "featured_presenters" && isEligiblePublished(row.presenter)) {
    key = "featuredPresenters";
    content = mapPresenter(row.presenter);
    value = content;
  } else if (
    row.slot === "latest_news" &&
    isEligibleNewsArticle(row.article)
  ) {
    key = "latestNews";
    content = mapNewsArticle(row.article);
    value = {
      ...mapHomeCard(content, content.category || "NEWS"),
      meta: content.author,
      publishedAt: content.publishedAt,
      href: `/news/${content.slug}`,
    };
  } else {
    return null;
  }

  if (
    !content ||
    (content.publishedAt &&
      new Date(content.publishedAt).getTime() > now)
  ) {
    return null;
  }

  return { key, value };
}

function mapPresenter(row) {
  const artworkUrl = getPublicMediaUrl(row.artwork, "image");
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    bio: row.bio,
    imageSrc: artworkUrl,
    imageAlt: artworkUrl ? row.artwork.alt_text : null,
  };
}

function mapHomeCard(item, eyebrow) {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    eyebrow,
    imageSrc: item.artworkUrl || item.imageUrl || null,
    imageAlt: item.artworkAlt || item.imageAlt || item.title,
  };
}

function getPublicMediaUrl(asset, expectedKind) {
  const bucketByKind = {
    image: "published-images",
    audio: "published-audio",
    video: "published-videos",
  };
  if (
    !asset ||
    asset.status !== "published" ||
    asset.media_kind !== expectedKind ||
    asset.bucket_id !== bucketByKind[expectedKind] ||
    !asset.object_path
  ) {
    return null;
  }

  return getPublicSupabaseClient().storage
    .from(asset.bucket_id)
    .getPublicUrl(asset.object_path).data?.publicUrl ?? null;
}

function getFeaturedSlug(rows, getSlug = (row) => row.slug) {
  const featured = rows.find((row) => row.featured_rank !== null);
  return featured ? getSlug(featured) : null;
}

function getWeekdayName(day) {
  return [
    "",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ][day] ?? `Day ${day}`;
}

function formatTime(value) {
  return typeof value === "string" ? value.slice(0, 5) : "";
}

function formatDuration(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} hr ${minutes} min` : `${minutes} min`;
}

function getNairobiDate() {
  const parts = new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Africa/Nairobi",
    year: "numeric",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function withStationName(directory) {
  return {
    ...directory,
    hero: {
      ...directory.hero,
      eyebrowStart: siteConfig.brand.stationName,
    },
  };
}
