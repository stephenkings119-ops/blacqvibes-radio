-- Keep at least one active Master Admin even when concurrent account updates race.
create or replace function private.protect_last_active_master_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_master_count integer;
begin
  if old.role = 'master_admin'
    and old.is_active
    and (new.role <> 'master_admin' or not new.is_active)
  then
    -- Serialize master-admin demotions/deactivations across concurrent transactions.
    perform pg_catalog.pg_advisory_xact_lock(1476395009, 1);

    select pg_catalog.count(*)
    into active_master_count
    from public.admin_profiles
    where role = 'master_admin'
      and is_active;

    if active_master_count <= 1 then
      raise exception using
        errcode = '23514',
        message = 'The last active Master Admin cannot be demoted or deactivated.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.protect_last_active_master_admin()
  from public, anon, authenticated;

create trigger admin_profiles_protect_last_active_master
before update of role, is_active on public.admin_profiles
for each row execute function private.protect_last_active_master_admin();
