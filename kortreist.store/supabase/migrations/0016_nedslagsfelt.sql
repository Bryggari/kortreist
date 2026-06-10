-- 0016_nedslagsfelt.sql — WEB-T31 (kanon §18.3, region/nedslagsfelt)
-- DB-hjem for nedslagsfelt (= catchment til lokal Kopano-partner; pilot
-- Larvik/iVekst, byggespec §10-invariant). Kjøper ser og handler KUN fra
-- produsenter i eget felt. Grense defineres ENTEN ved kommuner/postnr-prefiks
-- ELLER ved senterpunkt + radius. Region-utledning (byTilFelt) er
-- core-logikk (WEB-T25) oppå denne tabellen — ikke duplikat.
-- Idempotent. Krever 0001..0015 appliert.

-- ============================================================
-- Del A — nedslagsfelt-tabell
-- ============================================================
create table if not exists public.nedslagsfelt (
  id uuid primary key default gen_random_uuid(),
  navn text not null unique,
  kopano_partner text,
  region text,
  -- Grense-definisjon, form 1: administrative lister
  kommuner text[] not null default '{}',
  postnr_prefiks text[] not null default '{}',
  -- Grense-definisjon, form 2: geometrisk (senterpunkt + radius)
  senterpunkt geography(point, 4326),
  radius_km numeric,
  opprettet timestamptz not null default now(),
  constraint nedslagsfelt_radius_positiv
    check (radius_km is null or radius_km > 0),
  constraint nedslagsfelt_grense_definert check (
    coalesce(array_length(kommuner, 1), 0) > 0
    or coalesce(array_length(postnr_prefiks, 1), 0) > 0
    or (senterpunkt is not null and radius_km is not null)
  )
);

comment on table public.nedslagsfelt is
  'WEB-T31/§18.3: nedslagsfelt = catchment til lokal Kopano-partner (pilot Larvik/iVekst). Grense via kommuner/postnr-prefiks[] ELLER senterpunkt+radius_km. Oppdagelse avgrenses til feltet (byggespec §10).';
comment on column public.nedslagsfelt.kopano_partner is
  'Navn på lokal Kopano-/inkluderingspartner som drifter feltet (f.eks. iVekst).';
comment on column public.nedslagsfelt.region is
  'Lesbart regionnavn (f.eks. Vestfold). Region-utledning fra by skjer i core (§18.3).';

-- ============================================================
-- Del B — produsent.nedslagsfelt_id (FK, null tillatt)
-- ============================================================
alter table public.produsent
  add column if not exists nedslagsfelt_id uuid
    references public.nedslagsfelt(id) on delete set null;

comment on column public.produsent.nedslagsfelt_id is
  'FK til nedslagsfelt produsenten tilhører. Null = ikke plassert ennå (vises ikke i felt-avgrenset oppdagelse).';

create index if not exists idx_produsent_nedslagsfelt
  on public.produsent(nedslagsfelt_id);

-- ============================================================
-- Del C — RLS + grants
-- Referansedata for oppdagelse: alle kan lese (samme offentlig
-- katalog-mønster som 0006/0008). Ingen klient-skriv (kun service_role).
-- ============================================================
alter table public.nedslagsfelt enable row level security;

drop policy if exists nedslagsfelt_select_offentlig on public.nedslagsfelt;
create policy nedslagsfelt_select_offentlig on public.nedslagsfelt
  for select using (true);

-- Eksplisitte grants (robust mot auto_expose_new_tables-flippen, config.toml):
grant select on public.nedslagsfelt to anon, authenticated;
