-- 0001_kjerne.sql — Kortreist M0: kjerneskjema per spec §3
-- Idempotent der mulig. Norsk i kommentarer.

create extension if not exists "pgcrypto";
create extension if not exists "postgis";

-- ============================================================
-- Bruker (knyttet til auth.users)
-- ============================================================
create table if not exists public.bruker (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  rolle text[] not null default '{forbruker}',
  samtykker jsonb not null default '{}'::jsonb,
  opprettet timestamptz not null default now()
);
comment on table public.bruker is 'Brukerkonto knyttet til Supabase Auth. Roller: produsent|forbruker|sjafor|admin.';

-- ============================================================
-- Produsent (tenant — eierskap via bruker_id)
-- ============================================================
create table if not exists public.produsent (
  id uuid primary key default gen_random_uuid(),
  bruker_id uuid not null references public.bruker(id) on delete cascade,
  orgnr text,
  navn text not null,
  kontaktperson text,
  telefon text,
  epost text,
  lokasjon_geo geography(point, 4326),
  mattilsynet_registrert boolean not null default false,
  reko_ring text,
  kvalitetsklasse_tillatelser text[] not null default '{}',
  status text not null default 'aktiv' check (status in ('aktiv','dvale')),
  opprettet timestamptz not null default now()
);
comment on table public.produsent is 'Produsent = tenant (§14-R3). Bruker_id avgjør RLS-tilgang.';

-- ============================================================
-- Produkt
-- ============================================================
create table if not exists public.produkt (
  id uuid primary key default gen_random_uuid(),
  produsent_id uuid not null references public.produsent(id) on delete cascade,
  navn text not null,
  kategori text not null check (kategori in ('egg','honning','fisk','grønt','bær','meieri_foredlet','kjøtt')),
  enhet text not null check (enhet in ('kg','stk','l')),
  juridisk_status text,
  beskrivelse text,
  opphavshistorie text,
  bilde_url text,
  opprettet timestamptz not null default now()
);
comment on table public.produkt is 'Produkt eid av produsent. Kategorivalg styrer varematrise-håndhevelse (§5).';

-- ============================================================
-- Parti (kjerneentitet)
-- ============================================================
create table if not exists public.parti (
  id uuid primary key default gen_random_uuid(),
  produkt_id uuid not null references public.produkt(id) on delete restrict,
  kvalitetsklasse text not null check (kvalitetsklasse in ('1_kurant','2_ukurant')),
  mengde_tilgjengelig numeric(12,3) not null check (mengde_tilgjengelig >= 0),
  mengde_reservert numeric(12,3) not null default 0 check (mengde_reservert >= 0),
  selger_av_rekord text not null check (selger_av_rekord in ('produsent','kortreist')),
  hoste_pakkedato timestamptz,
  holdbarhet date,
  pris_grunnlag numeric(12,2),
  spread_grunnlag numeric(12,2),
  sporings_id text not null unique,
  haccp_data jsonb not null default '{}'::jsonb,
  lokasjon_geo geography(point, 4326),
  version integer not null default 0,
  status text not null default 'pakket' check (status in ('pakket','i_transport','levert','utsolgt','kassert')),
  opprettet timestamptz not null default now(),
  constraint parti_reservert_lte_tilgjengelig check (mengde_reservert <= mengde_tilgjengelig)
);
comment on table public.parti is 'Parti = kjerneentitet (§3). mengde_tilgjengelig−mengde_reservert = kjøpbar. selger_av_rekord styrer MVA/bilag (§7).';

-- ============================================================
-- Kurv
-- ============================================================
create table if not exists public.kurv (
  id uuid primary key default gen_random_uuid(),
  forbruker_id uuid not null references public.bruker(id) on delete cascade,
  linjer jsonb not null default '[]'::jsonb,
  leveringsvalg text not null default 'henting' check (leveringsvalg in ('henting','levering')),
  hentepunkt text,
  adresse text,
  voucher_id uuid,
  status text not null default 'åpen' check (status in ('åpen','bestilt')),
  opprettet timestamptz not null default now()
);
comment on table public.kurv is 'Forbrukers handlekurv. Mikset på tvers av produsenter (§6.3).';

-- ============================================================
-- Ordre
-- ============================================================
create table if not exists public.ordre (
  id uuid primary key default gen_random_uuid(),
  kurv_id uuid references public.kurv(id),
  b2b_avtale_id uuid,
  type text not null check (type in ('b2c','b2b')),
  belop_brutto numeric(12,2) not null default 0,
  leveringsgebyr numeric(12,2) not null default 0,
  voucher_rabatt numeric(12,2) not null default 0,
  avrunding_til_stiftelse numeric(12,2) not null default 0,
  status text not null default 'opprettet' check (status in ('opprettet','reservert','betalt','plukket','levert','bekreftet','kansellert','refundert')),
  rute_id uuid,
  opprettet timestamptz not null default now(),
  constraint ordre_kurv_eller_avtale check (kurv_id is not null or b2b_avtale_id is not null)
);
comment on table public.ordre is 'Ordre med tilstandsmaskin. Hver overgang logges (revisjonsspor).';

-- ============================================================
-- Ordrelinje (bærer selger_av_rekord)
-- ============================================================
create table if not exists public.ordrelinje (
  id uuid primary key default gen_random_uuid(),
  ordre_id uuid not null references public.ordre(id) on delete cascade,
  parti_id uuid references public.parti(id),
  produsent_id uuid references public.produsent(id),
  mengde numeric(12,3) not null check (mengde >= 0),
  enhetspris numeric(12,2) not null,
  linjetype text not null check (linjetype in ('vare','levering','provisjon')),
  selger_av_rekord text not null check (selger_av_rekord in ('produsent','kortreist')),
  mva_sats numeric(4,3) not null check (mva_sats in (0.150, 0.250)),
  take_rate_belop numeric(12,2),
  spread_belop numeric(12,2),
  refundert_mengde numeric(12,3) not null default 0,
  opprettet timestamptz not null default now()
);
comment on table public.ordrelinje is 'Ordrelinje bærer selger_av_rekord + mva_sats per linje (§14-R4). RLS: produsent ser kun egne linjer.';

-- ============================================================
-- Rute
-- ============================================================
create table if not exists public.rute (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('plukkerute','b2b_bulk')),
  klynge_geo geography(point, 4326),
  ukesvindu tstzrange,
  sjafor_id uuid references public.bruker(id),
  kjol_soner text[] not null default '{}',
  status text not null default 'planlagt',
  breakeven_referanse text,
  opprettet timestamptz not null default now()
);
comment on table public.rute is 'Rute. Bulk og B2C-miks deler ikke bil (§3).';

alter table public.ordre
  add constraint ordre_rute_fk foreign key (rute_id) references public.rute(id);

-- ============================================================
-- Levering
-- ============================================================
create table if not exists public.levering (
  id uuid primary key default gen_random_uuid(),
  ordre_id uuid not null references public.ordre(id) on delete cascade,
  rute_id uuid references public.rute(id),
  status text not null default 'planlagt' check (status in ('planlagt','i_bil','levert')),
  bekreftelse text check (bekreftelse in ('QR_skann','signatur')),
  tidspunkt timestamptz,
  offline_synk_flagg boolean not null default false,
  opprettet timestamptz not null default now()
);
comment on table public.levering is 'Leveringsinstans per ordre, kan synkroniseres offline (§8.4).';

-- ============================================================
-- Betaling
-- ============================================================
create table if not exists public.betaling (
  id uuid primary key default gen_random_uuid(),
  ordre_id uuid not null references public.ordre(id) on delete cascade,
  belop numeric(12,2) not null,
  take_rate numeric(12,2) not null default 0,
  spread numeric(12,2) not null default 0,
  leveringsgebyr numeric(12,2) not null default 0,
  avrunding_til_stiftelse numeric(12,2) not null default 0,
  metode text not null default 'vipps' check (metode in ('vipps')),
  status text not null default 'initiert' check (status in ('initiert','fullført','feilet','refundert')),
  opprettet timestamptz not null default now()
);
comment on table public.betaling is 'Betaling per ordre. Avrunding fanges i samme tx → stiftelse (§14-R6).';

-- ============================================================
-- Salgsbilag
-- ============================================================
create table if not exists public.salgsbilag (
  id uuid primary key default gen_random_uuid(),
  ordre_id uuid references public.ordre(id) on delete cascade,
  ordrelinje_id uuid references public.ordrelinje(id) on delete cascade,
  utsteder text not null check (utsteder in ('produsent','kortreist')),
  linjer jsonb not null default '[]'::jsonb,
  ehf_eksport jsonb,
  generert_tidspunkt timestamptz not null default now(),
  constraint salgsbilag_ordre_eller_linje check (ordre_id is not null or ordrelinje_id is not null)
);
comment on table public.salgsbilag is 'Salgsbilag (mal ved Hendelse A, endelig ved Hendelse B, §4). Utsteder følger selger_av_rekord.';

-- ============================================================
-- HACCP-logg
-- ============================================================
create table if not exists public.haccp (
  id uuid primary key default gen_random_uuid(),
  parti_id uuid references public.parti(id) on delete cascade,
  levering_id uuid references public.levering(id) on delete cascade,
  temp_sone text not null check (temp_sone in ('ambient','kjøl','frys')),
  tidsstempel timestamptz not null default now(),
  signatur text,
  constraint haccp_parti_eller_levering check (parti_id is not null or levering_id is not null)
);
comment on table public.haccp is 'HACCP-loggpost (kjøl-sone + signatur). Knyttet til parti eller levering.';

-- ============================================================
-- Sporingspost (append-only via RLS — ingen update/delete-policy)
-- ============================================================
create table if not exists public.sporingspost (
  id uuid primary key default gen_random_uuid(),
  parti_id uuid not null references public.parti(id) on delete restrict,
  sekvens bigint not null,
  hendelse text not null check (hendelse in ('pakket','i_bil','levert','mottatt')),
  aktor_id uuid references public.bruker(id),
  tid_enhet timestamptz,
  tid_server timestamptz not null default now(),
  sted geography(point, 4326),
  signatur text,
  prev_hash text,
  post_hash text,
  qr_ref text,
  constraint sporingspost_unik_sekvens unique (parti_id, sekvens)
);
comment on table public.sporingspost is 'Chain-of-custody, append-only via RLS (§14-R8). tid_server autoritativ (§14-R5).';

-- ============================================================
-- ESG-/proveny-dokument (🔵 Fase 2 — tom tabell forberedt)
-- ============================================================
create table if not exists public.esg_proveny_dok (
  id uuid primary key default gen_random_uuid(),
  b2b_ordre_id uuid references public.ordre(id),
  periode tstzrange,
  svinn_redusert numeric(12,3),
  opphavsdata jsonb not null default '{}'::jsonb,
  csrd_felter jsonb not null default '{}'::jsonb,
  generert timestamptz not null default now()
);
comment on table public.esg_proveny_dok is '🔵 Fase 2 — ESG-/proveny-dokument for B2B. Tabell opprettet, ingen MVP-logikk.';

-- ============================================================
-- Voucher (🔵 Fase 2 — tom tabell forberedt)
-- ============================================================
create table if not exists public.voucher (
  id uuid primary key default gen_random_uuid(),
  stiftelse_id uuid,
  husholdning_ref text,
  verdi numeric(12,2) not null default 0,
  binding text,
  status text not null default 'utstedt' check (status in ('utstedt','innløst','utløpt')),
  opprettet timestamptz not null default now()
);
comment on table public.voucher is '🔵 Fase 2 — Voucher fra stiftelse. Blokkert av B1 (jurist).';

alter table public.kurv
  add constraint kurv_voucher_fk foreign key (voucher_id) references public.voucher(id);

-- ============================================================
-- Indekser for hyppige spørringer
-- ============================================================
create index if not exists idx_produsent_bruker on public.produsent(bruker_id);
create index if not exists idx_produkt_produsent on public.produkt(produsent_id);
create index if not exists idx_parti_produkt on public.parti(produkt_id);
create index if not exists idx_parti_sporings_id on public.parti(sporings_id);
create index if not exists idx_ordrelinje_ordre on public.ordrelinje(ordre_id);
create index if not exists idx_ordrelinje_produsent on public.ordrelinje(produsent_id);
create index if not exists idx_sporingspost_parti on public.sporingspost(parti_id, sekvens);
