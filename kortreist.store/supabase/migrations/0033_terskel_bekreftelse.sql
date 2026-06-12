-- 0033_terskel_bekreftelse.sql — WEB-T37 (juridisk funn #16 / notat N3)
--
-- Terskel-bekreftelse for uvanlige mengder logges på ordren i betalings-
-- øyeblikket. Ehandelsloven § 11 (LOV-2003-05-23-35, lovtekst lest
-- 2026-06-11 fra kanonisk speil av lovdata.no/pro, canonical
-- sha256:c0ed35f3f013532c56a1af8a6178caa2302e9f8c995274d5d0e58495f58894e5):
-- første ledd bokstav d — tjenesteyteren skal opplyse om «de tekniske
-- midlene til å finne og rette inntastingsfeil før bestilling er foretatt»;
-- tredje ledd — «Tjenesteyteren skal tilrettelegge den elektroniske
-- avtaleinngåelsen slik at inntastingsfeil på en enkel måte kan oppdages og
-- rettes før avtalen inngås.» Vilkår § 6: «For uvanlig store mengder ber vi
-- deg bekrefte særskilt før kjøpet gjennomføres («Du bestiller 50 kg gulrot
-- — bekreft»). Denne bekreftelsen lagres som en del av avtalen.»
--
-- Bekreftelsen er BINDINGS-BEVIS (N3 pkt. 2: etter eksplisitt bekreftelse
-- er det svært vanskelig å høres med at bestillingen ikke var ment), ikke
-- samtykke-banner og ikke salgsblokkering. Terskelen (per vare: mengde ×
-- enhet, og/eller varesum) er konfigurerbar i @kortreist/core
-- (packages/core/ordre.ts: UVANLIG_MENGDE_TERSKEL +
-- UVANLIG_TOTAL_TERSKEL_INKL_MVA, delt med agent-flaten §M6).
--
-- TRE kolonner + RPC-redefinisjon (0030/0031-mønsteret, UENDRET signatur):
--
--   kurv.terskel_bekreftelse (jsonb)   bekreftelses-tilstanden web-kanalen
--                                      persisterer FØR betaling (POST
--                                      /api/vipps/start, under eier-RLS
--                                      kurv_update_eier 0002), formet
--                                      { "linjer": { "<parti_id>": {
--                                          "bekreftet_tid": ISO,
--                                          "mengde": tall, "enhet": tekst,
--                                          "produkt_navn": tekst } },
--                                        "total": { "bekreftet_tid": ISO,
--                                          "varesum_inkl_mva": tall } | null }.
--                                      Mengder/beløp avledes server-side av
--                                      DB-radene (aldri klient-påståtte tall).
--
--   ordre.terskel_bekreftelse (jsonb)  den LOGGEDE bekreftelsen «som del av
--                                      ordren» (T37-ordrekravet): hele
--                                      objektet kopiert fra kurv-raden av
--                                      RPC-en i betalingsøyeblikket. null =
--                                      ingen terskel utløst (normal mengde),
--                                      historisk rad fra før 0033, eller
--                                      kanal som ennå ikke fanger
--                                      bekreftelsen (mobil — se under).
--
--   ordrelinje.terskel_bekreftet (jsonb) per-linje-beviset: linjens oppføring
--                                      fra kurv.terskel_bekreftelse->'linjer',
--                                      kopiert for vare-linjer i betalings-
--                                      øyeblikket. null = linje under terskel,
--                                      tjenestelinje, historisk rad eller
--                                      kanal uten fangst.
--
-- HÅNDHEVINGEN bor i web-kanalen (beginOrder i apps/web/src/lib/ordre.ts og
-- POST /api/vipps/start): over terskel uten eksplisitt bekreftelse avvises
-- ordreutkastet/betalingsstarten (409 terskel_ikke_bekreftet). RPC-en
-- håndhever IKKE (kun logger): mobil-kanalen kaller samme RPC uten nye
-- parametre (0007-signaturen bevart), og et hardt RPC-krav ville brutt den
-- kanalen — bakoverkompatibilitet er ufravikelig (0031-presedens). Under
-- terskel er flyten uendret: ingen ekstra steg, kolonnene forblir null.

alter table public.kurv
  add column if not exists terskel_bekreftelse jsonb;

comment on column public.kurv.terskel_bekreftelse is
  'WEB-T37: eksplisitt bekreftelse av uvanlig mengde/total (ehandelsloven § 11 d/tredje ledd, vilkår § 6), formet {"linjer": {"<parti_id>": {"bekreftet_tid": ISO, "mengde": tall, "enhet": tekst, "produkt_navn": tekst}}, "total": {"bekreftet_tid": ISO, "varesum_inkl_mva": tall} | null}. Skrives av web-kanalen (POST /api/vipps/start) under eier-RLS før betaling; leses av ordre_betalt_hendelse_b. null = ingen terskel utløst eller kanal uten fangst.';

-- Kolonne-granulære kurv-grants (0024/T34-mønsteret: authenticated kan skrive
-- kurv-kolonner UNNTATT voucher_id — nye kolonner må legges til eksplisitt).
-- Eier-RLS fra 0002 (kurv_update_eier) består uendret.
grant insert (terskel_bekreftelse) on public.kurv to authenticated;
grant update (terskel_bekreftelse) on public.kurv to authenticated;

alter table public.ordre
  add column if not exists terskel_bekreftelse jsonb;

comment on column public.ordre.terskel_bekreftelse is
  'WEB-T37: logget terskel-bekreftelse «som del av ordren» (bevissikring, ehandelsloven § 11 d; vilkår § 6 «Denne bekreftelsen lagres som en del av avtalen»), kopiert fra kurv.terskel_bekreftelse i betalingsøyeblikket. Form som kurv-kolonnen (tidsstempel + bekreftet mengde/vare og/eller varesum). null = ingen terskel utløst, rad fra før 0033, eller kanal uten fangst (mobil).';

alter table public.ordrelinje
  add column if not exists terskel_bekreftet jsonb;

comment on column public.ordrelinje.terskel_bekreftet is
  'WEB-T37: logget terskel-bekreftelse per varelinje over mengde-terskelen, kopiert fra kurv.terskel_bekreftelse->''linjer'' i betalingsøyeblikket. Form: {"bekreftet_tid": ISO, "mengde": tall, "enhet": tekst, "produkt_navn": tekst}. null = linje under terskel, tjenestelinje, rad fra før 0033, eller kanal uten fangst (mobil).';

-- ============================================================
-- ordre_betalt_hendelse_b — UENDRET signatur (0007/0030/0031); endringene er
-- (1) vare-linjer logger terskel_bekreftet fra kurv-radens
-- terskel_bekreftelse->'linjer' og (2) ordren logger hele
-- terskel_bekreftelse-objektet (persistert av web-kanalen før betaling).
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
      take_rate_belop, spread_belop, angrerett_status, avvik_akseptert,
      terskel_bekreftet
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
           else null end,
      -- WEB-T37: logg terskel-bekreftelsen for linjer over mengde-terskelen
      -- (ehandelsloven § 11 d / vilkår § 6) — persistert på kurv-raden av
      -- web-kanalen FØR betaling. jsonb -> manglende nøkkel gir null (linje
      -- under terskel, eller kanal uten fangst, logger ærlig ingenting).
      v_kurv.terskel_bekreftelse -> 'linjer' -> v_parti.id::text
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

  -- Oppdater ordre + kurv. WEB-T37: hele terskel-bekreftelsen (linjer +
  -- total, med tidsstempler) logges «som del av ordren» — vilkår § 6:
  -- «Denne bekreftelsen lagres som en del av avtalen.»
  update public.ordre
     set status = 'betalt',
         belop_brutto = v_belop_etter_avrund,
         avrunding_til_stiftelse = v_avrund,
         terskel_bekreftelse = v_kurv.terskel_bekreftelse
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
  'T07/§4 Hendelse B: atomisk ordre betalt. Oppretter ordre + ordrelinjer (vare/levering/provisjon) + betaling + endelige salgsbilag (per utsteder iht. selger_av_rekord §7). Avrunding til stiftelse §14-R6. WEB-T35 (0030): vare-linjer logger angrerett_status (angrl. § 8 (1) k / § 22 b) fra produktraden i betalingsøyeblikket. WEB-T38 (0031): avviksklasse-linjer logger avvik_akseptert (fkjl. § 15 (2)) fra kurv.avvik_aksept. WEB-T37 (0033): vare-linjer over mengde-terskel logger terskel_bekreftet og ordren logger terskel_bekreftelse (ehandelsloven § 11 d / vilkår § 6) fra kurv.terskel_bekreftelse; signaturen er uendret fra 0007.';
