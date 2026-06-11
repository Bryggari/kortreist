-- 0026_nyhetsbrev.sql — WEB-T23 (byggespec W5-T23, kanon §18.3; GDPR §8.2)
-- Nyhetsbrev-påmelding med samtykkelogg og dobbel-opt-in-datamodell.
--   * Samtykke logges med tidsstempel OG ordrett samtykketekst (GDPR art. 7
--     dokumentasjonsplikt) — aldri forhåndskrysset boks (art. 4 nr. 11 /
--     Planet49 C-673/17: aktiv handling kreves).
--   * Dobbel opt-in: status venter_bekreftelse → bekreftet via
--     bekreftelsestoken. Selve utsendingen av bekreftelses-e-post er utenfor
--     scope (WEB-T23 scope-lås) — datamodellen støtter den.
--   * Avmelding dokumenteres (avmeldt_tidspunkt) — personvernerklæringen §5
--     lover at avmeldingen selv dokumenteres.
--   * RLS: INGEN policyer og INGEN grants på tabellen for anon/authenticated.
--     All skriving går via SECURITY DEFINER-RPC (0005/0013-mønster) som
--     returnerer void: bekreftelsestoken lekker aldri ut, og eksisterende
--     e-post kan ikke enumereres (bekreftet rad = stille no-op).
-- Idempotent. Krever 0001..0025 appliert.

-- ============================================================
-- Del A — tabell
-- ============================================================
create table if not exists public.nyhetsbrev_pamelding (
  id uuid primary key default gen_random_uuid(),
  epost text not null,
  status text not null default 'venter_bekreftelse'
    check (status in ('venter_bekreftelse', 'bekreftet', 'avmeldt')),
  samtykke_tidspunkt timestamptz not null default now(),
  samtykke_tekst text not null,
  bekreftelsestoken uuid not null default gen_random_uuid(),
  bekreftet_tidspunkt timestamptz,
  avmeldt_tidspunkt timestamptz,
  opprettet timestamptz not null default now(),
  constraint nyhetsbrev_epost_format
    check (epost ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint nyhetsbrev_epost_lengde check (char_length(epost) <= 254),
  constraint nyhetsbrev_epost_lower check (epost = lower(epost)),
  constraint nyhetsbrev_samtykke_tekst_pakrevd
    check (char_length(btrim(samtykke_tekst)) > 0)
);

create unique index if not exists idx_nyhetsbrev_epost_unik
  on public.nyhetsbrev_pamelding (epost);

comment on table public.nyhetsbrev_pamelding is
  'WEB-T23: nyhetsbrev-påmelding med GDPR-samtykkelogg (tidsstempel + ordrett samtykketekst) og dobbel-opt-in-datamodell (venter_bekreftelse → bekreftet via bekreftelsestoken). Ingen RLS-policy/grants — all skriving via SECURITY DEFINER-RPC nyhetsbrev_meld_pa.';
comment on column public.nyhetsbrev_pamelding.samtykke_tekst is
  'Ordrett samtykketekst brukeren krysset av for (GDPR art. 7 nr. 1 — dokumentasjon av samtykke). Settes av API-ruten fra samme konstant som rendres i skjemaet.';
comment on column public.nyhetsbrev_pamelding.bekreftelsestoken is
  'Token for dobbel-opt-in-bekreftelse (lenke i bekreftelses-e-post). Utsending er utenfor WEB-T23-scope; tokenet eksponeres ALDRI via API (RPC returnerer void).';

-- ============================================================
-- Del B — RLS: lukket tabell
-- ============================================================
alter table public.nyhetsbrev_pamelding enable row level security;

-- INGEN policyer (0014-mønster: fravær av policy = ingen tilgang) og INGEN
-- grants til anon/authenticated. Lesing/kampanjer er service_role-anliggende
-- (utenfor scope). Defensivt: fjern ev. auto-grants fra config-flipp.
revoke all on table public.nyhetsbrev_pamelding from anon, authenticated;

-- ============================================================
-- Del C — påmeldings-RPC (eneste skrivevei for web/app)
-- ============================================================
create or replace function public.nyhetsbrev_meld_pa(
  p_epost text,
  p_samtykke_tekst text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_epost text := lower(btrim(p_epost));
begin
  -- Server-side validering (forsvar i dybden — API-ruten zod-validerer også).
  if v_epost is null
     or char_length(v_epost) > 254
     or v_epost !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'nyhetsbrev: ugyldig e-postadresse'
      using errcode = '22023'; -- invalid_parameter_value
  end if;
  if p_samtykke_tekst is null or char_length(btrim(p_samtykke_tekst)) = 0 then
    raise exception 'nyhetsbrev: samtykketekst mangler'
      using errcode = '22023';
  end if;

  insert into public.nyhetsbrev_pamelding (epost, samtykke_tekst)
  values (v_epost, p_samtykke_tekst)
  on conflict (epost) do update set
    -- Re-påmelding etter avmelding / ny innsending før bekreftelse:
    -- nytt samtykke logges, ny token, tilbake til venter_bekreftelse.
    status             = 'venter_bekreftelse',
    samtykke_tidspunkt = now(),
    samtykke_tekst     = excluded.samtykke_tekst,
    bekreftelsestoken  = gen_random_uuid(),
    bekreftet_tidspunkt = null,
    avmeldt_tidspunkt   = null
  where public.nyhetsbrev_pamelding.status <> 'bekreftet';
  -- Allerede bekreftet: stille no-op — svaret røper ikke at adressen finnes.
end;
$$;

comment on function public.nyhetsbrev_meld_pa(text, text) is
  'WEB-T23: eneste skrivevei for nyhetsbrev-påmelding. Logger samtykke (tidsstempel + ordrett tekst), setter status venter_bekreftelse med ny bekreftelsestoken. Returns void: ingen token-lekkasje, ingen e-post-enumerering (bekreftet rad = no-op).';

revoke all on function public.nyhetsbrev_meld_pa(text, text) from public;
grant execute on function public.nyhetsbrev_meld_pa(text, text)
  to anon, authenticated;
