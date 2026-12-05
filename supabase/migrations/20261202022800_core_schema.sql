-- BlacqVibes Radio database foundation.
-- No content or administrator identities are seeded by this migration.
-- The first Master Admin must be provisioned out of band by the project owner
-- after inviting the matching Auth user. There is intentionally no public
-- bootstrap function or self-registration path.

begin;

create schema if not exists private;
revoke all on schema private from public;

create type public.content_status as enum ('draft', 'published', 'archived');
create type public.admin_role as enum ('master_admin', 'normal_admin');
create type public.admin_section as enum (
  'presenters',
  'shows',
  'podcasts',
  'mixes',
  'news',
  'homepage',
  'media',
  'contact_messages',
  'website_settings',
  'radio_settings',
  'admin_accounts',
  'admin_activity'
);
create type public.admin_action as enum (
  'read',
  'create',
  'edit',
  'publish',
  'archive',
  'manage'
);
create type public.contact_message_status as enum (
  'new',
  'read',
  'replied',
  'archived'
);
create type public.media_kind as enum ('image', 'audio');

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.touch_updated_at() from public, anon, authenticated;

create table public.admin_profiles (
  user_id uuid primary key references auth.users (id) on delete restrict,
  role public.admin_role not null default 'normal_admin',
  is_active boolean not null default true,
  display_name text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.admin_permissions (
  user_id uuid not null references public.admin_profiles (user_id) on delete cascade,
  section public.admin_section not null,
  action public.admin_action not null,
  granted_by uuid references public.admin_profiles (user_id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, section, action)
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null
    check (
      bucket_id in (
        'draft-images',
        'published-images',
        'draft-audio',
        'published-audio'
      )
    ),
  object_path text not null
    check (
      object_path <> ''
      and pg_catalog.left(object_path, 1) <> '/'
      and pg_catalog.strpos(object_path, '..') = 0
    ),
  media_kind public.media_kind not null,
  mime_type text not null,
  size_bytes bigint not null
    check (size_bytes > 0 and size_bytes <= 209715200),
  alt_text text,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  archived_at timestamptz,
  uploaded_by uuid references public.admin_profiles (user_id) on delete set null
    default auth.uid(),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (bucket_id, object_path),
  check (
    (
      media_kind = 'image'
      and (
        (status = 'published' and bucket_id = 'published-images')
        or (status <> 'published' and bucket_id = 'draft-images')
      )
    )
    or (
      media_kind = 'audio'
      and (
        (status = 'published' and bucket_id = 'published-audio')
        or (status <> 'published' and bucket_id = 'draft-audio')
      )
    )
  ),
  check (
    (media_kind = 'image' and size_bytes <= 10485760)
    or (media_kind = 'audio' and size_bytes <= 209715200)
  ),
  check (
    (
      media_kind = 'image'
      and mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
    )
    or (
      media_kind = 'audio'
      and mime_type in (
        'audio/mpeg',
        'audio/mp4',
        'audio/aac',
        'audio/ogg',
        'audio/wav'
      )
    )
  )
);

create table public.presenters (
  id uuid primary key default gen_random_uuid(),
  name text not null check (pg_catalog.length(pg_catalog.btrim(name)) between 1 and 160),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  bio text,
  artwork_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  featured_rank smallint check (featured_rank is null or featured_rank >= 0),
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.shows (
  id uuid primary key default gen_random_uuid(),
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 200),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  presenter_id uuid references public.presenters (id) on delete restrict,
  artwork_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  featured_rank smallint check (featured_rank is null or featured_rank >= 0),
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.show_schedules (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows (id) on delete cascade,
  slot_order smallint not null default 0 check (slot_order >= 0),
  days smallint[] not null
    check (
      pg_catalog.cardinality(days) > 0
      and days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
    ),
  start_time time not null,
  end_time time,
  timezone text not null default 'Africa/Nairobi'
    check (pg_catalog.length(pg_catalog.btrim(timezone)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (show_id, slot_order),
  check (end_time is null or end_time <> start_time)
);

create table public.podcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 200),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  presenter_id uuid references public.presenters (id) on delete restrict,
  artwork_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.podcast_episodes (
  id uuid primary key default gen_random_uuid(),
  podcast_id uuid not null references public.podcasts (id) on delete restrict,
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 200),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  category text,
  episode_number integer check (episode_number is null or episode_number >= 0),
  published_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  artwork_asset_id uuid references public.media_assets (id) on delete restrict,
  audio_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  featured_rank smallint check (featured_rank is null or featured_rank >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.mixes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 200),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  dj_name text not null check (pg_catalog.length(pg_catalog.btrim(dj_name)) between 1 and 160),
  description text,
  genre text,
  released_at date,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  artwork_asset_id uuid references public.media_assets (id) on delete restrict,
  audio_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  featured_rank smallint check (featured_rank is null or featured_rank >= 0),
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.news_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (pg_catalog.length(pg_catalog.btrim(name)) between 1 and 100),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.news_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 240),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  excerpt text,
  body text[] not null default array[]::text[],
  category_id uuid references public.news_categories (id) on delete restrict,
  author_name text,
  image_asset_id uuid references public.media_assets (id) on delete restrict,
  status public.content_status not null default 'draft',
  featured_rank smallint check (featured_rank is null or featured_rank >= 0),
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.news_article_relations (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.news_articles (id) on delete cascade,
  related_article_id uuid not null references public.news_articles (id) on delete cascade,
  position smallint not null default 0 check (position >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  unique (article_id, related_article_id),
  unique (article_id, position),
  check (article_id <> related_article_id)
);

create table public.homepage_featured_items (
  id uuid primary key default gen_random_uuid(),
  slot text not null
    check (
      slot in (
        'featured_shows',
        'latest_podcasts',
        'featured_mixes',
        'latest_news'
      )
    ),
  position smallint not null check (position >= 0),
  show_id uuid references public.shows (id) on delete restrict,
  episode_id uuid references public.podcast_episodes (id) on delete restrict,
  mix_id uuid references public.mixes (id) on delete restrict,
  article_id uuid references public.news_articles (id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  check (
    (
      slot = 'featured_shows'
      and show_id is not null
      and episode_id is null
      and mix_id is null
      and article_id is null
    )
    or (
      slot = 'latest_podcasts'
      and show_id is null
      and episode_id is not null
      and mix_id is null
      and article_id is null
    )
    or (
      slot = 'featured_mixes'
      and show_id is null
      and episode_id is null
      and mix_id is not null
      and article_id is null
    )
    or (
      slot = 'latest_news'
      and show_id is null
      and episode_id is null
      and mix_id is null
      and article_id is not null
    )
  )
);

create table public.website_settings (
  singleton boolean primary key default true check (singleton),
  contact_email text,
  whatsapp_phone text,
  whatsapp_url text,
  social_links jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(social_links) = 'array'),
  station_description text,
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.radio_settings (
  singleton boolean primary key default true check (singleton),
  stream_url text
    check (stream_url is null or stream_url ~ '^https?://'),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null
    check (pg_catalog.length(pg_catalog.btrim(sender_name)) between 1 and 160),
  sender_email text not null
    check (pg_catalog.length(pg_catalog.btrim(sender_email)) between 3 and 254),
  enquiry_type text not null
    check (pg_catalog.length(pg_catalog.btrim(enquiry_type)) between 1 and 80),
  message text not null
    check (pg_catalog.length(pg_catalog.btrim(message)) between 1 and 20000),
  status public.contact_message_status not null default 'new',
  assigned_to uuid references public.admin_profiles (user_id) on delete set null,
  submitted_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default (pg_catalog.now() + interval '12 months'),
  read_at timestamptz,
  replied_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now()
);

create table private.contact_submission_limits (
  key_hash bytea primary key
    check (pg_catalog.octet_length(key_hash) = 32),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null check (expires_at > window_started_at)
);

create table public.admin_activity (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.admin_profiles (user_id) on delete set null,
  section public.admin_section not null,
  entity_id text,
  event_type text not null
    check (pg_catalog.length(pg_catalog.btrim(event_type)) between 1 and 80),
  details jsonb not null default '{}'::jsonb
    check (pg_catalog.jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default pg_catalog.now()
);

create unique index presenters_slug_lower_uidx
  on public.presenters (pg_catalog.lower(slug));
create unique index shows_slug_lower_uidx
  on public.shows (pg_catalog.lower(slug));
create unique index podcasts_slug_lower_uidx
  on public.podcasts (pg_catalog.lower(slug));
create unique index podcast_episodes_slug_lower_uidx
  on public.podcast_episodes (pg_catalog.lower(slug));
create unique index mixes_slug_lower_uidx
  on public.mixes (pg_catalog.lower(slug));
create unique index news_categories_slug_lower_uidx
  on public.news_categories (pg_catalog.lower(slug));
create unique index news_articles_slug_lower_uidx
  on public.news_articles (pg_catalog.lower(slug));

create unique index presenters_featured_rank_uidx
  on public.presenters (featured_rank)
  where featured_rank is not null and status <> 'archived';
create unique index shows_featured_rank_uidx
  on public.shows (featured_rank)
  where featured_rank is not null and status <> 'archived';
create unique index podcast_episodes_featured_rank_uidx
  on public.podcast_episodes (featured_rank)
  where featured_rank is not null and status <> 'archived';
create unique index mixes_featured_rank_uidx
  on public.mixes (featured_rank)
  where featured_rank is not null and status <> 'archived';
create unique index news_articles_featured_rank_uidx
  on public.news_articles (featured_rank)
  where featured_rank is not null and status <> 'archived';

create unique index homepage_featured_slot_position_uidx
  on public.homepage_featured_items (slot, position)
  where is_active;
create unique index homepage_featured_show_uidx
  on public.homepage_featured_items (show_id)
  where show_id is not null and is_active;
create unique index homepage_featured_episode_uidx
  on public.homepage_featured_items (episode_id)
  where episode_id is not null and is_active;
create unique index homepage_featured_mix_uidx
  on public.homepage_featured_items (mix_id)
  where mix_id is not null and is_active;
create unique index homepage_featured_article_uidx
  on public.homepage_featured_items (article_id)
  where article_id is not null and is_active;
create index homepage_featured_show_id_idx
  on public.homepage_featured_items (show_id);
create index homepage_featured_episode_id_idx
  on public.homepage_featured_items (episode_id);
create index homepage_featured_mix_id_idx
  on public.homepage_featured_items (mix_id);
create index homepage_featured_article_id_idx
  on public.homepage_featured_items (article_id);

create index admin_permissions_granted_by_idx
  on public.admin_permissions (granted_by);
create index media_assets_uploaded_by_idx
  on public.media_assets (uploaded_by);
create index presenters_status_published_idx
  on public.presenters (published_at desc)
  where status = 'published';
create index shows_status_published_idx
  on public.shows (published_at desc)
  where status = 'published';
create index shows_presenter_id_idx on public.shows (presenter_id);
create index presenters_artwork_asset_id_idx on public.presenters (artwork_asset_id);
create index shows_artwork_asset_id_idx on public.shows (artwork_asset_id);
create index show_schedules_show_order_idx
  on public.show_schedules (show_id, slot_order)
  where is_active;
create index podcasts_artwork_asset_id_idx on public.podcasts (artwork_asset_id);
create index podcasts_presenter_id_idx on public.podcasts (presenter_id);
create index podcasts_status_published_idx
  on public.podcasts (published_at desc)
  where status = 'published';
create index podcast_episodes_artwork_asset_id_idx
  on public.podcast_episodes (artwork_asset_id);
create index podcast_episodes_audio_asset_id_idx
  on public.podcast_episodes (audio_asset_id);
create index podcast_episodes_podcast_id_idx
  on public.podcast_episodes (podcast_id);
create index podcast_episodes_podcast_published_idx
  on public.podcast_episodes (podcast_id, published_at desc)
  where status = 'published';
create index mixes_artwork_asset_id_idx on public.mixes (artwork_asset_id);
create index mixes_audio_asset_id_idx on public.mixes (audio_asset_id);
create index mixes_status_published_idx
  on public.mixes (released_at desc)
  where status = 'published';
create index news_articles_category_published_idx
  on public.news_articles (category_id, published_at desc)
  where status = 'published';
create index news_articles_category_id_idx
  on public.news_articles (category_id);
create index news_articles_image_asset_id_idx
  on public.news_articles (image_asset_id);
create index news_articles_published_idx
  on public.news_articles (published_at desc)
  where status = 'published';
create index news_relations_article_position_idx
  on public.news_article_relations (article_id, position);
create index news_relations_related_article_idx
  on public.news_article_relations (related_article_id);
create index media_assets_status_created_idx
  on public.media_assets (status, created_at desc);
create index contact_messages_status_submitted_idx
  on public.contact_messages (status, submitted_at desc);
create index contact_messages_expires_idx
  on public.contact_messages (expires_at);
create index contact_messages_assigned_to_idx
  on public.contact_messages (assigned_to);
create index contact_submission_limits_expires_idx
  on private.contact_submission_limits (expires_at);
create index admin_activity_created_idx
  on public.admin_activity (created_at desc);
create index admin_activity_actor_user_id_idx
  on public.admin_activity (actor_user_id);
create index admin_activity_section_created_idx
  on public.admin_activity (section, created_at desc);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'admin_profiles',
    'media_assets',
    'presenters',
    'shows',
    'show_schedules',
    'podcasts',
    'podcast_episodes',
    'mixes',
    'news_categories',
    'news_articles',
    'homepage_featured_items',
    'website_settings',
    'radio_settings',
    'contact_messages'
  ]
  loop
    execute pg_catalog.format(
      'create trigger %I before update on public.%I for each row execute function private.touch_updated_at()',
      'touch_' || table_name || '_updated_at',
      table_name
    );
  end loop;
end;
$$;

alter table public.admin_profiles enable row level security;
alter table public.admin_permissions enable row level security;
alter table public.media_assets enable row level security;
alter table public.presenters enable row level security;
alter table public.shows enable row level security;
alter table public.show_schedules enable row level security;
alter table public.podcasts enable row level security;
alter table public.podcast_episodes enable row level security;
alter table public.mixes enable row level security;
alter table public.news_categories enable row level security;
alter table public.news_articles enable row level security;
alter table public.news_article_relations enable row level security;
alter table public.homepage_featured_items enable row level security;
alter table public.website_settings enable row level security;
alter table public.radio_settings enable row level security;
alter table public.contact_messages enable row level security;
alter table public.admin_activity enable row level security;
alter table private.contact_submission_limits enable row level security;
revoke all on table private.contact_submission_limits from public, anon, authenticated;

comment on table public.admin_profiles is
  'No public bootstrap path exists. The first Master Admin must be invited by the project owner and provisioned through a trusted operator-only database workflow.';
comment on table public.contact_messages is
  'Public submissions must be inserted by a rate-limited server-side endpoint; no anonymous table insert policy is provided.';
comment on table private.contact_submission_limits is
  'Stores only keyed hashes and short-lived counters. The trusted contact endpoint must hash identifiers and use the atomic rate-limit function.';
comment on table public.homepage_featured_items is
  'Repository mapping must return the existing homepage featuredShows, latestPodcasts, featuredMixes, and latestNews arrays.';
comment on table public.show_schedules is
  'Multiple ordered broadcast slots are supported. Preserve the legacy schedule object as the primary slot and expose all slots through a new schedules array in the repository adapter.';
comment on column public.podcast_episodes.published_at is
  'Canonical publication timestamp used both for episode display and published-only visibility.';
comment on table public.media_assets is
  'Draft images/audio belong in private draft-images/draft-audio buckets; published images/audio belong in public published-images/published-audio buckets. Promotion requires a trusted server-side workflow.';

commit;
