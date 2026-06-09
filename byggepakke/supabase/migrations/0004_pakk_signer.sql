-- 0004_pakk_signer.sql — T05: Hendelse A (pakk→signer) atomisk + deterministisk QR.
-- Krever 0001_kjerne.sql + 0002_rls.sql + 0003_roller.sql appliert.
-- Spec §4 (RETTET v2 — to atomiske hendelser) + §14-R1.
-- En RPC i én PL/pgSQL-transaksjon. Ingen ekstern fetch fra RPC.
-- QR-URL deterministisk: https://kortreist.app/sporing/<sporings_id>.

-- ============================================================
-- Del A — utvid salgsbilag for mal-status
-- ============================================================
alter table public.salgsbilag
  add column if not exists parti_id uuid references public.parti(id) on delete cascade,
  add column if not exists er_mal boolean not null default false;

alter table public.salgsbilag drop constraint if exists salgsbilag_ordre_eller_linje;
alter table public.salgsbilag drop constraint if exists salgsbilag_tilknyttet;
alter table public.salgsbilag
  add constraint salgsbilag_tilknyttet
  check (ordre_id is not null or ordrelinje_id is not null or parti_id is not null);

-- RLS: produsent skal se egne salgsbilag-maler via parti-join.
drop policy if exists salgsbilag_select_produsent_mal on public.salgsbilag;
create policy salgsbilag_select_produsent_mal on public.salgsbilag
  for select using (
    parti_id in (
      select pa.id from public.parti pa
      join public.produkt pr on pr.id = pa.produkt_id
      where pr.produsent_id in (select public.gjeldende_produsent_ids())
    )
  );

-- ============================================================
-- Del B — utvid parti for merking-felt (§4 + §5)
-- ============================================================
alter table public.parti
  add column if not exists merking_navn text,
  add column if not exists merking_produsent text,
  add column if not exists merking_opphav text;

-- ============================================================
-- Del C — RPC pakk_signer_hendelse_a
--
-- En PL/pgSQL-funksjon kjører i én implisitt transaksjon. RAISE EXCEPTION
-- ruller alt tilbake. Test-hook p_test_indusert_feil brukes til å bevise
-- rollback i verify-T05.
--
-- MERK: Parameteren p_test_indusert_feil er en kjent eksponert testkrok i MVP.
-- Den har default NULL og påvirker ingenting i normal flyt. Den er i tillegg
-- guardet av pg_setting `kortreist.test_hooks_aktivert` (default 'on' i dev,
-- skal settes 'off' før produksjons-deploy, se nederst i denne migrasjonen).
-- TODO[T10]: erstatt med en intern test-rolle og en gjenkjenningsguard.
-- ============================================================
create or replace function public.pakk_signer_hendelse_a(
  p_produkt_id uuid,
  p_kvalitetsklasse text,
  p_mengde_tilgjengelig numeric,
  p_selger_av_rekord text,
  p_holdbarhet date,
  p_pris_grunnlag numeric,
  p_temp_sone text,
  p_signatur text default null,
  p_mva_sats numeric default 0.150,
  p_test_indusert_feil text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_produkt produkt%rowtype;
  v_produsent produsent%rowtype;
  v_parti_id uuid;
  v_sporings_id text;
  v_qr_url text;
  v_sporingspost_id uuid;
  v_haccp_id uuid;
  v_salgsbilag_id uuid;
  v_utsteder text;
  v_opphav text;
begin
  -- 0. Hent produkt + produsent (kun eier kan opprette parti — sjekkes her).
  select * into v_produkt from produkt where id = p_produkt_id;
  if not found then
    raise exception 'Produkt finnes ikke: %', p_produkt_id;
  end if;

  select * into v_produsent from produsent where id = v_produkt.produsent_id;
  if not found then
    raise exception 'Produsent finnes ikke for produkt %', p_produkt_id;
  end if;

  -- Sjekk at gjeldende bruker er eier av produsent (defense-in-depth — RLS
  -- vil normalt blokkere, men SECURITY DEFINER omgår RLS så vi sjekker eksplisitt).
  if v_produsent.bruker_id is distinct from public.gjeldende_bruker_id() then
    raise exception 'Ikke eier av produkt';
  end if;

  -- 1. Generer deterministisk sporings_id: kr- + uuid v4 uten bindestreker (32 hex).
  v_parti_id := gen_random_uuid();
  v_sporings_id := 'kr-' || replace(v_parti_id::text, '-', '');

  -- Resolve utsteder for salgsbilag-mal: §7 — selger_av_rekord styrer.
  v_utsteder := case
    when p_selger_av_rekord = 'kortreist' then 'kortreist'
    else 'produsent'
  end;

  -- Opphav (§5 — kjøtt krever opphavsmerking; vi setter en deterministisk verdi
  -- som UI kan vise. Detaljert kjede dekkes i senere milepæl).
  v_opphav := case
    when v_produkt.kategori = 'kjøtt'
      then v_produsent.navn || ' (kjøtt-opphav krevd §5)'
    else null
  end;

  -- 2. Parti
  insert into parti (
    id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert,
    selger_av_rekord, hoste_pakkedato, holdbarhet, pris_grunnlag,
    sporings_id, haccp_data, version, status,
    merking_navn, merking_produsent, merking_opphav
  ) values (
    v_parti_id, p_produkt_id, p_kvalitetsklasse, p_mengde_tilgjengelig, 0,
    p_selger_av_rekord, now(), p_holdbarhet, p_pris_grunnlag,
    v_sporings_id, '{}'::jsonb, 0, 'pakket',
    v_produkt.navn, v_produsent.navn, v_opphav
  );

  -- 3. Sporingspost (start av chain-of-custody, sekvens = 1).
  v_sporingspost_id := gen_random_uuid();
  insert into sporingspost (
    id, parti_id, sekvens, hendelse, aktor_id, tid_server, qr_ref
  ) values (
    v_sporingspost_id, v_parti_id, 1, 'pakket',
    public.gjeldende_bruker_id(), now(), v_sporings_id
  );

  -- TEST-HOOK: indusert feil etter Sporingspost men før HACCP (rollback-test).
  -- Guard: blokkeres bare hvis pg_setting kortreist.test_hooks_aktivert='off'
  -- (eksplisitt forbud). Settingen settes 'off' før produksjons-deploy:
  --   ALTER DATABASE <prod-db> SET kortreist.test_hooks_aktivert = 'off';
  if p_test_indusert_feil = 'etter_sporingspost'
     and coalesce(current_setting('kortreist.test_hooks_aktivert', true), 'on') <> 'off' then
    raise exception 'TEST_INDUSERT_FEIL: etter_sporingspost';
  end if;

  -- 4. HACCP-post
  v_haccp_id := gen_random_uuid();
  insert into haccp (id, parti_id, temp_sone, tidsstempel, signatur)
  values (v_haccp_id, v_parti_id, p_temp_sone, now(), p_signatur);

  -- TEST-HOOK: indusert feil etter HACCP (rollback-test).
  -- Samme guard som over: blokkeres bare ved eksplisitt 'off'.
  if p_test_indusert_feil = 'etter_haccp'
     and coalesce(current_setting('kortreist.test_hooks_aktivert', true), 'on') <> 'off' then
    raise exception 'TEST_INDUSERT_FEIL: etter_haccp';
  end if;

  -- 5. Salgsbilag-mal (utsteder følger selger_av_rekord; mva_sats per linje).
  v_salgsbilag_id := gen_random_uuid();
  insert into salgsbilag (
    id, parti_id, utsteder, linjer, er_mal, generert_tidspunkt
  ) values (
    v_salgsbilag_id,
    v_parti_id,
    v_utsteder,
    jsonb_build_array(jsonb_build_object(
      'parti_id', v_parti_id,
      'mva_sats', p_mva_sats,
      'mengde', p_mengde_tilgjengelig,
      'enhetspris', p_pris_grunnlag,
      'linjetype', 'vare'
    )),
    true,
    now()
  );

  -- QR-URL deterministisk — ingen ekstern tjeneste.
  v_qr_url := 'https://kortreist.app/sporing/' || v_sporings_id;

  return json_build_object(
    'parti_id', v_parti_id,
    'sporings_id', v_sporings_id,
    'sporingspost_id', v_sporingspost_id,
    'haccp_id', v_haccp_id,
    'salgsbilag_id', v_salgsbilag_id,
    'qr_url', v_qr_url
  );
end;
$$;

revoke all on function public.pakk_signer_hendelse_a(
  uuid, text, numeric, text, date, numeric, text, text, numeric, text
) from public;

grant execute on function public.pakk_signer_hendelse_a(
  uuid, text, numeric, text, date, numeric, text, text, numeric, text
) to authenticated;

comment on function public.pakk_signer_hendelse_a is
  'T05/§4 Hendelse A: atomisk pakk→signer. Oppretter parti + sporingspost (sekvens=1) + haccp + salgsbilag-mal i én tx. RAISE EXCEPTION ruller alt tilbake. QR deterministisk fra sporings_id.';

-- ============================================================
-- Test-hook guard — default 'on' (test-hook tillatt) når settingen ikke er
-- satt. Før produksjons-deploy: sett eksplisitt 'off':
--   ALTER DATABASE <prod-db> SET kortreist.test_hooks_aktivert = 'off';
-- Da vil RPC-en returnere normalt selv om p_test_indusert_feil sendes inn.
-- ============================================================
