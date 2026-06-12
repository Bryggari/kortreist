-- 0032_rename_unntaksko_ascii.sql — fjerner ikke-ASCII identifikator (æøå-fotbombe).
--
-- Døper om tabell public.unntakskø → public.unntaksko og dens auto-navngitte
-- constraints (ø→o), og re-skaper sjafor_bekreft_levering med ny tabellreferanse
-- (plpgsql resolver tabellnavn ved runtime — funksjonen MÅ re-skapes ved rename).
-- RLS, policies, kolonner og grants er uendret.
--
-- JSON-responsnøkkelen 'havnet_i_unntakskø' → 'havnet_i_unntaksko' renames i samme
-- slag (mobil-appens eneste konsument oppdateres her). Ingen æøå igjen i hverken
-- skjema eller API-kontrakt for denne funksjonen.
--
-- Krever 0008 appliert.

-- Tabell
alter table public.unntakskø rename to unntaksko;

-- Constraints: rename alt som inneholder ø (pkey + 5 fkey), robust og selv-korrigerende
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.unntaksko'::regclass and conname like '%ø%'
  loop
    execute format(
      'alter table public.unntaksko rename constraint %I to %I',
      r.conname, replace(r.conname, 'ø', 'o')
    );
  end loop;
end $$;

comment on table public.unntaksko is
  'Offline-konflikter (§14-R5) — manuell avstemming, server-autoritativ. (omdøpt fra unntakskø → unntaksko, 0032 — versjonsnummer flyttet fra 0029 pga. duplikat-kollisjon med 0029_epost_utboks som brøt db reset)';

-- Re-skap RPC med ny tabellreferanse (uendret signatur → grant består)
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

  -- §14-R5: Hvis ordre er kansellert (eller refundert) → unntaksko, ikke auto-anvend.
  if v_ordre.status in ('kansellert','refundert') then
    v_unntak_id := gen_random_uuid();
    insert into public.unntaksko (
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
      'havnet_i_unntaksko', true,
      'unntak_id', v_unntak_id,
      'grunn', v_ordre.status
    );
  end if;

  -- Normal: oppdater levering + append sporingspost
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

  update public.ordre set status = 'levert' where id = p_ordre_id;

  return json_build_object(
    'auto_anvendt', true,
    'havnet_i_unntaksko', false,
    'levering_id', v_levering_id,
    'sporingspost_id', v_sporingspost_id,
    'sekvens', v_neste_sekvens
  );
end;
$$;

revoke all on function public.sjafor_bekreft_levering(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.sjafor_bekreft_levering(uuid, uuid, timestamptz, text, text) to authenticated;

comment on function public.sjafor_bekreft_levering is
  'T08/§14-R5: sjåfør bekrefter levering. Server-autoritativ — kansellert/refundert ordre → unntaksko.';
