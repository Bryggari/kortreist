-- 0019_anmeldelse.sql — WEB-T31 (kanon §18.3 + §18.4-G3)
-- Anmeldelser i DB nå: ≥5 anmeldelser/vare + verifisert-kjøper-merke er låst
-- konkurransefortrinn (§8.1) — kjøps-øyeblikkets tillit, ikke pynt.
--   * verifisert_kjoper UTLEDES DB-side av matchende betalt ordrelinje
--     (BEFORE-trigger overskriver alltid klient-input — aldri fritt klient-flagg).
--   * RLS: alle kan lese; kun bruker med egen, betalt ordrelinje på varen
--     kan skrive; egen rad redigerbar.
-- Idempotent. Krever 0001..0018 appliert.

-- ============================================================
-- Del A — tabell
-- ============================================================
create table if not exists public.anmeldelse (
  id uuid primary key default gen_random_uuid(),
  parti_id uuid references public.parti(id) on delete cascade,
  produkt_id uuid references public.produkt(id) on delete cascade,
  bruker_id uuid not null references public.bruker(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  tekst text,
  verifisert_kjoper boolean not null default false,
  opprettet timestamptz not null default now(),
  constraint anmeldelse_parti_eller_produkt
    check (parti_id is not null or produkt_id is not null)
);

comment on table public.anmeldelse is
  'WEB-T31/G3: anmeldelse av vare (parti og/eller produkt). verifisert_kjoper utledes av betalt ordrelinje via trigger — aldri klient-flagg. RLS: alle leser; kun verifisert kjøper skriver; egen rad redigerbar.';
comment on column public.anmeldelse.verifisert_kjoper is
  'UTLEDET DB-side (trigger trg_anmeldelse_verifisert_kjoper): true hvis bruker har betalt ordrelinje (status betalt/plukket/levert/bekreftet) på varen. Klient-input ignoreres.';

create index if not exists idx_anmeldelse_parti on public.anmeldelse(parti_id);
create index if not exists idx_anmeldelse_produkt on public.anmeldelse(produkt_id);
create index if not exists idx_anmeldelse_bruker on public.anmeldelse(bruker_id);

-- ============================================================
-- Del B — utledning: har bruker betalt ordrelinje på varen?
-- SECURITY DEFINER (0005-mønster) så policy/trigger kan slå opp i
-- ordrelinje/ordre/kurv uten RLS-rekursjon. "Betalt" = ordre-status
-- på/etter betalt (betalt|plukket|levert|bekreftet) — kansellert/refundert
-- og uferdige ordrer teller IKKE.
-- ============================================================
create or replace function public.er_verifisert_kjoper(
  p_bruker_id uuid,
  p_parti_id uuid,
  p_produkt_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.ordrelinje ol
    join public.ordre o on o.id = ol.ordre_id
    join public.kurv k on k.id = o.kurv_id
    join public.parti pa on pa.id = ol.parti_id
    where k.forbruker_id = p_bruker_id
      and ol.linjetype = 'vare'
      and o.status in ('betalt', 'plukket', 'levert', 'bekreftet')
      and (
        (p_parti_id is not null and ol.parti_id = p_parti_id)
        or
        (p_produkt_id is not null and pa.produkt_id = p_produkt_id)
      )
  );
$$;

comment on function public.er_verifisert_kjoper(uuid, uuid, uuid) is
  'WEB-T31/G3: true hvis bruker har betalt ordrelinje (vare-linje, ordre-status >= betalt) på partiet eller produktet. Brukes av anmeldelse-RLS og verifisert_kjoper-trigger.';

grant execute on function public.er_verifisert_kjoper(uuid, uuid, uuid) to authenticated;

-- ============================================================
-- Del C — trigger: konsistens + verifisert_kjoper settes ALLTID utledet
-- (overskriver klient-input ved både insert og update; gjelder også
-- service_role/superuser siden trigger ikke kan bypasses av RLS-unntak)
-- ============================================================
create or replace function public.anmeldelse_sett_verifisert_kjoper()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Konsistensvern: settes både parti_id og produkt_id må partiet
  -- faktisk tilhøre produktet (ellers kan én rad peke på to ulike varer).
  if new.parti_id is not null and new.produkt_id is not null then
    if not exists (
      select 1 from public.parti pa
      where pa.id = new.parti_id and pa.produkt_id = new.produkt_id
    ) then
      raise exception
        'anmeldelse: parti % tilhører ikke produkt %', new.parti_id, new.produkt_id
        using errcode = '23514'; -- check_violation
    end if;
  end if;
  new.verifisert_kjoper :=
    public.er_verifisert_kjoper(new.bruker_id, new.parti_id, new.produkt_id);
  return new;
end;
$$;

drop trigger if exists trg_anmeldelse_verifisert_kjoper on public.anmeldelse;
create trigger trg_anmeldelse_verifisert_kjoper
  before insert or update on public.anmeldelse
  for each row
  execute function public.anmeldelse_sett_verifisert_kjoper();

-- ============================================================
-- Del D — RLS
-- ============================================================
alter table public.anmeldelse enable row level security;

-- Alle kan lese (offentlig katalog-mønster, som 0006/0008 — anmeldelser er
-- kjøps-øyeblikkets tillit og del av agent-lesbar katalog).
drop policy if exists anmeldelse_select_offentlig on public.anmeldelse;
create policy anmeldelse_select_offentlig on public.anmeldelse
  for select using (true);

-- Kun bruker med egen, betalt ordrelinje på varen kan skrive — og kun som
-- seg selv (bruker_id må være egen).
drop policy if exists anmeldelse_insert_verifisert_kjoper on public.anmeldelse;
create policy anmeldelse_insert_verifisert_kjoper on public.anmeldelse
  for insert to authenticated
  with check (
    bruker_id = public.gjeldende_bruker_id()
    and public.er_verifisert_kjoper(bruker_id, parti_id, produkt_id)
  );

-- Egen rad redigerbar — men raden må fortsatt peke på en vare brukeren har
-- betalt ordrelinje på (hindrer at update flytter anmeldelsen til en ukjøpt
-- vare og dermed omgår insert-gaten).
drop policy if exists anmeldelse_update_egen on public.anmeldelse;
create policy anmeldelse_update_egen on public.anmeldelse
  for update to authenticated
  using (bruker_id = public.gjeldende_bruker_id())
  with check (
    bruker_id = public.gjeldende_bruker_id()
    and public.er_verifisert_kjoper(bruker_id, parti_id, produkt_id)
  );

-- INGEN DELETE-policy (0014-mønster). Sletting kun via service_role.

-- Eksplisitte grants (robust mot auto_expose_new_tables-flippen, config.toml):
grant select on public.anmeldelse to anon, authenticated;
grant insert, update on public.anmeldelse to authenticated;
