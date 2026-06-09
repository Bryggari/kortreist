-- 0006_reservasjon.sql — T06: B2C katalog + mikset kurv + reservasjon (TTL + rad-lås)
-- Spec §6.3 (mikset kurv på tvers av produsenter), §3 (Kurv, Parti med mengde_reservert+version),
-- §14-R2 (reservasjon med TTL, race-safe).
--
-- MERK: Navnekollisjon — 0005 er allerede brukt (RLS-rekursjon-fix). Denne migrasjonen
-- heter derfor 0006. Krever 0001..0005 appliert.

-- ============================================================
-- Del A — offentlig katalog-policy for parti, produkt og produsent
--
-- Inntil T06 så bare eier-produsent egne parti (RLS-policy parti_select_eier).
-- For B2C-katalog må forbrukere kunne SE parti+produkt+produsentnavn på tvers
-- av produsenter. Vi legger til SELECT-policy "katalog" som tillater alle
-- innloggede å se parti som er pakket og har ledig mengde, og hele produkt-
-- og produsent-tabellen for kataloglinje.
-- Merknad: produsent-raden eksponeres i sin helhet; en kataloglinje-view som
-- kun viser id+navn+reko_ring kan introduseres senere.
-- ============================================================

drop policy if exists parti_select_offentlig_katalog on public.parti;
create policy parti_select_offentlig_katalog on public.parti
  for select using (
    status = 'pakket'
    and (mengde_tilgjengelig - mengde_reservert) > 0
  );

drop policy if exists produkt_select_offentlig_katalog on public.produkt;
create policy produkt_select_offentlig_katalog on public.produkt
  for select using (true);

drop policy if exists produsent_select_offentlig_navn on public.produsent;
create policy produsent_select_offentlig_navn on public.produsent
  for select using (true);

-- ============================================================
-- Del B — reservasjons-tabell
--
-- En reservasjon binder mengde av et parti til en kurv inntil TTL utløper
-- eller den konverteres til ordrelinje (T07). Unik per (kurv_id, parti_id)
-- gjør idempotent "oppdater eksisterende reservasjon" mulig.
-- ============================================================

create table if not exists public.reservasjon (
  id uuid primary key default gen_random_uuid(),
  parti_id uuid not null references public.parti(id) on delete cascade,
  kurv_id uuid not null references public.kurv(id) on delete cascade,
  mengde numeric(12,3) not null check (mengde > 0),
  opprettet timestamptz not null default now(),
  utloper_tid timestamptz not null,
  status text not null default 'aktiv' check (status in ('aktiv','utløpt','konvertert','frigitt')),
  constraint reservasjon_kurv_parti_unik unique (kurv_id, parti_id)
);
comment on table public.reservasjon is
  'TTL-reservasjon av parti for kurv (§14-R2). utloper_tid = opprettet + TTL.';

create index if not exists idx_reservasjon_parti_aktiv
  on public.reservasjon(parti_id) where status = 'aktiv';
create index if not exists idx_reservasjon_utloper
  on public.reservasjon(utloper_tid) where status = 'aktiv';

alter table public.reservasjon enable row level security;

drop policy if exists reservasjon_select_eier on public.reservasjon;
create policy reservasjon_select_eier on public.reservasjon
  for select using (kurv_id in (select public.mine_kurv_ids()));

-- ============================================================
-- Del C — RPC frigjor_utlopte_reservasjoner (idempotent)
--
-- Markerer aktive reservasjoner som utloper_tid <= now() som 'utløpt' og
-- trekker mengden fra parti.mengde_reservert. Returnerer antall behandlet.
-- FOR UPDATE SKIP LOCKED gjør at konkurrerende kall ikke venter på hverandre.
-- ============================================================

create or replace function public.frigjor_utlopte_reservasjoner()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antall integer := 0;
  r record;
begin
  for r in
    select id, parti_id, mengde from public.reservasjon
    where status = 'aktiv' and utloper_tid <= now()
    for update skip locked
  loop
    update public.reservasjon set status = 'utløpt' where id = r.id;
    update public.parti
      set mengde_reservert = greatest(0, mengde_reservert - r.mengde),
          version = version + 1
      where id = r.parti_id;
    v_antall := v_antall + 1;
  end loop;
  return v_antall;
end;
$$;

revoke all on function public.frigjor_utlopte_reservasjoner() from public;
grant execute on function public.frigjor_utlopte_reservasjoner() to authenticated;

comment on function public.frigjor_utlopte_reservasjoner is
  'T06/§14-R2: frigjør utløpte reservasjoner idempotent. Returnerer antall behandlet.';

-- ============================================================
-- Del D — RPC reserver_for_kurv (rad-lås + TTL)
--
-- Race-safe reservasjon av p_mengde fra p_parti_id til p_kurv_id.
-- Strategi:
--   1. Eier-sjekk på kurv.
--   2. Frigjør utløpte først (idempotent).
--   3. SELECT ... FOR UPDATE på parti-raden (rad-lås — serialiserer
--      konkurrerende reservasjons-kall på samme parti).
--   4. Tell aktive (ikke-utløpte) reservasjoner på parti.
--   5. Hvis ledig < mengde → RAISE EXCEPTION 'Utsolgt'.
--   6. INSERT eller oppdater eksisterende (unik-constraint kurv+parti).
--   7. Synkroniser parti.mengde_reservert til faktisk sum av aktive.
-- ============================================================

create or replace function public.reserver_for_kurv(
  p_kurv_id uuid,
  p_parti_id uuid,
  p_mengde numeric,
  p_ttl_sekunder integer default 600
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parti parti%rowtype;
  v_kurv kurv%rowtype;
  v_aktiv_reservert numeric;
  v_ledig numeric;
  v_res_id uuid;
  v_utloper timestamptz;
begin
  -- 1. Eier-sjekk: kurv tilhører gjeldende bruker.
  select * into v_kurv from public.kurv where id = p_kurv_id;
  if not found then raise exception 'Kurv finnes ikke'; end if;
  if v_kurv.forbruker_id is distinct from public.gjeldende_bruker_id() then
    raise exception 'Ikke eier av kurv';
  end if;

  -- 2. Frigjør utløpte først (idempotent, billig).
  perform public.frigjor_utlopte_reservasjoner();

  -- 3. Rad-lås på parti.
  select * into v_parti from public.parti where id = p_parti_id for update;
  if not found then raise exception 'Parti finnes ikke'; end if;
  if v_parti.status <> 'pakket' then
    raise exception 'Parti er ikke tilgjengelig (status=%)', v_parti.status;
  end if;

  -- 4. Sum aktive reservasjoner for dette parti (eksluder utløpte).
  select coalesce(sum(mengde), 0) into v_aktiv_reservert
    from public.reservasjon
    where parti_id = p_parti_id and status = 'aktiv' and utloper_tid > now();

  v_ledig := v_parti.mengde_tilgjengelig - v_aktiv_reservert;

  if v_ledig < p_mengde then
    raise exception 'Utsolgt: kun % igjen av %', v_ledig, p_mengde
      using errcode = 'P0001';
  end if;

  v_utloper := now() + (p_ttl_sekunder || ' seconds')::interval;
  v_res_id := gen_random_uuid();

  -- 5. INSERT (unique på (kurv_id, parti_id) — hvis allerede eksisterer, oppdater).
  insert into public.reservasjon (id, parti_id, kurv_id, mengde, utloper_tid, status)
  values (v_res_id, p_parti_id, p_kurv_id, p_mengde, v_utloper, 'aktiv')
  on conflict (kurv_id, parti_id) do update
    set mengde = excluded.mengde,
        utloper_tid = excluded.utloper_tid,
        status = 'aktiv',
        opprettet = now()
    returning id into v_res_id;

  -- 6. Synkroniser parti.mengde_reservert til faktisk sum av aktive.
  select coalesce(sum(mengde), 0) into v_aktiv_reservert
    from public.reservasjon
    where parti_id = p_parti_id and status = 'aktiv' and utloper_tid > now();

  update public.parti
    set mengde_reservert = v_aktiv_reservert,
        version = version + 1
    where id = p_parti_id;

  return json_build_object(
    'reservasjon_id', v_res_id,
    'parti_id', p_parti_id,
    'mengde', p_mengde,
    'utloper_tid', v_utloper
  );
end;
$$;

revoke all on function public.reserver_for_kurv(uuid, uuid, numeric, integer) from public;
grant execute on function public.reserver_for_kurv(uuid, uuid, numeric, integer) to authenticated;

comment on function public.reserver_for_kurv is
  'T06/§14-R2: reserver mengde fra parti til kurv med TTL. Rad-lås på parti gjør kall serialisert.';

-- ============================================================
-- Del E — RPC legg_i_kurv (mikset kurv på tvers av produsenter, §6.3)
--
-- Finner eller oppretter aktiv kurv for gjeldende forbruker og appender
-- en linje med {parti_id, mengde} til kurv.linjer (jsonb-array).
-- ============================================================

create or replace function public.legg_i_kurv(
  p_parti_id uuid,
  p_mengde numeric
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kurv_id uuid;
  v_linjer jsonb;
begin
  -- Finn eller opprett aktiv ("åpen") kurv for bruker.
  select id, linjer into v_kurv_id, v_linjer
    from public.kurv
    where forbruker_id = public.gjeldende_bruker_id() and status = 'åpen'
    limit 1;

  if v_kurv_id is null then
    insert into public.kurv (forbruker_id, linjer, status)
    values (public.gjeldende_bruker_id(), '[]'::jsonb, 'åpen')
    returning id, linjer into v_kurv_id, v_linjer;
  end if;

  -- Appen linje {parti_id, mengde}.
  v_linjer := coalesce(v_linjer, '[]'::jsonb)
              || jsonb_build_array(jsonb_build_object(
                   'parti_id', p_parti_id,
                   'mengde', p_mengde
                 ));

  update public.kurv set linjer = v_linjer where id = v_kurv_id;

  return json_build_object('kurv_id', v_kurv_id, 'linjer', v_linjer);
end;
$$;

revoke all on function public.legg_i_kurv(uuid, numeric) from public;
grant execute on function public.legg_i_kurv(uuid, numeric) to authenticated;

comment on function public.legg_i_kurv is
  'T06/§6.3: mikset kurv på tvers av produsenter. Finner eller oppretter åpen kurv.';
