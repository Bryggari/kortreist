-- 0007_ordre_betalt.sql — Hendelse B: ordre betalt (atomisk)
-- §4 + §7 + §14-R4 (selger-av-rekord). MVA per linje. Avrunding → stiftelse.
--
-- MERK: Navnekollisjon — 0005/0006 er allerede i bruk. Denne migrasjonen
-- heter 0007. Krever 0001..0006 appliert.

create or replace function public.ordre_betalt_hendelse_b(
  p_kurv_id uuid,
  p_vipps_ref text,
  p_leveringsgebyr numeric default 49.00,
  p_avrund_oppover boolean default true,
  p_provisjonsats numeric default 0.10
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kurv kurv%rowtype;
  v_ordre_id uuid;
  v_betaling_id uuid;
  v_linje jsonb;
  v_parti parti%rowtype;
  v_produkt produkt%rowtype;
  v_ordrelinje_id uuid;
  v_belop_brutto numeric := 0;
  v_belop_etter_avrund numeric;
  v_avrund numeric := 0;
  v_leveringslinje_id uuid;
  v_provisjonslinje_id uuid;
  v_provisjon_sum numeric := 0;
  v_spread_sum numeric := 0;
  v_unik_produsent uuid;
  v_salgsbilag_id uuid;
  v_bilag_linjer jsonb;
  v_resultat json;
begin
  -- Eier-sjekk
  select * into v_kurv from public.kurv where id = p_kurv_id;
  if not found then raise exception 'Kurv finnes ikke'; end if;
  if v_kurv.forbruker_id is distinct from public.gjeldende_bruker_id() then
    raise exception 'Ikke eier av kurv';
  end if;
  if v_kurv.status = 'bestilt' then raise exception 'Kurv allerede bestilt'; end if;

  -- Opprett ordre (status=opprettet → betalt etter alle inserts)
  v_ordre_id := gen_random_uuid();
  insert into public.ordre (id, kurv_id, type, status, leveringsgebyr)
  values (v_ordre_id, p_kurv_id, 'b2c', 'opprettet', p_leveringsgebyr);

  -- For hver linje i kurv: opprett ordrelinje
  for v_linje in select * from jsonb_array_elements(coalesce(v_kurv.linjer, '[]'::jsonb))
  loop
    select * into v_parti from public.parti where id = (v_linje->>'parti_id')::uuid;
    if not found then raise exception 'Parti finnes ikke: %', v_linje->>'parti_id'; end if;
    select * into v_produkt from public.produkt where id = v_parti.produkt_id;

    v_ordrelinje_id := gen_random_uuid();
    insert into public.ordrelinje (
      id, ordre_id, parti_id, produsent_id, mengde, enhetspris,
      linjetype, selger_av_rekord, mva_sats,
      take_rate_belop, spread_belop
    ) values (
      v_ordrelinje_id, v_ordre_id, v_parti.id, v_produkt.produsent_id,
      (v_linje->>'mengde')::numeric, v_parti.pris_grunnlag,
      'vare', v_parti.selger_av_rekord, 0.150,
      case when v_parti.selger_av_rekord = 'produsent'
           then round(v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric * p_provisjonsats, 2)
           else null end,
      case when v_parti.selger_av_rekord = 'kortreist'
           then coalesce(v_parti.spread_grunnlag, 0) * (v_linje->>'mengde')::numeric
           else null end
    );

    v_belop_brutto := v_belop_brutto + v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric;

    if v_parti.selger_av_rekord = 'produsent' then
      v_provisjon_sum := v_provisjon_sum + round(v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric * p_provisjonsats, 2);
    else
      v_spread_sum := v_spread_sum + coalesce(v_parti.spread_grunnlag, 0) * (v_linje->>'mengde')::numeric;
    end if;
  end loop;

  -- Leveringslinje (MVA 25 %, utsteder Kortreist)
  v_leveringslinje_id := gen_random_uuid();
  insert into public.ordrelinje (
    id, ordre_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats
  ) values (
    v_leveringslinje_id, v_ordre_id, 1, p_leveringsgebyr, 'levering', 'kortreist', 0.250
  );

  v_belop_brutto := v_belop_brutto + p_leveringsgebyr;

  -- Provisjonslinje (kun intern bokføring, MVA 25 %, utsteder Kortreist) — kun hvis sum > 0
  if v_provisjon_sum > 0 then
    v_provisjonslinje_id := gen_random_uuid();
    insert into public.ordrelinje (
      id, ordre_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats
    ) values (
      v_provisjonslinje_id, v_ordre_id, 1, v_provisjon_sum, 'provisjon', 'kortreist', 0.250
    );
    -- Provisjon påvirker IKKE brutto for forbruker — den er intern fra take_rate.
  end if;

  -- Avrunding (opp til nærmeste hele krone) → stiftelse-konto (logisk i MVP)
  if p_avrund_oppover then
    v_belop_etter_avrund := ceil(v_belop_brutto);
    v_avrund := v_belop_etter_avrund - v_belop_brutto;
  else
    v_belop_etter_avrund := v_belop_brutto;
  end if;

  -- Opprett betaling-rad (Vipps test-modus — ekte sandbox-kall i lib/vipps.ts på klient)
  v_betaling_id := gen_random_uuid();
  insert into public.betaling (
    id, ordre_id, belop, take_rate, spread, leveringsgebyr,
    avrunding_til_stiftelse, metode, status
  ) values (
    v_betaling_id, v_ordre_id, v_belop_etter_avrund,
    v_provisjon_sum, v_spread_sum, p_leveringsgebyr,
    v_avrund, 'vipps', 'fullført'
  );

  -- Endelig salgsbilag per selger_av_rekord
  -- 1) Per unik produsent (agent-linjer): utsteder='produsent'
  for v_unik_produsent in
    select distinct produsent_id from public.ordrelinje
     where ordre_id = v_ordre_id and selger_av_rekord = 'produsent' and produsent_id is not null
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
      'ordrelinje_id', id,
      'parti_id', parti_id,
      'mengde', mengde,
      'enhetspris', enhetspris,
      'mva_sats', mva_sats,
      'linjetype', linjetype,
      'take_rate_belop', take_rate_belop
    )), '[]'::jsonb)
      into v_bilag_linjer
    from public.ordrelinje
    where ordre_id = v_ordre_id and produsent_id = v_unik_produsent and selger_av_rekord = 'produsent';

    v_salgsbilag_id := gen_random_uuid();
    insert into public.salgsbilag (id, ordre_id, utsteder, linjer, er_mal, generert_tidspunkt)
    values (v_salgsbilag_id, v_ordre_id, 'produsent', v_bilag_linjer, false, now());
  end loop;

  -- 2) Kortreist-bilag: prinsipal-linjer (kortreist-selger) + levering + provisjon
  select coalesce(jsonb_agg(jsonb_build_object(
    'ordrelinje_id', id,
    'parti_id', parti_id,
    'mengde', mengde,
    'enhetspris', enhetspris,
    'mva_sats', mva_sats,
    'linjetype', linjetype,
    'spread_belop', spread_belop
  )), '[]'::jsonb)
    into v_bilag_linjer
  from public.ordrelinje
  where ordre_id = v_ordre_id and selger_av_rekord = 'kortreist';

  if jsonb_array_length(v_bilag_linjer) > 0 then
    v_salgsbilag_id := gen_random_uuid();
    insert into public.salgsbilag (id, ordre_id, utsteder, linjer, er_mal, generert_tidspunkt)
    values (v_salgsbilag_id, v_ordre_id, 'kortreist', v_bilag_linjer, false, now());
  end if;

  -- Marker reservasjoner som konvertert (kurv-baserte)
  update public.reservasjon
     set status = 'konvertert'
   where kurv_id = p_kurv_id and status = 'aktiv';

  -- Oppdater ordre + kurv
  update public.ordre
     set status = 'betalt',
         belop_brutto = v_belop_etter_avrund,
         avrunding_til_stiftelse = v_avrund
   where id = v_ordre_id;

  update public.kurv set status = 'bestilt' where id = p_kurv_id;

  v_resultat := json_build_object(
    'ordre_id', v_ordre_id,
    'betaling_id', v_betaling_id,
    'belop_brutto', v_belop_etter_avrund,
    'avrunding_til_stiftelse', v_avrund,
    'vipps_ref', p_vipps_ref
  );
  return v_resultat;
end;
$$;

revoke all on function public.ordre_betalt_hendelse_b(uuid, text, numeric, boolean, numeric) from public;
grant execute on function public.ordre_betalt_hendelse_b(uuid, text, numeric, boolean, numeric) to authenticated;

comment on function public.ordre_betalt_hendelse_b is
  'T07/§4 Hendelse B: atomisk ordre betalt. Oppretter ordre + ordrelinjer (vare/levering/provisjon) + betaling + endelige salgsbilag (per utsteder iht. selger_av_rekord §7). Avrunding til stiftelse §14-R6.';
