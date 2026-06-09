-- 0003_roller.sql — T03: Roller-constraint + auto-bruker-trigger + sett_min_rolle RPC
-- Krever 0001_kjerne.sql og 0002_rls.sql appliert.
-- Tenant=produsent (§14-R3). RPC tillater IKKE admin (whitelisted roller kun).

-- ============================================================
-- 1. CHECK-constraint: bruker.rolle kun whitelist
-- ============================================================
alter table public.bruker
  drop constraint if exists bruker_rolle_gyldig;
alter table public.bruker
  add constraint bruker_rolle_gyldig
  check (rolle <@ ARRAY['produsent','forbruker','sjafor','admin']::text[]);

-- ============================================================
-- 2. Auto-opprett public.bruker når auth.users får ny rad
-- ============================================================
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.bruker (auth_user_id, rolle)
  values (new.id, '{forbruker}')
  on conflict (auth_user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_handle_new_auth_user on auth.users;
create trigger trg_handle_new_auth_user
  after insert on auth.users
  for each row
  execute function public.handle_new_auth_user();

-- ============================================================
-- 3. RPC: sett_min_rolle — selvbetjent, kun whitelistede roller
--    (admin er IKKE tillatt — ekskludert i logikken)
-- ============================================================
create or replace function public.sett_min_rolle(ny_rolle text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if ny_rolle not in ('produsent','forbruker','sjafor') then
    raise exception 'Ugyldig rolle: %', ny_rolle;
  end if;
  update public.bruker
    set rolle = array(select distinct unnest(rolle || ny_rolle))
    where auth_user_id = auth.uid();
end;
$$;

revoke all on function public.sett_min_rolle(text) from public;
grant execute on function public.sett_min_rolle(text) to authenticated;
