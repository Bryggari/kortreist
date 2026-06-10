-- 0025_sporingspost_aktor_anonymisering.sql — WEB-T34 (c): sletterett (GDPR art. 17)
-- på append-only sporingspost (juridisk funn #20)
--
-- Bakgrunn (DATAKART.md §1.13): sporingspost er chain-of-custody, append-only via RLS
-- (ingen update/delete-policy, 0002 l. 300, arkitektur §14-R8) og offentlig lesbar
-- (0008: sporingsside er åpen URL). aktor_id (FK → bruker), signatur, tid_* og sted er
-- persondata om aktøren. Art. 17 (sletterett) kolliderer med append-only-invarianten.
--
-- Løsning: anonymisering — ikke delete. Kontrollert SECURITY DEFINER-funksjon nuller
-- aktørens persondata (aktor_id, signatur, tid_enhet, sted) i postene, men rører ALDRI
-- feltene som bærer kjede-integriteten: parti_id, sekvens, hendelse, tid_server,
-- prev_hash, post_hash, qr_ref. Ingen rad slettes; ingen UPDATE/DELETE-policy innføres —
-- append-only-invarianten (§14-R8) består for alle direkte klientveier.
--
-- Felt-for-felt-avgrensning (mot DATAKART.md §1.13-klassifiseringen):
--   aktor_id  → null (direkte identifikator, FK → bruker; muliggjør senere bruker-delete)
--   signatur  → null (aktørens signatur = persondata)
--   tid_enhet → null (tidspunkt fra aktørens enhet — redundant; tid_server er
--                autoritativ per §14-R5 og bæres videre)
--   sted      → null (aktørens posisjon ved hendelsen = persondata)
--   tid_server BEHOLDES: del av kjedens autoritative hendelsesforløp (§14-R5/R8) og
--                grunnlag for lovpålagt mat-sporbarhet/chain-of-custody — art. 17(3)(b)
--                (rettslig forpliktelse). Etter at aktor_id/signatur/tid_enhet/sted er
--                fjernet beskriver tid_server kun partiets hendelse, ikke en person.
--
-- Hash-domene (verifisert mot kildetreet 2026-06-10): ingen kode i repoet beregner
-- eller leser prev_hash/post_hash — kolonnene defineres i 0001 (l. 228–229) og skrives
-- ikke av pakk_signer (0004/0011 setter dem ikke) eller noe annet sted
-- (grep prev_hash/post_hash over migrations/, packages/, apps/ gir kun 0001 + genererte
-- typer). Lagrede hash-verdier er altså opake kjedeverdier; å la dem stå urørt bevarer
-- all kjede-integritet systemet definerer. Skulle en fremtidig hash-beregning inkludere
-- aktor_id/signatur, må den re-vurderes mot denne funksjonen (kommentert her som anker).
--
-- Autorisasjon: kun brukeren selv (selvbetjent sletterett) eller admin. service_role
-- kan i tillegg kjøre den (backend-/DPO-verktøy).
--
-- Idempotent: create or replace; gjentatte kall på samme bruker er no-op (0 rader).
-- Krever 0001–0023 appliert (er_admin fra 0023).

create or replace function public.anonymiser_sporingspost_aktor(p_bruker_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kaller uuid := public.gjeldende_bruker_id();
  v_antall integer;
begin
  if p_bruker_id is null then
    raise exception 'p_bruker_id må oppgis';
  end if;

  -- Kun brukeren selv eller admin. (service_role kjører som tabelleier-kontekst
  -- med auth.uid() null og er_admin() false — gi den eksplisitt fribillett ved
  -- å sjekke jwt-rollen.)
  if v_kaller is distinct from p_bruker_id
     and not public.er_admin()
     and coalesce(auth.jwt() ->> 'role', current_user) <> 'service_role' then
    raise exception 'Ikke autorisert: kun brukeren selv eller admin kan anonymisere aktør-ID'
      using errcode = '42501';
  end if;

  -- Anonymiser KUN aktørens persondata. Kjedefelter (parti_id, sekvens,
  -- hendelse, tid_server, prev_hash, post_hash, qr_ref) røres ikke; rader
  -- beholdes (append-only, §14-R8).
  update public.sporingspost
     set aktor_id  = null,
         signatur  = null,
         tid_enhet = null,
         sted      = null
   where aktor_id = p_bruker_id;

  get diagnostics v_antall = row_count;

  return jsonb_build_object(
    'bruker_id', p_bruker_id,
    'anonymisert_antall', v_antall
  );
end;
$$;

comment on function public.anonymiser_sporingspost_aktor is
  'WEB-T34 / GDPR art. 17: anonymiserer aktør-persondata (aktor_id, signatur, tid_enhet, sted) i sporingspost uten å slette poster eller endre kjedefelter (sekvens/hendelse/tid_server/prev_hash/post_hash/qr_ref). tid_server beholdes med hjemmel i art. 17(3)(b) (lovpålagt mat-sporbarhet, §14-R5/R8). Kun brukeren selv, admin eller service_role. Append-only-invarianten (§14-R8) består — ingen UPDATE/DELETE-policy finnes på tabellen.';

revoke all on function public.anonymiser_sporingspost_aktor(uuid) from public;
grant execute on function public.anonymiser_sporingspost_aktor(uuid)
  to authenticated, service_role;
