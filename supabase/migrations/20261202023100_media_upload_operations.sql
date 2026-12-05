-- Track trusted media uploads and publishing so retries can reconcile
-- Storage and database changes without exposing service operations to clients.

begin;

create table public.media_upload_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.admin_profiles (user_id) on delete restrict,
  idempotency_key text not null
    check (pg_catalog.length(idempotency_key) between 16 and 128),
  media_asset_id uuid not null unique,
  media_kind public.media_kind not null,
  status text not null
    check (
      status in (
        'receiving',
        'storage_uploaded',
        'metadata_created',
        'publishing',
        'publish_storage_copied',
        'published',
        'cleanup_pending',
        'failed'
      )
    ),
  draft_bucket_id text not null
    check (draft_bucket_id in ('draft-images', 'draft-audio')),
  draft_object_path text not null
    check (
      draft_object_path <> ''
      and pg_catalog.left(draft_object_path, 1) <> '/'
      and pg_catalog.strpos(draft_object_path, '..') = 0
    ),
  published_bucket_id text
    check (published_bucket_id in ('published-images', 'published-audio')),
  published_object_path text
    check (
      published_object_path is null
      or (
        published_object_path <> ''
        and pg_catalog.left(published_object_path, 1) <> '/'
        and pg_catalog.strpos(published_object_path, '..') = 0
      )
    ),
  published_by uuid references public.admin_profiles (user_id) on delete set null,
  mime_type text,
  size_bytes bigint
    check (size_bytes is null or size_bytes > 0),
  sha256 text
    check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  tus_upload_url text
    check (tus_upload_url is null or pg_catalog.length(tus_upload_url) between 1 and 2048),
  alt_text text,
  failure_code text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null default (pg_catalog.now() + interval '30 days'),
  unique (user_id, idempotency_key),
  check (
    (media_kind = 'image' and draft_bucket_id = 'draft-images')
    or (media_kind = 'audio' and draft_bucket_id = 'draft-audio')
  ),
  check (
    published_bucket_id is null
    or (
      (media_kind = 'image' and published_bucket_id = 'published-images')
      or (media_kind = 'audio' and published_bucket_id = 'published-audio')
    )
  ),
  check (
    size_bytes is null
    or (
      (media_kind = 'image' and size_bytes <= 10485760)
      or (media_kind = 'audio' and size_bytes <= 209715200)
    )
  )
);

comment on column public.media_upload_operations.tus_upload_url is
  'Private resumable-upload URL retained only for trusted-service cleanup and recovery.';

create index media_upload_operations_status_created_idx
  on public.media_upload_operations (status, created_at);

create index media_upload_operations_user_created_idx
  on public.media_upload_operations (user_id, created_at desc);

create trigger media_upload_operations_touch_updated_at
before update on public.media_upload_operations
for each row execute function private.touch_updated_at();

alter table public.media_upload_operations enable row level security;
revoke all on table public.media_upload_operations
  from public, anon, authenticated;
grant select, insert, update on public.media_upload_operations to service_role;

create function public.complete_media_upload(p_operation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  operation_row public.media_upload_operations%rowtype;
  asset_row public.media_assets%rowtype;
begin
  if auth.uid() is null
    or not private.has_admin_permission('media', 'create')
  then
    raise exception using
      errcode = '42501',
      message = 'Creating media requires the media.create permission.';
  end if;

  select *
  into operation_row
  from public.media_upload_operations
  where id = p_operation_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'The media upload operation was not found.';
  end if;

  if operation_row.status in ('metadata_created', 'published') then
    return operation_row.media_asset_id;
  end if;

  if operation_row.status <> 'storage_uploaded'
    or operation_row.mime_type is null
    or operation_row.size_bytes is null
    or not (
      (
        operation_row.media_kind = 'image'
        and operation_row.draft_bucket_id = 'draft-images'
      )
      or (
        operation_row.media_kind = 'audio'
        and operation_row.draft_bucket_id = 'draft-audio'
      )
    )
    or pg_catalog.split_part(operation_row.draft_object_path, '/', 1) <> auth.uid()::text
  then
    raise exception using
      errcode = '23514',
      message = 'The media upload operation is not ready to complete.';
  end if;

  if not exists (
    select 1
    from storage.objects as stored_object
    where stored_object.bucket_id = operation_row.draft_bucket_id
      and stored_object.name = operation_row.draft_object_path
  ) then
    raise exception using
      errcode = '23514',
      message = 'The validated draft object is missing from Storage.';
  end if;

  insert into public.media_assets (
    id,
    bucket_id,
    object_path,
    media_kind,
    mime_type,
    size_bytes,
    alt_text,
    status,
    uploaded_by
  )
  values (
    operation_row.media_asset_id,
    operation_row.draft_bucket_id,
    operation_row.draft_object_path,
    operation_row.media_kind,
    operation_row.mime_type,
    operation_row.size_bytes,
    operation_row.alt_text,
    'draft',
    auth.uid()
  )
  on conflict (id) do nothing;

  select *
  into asset_row
  from public.media_assets
  where id = operation_row.media_asset_id
  for update;

  if not found
    or asset_row.bucket_id <> operation_row.draft_bucket_id
    or asset_row.object_path <> operation_row.draft_object_path
    or asset_row.media_kind <> operation_row.media_kind
    or asset_row.mime_type <> operation_row.mime_type
    or asset_row.size_bytes <> operation_row.size_bytes
    or asset_row.uploaded_by <> auth.uid()
  then
    raise exception using
      errcode = '23514',
      message = 'The media asset does not match its validated upload operation.';
  end if;

  update public.media_upload_operations
  set status = 'metadata_created'
  where id = operation_row.id;

  return operation_row.media_asset_id;
end;
$$;

revoke all on function public.complete_media_upload(uuid)
  from public, anon;
grant execute on function public.complete_media_upload(uuid) to authenticated;

create function public.complete_media_publish(p_operation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  operation_row public.media_upload_operations%rowtype;
  asset_row public.media_assets%rowtype;
begin
  if auth.uid() is null
    or not private.has_admin_permission('media', 'publish')
  then
    raise exception using
      errcode = '42501',
      message = 'Publishing media requires the media.publish permission.';
  end if;

  select *
  into operation_row
  from public.media_upload_operations
  where id = p_operation_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'The media publish operation was not found.';
  end if;

  if operation_row.status = 'published' then
    return operation_row.media_asset_id;
  end if;

  if operation_row.status <> 'publish_storage_copied'
    or not (
      (
        operation_row.media_kind = 'image'
        and operation_row.published_bucket_id = 'published-images'
      )
      or (
        operation_row.media_kind = 'audio'
        and operation_row.published_bucket_id = 'published-audio'
      )
    )
    or operation_row.published_object_path is null
  then
    raise exception using
      errcode = '23514',
      message = 'The media publish operation is not ready to complete.';
  end if;

  if not exists (
    select 1
    from storage.objects as stored_object
    where stored_object.bucket_id = operation_row.published_bucket_id
      and stored_object.name = operation_row.published_object_path
  ) then
    raise exception using
      errcode = '23514',
      message = 'The promoted public object is missing from Storage.';
  end if;

  select *
  into asset_row
  from public.media_assets
  where id = operation_row.media_asset_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'The media asset was not found.';
  end if;

  if asset_row.status = 'published'
    and asset_row.bucket_id = operation_row.published_bucket_id
    and asset_row.object_path = operation_row.published_object_path
  then
    update public.media_upload_operations
    set
      status = 'published',
      published_by = auth.uid()
    where id = operation_row.id;
    return asset_row.id;
  end if;

  if asset_row.status <> 'draft'
    or asset_row.bucket_id <> operation_row.draft_bucket_id
    or asset_row.object_path <> operation_row.draft_object_path
  then
    raise exception using
      errcode = '23514',
      message = 'The media asset no longer matches its draft upload operation.';
  end if;

  update public.media_assets
  set
    bucket_id = operation_row.published_bucket_id,
    object_path = operation_row.published_object_path,
    status = 'published',
    published_at = pg_catalog.now()
  where id = asset_row.id;

  update public.media_upload_operations
  set
    status = 'published',
    published_by = auth.uid()
  where id = operation_row.id;

  return asset_row.id;
end;
$$;

revoke all on function public.complete_media_publish(uuid)
  from public, anon;
grant execute on function public.complete_media_publish(uuid) to authenticated;

commit;
