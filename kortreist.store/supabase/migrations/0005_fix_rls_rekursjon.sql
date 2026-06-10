-- 0005_fix_rls_rekursjon.sql
-- Fikser infinite recursion mellom ordre ↔ ordrelinje ↔ salgsbilag RLS-policyer.
-- Strategi: SECURITY DEFINER-funksjoner som bypasser RLS når policy gjør cross-table lookup.

-- ============================================================
-- Helpefunksjoner (SECURITY DEFINER bypasser RLS i policy-evaluering)
-- ============================================================

create or replace function public.mine_kurv_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.kurv where forbruker_id = public.gjeldende_bruker_id();
$$;

create or replace function public.mine_ordre_ids_som_forbruker()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.ordre
  where kurv_id in (select public.mine_kurv_ids());
$$;

create or replace function public.mine_ordre_ids_via_ordrelinje()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select distinct ordre_id from public.ordrelinje
  where produsent_id in (select public.gjeldende_produsent_ids());
$$;

create or replace function public.mine_ordrelinje_ids_som_produsent()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.ordrelinje
  where produsent_id in (select public.gjeldende_produsent_ids());
$$;

create or replace function public.mine_ordrelinje_ids_som_forbruker()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.ordrelinje
  where ordre_id in (select public.mine_ordre_ids_som_forbruker());
$$;

-- ============================================================
-- ORDRE: erstatt policyer
-- ============================================================
drop policy if exists ordre_select_forbruker on public.ordre;
drop policy if exists ordre_select_produsent on public.ordre;
drop policy if exists ordre_insert_forbruker on public.ordre;
drop policy if exists ordre_update_forbruker on public.ordre;

create policy ordre_select_forbruker on public.ordre
  for select using (id in (select public.mine_ordre_ids_som_forbruker()));

create policy ordre_select_produsent on public.ordre
  for select using (id in (select public.mine_ordre_ids_via_ordrelinje()));

create policy ordre_insert_forbruker on public.ordre
  for insert with check (kurv_id in (select public.mine_kurv_ids()));

create policy ordre_update_forbruker on public.ordre
  for update using (kurv_id in (select public.mine_kurv_ids()));

-- ============================================================
-- ORDRELINJE: erstatt policyer
-- ============================================================
drop policy if exists ordrelinje_select_produsent on public.ordrelinje;
drop policy if exists ordrelinje_select_forbruker on public.ordrelinje;
drop policy if exists ordrelinje_insert_forbruker on public.ordrelinje;

create policy ordrelinje_select_produsent on public.ordrelinje
  for select using (produsent_id in (select public.gjeldende_produsent_ids()));

create policy ordrelinje_select_forbruker on public.ordrelinje
  for select using (ordre_id in (select public.mine_ordre_ids_som_forbruker()));

create policy ordrelinje_insert_forbruker on public.ordrelinje
  for insert with check (ordre_id in (select public.mine_ordre_ids_som_forbruker()));

-- ============================================================
-- SALGSBILAG: erstatt policyer som joiner cross-table
-- ============================================================
drop policy if exists salgsbilag_select_forbruker on public.salgsbilag;
drop policy if exists salgsbilag_select_produsent on public.salgsbilag;

create policy salgsbilag_select_forbruker on public.salgsbilag
  for select using (ordre_id in (select public.mine_ordre_ids_som_forbruker()));

create policy salgsbilag_select_produsent on public.salgsbilag
  for select using (ordrelinje_id in (select public.mine_ordrelinje_ids_som_produsent()));

-- (salgsbilag_select_produsent_mal fra 0004 er parti-basert og rekursjons-fri — beholdes.)

-- ============================================================
-- LEVERING og BETALING: tilsvarende erstatning
-- ============================================================
drop policy if exists levering_select_forbruker on public.levering;
drop policy if exists levering_select_produsent on public.levering;

create policy levering_select_forbruker on public.levering
  for select using (ordre_id in (select public.mine_ordre_ids_som_forbruker()));

create policy levering_select_produsent on public.levering
  for select using (ordre_id in (select public.mine_ordre_ids_via_ordrelinje()));

drop policy if exists betaling_select_forbruker on public.betaling;

create policy betaling_select_forbruker on public.betaling
  for select using (ordre_id in (select public.mine_ordre_ids_som_forbruker()));

-- ============================================================
-- Grants
-- ============================================================
grant execute on function public.mine_kurv_ids() to authenticated;
grant execute on function public.mine_ordre_ids_som_forbruker() to authenticated;
grant execute on function public.mine_ordre_ids_via_ordrelinje() to authenticated;
grant execute on function public.mine_ordrelinje_ids_som_produsent() to authenticated;
grant execute on function public.mine_ordrelinje_ids_som_forbruker() to authenticated;
