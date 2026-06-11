-- 0029_epost_utboks.sql — WEB-T43 (juridisk funn #11): e-postutboks for
-- ordrebekreftelse på VARIG MEDIUM (angrerettloven § 18, jf. § 5 bokstav f).
--
-- KILDEANKER (lovtekst LEST 2026-06-11, mnemnon-speil av lovdata.no/pro,
-- canonical hash sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245):
--   § 18 første ledd: «Den næringsdrivende skal innen rimelig tid etter
--   avtaleinngåelsen, og senest på leveringstidspunktet for varene …, gi
--   forbrukeren skriftlig bekreftelse på den inngåtte avtalen på et varig
--   medium.»  § 5 f: varig medium = innretning som lar forbrukeren «lagre
--   opplysninger på en slik måte at opplysningene i fremtiden er
--   tilgjengelige i uendret form».  § 7: den næringsdrivende har
--   BEVISBYRDEN for at § 18 er oppfylt — derfor persisteres hele den
--   utgående meldingen (emne + fulltekst + HTML) som systemets eget bevis.
--
-- DESIGN:
--   * epost_utboks er BÅDE idempotens-vakt og «fanget utgående melding»:
--     unik (ordre_id, type) garanterer nøyaktig ÉN bekreftelse per ordre
--     PÅ TVERS AV PROSESSER (DB-constraint, ikke prosessminne).
--   * Eier-RLS-formen er valgt (SUPABASE_SERVICE_ROLE finnes ikke i
--     .env.local, og service-nøkkel skal ikke inn i web-koden, jf. R-W1):
--     raden knyttes til kjøpers bruker_id og skrives under kjøpers sesjon i
--     retur-flyten. Ingen anon-tilgang. Kjøper kan lese egne bekreftelser
--     (select) men ALDRI endre/slette dem (ingen update/delete-policy —
--     0001-sporingspost-mønsteret: fravær av policy = ingen tilgang), slik
--     at utboksen beholder bevisverdi (§ 7).
--   * Innholdet (innhold_tekst/innhold_html) er KOMPLETT og selvstendig —
--     varig medium-kravet er ikke oppfylt av en lenke til nettsiden.
-- Idempotent. Krever 0001..0028 appliert.

-- ============================================================
-- Del A — tabell
-- ============================================================
create table if not exists public.epost_utboks (
  id uuid primary key default gen_random_uuid(),
  ordre_id uuid not null references public.ordre(id) on delete cascade,
  type text not null default 'ordrebekreftelse'
    check (type in ('ordrebekreftelse')),
  bruker_id uuid not null references public.bruker(id) on delete cascade,
  mottaker text not null,
  emne text not null,
  innhold_tekst text not null,
  innhold_html text not null,
  adapter_status text not null default 'simulert_lagret'
    check (adapter_status in ('simulert_lagret', 'sendt', 'feilet')),
  adapter_melding_id text,
  opprettet timestamptz not null default now(),
  -- Idempotens-vakten (§ 18: én bekreftelse per ordre) — håndhevet av
  -- Postgres uansett antall prosesser/replays.
  constraint epost_utboks_en_per_ordre_og_type unique (ordre_id, type),
  constraint epost_utboks_mottaker_format
    check (mottaker ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint epost_utboks_mottaker_lengde check (char_length(mottaker) <= 254),
  constraint epost_utboks_emne_pakrevd
    check (char_length(btrim(emne)) > 0 and char_length(emne) <= 200),
  constraint epost_utboks_tekst_pakrevd
    check (char_length(btrim(innhold_tekst)) > 0),
  constraint epost_utboks_html_pakrevd
    check (char_length(btrim(innhold_html)) > 0)
);

create index if not exists idx_epost_utboks_bruker
  on public.epost_utboks (bruker_id);

comment on table public.epost_utboks is
  'WEB-T43: utgående e-post på varig medium (angrl. § 18, § 5 f). Unik (ordre_id, type) = idempotens-vakt på tvers av prosesser; innholdet persisteres komplett som bevis (§ 7 bevisbyrde). Eier-RLS: kjøper skriver/leser egne rader, ingen endring/sletting, ingen anon-tilgang. Transporten er simulert til ekte EU/EØS-leverandør er valgt (adapter_status=simulert_lagret).';
comment on column public.epost_utboks.adapter_status is
  'simulert_lagret = meldingen er fanget i utboksen av den simulerte adapteren (ingen ekstern utsending — ærlig merket). sendt/feilet reserveres for ekte leverandøradapter (EU/EØS-databehandler, kanon §8.2).';
comment on column public.epost_utboks.innhold_tekst is
  'Ren tekst-versjonen av bekreftelsen — KOMPLETT og selvstendig (varig medium, § 5 f: tilgjengelig i uendret form uten å besøke nettsiden).';

-- ============================================================
-- Del B — RLS: eier-form (kjøper), ingen anon, uforanderlig
-- ============================================================
alter table public.epost_utboks enable row level security;

-- Defensivt (0026-mønsteret): fjern ev. auto-grants før målrettede grants.
revoke all on table public.epost_utboks from anon, authenticated;
grant select, insert on table public.epost_utboks to authenticated;

drop policy if exists epost_utboks_select_eier on public.epost_utboks;
create policy epost_utboks_select_eier on public.epost_utboks
  for select using (bruker_id = public.gjeldende_bruker_id());

-- Insert kun for egen bruker OG egen ordre (mine_ordre_ids_som_forbruker,
-- 0005) — en kjøper kan aldri registrere bekreftelse for andres ordre.
drop policy if exists epost_utboks_insert_eier on public.epost_utboks;
create policy epost_utboks_insert_eier on public.epost_utboks
  for insert with check (
    bruker_id = public.gjeldende_bruker_id()
    and ordre_id in (select public.mine_ordre_ids_som_forbruker())
  );

-- INGEN update/delete-policy: utboksen er append-only (bevisverdi, § 7).

-- ============================================================
-- Del C — definer-RPC: produktnavn for EGNE ordrelinjer
-- ============================================================
-- Bekreftelsen SKAL beskrive varene (§ 8 første ledd bokstav a: «varenes
-- … viktigste egenskaper», via § 18 annet ledd). Katalog-RLS på parti
-- (0006: status='pakket' og ledig > 0) skjuler partiet når siste enhet er
-- solgt — da mister kjøperen parti→produkt-koblingen for sin EGEN kjøpte
-- vare. Denne lese-RPC-en gir kjøperen produktnavn/enhet for ordrelinjene
-- i EGNE ordrer (eierskap håndhevet med samme vakt som RLS-policyene) —
-- ingen ny tilgang for anon, ingen skrivevei.
create or replace function public.mine_ordrelinje_produkter(p_ordre_id uuid)
returns table (ordrelinje_id uuid, produkt_navn text, enhet text)
language sql
stable
security definer
set search_path = public
as $$
  select ol.id, pr.navn, pr.enhet
    from public.ordrelinje ol
    join public.parti pa on pa.id = ol.parti_id
    join public.produkt pr on pr.id = pa.produkt_id
   where ol.ordre_id = p_ordre_id
     and ol.linjetype = 'vare'
     and p_ordre_id in (select public.mine_ordre_ids_som_forbruker());
$$;

comment on function public.mine_ordrelinje_produkter(uuid) is
  'WEB-T43: produktnavn/enhet for varelinjene i kjøperens EGEN ordre (eierskap via mine_ordre_ids_som_forbruker). Trengs fordi katalog-RLS (0006) skjuler utsolgte partier — bekreftelsen på varig medium skal likevel navngi varene (angrl. § 8 a jf. § 18).';

revoke all on function public.mine_ordrelinje_produkter(uuid) from public;
grant execute on function public.mine_ordrelinje_produkter(uuid) to authenticated;
