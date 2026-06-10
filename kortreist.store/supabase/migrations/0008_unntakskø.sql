-- 0008_unntakskø.sql — Sporingsside-policy (offentlig les) + sjåfør-bekreftelse + unntakskø
--
-- T08: §5 (sporingsside) + §6.4 (sjåfør) + §14-R5 (offline-konfliktpolicy server-autoritativ).
-- Krever 0001..0007 appliert. Navnekollisjon avklart: 0008 er ledig.

-- ============================================================
-- Del A — Offentlig SELECT-policy på sporingspost (sporingsside er åpen URL)
-- §5: QR-koden løser opp til offentlig sporingsside.
-- ============================================================
drop policy if exists sporingspost_select_offentlig on public.sporingspost;
create policy sporingspost_select_offentlig on public.sporingspost
  for select using (true);

-- ============================================================
-- Del B — Unntakskø-tabell for offline-konflikter (§14-R5)
-- ============================================================
create table if not exists public.unntakskø (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('leveringsbekreftelse_på_kansellert','annet')),
  ordre_id uuid references public.ordre(id),
  parti_id uuid references public.parti(id),
  rute_id uuid references public.rute(id),
  aktor_id uuid references public.bruker(id),
  innkommende_data jsonb not null default '{}'::jsonb,
  grunn text,
  opprettet timestamptz not null default now(),
  status text not null default 'venter' check (status in ('venter','avstemt','avvist')),
  avstemt_av uuid references public.bruker(id),
  avstemt_tidspunkt timestamptz
);
comment on table public.unntakskø is 'Offline-konflikter (§14-R5) — manuell avstemming, server-autoritativ.';

alter table public.unntakskø enable row level security;
-- I MVP: kun admin (service_role) ser kø. Sjåføren får respons men ser ikke køen direkte.

-- ============================================================
-- Del C — RPC sjafor_bekreft_levering (server-autoritativ)
-- §14-R5: hvis ordre er kansellert → unntakskø, ikke auto-anvend.
-- ============================================================
create or replace function public.sjafor_bekreft_levering(
  p_ordre_id uuid,
  p_parti_id uuid,
  p_tid_enhet timestamptz default null,
  p_signatur text default null,
  p_bekreftelse text default 'QR_skann'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ordre ordre%rowtype;
  v_levering_id uuid;
  v_sporingspost_id uuid;
  v_neste_sekvens bigint;
  v_unntak_id uuid;
begin
  -- Hent ordre (server-autoritativ tilstand)
  select * into v_ordre from public.ordre where id = p_ordre_id;
  if not found then raise exception 'Ordre finnes ikke: %', p_ordre_id; end if;

  -- §14-R5: Hvis ordre er kansellert (eller refundert) → unntakskø, ikke auto-anvend.
  if v_ordre.status in ('kansellert','refundert') then
    v_unntak_id := gen_random_uuid();
    insert into public.unntakskø (
      id, type, ordre_id, parti_id, aktor_id, innkommende_data, grunn, status
    ) values (
      v_unntak_id, 'leveringsbekreftelse_på_kansellert',
      p_ordre_id, p_parti_id, public.gjeldende_bruker_id(),
      jsonb_build_object(
        'tid_enhet', p_tid_enhet,
        'signatur', p_signatur,
        'bekreftelse', p_bekreftelse
      ),
      format('Ordre var %s på serveren ved bekreftelses-mottak. Server-autoritativ — manuell avstemming kreves.', v_ordre.status),
      'venter'
    );
    return json_build_object(
      'auto_anvendt', false,
      'havnet_i_unntakskø', true,
      'unntak_id', v_unntak_id,
      'grunn', v_ordre.status
    );
  end if;

  -- Normal: oppdater levering + append sporingspost
  -- Levering: finn eksisterende eller opprett
  select id into v_levering_id
    from public.levering
    where ordre_id = p_ordre_id
    limit 1;

  if v_levering_id is null then
    v_levering_id := gen_random_uuid();
    insert into public.levering (id, ordre_id, status, bekreftelse, tidspunkt, offline_synk_flagg)
    values (v_levering_id, p_ordre_id, 'levert', p_bekreftelse, now(), false);
  else
    update public.levering
       set status = 'levert', bekreftelse = p_bekreftelse, tidspunkt = now()
     where id = v_levering_id;
  end if;

  -- Append sporingspost (sekvens = max + 1 for parti)
  select coalesce(max(sekvens), 0) + 1 into v_neste_sekvens
    from public.sporingspost where parti_id = p_parti_id;

  v_sporingspost_id := gen_random_uuid();
  insert into public.sporingspost (
    id, parti_id, sekvens, hendelse, aktor_id, tid_enhet, tid_server, signatur
  ) values (
    v_sporingspost_id, p_parti_id, v_neste_sekvens, 'levert',
    public.gjeldende_bruker_id(), p_tid_enhet, now(), p_signatur
  );

  -- Oppdater ordre.status → 'levert' (kan suppleres med 'bekreftet' senere)
  update public.ordre set status = 'levert' where id = p_ordre_id;

  return json_build_object(
    'auto_anvendt', true,
    'havnet_i_unntakskø', false,
    'levering_id', v_levering_id,
    'sporingspost_id', v_sporingspost_id,
    'sekvens', v_neste_sekvens
  );
end;
$$;

revoke all on function public.sjafor_bekreft_levering(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.sjafor_bekreft_levering(uuid, uuid, timestamptz, text, text) to authenticated;

comment on function public.sjafor_bekreft_levering is
  'T08/§14-R5: sjåfør bekrefter levering. Server-autoritativ — kansellert/refundert ordre → unntakskø.';

-- ============================================================
-- Del D — sjåfør-RPC for å hente egen rute (minimal i MVP)
-- ============================================================
create or replace function public.min_plukkrute()
returns table (
  rute_id uuid, ordre_id uuid, parti_id uuid, status text
)
language sql stable security definer set search_path = public
as $$
  select r.id, o.id, ol.parti_id, o.status
  from public.rute r
  join public.ordre o on o.rute_id = r.id
  join public.ordrelinje ol on ol.ordre_id = o.id
  where r.sjafor_id = public.gjeldende_bruker_id()
    and o.status in ('betalt','plukket')
  order by o.id;
$$;

revoke all on function public.min_plukkrute() from public;
grant execute on function public.min_plukkrute() to authenticated;

comment on function public.min_plukkrute is
  'T08/§6.4: sjåførs egen plukkrute (minimal MVP).';
