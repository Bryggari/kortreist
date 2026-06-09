-- purge-m2plus.sql — Renslig opprydning før curated Huseby-seed.
--
-- Hvorfor er dette langt? Databasen har en del FK uten ON DELETE CASCADE:
--   sporingspost.aktor_id → bruker
--   sporingspost.parti_id → parti  (RESTRICT)
--   haccp.parti_id        → parti  (RESTRICT)
--   unntakskø.{ordre,parti,aktor,avstemt_av} → ordre/parti/bruker
--   ordrelinje.{parti_id, produsent_id} → parti, produsent
--   esg_proveny_dok.b2b_ordre_id → ordre
--   rute.sjafor_id        → bruker
-- Vi må derfor rydde barn før foreldre i én pass — ikke én batch
-- av gangen som avdekker neste lås.
--
-- Behold:
--   * auth.users for ole@bonde.no og kari@kunde.no
--   * public.bruker for samme (trigger trg_handle_new_auth_user re-oppretter ikke ved DELETE)
--   * Ole-bondens produsent-rad (omdøpes til «Huseby Gård» i neste steg)
--
-- Kjøres i Supabase Studio SQL Editor som postgres/service_role.

begin;

-- ============================================================
-- LAG 1: appendice-tabeller (peker oppover, ingen barn)
-- ============================================================
truncate table public.sporingspost cascade;
truncate table public.haccp cascade;
truncate table public.unntakskø cascade;
truncate table public.esg_proveny_dok cascade;
truncate table public.voucher cascade;
truncate table public.reservasjon cascade;

-- ============================================================
-- LAG 2: bilag/betaling/ordrelinje — cascade fra ordre
-- ============================================================
truncate table public.salgsbilag cascade;
truncate table public.betaling cascade;
truncate table public.ordrelinje cascade;

-- ============================================================
-- LAG 3: ordre/kurv/levering/rute (alle med FK til bruker eller parti)
-- ============================================================
truncate table public.ordre cascade;
truncate table public.kurv cascade;
truncate table public.levering cascade;
truncate table public.rute cascade;

-- ============================================================
-- LAG 4: parti (RESTRICT fra produkt; men nå tom etter cascade ovenfor)
-- og produkt (cascade fra produsent som beholdes)
-- ============================================================
truncate table public.parti cascade;
truncate table public.produkt cascade;

-- ============================================================
-- LAG 5: rydd auth.users og produsenter selektivt.
-- auth.users-cascade tar public.bruker, som igjen tar public.produsent,
-- som ikke har rader igjen siden de var koblet til Ole eller slettes.
-- ============================================================
delete from auth.users
  where email is not null
    and email not in ('ole@bonde.no', 'kari@kunde.no');

-- Best-effort: fjern produsenter som ikke lenger har levende bruker_id
-- (skal være tom etter cascade, men sikkerhetsbelte).
delete from public.produsent
  where bruker_id is null
     or bruker_id not in (select id from public.bruker);

commit;

-- Sanity-tabell etter purge.
select 'auth.users' as tabell, count(*)::text as antall from auth.users
union all select 'bruker',       count(*)::text from public.bruker
union all select 'produsent',    count(*)::text from public.produsent
union all select 'produkt',      count(*)::text from public.produkt
union all select 'parti',        count(*)::text from public.parti
union all select 'ordre',        count(*)::text from public.ordre
union all select 'kurv',         count(*)::text from public.kurv
union all select 'sporingspost', count(*)::text from public.sporingspost;
