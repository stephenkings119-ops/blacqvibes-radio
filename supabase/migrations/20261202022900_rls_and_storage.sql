-- Authorization and Storage policies for the BlacqVibes Radio foundation.
-- Policies are deny-by-default; no delete policies are defined for dashboard users.

begin;

revoke all on schema private from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant usage on schema private to anon, authenticated;

create function private.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_profiles as profile
    where profile.user_id = auth.uid()
      and profile.is_active
  );
$$;

create function private.is_master_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_profiles as profile
    where profile.user_id = auth.uid()
      and profile.is_active
      and profile.role = 'master_admin'
  );
$$;

create function private.has_admin_permission(
  requested_section public.admin_section,
  requested_action public.admin_action
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_profiles as profile
    where profile.user_id = auth.uid()
      and profile.is_active
      and (
        profile.role = 'master_admin'
        or exists (
          select 1
          from public.admin_permissions as permission
          where permission.user_id = profile.user_id
            and permission.section = requested_section
            and permission.action in ('manage', requested_action)
        )
      )
  );
$$;

revoke all on function private.is_active_admin() from public;
revoke all on function private.is_master_admin() from public;
revoke all on function private.has_admin_permission(
  public.admin_section,
  public.admin_action
) from public;
grant execute on function private.is_active_admin() to anon, authenticated;
grant execute on function private.is_master_admin() to anon, authenticated;
grant execute on function private.has_admin_permission(
  public.admin_section,
  public.admin_action
) to anon, authenticated;

create function private.has_admin_section_access(
  requested_section public.admin_section
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_profiles as profile
    where profile.user_id = auth.uid()
      and profile.is_active
      and (
        profile.role = 'master_admin'
        or exists (
          select 1
          from public.admin_permissions as permission
          where permission.user_id = profile.user_id
            and permission.section = requested_section
        )
      )
  );
$$;

revoke all on function private.has_admin_section_access(public.admin_section) from public;
grant execute on function private.has_admin_section_access(public.admin_section)
  to anon, authenticated;
comment on function private.has_admin_section_access(public.admin_section) is
  'Allows section contributors to read records needed for their assigned action; read-only access remains available through the read action.';

create function public.consume_contact_submission_limit(
  p_key_hash bytea,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_window interval;
  v_count integer;
begin
  if p_key_hash is null
    or pg_catalog.octet_length(p_key_hash) <> 32
    or p_max_requests is null
    or p_max_requests < 1
    or p_max_requests > 1000
    or p_window_seconds is null
    or p_window_seconds < 1
    or p_window_seconds > 86400
  then
    raise exception using
      errcode = '22023',
      message = 'Invalid contact rate-limit parameters.';
  end if;

  v_window := pg_catalog.make_interval(secs => p_window_seconds);

  insert into private.contact_submission_limits as rate_limit (
    key_hash,
    window_started_at,
    request_count,
    expires_at
  )
  values (
    p_key_hash,
    v_now,
    1,
    v_now + v_window
  )
  on conflict (key_hash) do update
  set
    window_started_at = case
      when rate_limit.window_started_at <= v_now - v_window then v_now
      else rate_limit.window_started_at
    end,
    request_count = case
      when rate_limit.window_started_at <= v_now - v_window then 1
      when rate_limit.request_count >= p_max_requests then p_max_requests + 1
      else rate_limit.request_count + 1
    end,
    expires_at = case
      when rate_limit.window_started_at <= v_now - v_window then v_now + v_window
      else rate_limit.expires_at
    end
  returning request_count into v_count;

  return v_count <= p_max_requests;
end;
$$;

revoke all on function public.consume_contact_submission_limit(bytea, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_contact_submission_limit(bytea, integer, integer)
  to service_role;

comment on function public.consume_contact_submission_limit(bytea, integer, integer) is
  'Atomic short-window limiter for the trusted contact endpoint. Accepts only a keyed 32-byte identifier hash; executable by service_role only.';

create function private.enforce_content_state()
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

  new.updated_at := pg_catalog.now();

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
        where (episode.artwork_asset_id = old.id or episode.audio_asset_id = old.id)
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
      'image_asset_id'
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

create trigger presenters_enforce_content_state
before insert or update on public.presenters
for each row execute function private.enforce_content_state('presenters');
create trigger shows_enforce_content_state
before insert or update on public.shows
for each row execute function private.enforce_content_state('shows');
create trigger podcasts_enforce_content_state
before insert or update on public.podcasts
for each row execute function private.enforce_content_state('podcasts');
create trigger podcast_episodes_enforce_content_state
before insert or update on public.podcast_episodes
for each row execute function private.enforce_content_state('podcasts');
create trigger mixes_enforce_content_state
before insert or update on public.mixes
for each row execute function private.enforce_content_state('mixes');
create trigger news_articles_enforce_content_state
before insert or update on public.news_articles
for each row execute function private.enforce_content_state('news');
create trigger media_assets_enforce_content_state
before insert or update on public.media_assets
for each row execute function private.enforce_content_state('media');

create function private.enforce_contact_message_retention()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'new';
    new.submitted_at := pg_catalog.now();
    new.assigned_to := null;
    new.read_at := null;
    new.replied_at := null;
    new.archived_at := null;
  else
    new.submitted_at := old.submitted_at;
  end if;
  new.expires_at := new.submitted_at + interval '12 months';
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create function private.enforce_contact_message_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status <> 'archived'
      and old.status <> 'archived'
      and not private.has_admin_permission('contact_messages', 'edit')
    then
      raise exception using
        errcode = '42501',
        message = 'Changing a contact message status requires the edit permission.';
    end if;

    if new.status = 'archived'
      and not private.has_admin_permission('contact_messages', 'archive')
    then
      raise exception using
        errcode = '42501',
        message = 'Archiving a contact message requires the archive permission.';
    end if;

    if old.status = 'archived'
      and not private.has_admin_permission('contact_messages', 'archive')
    then
      raise exception using
        errcode = '42501',
        message = 'Restoring an archived contact message requires the archive permission.';
    end if;

    if new.status = 'read' then
      new.read_at := pg_catalog.now();
    elsif new.status = 'replied' then
      new.replied_at := pg_catalog.now();
    end if;

    if new.status = 'archived' then
      new.archived_at := pg_catalog.now();
    else
      new.archived_at := null;
    end if;
  else
    new.read_at := old.read_at;
    new.replied_at := old.replied_at;
    new.archived_at := old.archived_at;
  end if;

  if new.assigned_to is distinct from old.assigned_to
    and not private.has_admin_permission('contact_messages', 'edit')
  then
    raise exception using
    errcode = '42501',
    message = 'Assigning a contact message requires the edit permission.';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_contact_message_retention() from public, anon, authenticated;
revoke all on function private.enforce_contact_message_status() from public, anon, authenticated;

create trigger contact_messages_enforce_retention
before insert or update on public.contact_messages
for each row execute function private.enforce_contact_message_retention();
create trigger contact_messages_enforce_status
before update on public.contact_messages
for each row execute function private.enforce_contact_message_status();

create function private.log_admin_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  previous_data jsonb;
  event_name text := pg_catalog.lower(tg_op);
  entity_key text;
  actor_key uuid;
  details_data jsonb;
  old_status text;
  new_status text;
begin
  if tg_op = 'DELETE' then
    previous_data := pg_catalog.to_jsonb(old);
    entity_key := coalesce(previous_data ->> 'id', previous_data ->> 'user_id');
    old_status := previous_data ->> 'status';
  else
    row_data := pg_catalog.to_jsonb(new);
    entity_key := coalesce(row_data ->> 'id', row_data ->> 'user_id');
    new_status := row_data ->> 'status';
    if tg_op = 'UPDATE' then
      previous_data := pg_catalog.to_jsonb(old);
      old_status := previous_data ->> 'status';
    end if;
  end if;

  if old_status is distinct from new_status then
    if new_status = 'published' then
      event_name := 'publish';
    elsif new_status = 'archived' then
      event_name := 'archive';
    elsif old_status = 'published' and new_status = 'draft' then
      event_name := 'unpublish';
    end if;
  end if;

  select profile.user_id
  into actor_key
  from public.admin_profiles as profile
  where profile.user_id = auth.uid()
    and profile.is_active;

  if tg_table_name = 'admin_profiles' then
    details_data := pg_catalog.jsonb_build_object(
      'old_role', previous_data ->> 'role',
      'new_role', row_data ->> 'role',
      'old_is_active', previous_data ->> 'is_active',
      'new_is_active', row_data ->> 'is_active'
    );
  elsif tg_table_name = 'admin_permissions' then
    details_data := pg_catalog.jsonb_build_object(
      'permission_section', coalesce(row_data, previous_data) ->> 'section',
      'permission_action', coalesce(row_data, previous_data) ->> 'action'
    );
  else
    details_data := pg_catalog.jsonb_build_object(
      'old_status', old_status,
      'new_status', new_status
    );
  end if;

  insert into public.admin_activity (
    actor_user_id,
    section,
    entity_id,
    event_type,
    details
  )
  values (
    actor_key,
    tg_argv[0]::public.admin_section,
    entity_key,
    event_name,
    details_data
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.log_admin_activity() from public, anon, authenticated;

create trigger presenters_log_activity
after insert or update on public.presenters
for each row execute function private.log_admin_activity('presenters');
create trigger shows_log_activity
after insert or update on public.shows
for each row execute function private.log_admin_activity('shows');
create trigger show_schedules_log_activity
after insert or update on public.show_schedules
for each row execute function private.log_admin_activity('shows');
create trigger podcasts_log_activity
after insert or update on public.podcasts
for each row execute function private.log_admin_activity('podcasts');
create trigger podcast_episodes_log_activity
after insert or update on public.podcast_episodes
for each row execute function private.log_admin_activity('podcasts');
create trigger mixes_log_activity
after insert or update on public.mixes
for each row execute function private.log_admin_activity('mixes');
create trigger news_categories_log_activity
after insert or update on public.news_categories
for each row execute function private.log_admin_activity('news');
create trigger news_articles_log_activity
after insert or update on public.news_articles
for each row execute function private.log_admin_activity('news');
create trigger news_article_relations_log_activity
after insert or update on public.news_article_relations
for each row execute function private.log_admin_activity('news');
create trigger homepage_featured_items_log_activity
after insert or update on public.homepage_featured_items
for each row execute function private.log_admin_activity('homepage');
create trigger media_assets_log_activity
after insert or update on public.media_assets
for each row execute function private.log_admin_activity('media');
create trigger website_settings_log_activity
after insert or update on public.website_settings
for each row execute function private.log_admin_activity('website_settings');
create trigger radio_settings_log_activity
after insert or update on public.radio_settings
for each row execute function private.log_admin_activity('radio_settings');
create trigger contact_messages_log_activity
after insert or update on public.contact_messages
for each row execute function private.log_admin_activity('contact_messages');
create trigger admin_profiles_log_activity
after insert or update on public.admin_profiles
for each row execute function private.log_admin_activity('admin_accounts');
create trigger admin_permissions_log_activity
after insert or update or delete on public.admin_permissions
for each row execute function private.log_admin_activity('admin_accounts');

create policy admin_profiles_read_self_or_master
on public.admin_profiles
for select to authenticated
using (
  (user_id = auth.uid() and private.is_active_admin())
  or private.is_master_admin()
);
create policy admin_profiles_master_insert
on public.admin_profiles
for insert to authenticated
with check (private.is_master_admin());
create policy admin_profiles_master_update
on public.admin_profiles
for update to authenticated
using (private.is_master_admin())
with check (private.is_master_admin());
create policy admin_permissions_read_self_or_master
on public.admin_permissions
for select to authenticated
using (
  (user_id = auth.uid() and private.is_active_admin())
  or private.is_master_admin()
);
create policy admin_permissions_master_insert
on public.admin_permissions
for insert to authenticated
with check (
  private.is_master_admin()
  and granted_by = auth.uid()
);
create policy admin_permissions_master_delete
on public.admin_permissions
for delete to authenticated
using (private.is_master_admin());

create policy media_assets_read_published_or_authorized
on public.media_assets
for select to anon, authenticated
using (
  (
    status = 'published'
    and bucket_id in ('published-images', 'published-audio')
  )
  or private.has_admin_section_access('media')
);

create policy presenters_read_published_or_authorized
on public.presenters
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
  )
  or private.has_admin_section_access('presenters')
);
create policy presenters_insert_draft
on public.presenters
for insert to authenticated
with check (
  private.has_admin_permission('presenters', 'create')
  and status = 'draft'
);
create policy presenters_update_authorized
on public.presenters
for update to authenticated
using (
  private.has_admin_permission('presenters', 'edit')
  or private.has_admin_permission('presenters', 'publish')
  or private.has_admin_permission('presenters', 'archive')
)
with check (
  private.has_admin_permission('presenters', 'edit')
  or private.has_admin_permission('presenters', 'publish')
  or private.has_admin_permission('presenters', 'archive')
);

create policy shows_read_published_or_authorized
on public.shows
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
  )
  or private.has_admin_section_access('shows')
);
create policy shows_insert_draft
on public.shows
for insert to authenticated
with check (
  private.has_admin_permission('shows', 'create')
  and status = 'draft'
);
create policy shows_update_authorized
on public.shows
for update to authenticated
using (
  private.has_admin_permission('shows', 'edit')
  or private.has_admin_permission('shows', 'publish')
  or private.has_admin_permission('shows', 'archive')
)
with check (
  private.has_admin_permission('shows', 'edit')
  or private.has_admin_permission('shows', 'publish')
  or private.has_admin_permission('shows', 'archive')
);

create policy show_schedules_read_parent_or_authorized
on public.show_schedules
for select to anon, authenticated
using (
  (
    is_active
    and exists (
      select 1
      from public.shows as show
      where show.id = show_id
        and show.status = 'published'
        and show.published_at <= pg_catalog.now()
        and show.archived_at is null
    )
  )
  or private.has_admin_section_access('shows')
);
create policy show_schedules_insert_authorized
on public.show_schedules
for insert to authenticated
with check (private.has_admin_permission('shows', 'create'));
create policy show_schedules_update_authorized
on public.show_schedules
for update to authenticated
using (private.has_admin_permission('shows', 'edit'))
with check (private.has_admin_permission('shows', 'edit'));

create policy podcasts_read_published_or_authorized
on public.podcasts
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
  )
  or private.has_admin_section_access('podcasts')
);
create policy podcasts_insert_draft
on public.podcasts
for insert to authenticated
with check (
  private.has_admin_permission('podcasts', 'create')
  and status = 'draft'
);
create policy podcasts_update_authorized
on public.podcasts
for update to authenticated
using (
  private.has_admin_permission('podcasts', 'edit')
  or private.has_admin_permission('podcasts', 'publish')
  or private.has_admin_permission('podcasts', 'archive')
)
with check (
  private.has_admin_permission('podcasts', 'edit')
  or private.has_admin_permission('podcasts', 'publish')
  or private.has_admin_permission('podcasts', 'archive')
);

create policy podcast_episodes_read_published_or_authorized
on public.podcast_episodes
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
    and exists (
      select 1
      from public.podcasts as podcast
      where podcast.id = podcast_id
        and podcast.status = 'published'
        and podcast.published_at <= pg_catalog.now()
        and podcast.archived_at is null
    )
  )
  or private.has_admin_section_access('podcasts')
);
create policy podcast_episodes_insert_draft
on public.podcast_episodes
for insert to authenticated
with check (
  private.has_admin_permission('podcasts', 'create')
  and status = 'draft'
);
create policy podcast_episodes_update_authorized
on public.podcast_episodes
for update to authenticated
using (
  private.has_admin_permission('podcasts', 'edit')
  or private.has_admin_permission('podcasts', 'publish')
  or private.has_admin_permission('podcasts', 'archive')
)
with check (
  private.has_admin_permission('podcasts', 'edit')
  or private.has_admin_permission('podcasts', 'publish')
  or private.has_admin_permission('podcasts', 'archive')
);

create policy mixes_read_published_or_authorized
on public.mixes
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
  )
  or private.has_admin_section_access('mixes')
);
create policy mixes_insert_draft
on public.mixes
for insert to authenticated
with check (
  private.has_admin_permission('mixes', 'create')
  and status = 'draft'
);
create policy mixes_update_authorized
on public.mixes
for update to authenticated
using (
  private.has_admin_permission('mixes', 'edit')
  or private.has_admin_permission('mixes', 'publish')
  or private.has_admin_permission('mixes', 'archive')
)
with check (
  private.has_admin_permission('mixes', 'edit')
  or private.has_admin_permission('mixes', 'publish')
  or private.has_admin_permission('mixes', 'archive')
);

create policy news_categories_read_published_or_authorized
on public.news_categories
for select to anon, authenticated
using (
  (
    exists (
      select 1
      from public.news_articles as article
      where article.category_id = news_categories.id
        and article.status = 'published'
        and article.published_at <= pg_catalog.now()
        and article.archived_at is null
    )
  )
  or private.has_admin_section_access('news')
);
create policy news_categories_insert_authorized
on public.news_categories
for insert to authenticated
with check (private.has_admin_permission('news', 'create'));
create policy news_categories_update_authorized
on public.news_categories
for update to authenticated
using (private.has_admin_permission('news', 'edit'))
with check (private.has_admin_permission('news', 'edit'));

create policy news_articles_read_published_or_authorized
on public.news_articles
for select to anon, authenticated
using (
  (
    status = 'published'
    and published_at is not null
    and published_at <= pg_catalog.now()
    and archived_at is null
  )
  or private.has_admin_section_access('news')
);
create policy news_articles_insert_draft
on public.news_articles
for insert to authenticated
with check (
  private.has_admin_permission('news', 'create')
  and status = 'draft'
);
create policy news_articles_update_authorized
on public.news_articles
for update to authenticated
using (
  private.has_admin_permission('news', 'edit')
  or private.has_admin_permission('news', 'publish')
  or private.has_admin_permission('news', 'archive')
)
with check (
  private.has_admin_permission('news', 'edit')
  or private.has_admin_permission('news', 'publish')
  or private.has_admin_permission('news', 'archive')
);

create policy news_relations_read_published_or_authorized
on public.news_article_relations
for select to anon, authenticated
using (
  (
    is_active
    and exists (
      select 1
      from public.news_articles as article
      where article.id = article_id
        and article.status = 'published'
        and article.published_at <= pg_catalog.now()
        and article.archived_at is null
    )
    and exists (
      select 1
      from public.news_articles as related
      where related.id = related_article_id
        and related.status = 'published'
        and related.published_at <= pg_catalog.now()
        and related.archived_at is null
    )
  )
  or private.has_admin_section_access('news')
);
create policy news_relations_insert_authorized
on public.news_article_relations
for insert to authenticated
with check (private.has_admin_permission('news', 'create'));
create policy news_relations_update_authorized
on public.news_article_relations
for update to authenticated
using (private.has_admin_permission('news', 'edit'))
with check (private.has_admin_permission('news', 'edit'));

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
    )
  )
  or private.has_admin_section_access('homepage')
);
create policy homepage_featured_insert_authorized
on public.homepage_featured_items
for insert to authenticated
with check (private.has_admin_permission('homepage', 'create'));
create policy homepage_featured_update_authorized
on public.homepage_featured_items
for update to authenticated
using (private.has_admin_permission('homepage', 'edit'))
with check (private.has_admin_permission('homepage', 'edit'));

create policy website_settings_public_read
on public.website_settings
for select to anon, authenticated
using (true);
create policy website_settings_master_insert
on public.website_settings
for insert to authenticated
with check (private.is_master_admin());
create policy website_settings_master_update
on public.website_settings
for update to authenticated
using (private.is_master_admin())
with check (private.is_master_admin());

create policy radio_settings_public_read
on public.radio_settings
for select to anon, authenticated
using (true);
create policy radio_settings_master_insert
on public.radio_settings
for insert to authenticated
with check (private.is_master_admin());
create policy radio_settings_master_update
on public.radio_settings
for update to authenticated
using (private.is_master_admin())
with check (private.is_master_admin());

create policy contact_messages_admin_read
on public.contact_messages
for select to authenticated
using (
  expires_at > pg_catalog.now()
  and (
    private.has_admin_permission('contact_messages', 'read')
    or private.has_admin_permission('contact_messages', 'edit')
    or private.has_admin_permission('contact_messages', 'archive')
  )
);
create policy contact_messages_admin_update
on public.contact_messages
for update to authenticated
using (
  expires_at > pg_catalog.now()
  and (
    private.has_admin_permission('contact_messages', 'edit')
    or private.has_admin_permission('contact_messages', 'archive')
  )
)
with check (
  expires_at > pg_catalog.now()
  and (
    private.has_admin_permission('contact_messages', 'edit')
    or private.has_admin_permission('contact_messages', 'archive')
  )
);

create policy admin_activity_read_active_admin
on public.admin_activity
for select to authenticated
using (private.has_admin_permission('admin_activity', 'read'));

revoke all on table
  public.admin_profiles,
  public.admin_permissions,
  public.media_assets,
  public.presenters,
  public.shows,
  public.show_schedules,
  public.podcasts,
  public.podcast_episodes,
  public.mixes,
  public.news_categories,
  public.news_articles,
  public.news_article_relations,
  public.homepage_featured_items,
  public.website_settings,
  public.radio_settings,
  public.contact_messages,
  public.admin_activity
from anon, authenticated;

grant select on public.admin_profiles, public.admin_permissions to authenticated;
grant insert (user_id, role, is_active, display_name)
  on public.admin_profiles to authenticated;
grant update (role, is_active, display_name)
  on public.admin_profiles to authenticated;
grant insert (user_id, section, action, granted_by)
  on public.admin_permissions to authenticated;
grant delete on public.admin_permissions to authenticated;
grant select (
  id,
  bucket_id,
  object_path,
  media_kind,
  mime_type,
  size_bytes,
  alt_text,
  status,
  published_at,
  archived_at,
  created_at,
  updated_at
) on public.media_assets to authenticated;
grant select (
  id,
  bucket_id,
  object_path,
  media_kind,
  mime_type,
  size_bytes,
  alt_text,
  status
) on public.media_assets to anon;

grant select on
  public.presenters,
  public.shows,
  public.show_schedules,
  public.podcasts,
  public.podcast_episodes,
  public.mixes,
  public.news_categories,
  public.news_articles,
  public.news_article_relations,
  public.homepage_featured_items
to anon, authenticated;
grant insert (name, slug, bio, artwork_asset_id)
  on public.presenters to authenticated;
grant update (name, slug, bio, artwork_asset_id, status, featured_rank)
  on public.presenters to authenticated;
grant insert (title, slug, description, presenter_id, artwork_asset_id)
  on public.shows to authenticated;
grant update (
  title,
  slug,
  description,
  presenter_id,
  artwork_asset_id,
  status,
  featured_rank
) on public.shows to authenticated;
grant insert (
  show_id,
  slot_order,
  days,
  start_time,
  end_time,
  timezone,
  is_active
) on public.show_schedules to authenticated;
grant update (
  show_id,
  slot_order,
  days,
  start_time,
  end_time,
  timezone,
  is_active
) on public.show_schedules to authenticated;
grant insert (title, slug, description, presenter_id, artwork_asset_id)
  on public.podcasts to authenticated;
grant update (
  title,
  slug,
  description,
  presenter_id,
  artwork_asset_id,
  status
) on public.podcasts to authenticated;
grant insert (
  podcast_id,
  title,
  slug,
  description,
  category,
  episode_number,
  duration_seconds,
  artwork_asset_id,
  audio_asset_id
) on public.podcast_episodes to authenticated;
grant update (
  podcast_id,
  title,
  slug,
  description,
  category,
  episode_number,
  duration_seconds,
  artwork_asset_id,
  audio_asset_id,
  status,
  featured_rank
) on public.podcast_episodes to authenticated;
grant insert (
  title,
  slug,
  dj_name,
  description,
  genre,
  released_at,
  duration_seconds,
  artwork_asset_id,
  audio_asset_id
) on public.mixes to authenticated;
grant update (
  title,
  slug,
  dj_name,
  description,
  genre,
  released_at,
  duration_seconds,
  artwork_asset_id,
  audio_asset_id,
  status,
  featured_rank
) on public.mixes to authenticated;
grant insert (name, slug)
  on public.news_categories to authenticated;
grant update (name, slug, is_active)
  on public.news_categories to authenticated;
grant insert (
  title,
  slug,
  excerpt,
  body,
  category_id,
  author_name,
  image_asset_id
) on public.news_articles to authenticated;
grant update (
  title,
  slug,
  excerpt,
  body,
  category_id,
  author_name,
  image_asset_id,
  status,
  featured_rank
) on public.news_articles to authenticated;
grant insert (
  article_id,
  related_article_id,
  position,
  is_active
) on public.news_article_relations to authenticated;
grant update (
  article_id,
  related_article_id,
  position,
  is_active
) on public.news_article_relations to authenticated;
grant insert (
  slot,
  position,
  show_id,
  episode_id,
  mix_id,
  article_id,
  is_active
) on public.homepage_featured_items to authenticated;
grant update (
  slot,
  position,
  show_id,
  episode_id,
  mix_id,
  article_id,
  is_active
) on public.homepage_featured_items to authenticated;

grant select on public.website_settings, public.radio_settings to anon, authenticated;
grant insert, update on public.website_settings, public.radio_settings to authenticated;

grant select on public.contact_messages to authenticated;
grant update (
  status,
  assigned_to
) on public.contact_messages to authenticated;
grant select on public.admin_activity to authenticated;

insert into storage.buckets (
  id,
  name,
  "public",
  file_size_limit,
  allowed_mime_types
)
values
  (
    'draft-images',
    'draft-images',
    false,
    10485760,
    array[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif'
    ]
  ),
  (
    'published-images',
    'published-images',
    true,
    10485760,
    array[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif'
    ]
  ),
  (
    'draft-audio',
    'draft-audio',
    false,
    209715200,
    array[
      'audio/mpeg',
      'audio/mp4',
      'audio/aac',
      'audio/ogg',
      'audio/wav'
    ]
  ),
  (
    'published-audio',
    'published-audio',
    true,
    209715200,
    array[
      'audio/mpeg',
      'audio/mp4',
      'audio/aac',
      'audio/ogg',
      'audio/wav'
    ]
  )
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'draft-images'
      and bucket.name = 'draft-images'
      and bucket."public" is false
      and bucket.file_size_limit = 10485760
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 4
      and bucket.allowed_mime_types @> array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif'
      ]::text[]
      and array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing draft-images bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;

  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'published-images'
      and bucket.name = 'published-images'
      and bucket."public" is true
      and bucket.file_size_limit = 10485760
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 4
      and bucket.allowed_mime_types @> array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif'
      ]::text[]
      and array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing published-images bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;

  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'draft-audio'
      and bucket.name = 'draft-audio'
      and bucket."public" is false
      and bucket.file_size_limit = 209715200
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 5
      and bucket.allowed_mime_types @> array[
        'audio/mpeg',
        'audio/mp4',
        'audio/aac',
        'audio/ogg',
        'audio/wav'
      ]::text[]
      and array[
        'audio/mpeg',
        'audio/mp4',
        'audio/aac',
        'audio/ogg',
        'audio/wav'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing draft-audio bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;

  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'published-audio'
      and bucket.name = 'published-audio'
      and bucket."public" is true
      and bucket.file_size_limit = 209715200
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 5
      and bucket.allowed_mime_types @> array[
        'audio/mpeg',
        'audio/mp4',
        'audio/aac',
        'audio/ogg',
        'audio/wav'
      ]::text[]
      and array[
        'audio/mpeg',
        'audio/mp4',
        'audio/aac',
        'audio/ogg',
        'audio/wav'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing published-audio bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;
end;
$$;

create policy blacqvibes_published_images_public_read
on storage.objects
for select to anon, authenticated
using (bucket_id = 'published-images');

create policy blacqvibes_published_audio_public_read
on storage.objects
for select to anon, authenticated
using (bucket_id = 'published-audio');

create policy blacqvibes_draft_images_admin_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'draft-images'
  and private.has_admin_section_access('media')
);

create policy blacqvibes_draft_audio_admin_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'draft-audio'
  and private.has_admin_section_access('media')
);

-- Browser clients receive no Storage write policy. A trusted media service
-- validates permissions and file contents before using its server-only key.

commit;
