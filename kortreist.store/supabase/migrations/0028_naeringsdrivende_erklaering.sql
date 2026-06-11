-- 0028_naeringsdrivende_erklaering.sql — WEB-T42 (juridisk funn #15, angrl. § 9 a)
--
-- Angrerettloven § 9 a første ledd bokstav b (LOV-2014-06-20-27, tilføyd ved
-- lov 16 juni 2023 nr. 38): tilbyderen av en nettbasert markedsplass skal før
-- avtaleinngåelse opplyse forbrukeren «om selgeren er næringsdrivende eller
-- ikke, på grunnlag av selgerens erklæring til tilbyderen av den nettbaserte
-- markedsplassen». Erklæringen er altså SELGERENS egne utsagn til Kortreist —
-- den må derfor logges som avgitt (med tidsstempel og hvilken tekstversjon
-- produsenten bekreftet), jf. vilkår §2 («Alle produsenter på Kortreist er
-- næringsdrivende. De bekrefter dette ved registrering») og bevisbyrden i § 7.
--
-- Del A — produsent.naeringsdrivende_erklaering (jsonb, 0018-mønsteret):
--   {"bekreftet": true, "tidsstempel": "<ISO 8601>", "tekstversjon": "<id>"}
--   * NULLABLE uten default: null = ingen erklæring avgitt (seed-produsenter
--     og mobil-onboardingen, som ennå ikke samler erklæringen — kanon §18:
--     to kanaler, samme base; web-flaten HÅNDHEVER obligatorisk-kravet i
--     opprett-ruten, basen knekker ikke mobil-insert).
--   * Skjemaet håndheves i core/web-flaten, ikke som DB-constraint (§18.4-G1).
--
-- Del B — produsent_katalog-viewet (0023) utvides med avledet boolean-flagg
--   `naeringsdrivende` som SISTE kolonne (create or replace view tillater kun
--   tilføyelse på slutten). Dataminimering (GDPR art. 5(1)(c)): anon-flaten
--   får KUN flagget — rå tidsstempel/tekstversjon forblir i basistabellen
--   (eier + admin + service_role). Flagget er true KUN når erklæringen
--   faktisk er avgitt med bekreftet=true — aldri gjettet (ærlig fallback:
--   null/mangler → false). jsonb-sammenligning (= 'true'::jsonb) i stedet for
--   ::boolean-cast så en historisk/feilformet verdi aldri velter SELECT.
--
-- Idempotent: add column if not exists + create or replace view. Krever
-- 0001–0027 appliert.

-- ============================================================
-- Del A — erklæringskolonnen
-- ============================================================
alter table public.produsent
  add column if not exists naeringsdrivende_erklaering jsonb;

comment on column public.produsent.naeringsdrivende_erklaering is
  'WEB-T42 (angrl. § 9 a (1) b): produsentens egenerklæring om at virksomheten opptrer som næringsdrivende, avgitt i onboarding. Form: {"bekreftet": true, "tidsstempel": "<ISO 8601>", "tekstversjon": "<id>"} — se NAERINGSDRIVENDE_ERKLAERING i packages/core/domene.ts for kanonisk tekst per versjon. null = ikke avgitt (seed/mobil — web-flaten håndhever obligatorisk-kravet). Skjema håndheves i core, ikke DB (§18.4-G1).';

-- ============================================================
-- Del B — produsent_katalog med naeringsdrivende-flagg
-- ============================================================
-- Identisk med 0023-definisjonen (kolonnerekkefølge/-navn må bevares ved
-- create or replace view) + NY siste kolonne `naeringsdrivende`.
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
  p.nedslagsfelt_id,
  -- WEB-T42: §9a(1)b-flagget — true KUN ved lagret erklæring med
  -- bekreftet=true. Rå tidsstempel/tekstversjon eksponeres IKKE her.
  coalesce(p.naeringsdrivende_erklaering -> 'bekreftet' = 'true'::jsonb, false)
    as naeringsdrivende
from public.produsent p
left join public.nedslagsfelt n on n.id = p.nedslagsfelt_id;

comment on view public.produsent_katalog is
  'WEB-T34: offentlig kataloglinje for produsent — KUN ikke-personlige felt (navn, sted, region, historie, foto, grovkornet geo ~1 km). Persondata (telefon/epost/matrikkel/kontaktperson/orgnr, eksakt geo) kun via basistabell: eier + admin + service_role. WEB-T42: + naeringsdrivende (boolean, angrl. § 9 a (1) b) avledet av naeringsdrivende_erklaering — flagget, aldri rå tidsstempel.';

-- Grants som i 0023 (create or replace bevarer dem; re-bekreftes idempotent).
revoke all on public.produsent_katalog from public;
revoke all on public.produsent_katalog from anon;
revoke all on public.produsent_katalog from authenticated;
grant select on public.produsent_katalog to anon, authenticated, service_role;
