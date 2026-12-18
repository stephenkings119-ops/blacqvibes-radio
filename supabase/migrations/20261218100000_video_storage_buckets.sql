-- Add video storage buckets for shows and podcast episodes.
-- These buckets are created alongside the existing image and audio buckets.

begin;

insert into storage.buckets (
  id,
  name,
  "public",
  file_size_limit,
  allowed_mime_types
)
values
  (
    'draft-videos',
    'draft-videos',
    false,
    524288000,
    array[
      'video/mp4',
      'video/webm',
      'video/ogg',
      'video/quicktime'
    ]
  ),
  (
    'published-videos',
    'published-videos',
    true,
    524288000,
    array[
      'video/mp4',
      'video/webm',
      'video/ogg',
      'video/quicktime'
    ]
  )
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'draft-videos'
      and bucket.name = 'draft-videos'
      and bucket."public" is false
      and bucket.file_size_limit = 524288000
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 4
      and bucket.allowed_mime_types @> array[
        'video/mp4',
        'video/webm',
        'video/ogg',
        'video/quicktime'
      ]::text[]
      and array[
        'video/mp4',
        'video/webm',
        'video/ogg',
        'video/quicktime'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing draft-videos bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;

  if not exists (
    select 1
    from storage.buckets as bucket
    where bucket.id = 'published-videos'
      and bucket.name = 'published-videos'
      and bucket."public" is true
      and bucket.file_size_limit = 524288000
      and bucket.allowed_mime_types is not null
      and pg_catalog.cardinality(bucket.allowed_mime_types) = 4
      and bucket.allowed_mime_types @> array[
        'video/mp4',
        'video/webm',
        'video/ogg',
        'video/quicktime'
      ]::text[]
      and array[
        'video/mp4',
        'video/webm',
        'video/ogg',
        'video/quicktime'
      ]::text[] @> bucket.allowed_mime_types
  ) then
    raise exception 'Existing published-videos bucket configuration does not match the reviewed policy; inspect it before applying this migration.';
  end if;
end;
$$;

create policy blacqvibes_published_videos_public_read
on storage.objects
for select to anon, authenticated
using (bucket_id = 'published-videos');

create policy blacqvibes_draft_videos_admin_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'draft-videos'
  and private.has_admin_section_access('media')
);

commit;
