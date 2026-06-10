-- 0018_juridisk_status_jsonb.sql — WEB-T31 (kanon §18.3/§18.4-G1)
-- produkt.juridisk_status text → jsonb med USING-cast, tap-fritt:
--   * null forblir null
--   * tekst som allerede er et gyldig JSON-objekt castes direkte
--   * all annen tekst pakkes deterministisk som {"tekst": <original>}
-- Kategori-skjemaet (fisk: art/villfanget/fangstomrade/fangstdato/vektklasse;
-- honning: geografisk_opphav; egg: vektklasse; grønt/bær: opprinnelsesland —
-- varematrise §5) håndheves i core-`validering`, IKKE som typede kolonner
-- eller DB-constraints (§18.4-G1). Typede aksessorer ligger i core.
-- Idempotent (guardet på kolonnetype). Krever 0001..0017 appliert.
-- Merk: pg_input_is_valid krever PostgreSQL 16+ (lokal stack og hostet
-- prosjekt er PG17, jf. supabase/config.toml major_version = 17).

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'produkt'
      and column_name = 'juridisk_status'
      and data_type = 'text'
  ) then
    alter table public.produkt
      alter column juridisk_status type jsonb
      using case
        when juridisk_status is null then null
        when pg_input_is_valid(juridisk_status, 'jsonb')
             and jsonb_typeof(juridisk_status::jsonb) = 'object'
          then juridisk_status::jsonb
        else jsonb_build_object('tekst', juridisk_status)
      end;
  end if;
end
$$;

comment on column public.produkt.juridisk_status is
  'Lovpålagt merking per kategori som jsonb (§18.3). Skjema per varematrise §5 — fisk: {art, villfanget, fangstomrade, fangstdato, vektklasse}; egg: {vektklasse}; honning: {geografisk_opphav}; grønt/bær: {opprinnelsesland}. Historisk fritekst migrert som {"tekst": ...}. Håndheves i core-validering, ikke i DB (§18.4-G1).';
