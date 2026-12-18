-- Update content enforcement trigger and RLS policies to support video assets.

begin;

-- Replace the enforce_content_state trigger function to also validate video_asset_id.
create or replace function private.enforce_content_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_section public.admin_section := tg_argv[0]::public.admin_section;
  asset_field text;
  asset_id uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception using
        errcode = '42501',
        message = 'New content must be created as a draft.';
    end if;

    new.published_at := null;
    new.archived_at := null;
    return new;
  end if;

  new.created_at := old.created_at;

  if tg_table_name = 'media_assets' then
    if (
      pg_catalog.to_jsonb(new) - array[
        'status',
        'published_at',
        'archived_at',
        'updated_at',
        'bucket_id',
        'object_path'
      ]::text[]
    ) is distinct from (
      pg_catalog.to_jsonb(old) - array[
        'status',
        'published_at',
        'archived_at',
        'updated_at',
        'bucket_id',
        'object_path'
      ]::text[]
    )
      and not private.has_admin_permission(requested_section, 'edit')
    then
      raise exception using
        errcode = '42501',
        message = 'Editing content fields requires the edit permission for this section.';
    end if;
  elsif (
    pg_catalog.to_jsonb(new) - array['status', 'published_at', 'archived_at', 'updated_at']::text[]
  ) is distinct from (
    pg_catalog.to_jsonb(old) - array['status', 'published_at', 'archived_at', 'updated_at']::text[]
  )
    and not private.has_admin_permission(requested_section, 'edit')
  then
    raise exception using
      errcode = '42501',
      message = 'Editing content fields requires the edit permission for this section.';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'published' then
      if not private.has_admin_permission(requested_section, 'publish') then
        raise exception using
          errcode = '42501',
          message = 'Publishing requires the publish permission for this section.';
      end if;
      if old.status = 'archived'
        and not private.has_admin_permission(requested_section, 'archive')
      then
        raise exception using
          errcode = '42501',
          message = 'Restoring archived content requires the archive permission.';
      end if;
      new.published_at := pg_catalog.now();
      new.archived_at := null;
    elsif new.status = 'archived' then
      if not private.has_admin_permission(requested_section, 'archive') then
        raise exception using
          errcode = '42501',
          message = 'Archiving requires the archive permission for this section.';
      end if;
      new.published_at := old.published_at;
      new.archived_at := pg_catalog.now();
    elsif new.status = 'draft' then
      if old.status = 'published'
        and not private.has_admin_permission(requested_section, 'publish')
      then
        raise exception using
          errcode = '42501',
          message = 'Unpublishing requires the publish permission for this section.';
      end if;
      if old.status = 'archived'
        and not private.has_admin_permission(requested_section, 'archive')
      then
        raise exception using
          errcode = '42501',
          message = 'Restoring archived content requires the archive permission.';
      end if;
      new.published_at := null;
      new.archived_at := null;
    end if;
  else
    new.published_at := old.published_at;
    new.archived_at := old.archived_at;
  end if;

  if tg_table_name = 'media_assets'
    and old.status = 'published'
    and new.status <> 'published'
    and (
      exists (
        select 1 from public.presenters
        where artwork_asset_id = old.id
          and status = 'published'
          and published_at <= pg_catalog.now()
          and archived_at is null
      )
      or exists (
        select 1 from public.shows
        where artwork_asset_id = old.id
          and status = 'published'
          and published_at <= pg_catalog.now()
          and archived_at is null
      )
      or exists (
        select 1 from public.podcasts
        where artwork_asset_id = old.id
          and status = 'published'
          and published_at <= pg_catalog.now()
          and archived_at is null
      )
      or exists (
        select 1
        from public.podcast_episodes as episode
        join public.podcasts as podcast on podcast.id = episode.podcast_id
        where (episode.artwork_asset_id = old.id or episode.audio_asset_id = old.id or episode.video_asset_id = old.id)
          and episode.status = 'published'
          and episode.published_at <= pg_catalog.now()
          and episode.archived_at is null
          and podcast.status = 'published'
          and podcast.published_at <= pg_catalog.now()
          and podcast.archived_at is null
      )
      or exists (
        select 1 from public.mixes
        where (artwork_asset_id = old.id or audio_asset_id = old.id)
          and status = 'published'
          and published_at <= pg_catalog.now()
          and archived_at is null
      )
      or exists (
        select 1 from public.news_articles
        where image_asset_id = old.id
          and status = 'published'
          and published_at <= pg_catalog.now()
          and archived_at is null
      )
    )
  then
    raise exception using
      errcode = '23514',
      message = 'A media asset referenced by published content cannot be made private.';
  end if;

  if new.status = 'published' then
    if tg_table_name in ('shows', 'podcasts')
      and nullif(pg_catalog.to_jsonb(new) ->> 'presenter_id', '') is not null
      and not exists (
        select 1
        from public.presenters as presenter
        where presenter.id = (pg_catalog.to_jsonb(new) ->> 'presenter_id')::uuid
          and presenter.status = 'published'
          and presenter.published_at <= pg_catalog.now()
          and presenter.archived_at is null
      )
    then
      raise exception using
        errcode = '23514',
        message = 'Published shows and podcasts must reference a published presenter.';
    end if;

    if tg_table_name = 'podcast_episodes'
      and not exists (
        select 1
        from public.podcasts as podcast
        where podcast.id = (pg_catalog.to_jsonb(new) ->> 'podcast_id')::uuid
          and podcast.status = 'published'
          and podcast.published_at <= pg_catalog.now()
          and podcast.archived_at is null
      )
    then
      raise exception using
        errcode = '23514',
        message = 'Podcast episodes can be published only when their podcast is published.';
    end if;

    if tg_table_name = 'news_articles'
      and nullif(pg_catalog.to_jsonb(new) ->> 'category_id', '') is not null
      and not exists (
        select 1
        from public.news_categories as category
        where category.id = (pg_catalog.to_jsonb(new) ->> 'category_id')::uuid
          and category.is_active
      )
    then
      raise exception using
        errcode = '23514',
        message = 'Published news articles must reference an active category.';
    end if;

    foreach asset_field in array array[
      'artwork_asset_id',
      'audio_asset_id',
      'image_asset_id',
      'video_asset_id'
    ]
    loop
      asset_id := nullif(pg_catalog.to_jsonb(new) ->> asset_field, '')::uuid;
      if asset_id is not null and not exists (
        select 1
        from public.media_assets as asset
        where asset.id = asset_id
          and asset.status = 'published'
          and (
            (asset.media_kind = 'image' and asset.bucket_id = 'published-images')
            or (asset.media_kind = 'audio' and asset.bucket_id = 'published-audio')
            or (asset.media_kind = 'video' and asset.bucket_id = 'published-videos')
          )
      ) then
        raise exception using
          errcode = '23514',
          message = 'Published content can reference only published media assets.';
      end if;
    end loop;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_content_state() from public, anon, authenticated;
grant execute on function private.enforce_content_state() to anon, authenticated;

-- Update media_assets RLS policy to include published-videos bucket.
drop policy if exists media_assets_read_published_or_authorized
  on public.media_assets;

create policy media_assets_read_published_or_authorized
on public.media_assets
for select to anon, authenticated
using (
  (
    status = 'published'
    and bucket_id in ('published-images', 'published-audio', 'published-videos')
  )
  or private.has_admin_section_access('media')
);

-- Grant video_asset_id column access for shows and podcast_episodes.
grant update (video_asset_id) on public.shows to authenticated;
grant update (video_asset_id) on public.podcast_episodes to authenticated;

commit;
