-- Hybrid broadcast support: programme type and AzuraCast playlist association
-- for pre-recorded shows played through AutoDJ playlists.
-- Existing RLS policies on public.shows cover the new columns; no policy
-- changes are required. Safe to run more than once.

alter table public.shows
  add column if not exists broadcast_type text
    check (broadcast_type is null or broadcast_type in ('live', 'pre-recorded'));

alter table public.shows
  add column if not exists azuracast_playlist text
    check (
      azuracast_playlist is null
      or pg_catalog.length(pg_catalog.btrim(azuracast_playlist)) between 1 and 200
    );
