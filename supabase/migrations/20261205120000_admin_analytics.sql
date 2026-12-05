-- Private, cookieless page-view analytics with a 90-day retention window.
-- Events are written only by the trusted Media API; RLS has no user policies.

begin;

alter type public.admin_section add value if not exists 'analytics';

create table public.analytics_page_views (
  event_id uuid primary key,
  session_id uuid not null,
  page_path text not null
    check (
      page_path <> ''
      and pg_catalog.left(page_path, 1) = '/'
      and pg_catalog.length(page_path) <= 200
      and pg_catalog.strpos(page_path, '?') = 0
      and pg_catalog.strpos(page_path, '#') = 0
      and pg_catalog.left(page_path, 7) <> '/admin/'
      and page_path <> '/admin'
    ),
  referrer_host text
    check (referrer_host is null or pg_catalog.length(referrer_host) <= 253),
  device_type text not null
    check (device_type in ('mobile', 'tablet', 'desktop', 'unknown')),
  occurred_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default (pg_catalog.now() + interval '90 days'),
  check (expires_at > occurred_at)
);

create index analytics_page_views_time_idx
  on public.analytics_page_views (occurred_at desc);
create index analytics_page_views_expiry_idx
  on public.analytics_page_views (expires_at);
create index analytics_page_views_session_time_idx
  on public.analytics_page_views (session_id, occurred_at desc);
create index analytics_page_views_path_time_idx
  on public.analytics_page_views (page_path, occurred_at desc);

alter table public.analytics_page_views enable row level security;
revoke all on public.analytics_page_views from public, anon, authenticated;
grant select, insert on public.analytics_page_views to service_role;

create function public.get_analytics_page_view_stats(p_since timestamptz default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'pageViews', (
      select pg_catalog.count(*)
      from public.analytics_page_views as view_event
      where view_event.expires_at > pg_catalog.now()
        and (p_since is null or view_event.occurred_at >= p_since)
    ),
    'visitorSessions', (
      select pg_catalog.count(distinct view_event.session_id)
      from public.analytics_page_views as view_event
      where view_event.expires_at > pg_catalog.now()
        and (p_since is null or view_event.occurred_at >= p_since)
    ),
    'dailyTrend', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('date', daily.day, 'views', daily.views)
        order by daily.day
      )
      from (
        select pg_catalog.date_trunc('day', view_event.occurred_at)::date as day,
          pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        where view_event.expires_at > pg_catalog.now()
          and (p_since is null or view_event.occurred_at >= p_since)
        group by 1
      ) as daily
    ), '[]'::jsonb),
    'popularPages', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('path', popular.page_path, 'views', popular.views)
        order by popular.views desc, popular.page_path
      )
      from (
        select view_event.page_path, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        where view_event.expires_at > pg_catalog.now()
          and (p_since is null or view_event.occurred_at >= p_since)
        group by view_event.page_path
        order by pg_catalog.count(*) desc, view_event.page_path
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'referrers', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('source', source.referrer_host, 'views', source.views)
        order by source.views desc, source.referrer_host
      )
      from (
        select view_event.referrer_host, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        where view_event.expires_at > pg_catalog.now()
          and view_event.referrer_host is not null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by view_event.referrer_host
        order by pg_catalog.count(*) desc, view_event.referrer_host
        limit 10
      ) as source
    ), '[]'::jsonb),
    'devices', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('device', device.device_type, 'views', device.views)
        order by device.views desc, device.device_type
      )
      from (
        select view_event.device_type, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        where view_event.expires_at > pg_catalog.now()
          and (p_since is null or view_event.occurred_at >= p_since)
        group by view_event.device_type
      ) as device
    ), '[]'::jsonb),
    'popularShows', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', popular.title, 'views', popular.views) order by popular.views desc, popular.title)
      from (
        select show_record.title, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        join public.shows as show_record on view_event.page_path = '/shows/' || show_record.slug
        where view_event.expires_at > pg_catalog.now()
          and show_record.status = 'published'
          and show_record.published_at <= pg_catalog.now()
          and show_record.archived_at is null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by show_record.id
        order by pg_catalog.count(*) desc, show_record.title
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'popularEpisodes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', popular.title, 'views', popular.views) order by popular.views desc, popular.title)
      from (
        select episode.title, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        join public.podcast_episodes as episode on view_event.page_path = '/podcasts/' || episode.slug
        join public.podcasts as podcast on podcast.id = episode.podcast_id
        where view_event.expires_at > pg_catalog.now()
          and episode.status = 'published'
          and episode.published_at <= pg_catalog.now()
          and episode.archived_at is null
          and podcast.status = 'published'
          and podcast.published_at <= pg_catalog.now()
          and podcast.archived_at is null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by episode.id
        order by pg_catalog.count(*) desc, episode.title
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'popularPodcasts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', popular.title, 'views', popular.views) order by popular.views desc, popular.title)
      from (
        select podcast.title, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        join public.podcast_episodes as episode on view_event.page_path = '/podcasts/' || episode.slug
        join public.podcasts as podcast on podcast.id = episode.podcast_id
        where view_event.expires_at > pg_catalog.now()
          and episode.status = 'published'
          and episode.published_at <= pg_catalog.now()
          and episode.archived_at is null
          and podcast.status = 'published'
          and podcast.published_at <= pg_catalog.now()
          and podcast.archived_at is null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by podcast.id
        order by pg_catalog.count(*) desc, podcast.title
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'popularMixes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', popular.title, 'views', popular.views) order by popular.views desc, popular.title)
      from (
        select mix.title, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        join public.mixes as mix on view_event.page_path = '/mixes/' || mix.slug
        where view_event.expires_at > pg_catalog.now()
          and mix.status = 'published'
          and mix.published_at <= pg_catalog.now()
          and mix.archived_at is null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by mix.id
        order by pg_catalog.count(*) desc, mix.title
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'popularNews', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', popular.title, 'views', popular.views) order by popular.views desc, popular.title)
      from (
        select article.title, pg_catalog.count(*) as views
        from public.analytics_page_views as view_event
        join public.news_articles as article on view_event.page_path = '/news/' || article.slug
        where view_event.expires_at > pg_catalog.now()
          and article.status = 'published'
          and article.published_at <= pg_catalog.now()
          and article.archived_at is null
          and (p_since is null or view_event.occurred_at >= p_since)
        group by article.id
        order by pg_catalog.count(*) desc, article.title
        limit 10
      ) as popular
    ), '[]'::jsonb),
    'publicationTrends', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', published.day, 'section', published.section, 'count', published.items) order by published.day, published.section)
      from (
        select pg_catalog.date_trunc('day', records.published_at)::date as day, records.section, pg_catalog.count(*) as items
        from (
          select 'shows'::text as section, published_at from public.shows where status = 'published' and archived_at is null
          union all
          select 'podcasts', published_at from public.podcasts where status = 'published' and archived_at is null
          union all
          select 'episodes', published_at from public.podcast_episodes where status = 'published' and archived_at is null
          union all
          select 'mixes', published_at from public.mixes where status = 'published' and archived_at is null
          union all
          select 'news', published_at from public.news_articles where status = 'published' and archived_at is null
        ) as records
        where records.published_at is not null
          and records.published_at <= pg_catalog.now()
          and (p_since is null or records.published_at >= p_since)
        group by 1, records.section
      ) as published
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_analytics_page_view_stats(timestamptz) from public, anon, authenticated;
grant execute on function public.get_analytics_page_view_stats(timestamptz) to service_role;

create function private.purge_expired_analytics_page_views()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count bigint;
begin
  delete from public.analytics_page_views
  where expires_at <= pg_catalog.now();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function private.purge_expired_analytics_page_views() from public, anon, authenticated;

do $$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'blacqvibes-analytics-retention';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'blacqvibes-analytics-retention',
    '41 3 * * *',
    'select private.purge_expired_analytics_page_views();'
  );
end;
$$;

commit;
