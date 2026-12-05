begin;

create table public.radio_listener_snapshots (
  id bigint generated always as identity primary key,
  station_id text not null check (station_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
  sampled_at timestamptz not null,
  current_listeners integer not null check (current_listeners >= 0),
  sample_interval_seconds integer not null default 0 check (sample_interval_seconds between 0 and 180),
  estimated_listener_hours numeric(14,6) not null default 0 check (estimated_listener_hours >= 0),
  created_at timestamptz not null default pg_catalog.now(),
  unique (station_id, sampled_at)
);

create index radio_listener_snapshots_station_sampled_idx
  on public.radio_listener_snapshots (station_id, sampled_at desc);
alter table public.radio_listener_snapshots enable row level security;
revoke all on public.radio_listener_snapshots from public, anon, authenticated;
grant select, insert, update on public.radio_listener_snapshots to service_role;
grant usage, select on sequence public.radio_listener_snapshots_id_seq to service_role;

create function public.record_radio_listener_snapshot(p_station_id text, p_current_listeners integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sampled_time timestamptz := pg_catalog.date_trunc('minute', pg_catalog.now());
  previous_row record;
  elapsed integer := 0;
  estimated_hours numeric(14,6) := 0;
begin
  if p_station_id is null or p_station_id !~ '^[a-zA-Z0-9_-]{1,100}$' or p_current_listeners is null or p_current_listeners < 0 then
    raise exception 'Invalid radio listener snapshot';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_station_id, 0));
  if exists (select 1 from public.radio_listener_snapshots where station_id = p_station_id and sampled_at = sampled_time) then
    return;
  end if;
  select sampled_at, current_listeners into previous_row
  from public.radio_listener_snapshots
  where station_id = p_station_id
  order by sampled_at desc limit 1;
  if found then
    elapsed := greatest(0, least(180, floor(extract(epoch from (sampled_time - previous_row.sampled_at))::numeric)::integer));
    if sampled_time - previous_row.sampled_at <= interval '180 seconds' and elapsed > 0 then
      estimated_hours := ((previous_row.current_listeners + p_current_listeners)::numeric / 2 * elapsed / 3600)::numeric(14,6);
    end if;
  end if;
  insert into public.radio_listener_snapshots(station_id, sampled_at, current_listeners, sample_interval_seconds, estimated_listener_hours)
  values (p_station_id, sampled_time, p_current_listeners, elapsed, estimated_hours)
  on conflict (station_id, sampled_at) do nothing;
end;
$$;
revoke all on function public.record_radio_listener_snapshot(text, integer) from public, anon, authenticated;
grant execute on function public.record_radio_listener_snapshot(text, integer) to service_role;

create function public.get_radio_listener_stats(p_since timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with scoped as (
    select * from public.radio_listener_snapshots
    where (p_since is null or sampled_at >= p_since)
      and sampled_at > pg_catalog.now() - interval '90 days'
  ), daily as (
    select pg_catalog.to_char(sampled_at at time zone 'UTC', 'YYYY-MM-DD') as day,
      pg_catalog.max(current_listeners) as peak,
      pg_catalog.sum(estimated_listener_hours) as listener_hours,
      case when pg_catalog.sum(sample_interval_seconds) > 0
        then pg_catalog.sum(estimated_listener_hours) * 3600 / pg_catalog.sum(sample_interval_seconds)
        else null end as average_concurrent,
      pg_catalog.count(*) as samples
    from scoped group by 1 order by 1
  )
  select pg_catalog.jsonb_build_object(
    'peakConcurrentListeners', (select pg_catalog.max(current_listeners) from scoped),
    'listeningHours', (select pg_catalog.round(pg_catalog.sum(estimated_listener_hours), 2) from scoped),
    'listenerTrends', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'date', day, 'peakConcurrentListeners', peak,
      'estimatedListeningHours', pg_catalog.round(listener_hours, 2),
      'averageConcurrentListeners', pg_catalog.round(average_concurrent, 2), 'samples', samples
    ) order by day) from daily), '[]'::jsonb),
    'historicalMetricMethod', 'minute_snapshots_trapezoid_estimate'
  );
$$;
revoke all on function public.get_radio_listener_stats(timestamptz) from public, anon, authenticated;
grant execute on function public.get_radio_listener_stats(timestamptz) to service_role;

create function private.purge_expired_radio_listener_snapshots()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare deleted_count bigint;
begin
  delete from public.radio_listener_snapshots where sampled_at <= pg_catalog.now() - interval '90 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
revoke all on function private.purge_expired_radio_listener_snapshots() from public, anon, authenticated;

do $$
declare existing_job_id bigint;
begin
  select jobid into existing_job_id from cron.job where jobname = 'blacqvibes-radio-analytics-retention';
  if existing_job_id is not null then perform cron.unschedule(existing_job_id); end if;
  perform cron.schedule('blacqvibes-radio-analytics-retention', '17 4 * * *', 'select private.purge_expired_radio_listener_snapshots();');
end;
$$;

commit;
