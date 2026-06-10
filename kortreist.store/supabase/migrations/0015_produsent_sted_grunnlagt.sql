-- 0015_produsent_sted_grunnlagt.sql — WEB-T31 (kanon §18.3, produsent-rader)
-- DB-hjem for lesbart stedsnavn og etableringsdato (fakta, lav kost).
-- Avledede felt (lat/lon fra lokasjon_geo, slug, kort_historie) ligger i
-- @kortreist/core (§18.4-G1) — IKKE her.
-- Idempotent. Krever 0001..0014 appliert.

alter table public.produsent
  add column if not exists sted text,
  add column if not exists grunnlagt date;

comment on column public.produsent.sted is
  'Lesbart stedsnavn (f.eks. "Tjøllingvollen, Larvik"). Forretnings-/agent-lesbar verdi (§18.3); lat/lon avledes i core fra lokasjon_geo.';
comment on column public.produsent.grunnlagt is
  'Dato gården/virksomheten ble grunnlagt. Null tillatt (ukjent).';
