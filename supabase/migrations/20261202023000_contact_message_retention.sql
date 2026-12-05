-- Enforce the approved 12-month contact-message retention policy.
-- Supabase pg_cron runs the private purge function daily; RLS also hides
-- expired messages if the scheduled cleanup is temporarily unavailable.

begin;

create extension if not exists pg_cron;

create function private.purge_expired_contact_messages()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count bigint;
begin
  delete from public.contact_messages
  where expires_at <= pg_catalog.now();

  get diagnostics deleted_count = row_count;

  delete from private.contact_submission_limits
  where expires_at <= pg_catalog.now();

  return deleted_count;
end;
$$;

revoke all on function private.purge_expired_contact_messages() from public, anon, authenticated;

do $$
declare
  existing_job_id bigint;
begin
  select jobid
  into existing_job_id
  from cron.job
  where jobname = 'blacqvibes-contact-message-retention';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'blacqvibes-contact-message-retention',
    '17 3 * * *',
    'select private.purge_expired_contact_messages();'
  );
end;
$$;

commit;
