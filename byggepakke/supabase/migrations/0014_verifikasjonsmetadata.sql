-- 0014_verifikasjonsmetadata.sql — V3-T01
-- Verifikasjonsmetadata for sertifiseringer/ordninger (Debio, Nyt Norge,
-- Beskyttet betegnelse, KSL, annet) på produsent eller produkt.
-- Pluss agent-lesbarhet-felt: produsent.matrikkel og produkt.produksjonsmetode.
-- Additiv og idempotent. Krever 0001..0013 appliert.
--
-- RLS-mønster speiler 0002_rls.sql + 0005_fix_rls_rekursjon.sql:
--   * SELECT: offentlig katalog-mønster (alle authenticated kan lese).
--   * INSERT/UPDATE: eier av produsent eller produkt (via gjeldende_bruker_id).
--   * Ingen DELETE-policy (append/oppdater-only via RLS).
-- Bruker eksisterende public.gjeldende_bruker_id() for å unngå RLS-rekursjon.

-- ============================================================
-- Del A — agent-lesbarhet-felt
-- ============================================================
alter table public.produsent
  add column if not exists matrikkel text;
comment on column public.produsent.matrikkel is
  'Norsk matrikkel-referanse (gnr/bnr eller fullformat) for agent-lesbar lokasjon.';

alter table public.produkt
  add column if not exists produksjonsmetode text;
comment on column public.produkt.produksjonsmetode is
  'Fritekst om produksjonsmetode (f.eks. "økologisk", "frilandsgris", "linefisket").';

-- ============================================================
-- Del B — verifikasjonsmetadata-tabell
-- ============================================================
create table if not exists public.verifikasjonsmetadata (
  id uuid primary key default gen_random_uuid(),
  eier_type text not null check (eier_type in ('produsent','produkt')),
  eier_id uuid not null,
  ordning text not null check (ordning in (
    'debio','nyt_norge','beskyttet_betegnelse','ksl','annet'
  )),
  ekstern_id text,
  verifisert_dato date,
  kilde_url text,
  status text not null default 'selvdeklarert' check (status in (
    'verifisert','selvdeklarert','utlopt'
  )),
  opprettet timestamptz not null default now()
);
comment on table public.verifikasjonsmetadata is
  'V3-T01: verifikasjonsmetadata for sertifiseringer/ordninger på produsent eller produkt. eier_type+eier_id er polymorf referanse (ingen FK fordi to mulige tabeller).';

-- ============================================================
-- Del C — indeks
-- ============================================================
create index if not exists idx_verifikasjonsmetadata_eier
  on public.verifikasjonsmetadata (eier_type, eier_id);

-- ============================================================
-- Del D — RLS
-- ============================================================
alter table public.verifikasjonsmetadata enable row level security;

-- SELECT: offentlig katalog-mønster, alle authenticated kan lese.
drop policy if exists verifikasjonsmetadata_select_offentlig
  on public.verifikasjonsmetadata;
create policy verifikasjonsmetadata_select_offentlig
  on public.verifikasjonsmetadata
  for select
  to authenticated
  using (true);

-- INSERT: eier av produsent eller produkt.
-- Bruker gjeldende_bruker_id() (SECURITY DEFINER) for å bypasse rekursjon.
drop policy if exists verifikasjonsmetadata_insert_eier
  on public.verifikasjonsmetadata;
create policy verifikasjonsmetadata_insert_eier
  on public.verifikasjonsmetadata
  for insert
  to authenticated
  with check (
    (eier_type = 'produsent'
      and eier_id in (
        select id from public.produsent
        where bruker_id = public.gjeldende_bruker_id()
      ))
    or
    (eier_type = 'produkt'
      and eier_id in (
        select id from public.produkt
        where produsent_id in (
          select id from public.produsent
          where bruker_id = public.gjeldende_bruker_id()
        )
      ))
  );

-- UPDATE: samme eier-krav both for using og with check.
drop policy if exists verifikasjonsmetadata_update_eier
  on public.verifikasjonsmetadata;
create policy verifikasjonsmetadata_update_eier
  on public.verifikasjonsmetadata
  for update
  to authenticated
  using (
    (eier_type = 'produsent'
      and eier_id in (
        select id from public.produsent
        where bruker_id = public.gjeldende_bruker_id()
      ))
    or
    (eier_type = 'produkt'
      and eier_id in (
        select id from public.produkt
        where produsent_id in (
          select id from public.produsent
          where bruker_id = public.gjeldende_bruker_id()
        )
      ))
  )
  with check (
    (eier_type = 'produsent'
      and eier_id in (
        select id from public.produsent
        where bruker_id = public.gjeldende_bruker_id()
      ))
    or
    (eier_type = 'produkt'
      and eier_id in (
        select id from public.produkt
        where produsent_id in (
          select id from public.produsent
          where bruker_id = public.gjeldende_bruker_id()
        )
      ))
  );

-- INGEN DELETE-policy. Sletting kun via service_role.
