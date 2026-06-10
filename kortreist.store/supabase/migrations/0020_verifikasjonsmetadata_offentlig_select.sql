-- 0020_verifikasjonsmetadata_offentlig_select.sql — WEB-T06 (kanon §17/§3)
-- Verifikasjonsmetadata gjøres lesbar for offentlig katalog (anon), samme
-- mønster som produkt/produsent/parti i 0006 (policy uten `to`-klausul).
--
-- KANONFORANKRING:
--   * §17: «Katalog + sporingsside er fritt curl-/LLM-lesbar (oppdagelse)»
--     og «verifiserbar attributtgraf er rangeringsdrivstoffet» — SSR-siden
--     (M7) leses med anon-nøkkel; uten anon-SELECT kan Product/Offer JSON-LD
--     ikke bære {ordning, ekstern_id, verifisert_dato} fra tabellen (0014).
--   * §3 Verifikasjonsmetadata: mønsteret {ordning, ekstern_id,
--     verifisert_dato} per påstand finnes nettopp for at eksterne agenter
--     «kan slå opp, ikke bare tro» — dataen er offentlig-by-design.
--
-- FELTBEGRENSNING (hvorfor SELECT for alle er trygt):
--   Tabellen (0014) inneholder KUN sertifiseringspåstander knyttet til
--   produsent/produkt: eier_type, eier_id, ordning (debio|nyt_norge|
--   beskyttet_betegnelse|ksl|annet), ekstern_id (register-ID hos ordningen),
--   verifisert_dato, kilde_url, status (verifisert|selvdeklarert|utlopt),
--   opprettet. Ingen persondata, ingen hemmeligheter, ingen pris-/
--   forretningsdata. Eier-radene (produsent/produkt) er allerede offentlig
--   lesbare (0006). INSERT/UPDATE-policyene fra 0014 (kun eier) og fraværet
--   av DELETE-policy står UENDRET — kun lesing utvides.
--
-- Idempotent (drop/create). Krever 0001..0019 appliert.

drop policy if exists verifikasjonsmetadata_select_offentlig
  on public.verifikasjonsmetadata;
create policy verifikasjonsmetadata_select_offentlig
  on public.verifikasjonsmetadata
  for select
  using (true);

-- Eksplisitt grant (samme belte-og-bukse som 0016/0019 — Supabase-default
-- privileges dekker normalt anon, men vi er eksplisitte for nye roller).
grant select on public.verifikasjonsmetadata to anon, authenticated;

comment on policy verifikasjonsmetadata_select_offentlig
  on public.verifikasjonsmetadata is
  'Offentlig katalog-mønster (0006): sertifiseringspåstander er agent-lesbar attributtgraf (§17) — curl-/LLM-lesbar uten innlogging. Skriving er fortsatt kun-eier (0014).';
