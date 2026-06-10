-- 0024_rls_husholdning_ref.sql — WEB-T34 (b): lukk voucher/husholdning_ref (juridisk funn #20)
--
-- Bakgrunn (DATAKART.md §1.11 + funn (a)): `voucher.husholdning_ref` er referanse til
-- husholdning som mottar økonomisk støtte — opplysning om økonomisk/sosial situasjon
-- (GDPR art. 5(1)(f), 25). 0002 (l. 306) slo på RLS uten policies (implisitt deny for
-- anon/authenticated), men tabellen har fortsatt standard-grants og ingen eksplisitt
-- eier-/rollemodell. Kobling kurv.voucher_id (0001 l. 90, FK l. 263–264) +
-- ordre.voucher_rabatt gjør støttemottak utledbart av handelsdata.
--
-- Løsning: default deny gjøres eksplisitt og komplett:
--   - SELECT kun for eier (bruker hvis egen kurv refererer voucheren) + admin.
--   - INGEN insert/update/delete-policy (kun service_role — voucher utstedes av
--     stiftelse via backend, 🔵 Fase 2).
--   - anon: alle grants trukket (skal aldri nå voucher).
--   - authenticated: kun SELECT-grant igjen (RLS-gatet); skrive-grants trukket.
--
-- Idempotent: create or replace + drop policy if exists + revoke (idempotent).
-- Krever 0001–0023 appliert (er_admin fra 0023).

-- ============================================================
-- Del A — hjelpefunksjon: voucher-id-er knyttet til egne kurver
-- (security definer, 0005-mønsteret, låst search_path)
-- ============================================================
create or replace function public.mine_voucher_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct k.voucher_id
    from public.kurv k
   where k.forbruker_id = public.gjeldende_bruker_id()
     and k.voucher_id is not null;
$$;

comment on function public.mine_voucher_ids is
  'WEB-T34: voucher-id-er referert fra gjeldende brukers egne kurver. SECURITY DEFINER (bypasser kurv-RLS i policy-evaluering), search_path låst.';

revoke all on function public.mine_voucher_ids() from public;
grant execute on function public.mine_voucher_ids() to authenticated, service_role;

-- ============================================================
-- Del B — RLS-policies (kun SELECT; ingen skrivepolicies)
-- ============================================================
alter table public.voucher enable row level security;

drop policy if exists voucher_select_eier on public.voucher;
create policy voucher_select_eier on public.voucher
  for select to authenticated
  using (id in (select public.mine_voucher_ids()));

drop policy if exists voucher_select_admin on public.voucher;
create policy voucher_select_admin on public.voucher
  for select to authenticated
  using (public.er_admin());

-- INGEN insert/update/delete-policy: skriving kun via service_role (BYPASSRLS).

-- ============================================================
-- Del C — grants strammes (forsvar i dybden, uavhengig av RLS)
-- ============================================================
revoke all on table public.voucher from public;
revoke all on table public.voucher from anon;
revoke insert, update, delete, truncate, references, trigger
  on table public.voucher from authenticated;
grant select on table public.voucher to authenticated;

-- ============================================================
-- Del D — self-link-vern: klient kan IKKE koble egen kurv til
-- vilkårlig voucher_id (det ville gitt SELECT på husholdning_ref
-- via voucher_select_eier). Kolonne-granulære grants: authenticated
-- kan skrive alle kurv-kolonner UNNTATT voucher_id. Voucher-kobling
-- settes kun av service_role/backend (🔵 Fase 2-flyt).
-- Klientene skriver i dag kurv kun via SECURITY DEFINER-RPC-er
-- (legg_i_kurv/oppdater_kurv_mengde/fjern_fra_kurv/ordre_betalt_
-- hendelse_b — kjører som tabelleier og berøres ikke); ingen kode i
-- apps/ eller packages/ gjør direkte insert/update på kurv.
-- ============================================================
revoke insert, update on table public.kurv from authenticated;
grant insert (id, forbruker_id, linjer, leveringsvalg, hentepunkt, adresse, status, opprettet)
  on public.kurv to authenticated;
grant update (linjer, leveringsvalg, hentepunkt, adresse, status)
  on public.kurv to authenticated;

comment on column public.kurv.voucher_id is
  'WEB-T34: kobling kurv→voucher avslører støttemottak. Kolonnen kan kun skrives av service_role (kolonne-granulær grant — authenticated har ikke insert/update på voucher_id). RLS-eierpolicyene fra 0002 består.';

comment on table public.voucher is
  '🔵 Fase 2 — Voucher fra stiftelse. Blokkert av B1 (jurist). WEB-T34: husholdning_ref er opplysning om økonomisk/sosial situasjon — SELECT kun eier (via egen kurv) + admin; skriving kun service_role; anon har ingen tilgang.';
