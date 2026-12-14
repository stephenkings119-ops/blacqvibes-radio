-- Homepage settings (hero + section configuration) and presenter placements.
-- Mirrors the website_settings/homepage_featured_items patterns: public read,
-- homepage-section administrators write, service role full access.

create table public.homepage_settings (
  singleton boolean primary key default true check (singleton),
  hero_headline text
    check (
      hero_headline is null
      or pg_catalog.length(pg_catalog.btrim(hero_headline)) between 1 and 200
    ),
  hero_description text
    check (
      hero_description is null
      or pg_catalog.length(pg_catalog.btrim(hero_description)) between 1 and 600
    ),
  hero_image_asset_id uuid references public.media_assets (id) on delete set null,
  hero_primary_label text
    check (
      hero_primary_label is null
      or pg_catalog.length(pg_catalog.btrim(hero_primary_label)) between 1 and 80
    ),
  hero_primary_destination text
    check (
      hero_primary_destination is null
      or pg_catalog.length(pg_catalog.btrim(hero_primary_destination)) between 1 and 200
    ),
  hero_secondary_label text
    check (
      hero_secondary_label is null
      or pg_catalog.length(pg_catalog.btrim(hero_secondary_label)) between 1 and 80
    ),
  hero_secondary_destination text
    check (
      hero_secondary_destination is null
      or pg_catalog.length(pg_catalog.btrim(hero_secondary_destination)) between 1 and 200
    ),
  sections jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(sections) = 'array'),
  updated_at timestamptz not null default pg_catalog.now()
);

insert into public.homepage_settings (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.homepage_settings enable row level security;

create policy homepage_settings_public_read
on public.homepage_settings
for select to anon, authenticated
using (true);
create policy homepage_settings_insert_authorized
on public.homepage_settings
for insert to authenticated
with check (private.has_admin_permission('homepage', 'create'));
create policy homepage_settings_update_authorized
on public.homepage_settings
for update to authenticated
using (private.has_admin_permission('homepage', 'edit'))
with check (private.has_admin_permission('homepage', 'edit'));

grant select on public.homepage_settings to anon, authenticated;
grant insert, update on public.homepage_settings to authenticated;
grant all on public.homepage_settings to service_role;

comment on table public.homepage_settings is
  'Singleton homepage configuration: hero content and ordered/visible homepage sections.';

-- Featured presenters slot on the existing placements table.
alter table public.homepage_featured_items
  add column presenter_id uuid references public.presenters (id) on delete restrict;

alter table public.homepage_featured_items
  drop constraint if exists homepage_featured_items_slot_check,
  drop constraint if exists homepage_featured_items_check;

alter table public.homepage_featured_items
  add constraint homepage_featured_items_slot_check
    check (
      slot in (
        'featured_shows',
        'latest_podcasts',
        'featured_mixes',
        'latest_news',
        'featured_presenters'
      )
    ),
  add constraint homepage_featured_items_check
    check (
      (
        slot = 'featured_shows'
        and show_id is not null
        and episode_id is null
        and mix_id is null
        and article_id is null
        and presenter_id is null
      )
      or (
        slot = 'latest_podcasts'
        and show_id is null
        and episode_id is not null
        and mix_id is null
        and article_id is null
        and presenter_id is null
      )
      or (
        slot = 'featured_mixes'
        and show_id is null
        and episode_id is null
        and mix_id is not null
        and article_id is null
        and presenter_id is null
      )
      or (
        slot = 'latest_news'
        and show_id is null
        and episode_id is null
        and mix_id is null
        and article_id is not null
        and presenter_id is null
      )
      or (
        slot = 'featured_presenters'
        and show_id is null
        and episode_id is null
        and mix_id is null
        and article_id is null
        and presenter_id is not null
      )
    );

create unique index homepage_featured_presenter_uidx
  on public.homepage_featured_items (presenter_id)
  where presenter_id is not null and is_active;
create index homepage_featured_presenter_id_idx
  on public.homepage_featured_items (presenter_id);

grant insert (presenter_id) on public.homepage_featured_items to authenticated;
grant update (presenter_id) on public.homepage_featured_items to authenticated;

drop policy if exists homepage_featured_read_published_or_authorized
on public.homepage_featured_items;

create policy homepage_featured_read_published_or_authorized
on public.homepage_featured_items
for select to anon, authenticated
using (
  (
    is_active
    and (
      (
        slot = 'featured_shows'
        and exists (
          select 1 from public.shows as show
          where show.id = show_id
            and show.status = 'published'
            and show.published_at <= pg_catalog.now()
            and show.archived_at is null
        )
      )
      or (
        slot = 'latest_podcasts'
        and exists (
          select 1
          from public.podcast_episodes as episode
          join public.podcasts as podcast on podcast.id = episode.podcast_id
          where episode.id = episode_id
            and episode.status = 'published'
            and episode.published_at <= pg_catalog.now()
            and episode.archived_at is null
            and podcast.status = 'published'
            and podcast.published_at <= pg_catalog.now()
            and podcast.archived_at is null
        )
      )
      or (
        slot = 'featured_mixes'
        and exists (
          select 1 from public.mixes as mix
          where mix.id = mix_id
            and mix.status = 'published'
            and mix.published_at <= pg_catalog.now()
            and mix.archived_at is null
        )
      )
      or (
        slot = 'latest_news'
        and exists (
          select 1 from public.news_articles as article
          where article.id = article_id
            and article.status = 'published'
            and article.published_at <= pg_catalog.now()
            and article.archived_at is null
        )
      )
      or (
        slot = 'featured_presenters'
        and exists (
          select 1 from public.presenters as presenter
          where presenter.id = presenter_id
            and presenter.status = 'published'
            and presenter.published_at <= pg_catalog.now()
            and presenter.archived_at is null
        )
      )
    )
  )
  or private.has_admin_section_access('homepage')
);
