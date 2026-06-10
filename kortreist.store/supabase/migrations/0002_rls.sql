-- 0002_rls.sql — RLS for tenant isolation
-- Tenant = produsent (§14-R3). Produsent A kan IKKE lese produsent B's parti.
-- Sporingspost er append-only (ingen update/delete-policy).

-- ============================================================
-- Hjelpefunksjon: hent bruker-id fra auth.uid()
-- ============================================================
create or replace function public.gjeldende_bruker_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.bruker where auth_user_id = auth.uid() limit 1;
$$;

create or replace function public.gjeldende_produsent_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.id from public.produsent p
  where p.bruker_id = public.gjeldende_bruker_id();
$$;

-- ============================================================
-- Bruker
-- ============================================================
alter table public.bruker enable row level security;

create policy bruker_select_self on public.bruker
  for select using (auth_user_id = auth.uid());

create policy bruker_insert_self on public.bruker
  for insert with check (auth_user_id = auth.uid());

create policy bruker_update_self on public.bruker
  for update using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

-- ============================================================
-- Produsent (tenant)
-- ============================================================
alter table public.produsent enable row level security;

create policy produsent_select_eier on public.produsent
  for select using (bruker_id = public.gjeldende_bruker_id());

create policy produsent_insert_eier on public.produsent
  for insert with check (bruker_id = public.gjeldende_bruker_id());

create policy produsent_update_eier on public.produsent
  for update using (bruker_id = public.gjeldende_bruker_id())
  with check (bruker_id = public.gjeldende_bruker_id());

-- ============================================================
-- Produkt (eier ser/styrer; offentlig katalog håndteres via egen view senere — T06)
-- ============================================================
alter table public.produkt enable row level security;

create policy produkt_select_eier on public.produkt
  for select using (produsent_id in (select public.gjeldende_produsent_ids()));

create policy produkt_insert_eier on public.produkt
  for insert with check (produsent_id in (select public.gjeldende_produsent_ids()));

create policy produkt_update_eier on public.produkt
  for update using (produsent_id in (select public.gjeldende_produsent_ids()))
  with check (produsent_id in (select public.gjeldende_produsent_ids()));

create policy produkt_delete_eier on public.produkt
  for delete using (produsent_id in (select public.gjeldende_produsent_ids()));

-- ============================================================
-- Parti (KRITISK for isolation-test)
-- ============================================================
alter table public.parti enable row level security;

create policy parti_select_eier on public.parti
  for select using (
    produkt_id in (
      select pr.id from public.produkt pr
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy parti_insert_eier on public.parti
  for insert with check (
    produkt_id in (
      select pr.id from public.produkt pr
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy parti_update_eier on public.parti
  for update using (
    produkt_id in (
      select pr.id from public.produkt pr
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  ) with check (
    produkt_id in (
      select pr.id from public.produkt pr
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy parti_delete_eier on public.parti
  for delete using (
    produkt_id in (
      select pr.id from public.produkt pr
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- ============================================================
-- Kurv (forbruker eier sin kurv)
-- ============================================================
alter table public.kurv enable row level security;

create policy kurv_select_eier on public.kurv
  for select using (forbruker_id = public.gjeldende_bruker_id());

create policy kurv_insert_eier on public.kurv
  for insert with check (forbruker_id = public.gjeldende_bruker_id());

create policy kurv_update_eier on public.kurv
  for update using (forbruker_id = public.gjeldende_bruker_id())
  with check (forbruker_id = public.gjeldende_bruker_id());

create policy kurv_delete_eier on public.kurv
  for delete using (forbruker_id = public.gjeldende_bruker_id());

-- ============================================================
-- Ordre (forbruker ser sine; produsent ser ordre med egne ordrelinjer)
-- ============================================================
alter table public.ordre enable row level security;

create policy ordre_select_forbruker on public.ordre
  for select using (
    kurv_id in (select id from public.kurv where forbruker_id = public.gjeldende_bruker_id())
  );

create policy ordre_select_produsent on public.ordre
  for select using (
    id in (
      select ordre_id from public.ordrelinje
      where produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy ordre_insert_forbruker on public.ordre
  for insert with check (
    kurv_id in (select id from public.kurv where forbruker_id = public.gjeldende_bruker_id())
  );

create policy ordre_update_forbruker on public.ordre
  for update using (
    kurv_id in (select id from public.kurv where forbruker_id = public.gjeldende_bruker_id())
  );

-- ============================================================
-- Ordrelinje (produsent ser kun egne; forbruker ser linjer i sin ordre)
-- ============================================================
alter table public.ordrelinje enable row level security;

create policy ordrelinje_select_produsent on public.ordrelinje
  for select using (produsent_id in (select public.gjeldende_produsent_ids()));

create policy ordrelinje_select_forbruker on public.ordrelinje
  for select using (
    ordre_id in (
      select o.id from public.ordre o
      join public.kurv k on k.id = o.kurv_id
      where k.forbruker_id = public.gjeldende_bruker_id()
    )
  );

create policy ordrelinje_insert_forbruker on public.ordrelinje
  for insert with check (
    ordre_id in (
      select o.id from public.ordre o
      join public.kurv k on k.id = o.kurv_id
      where k.forbruker_id = public.gjeldende_bruker_id()
    )
  );

-- ============================================================
-- Rute (kun service_role i MVP — RLS på uten policy)
-- ============================================================
alter table public.rute enable row level security;
-- Ingen policies = ingen anon/authenticated tilgang. Sjåfør-policy kommer i T08.

-- ============================================================
-- Levering (eier-produsent via ordrelinje; forbruker via ordre)
-- ============================================================
alter table public.levering enable row level security;

create policy levering_select_forbruker on public.levering
  for select using (
    ordre_id in (
      select o.id from public.ordre o
      join public.kurv k on k.id = o.kurv_id
      where k.forbruker_id = public.gjeldende_bruker_id()
    )
  );

create policy levering_select_produsent on public.levering
  for select using (
    ordre_id in (
      select distinct ordre_id from public.ordrelinje
      where produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- ============================================================
-- Betaling (forbruker ser egne)
-- ============================================================
alter table public.betaling enable row level security;

create policy betaling_select_forbruker on public.betaling
  for select using (
    ordre_id in (
      select o.id from public.ordre o
      join public.kurv k on k.id = o.kurv_id
      where k.forbruker_id = public.gjeldende_bruker_id()
    )
  );

-- ============================================================
-- Salgsbilag (eier-utsteder ser; forbruker ser knyttet til egen ordre)
-- ============================================================
alter table public.salgsbilag enable row level security;

create policy salgsbilag_select_forbruker on public.salgsbilag
  for select using (
    ordre_id in (
      select o.id from public.ordre o
      join public.kurv k on k.id = o.kurv_id
      where k.forbruker_id = public.gjeldende_bruker_id()
    )
  );

create policy salgsbilag_select_produsent on public.salgsbilag
  for select using (
    ordrelinje_id in (
      select id from public.ordrelinje
      where produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- ============================================================
-- HACCP (eier-produsent via parti)
-- ============================================================
alter table public.haccp enable row level security;

create policy haccp_select_eier on public.haccp
  for select using (
    parti_id in (
      select pa.id from public.parti pa
      join public.produkt pr on pr.id = pa.produkt_id
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy haccp_insert_eier on public.haccp
  for insert with check (
    parti_id in (
      select pa.id from public.parti pa
      join public.produkt pr on pr.id = pa.produkt_id
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- ============================================================
-- Sporingspost (APPEND-ONLY via RLS — ingen update/delete-policy, §14-R8)
-- ============================================================
alter table public.sporingspost enable row level security;

create policy sporingspost_select_eier on public.sporingspost
  for select using (
    parti_id in (
      select pa.id from public.parti pa
      join public.produkt pr on pr.id = pa.produkt_id
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

create policy sporingspost_insert_eier on public.sporingspost
  for insert with check (
    parti_id in (
      select pa.id from public.parti pa
      join public.produkt pr on pr.id = pa.produkt_id
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- INGEN UPDATE-policy. INGEN DELETE-policy. Append-only håndhevet.

-- ============================================================
-- ESG-/proveny-dok, Voucher (🔵 Fase 2 — RLS på, ingen anon-policy)
-- ============================================================
alter table public.esg_proveny_dok enable row level security;
alter table public.voucher enable row level security;
