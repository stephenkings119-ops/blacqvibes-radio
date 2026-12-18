-- Add video_asset_id columns to shows and podcast_episodes tables.
-- These columns reference media_assets records stored in the video buckets.

begin;

alter table public.shows
  add column if not exists video_asset_id uuid
    references public.media_assets(id);

alter table public.podcast_episodes
  add column if not exists video_asset_id uuid
    references public.media_assets(id);

create index if not exists shows_video_asset_id_idx
  on public.shows (video_asset_id);

create index if not exists podcast_episodes_video_asset_id_idx
  on public.podcast_episodes (video_asset_id);

comment on column public.shows.video_asset_id is
  'Optional video asset for recorded show videos, interviews and highlights.';

comment on column public.podcast_episodes.video_asset_id is
  'Optional video asset for video podcast episodes.';

commit;
