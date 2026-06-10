-- 0023_rls_produsent_katalogview.sql — WEB-T34 (a): lukk produsent-persondata (juridisk funn #20)
--
-- Bakgrunn (DATAKART.md §1.2 + funn (g)): 0006 åpnet `produsent_select_offentlig_navn
-- ... using (true)` slik at HELE produsent-raden (telefon, epost, kontaktperson, orgnr,
-- matrikkel, lokasjon_geo) er lesbar for alle innloggede. For enkeltpersonforetak er
-- dette persondata (GDPR art. 5(1)(f), 25). Kanon §2/§18: RLS er primær autorisasjon;
-- ingen kanal tilfører tilgang.
--
-- Løsning:
--   1. Dropp den åpne SELECT-policyen på basistabellen.
--      Eier-policy `produsent_select_eier` (0002 l. 48–49) består uendret.
--   2. Ny hjelpefunksjon `er_admin()` + SELECT-policy for admin-rolle.
--      service_role bypasser RLS uansett (BYPASSRLS) og trenger ingen policy.
--   3. Katalog-view `produsent_katalog` med KUN ikke-personlige felt
--      (navn, sted, region, historie, foto, geo m.m. — per ordre WEB-T34) for
--      offentlig/innlogget lesing. Viewet er security definer (security_invoker=false,
--      eier = migrasjonsrollen/tabelleier) og bypasser dermed RLS på basistabellen,
--      men eksponerer aldri telefon/epost/matrikkel/kontaktperson/orgnr/bruker_id.
--
-- Idempotent: create or replace + drop policy if exists. Krever 0001–0019 appliert.

-- ============================================================
-- Del A — er_admin() (security definer, låst search_path)
-- ============================================================
create or replace function public.er_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select 'admin' = any(b.rolle)
       from public.bruker b
      where b.auth_user_id = auth.uid()),
    false
  );
$$;

comment on function public.er_admin is
  'WEB-T34: true hvis innlogget bruker har admin i bruker.rolle. SECURITY DEFINER (bypasser bruker-RLS i policy-evaluering), search_path låst til public.';

revoke all on function public.er_admin() from public;
grant execute on function public.er_admin() to authenticated, service_role;

-- ============================================================
-- Del B — lukk den åpne policyen; admin-policy inn
-- ============================================================
drop policy if exists produsent_select_offentlig_navn on public.produsent;

drop policy if exists produsent_select_admin on public.produsent;
create policy produsent_select_admin on public.produsent
  for select to authenticated
  using (public.er_admin());

-- Gjenstående SELECT-tilgang på public.produsent:
--   produsent_select_eier (0002): bruker_id = gjeldende_bruker_id()
--   produsent_select_admin (denne): er_admin()
--   service_role: BYPASSRLS

-- ============================================================
-- Del C — katalog-view (kun ikke-personlige felt)
-- ============================================================
-- security_invoker=false: viewet leser basistabellen som view-eier (tabelleier,
-- bypasser RLS) — det er hele poenget: avgrenset kolonnesett ut, alt annet lukket.
-- security_barrier=true: hindrer at lekke funksjoner i WHERE evalueres før
-- view-predikatet (defensivt, viewet har ikke radfilter i dag).
-- EKSKLUDERT (persondata, DATAKART.md §1.2): bruker_id, orgnr, kontaktperson,
-- telefon, epost, matrikkel, mattilsynet_registrert, reko_ring,
-- kvalitetsklasse_tillatelser, samt opprettet.
-- GEO-DATAMINIMERING (GDPR art. 5(1)(c)): ordren (WEB-T34) inkluderer «geo» i
-- katalog-settet, men DATAKART.md klassifiserer eksakt lokasjon_geo som persondata
-- (gårdsbruk: ofte = bostedsadresse). Viewet eksponerer derfor en GROVKORNET
-- posisjon: koordinater avrundet til 2 desimaler (~1,1 km N–S / ~0,6 km Ø–V på
-- 59°N) — nok til kart/regionvisning, ikke nok til å identifisere eiendommen.
-- Eksakt geo forblir kun i basistabellen (eier + admin + service_role).
create or replace view public.produsent_katalog
with (security_invoker = false, security_barrier = true)
as
select
  p.id,
  p.navn,
  p.sted,
  n.region,
  p.grunnlagt,
  p.historie,
  p.bilde_url,
  p.tags,
  case
    when p.lokasjon_geo is null then null
    else st_setsrid(
      st_makepoint(
        round(st_x(p.lokasjon_geo::geometry)::numeric, 2)::float8,
        round(st_y(p.lokasjon_geo::geometry)::numeric, 2)::float8
      ), 4326)::geography
  end as lokasjon_geo,
  p.status,
  p.medlem_siden,
  p.er_seed,
  p.nedslagsfelt_id
from public.produsent p
left join public.nedslagsfelt n on n.id = p.nedslagsfelt_id;

comment on view public.produsent_katalog is
  'WEB-T34: offentlig kataloglinje for produsent — KUN ikke-personlige felt (navn, sted, region, historie, foto, grovkornet geo ~1 km). Persondata (telefon/epost/matrikkel/kontaktperson/orgnr, eksakt geo) kun via basistabell: eier + admin + service_role.';

-- Lesing for alle (offentlig katalog — som parti/produkt-katalogmønsteret i 0006,
-- men nå med avgrenset kolonnesett). Ingen skriving via view.
revoke all on public.produsent_katalog from public;
revoke all on public.produsent_katalog from anon;
revoke all on public.produsent_katalog from authenticated;
grant select on public.produsent_katalog to anon, authenticated, service_role;
