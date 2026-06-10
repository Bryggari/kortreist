-- 0017_parti_hentested_proveny_ordinaer.sql — WEB-T31 (kanon §18.3, parti-rader)
-- DB-hjem for:
--   * hentested (lesbart navn; hentested_lat/lon avledes i core fra lokasjon_geo)
--   * proveny_andel (andel 0–1 av varepris som går til bonden —
--     anti-disintermediering §1/§19: MÅ ligge strukturert for agent-flate,
--     kan ikke være ren presentasjon)
--   * ordinaer_pris (rabatt-referanse, eks. mva; rabattProsent utledes i core)
-- Idempotent. Krever 0001..0016 appliert.

-- ============================================================
-- Del A — nye kolonner (proveny_andel legges nullable først,
-- slik at backfillen under kan beregne fra spread/pris-grunnlag
-- i stedet for at en kolonne-default overstyrer eksisterende rader)
-- ============================================================
alter table public.parti
  add column if not exists hentested text,
  add column if not exists proveny_andel numeric,
  add column if not exists ordinaer_pris numeric;

-- ============================================================
-- Del B — backfill av proveny_andel fra eksisterende prisgrunnlag
-- (feltet skal aldri være tomt):
--   * selger_av_rekord='produsent' (agentmodell): bonden mottar varepris
--     minus take rate (10 %, jf. 0007 p_provisjonsats default 0.10) → 0.90
--   * selger_av_rekord='kortreist' (prinsipal): bonden mottok
--     pris_grunnlag − spread_grunnlag → (pris − spread) / pris
--   * manglende/ugyldig prisgrunnlag → 0.90 (samme som kolonne-default)
-- ============================================================
update public.parti
set proveny_andel = case
  when selger_av_rekord = 'produsent' then 0.90
  when pris_grunnlag is not null and pris_grunnlag > 0 then
    least(1, greatest(0,
      round((pris_grunnlag - coalesce(spread_grunnlag, 0)) / pris_grunnlag, 4)
    ))
  else 0.90
end
where proveny_andel is null;

alter table public.parti alter column proveny_andel set default 0.90;
alter table public.parti alter column proveny_andel set not null;

alter table public.parti drop constraint if exists parti_proveny_andel_intervall;
alter table public.parti add constraint parti_proveny_andel_intervall
  check (proveny_andel >= 0 and proveny_andel <= 1);

comment on column public.parti.hentested is
  'Lesbart hentestedsnavn (f.eks. "Gårdsbutikken, Huseby gård"). Lat/lon avledes i core fra lokasjon_geo (§18.3).';
comment on column public.parti.proveny_andel is
  'Andel (0–1) av varepris som går til bonden. Anti-disintermediering (§1/§19): følger med i all strukturert data/agent-flate. Backfill: produsent-selger → 0.90 (take rate 10 %); kortreist-selger → (pris−spread)/pris.';
comment on column public.parti.ordinaer_pris is
  'Ordinær pris (eks. mva) som rabatt-referanse for ukurant vare. Null = ingen rabattvisning. rabattProsent utledes i core (§18.4-G1).';
