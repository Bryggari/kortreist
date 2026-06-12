-- 0031_ordrelinje_avvik_aksept.sql — WEB-T38 (juridisk funn #17 / notat N2)
--
-- Uttrykkelig per-vare-aksept av opplyst avvik logges PER ORDRELINJE i
-- betalingsøyeblikket. Forbrukerkjøpsloven § 15 annet ledd (LOV-2002-06-21-34,
-- lovtekst lest 2026-06-11 fra kanonisk speil av lovdata.no/pro, canonical
-- sha256:bfe902da7c2978587ba104a521c95602acbe33f5f74fa2605d3bed2628621ace):
-- tingen skal svare til de alminnelige kravene i tredje/fjerde ledd «med
-- mindre forbrukeren ved inngåelsen av avtalen ble spesielt opplyst om at en
-- bestemt egenskap ved tingen ville avvike fra disse kravene, og uttrykkelig
-- og særskilt aksepterte dette avviket». § 16 (1) a: ellers foreligger
-- mangel. Generelle vilkår er IKKE nok (N2 pkt. 3) — aksepten må skje per
-- vare i kjøpsflyten, og selger må kunne dokumentere den.
--
-- Avviksklassene er B/E (+ historisk 2_ukurant) i parti_kvalitetsklasse_check
-- (0009 Del D); A/1_kurant er ordinær vare uten aksept-krav. Avvikstekst-
-- kilden er parti.rescue_story (E-klassens konkrete grunn, 0009) med
-- klassebeskrivelse-fallback i core (avviksTekst, packages/core/domene.ts).
--
-- TO kolonner + RPC-redefinisjon (0030-mønsteret, UENDRET signatur):
--
--   kurv.avvik_aksept (jsonb)        aksept-tilstanden web-kanalen persisterer
--                                    FØR betaling (POST /api/vipps/start, under
--                                    eier-RLS kurv_update_eier 0002), formet
--                                    { "<parti_id>": { "akseptert_tid": ISO,
--                                      "avvik": tekst, "kvalitetsklasse": v } }.
--                                    Teksten avledes server-side av DB-radene
--                                    (aldri klient-påstått tekst).
--
--   ordrelinje.avvik_akseptert (jsonb) den LOGGEDE aksepten (§ 15 (2)-beviset):
--                                    kopiert fra kurv.avvik_aksept av RPC-en i
--                                    betalingsøyeblikket, kun for vare-linjer
--                                    med avviksklasse. null = ordinær klasse A-
--                                    linje, tjenestelinje, historisk rad fra
--                                    før 0031, eller kanal som ennå ikke
--                                    fanger aksept (mobil — se under).
--
-- HÅNDHEVINGEN bor i web-kanalen (beginOrder i apps/web/src/lib/ordre.ts og
-- POST /api/vipps/start): uten uttrykkelig aksept for hver avvikslinje
-- avvises ordreutkastet/betalingsstarten. RPC-en håndhever IKKE (kun logger):
-- mobil-kanalen kaller samme RPC uten nye parametre (0007-signaturen bevart),
-- og et hardt RPC-krav ville brutt den kanalen — bakoverkompatibilitet er
-- ufravikelig. Mobil-fangst av aksept er mobil-sporets oppgave.

alter table public.kurv
  add column if not exists avvik_aksept jsonb;

comment on column public.kurv.avvik_aksept is
  'WEB-T38: uttrykkelig aksept av opplyst avvik per parti (fkjl. § 15 (2)), formet {"<parti_id>": {"akseptert_tid": ISO, "avvik": tekst, "kvalitetsklasse": verdi}}. Skrives av web-kanalen (POST /api/vipps/start) under eier-RLS før betaling; leses av ordre_betalt_hendelse_b. null = ingen aksept fanget (kurv uten avviksvarer, eller kanal uten aksept-fangst).';

-- Kolonne-granulære kurv-grants (0024/T34: authenticated kan skrive alle
-- kurv-kolonner UNNTATT voucher_id — nye kolonner må legges til eksplisitt).
-- Eier-RLS fra 0002 (kurv_update_eier) består uendret.
grant insert (avvik_aksept) on public.kurv to authenticated;
grant update (avvik_aksept) on public.kurv to authenticated;

alter table public.ordrelinje
  add column if not exists avvik_akseptert jsonb;

comment on column public.ordrelinje.avvik_akseptert is
  'WEB-T38: logget uttrykkelig aksept av opplyst avvik (fkjl. § 15 (2) — «uttrykkelig og særskilt aksepterte dette avviket»), kopiert fra kurv.avvik_aksept i betalingsøyeblikket for vare-linjer med avviksklasse (B/E/2_ukurant, 0009). Form: {"akseptert_tid": ISO, "avvik": tekst, "kvalitetsklasse": verdi}. null = klasse A-linje, tjenestelinje, rad fra før 0031, eller kanal uten aksept-fangst (mobil).';

-- ============================================================
-- ordre_betalt_hendelse_b — UENDRET signatur (0007/0030); eneste endring er
-- at vare-linjer med avviksklasse nå logger avvik_akseptert fra kurv-radens
-- avvik_aksept (persistert av web-kanalen før betaling).
-- ============================================================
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
      take_rate_belop, spread_belop, angrerett_status, avvik_akseptert
    ) values (
      v_ordrelinje_id, v_ordre_id, v_parti.id, v_produkt.produsent_id,
      (v_linje->>'mengde')::numeric, v_parti.pris_grunnlag,
      'vare', v_parti.selger_av_rekord, 0.150,
      case when v_parti.selger_av_rekord = 'produsent'
           then round(v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric * p_provisjonsats, 2)
           else null end,
      case when v_parti.selger_av_rekord = 'kortreist'
           then coalesce(v_parti.spread_grunnlag, 0) * (v_linje->>'mengde')::numeric
           else null end,
      -- WEB-T35: logg statusen kjøperen aksepterte (angrl. § 8 (1) k) —
      -- avledet av SAMME produktrad som visningen leser (kategori + jsonb-
      -- override), i betalingsøyeblikket.
      public.angrerett_status_for_produkt(v_produkt.kategori, v_produkt.juridisk_status),
      -- WEB-T38: logg den uttrykkelige aksepten av opplyst avvik (fkjl.
      -- § 15 (2)) for avviksklasse-linjer — persistert på kurv-raden av
      -- web-kanalen FØR betaling. jsonb -> manglende nøkkel gir null
      -- (kanal uten aksept-fangst logger ærlig ingenting).
      case when v_parti.kvalitetsklasse in ('B', 'E', '2_ukurant')
           then v_kurv.avvik_aksept -> v_parti.id::text
           else null end
    );

    v_belop_brutto := v_belop_brutto + v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric;

    if v_parti.selger_av_rekord = 'produsent' then
      v_provisjon_sum := v_provisjon_sum + round(v_parti.pris_grunnlag * (v_linje->>'mengde')::numeric * p_provisjonsats, 2);
    else
      v_spread_sum := v_spread_sum + coalesce(v_parti.spread_grunnlag, 0) * (v_linje->>'mengde')::numeric;
    end if;
  end loop;

  -- Leveringslinje (MVA 25 %, utsteder Kortreist) — tjeneste: angrerett_status null (§ 22 b gjelder varer)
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

comment on function public.ordre_betalt_hendelse_b is
  'T07/§4 Hendelse B: atomisk ordre betalt. Oppretter ordre + ordrelinjer (vare/levering/provisjon) + betaling + endelige salgsbilag (per utsteder iht. selger_av_rekord §7). Avrunding til stiftelse §14-R6. WEB-T35 (0030): vare-linjer logger angrerett_status (angrl. § 8 (1) k / § 22 b) fra produktraden i betalingsøyeblikket. WEB-T38 (0031): avviksklasse-linjer (B/E/2_ukurant) logger avvik_akseptert (fkjl. § 15 (2)) fra kurv.avvik_aksept; signaturen er uendret fra 0007.';
