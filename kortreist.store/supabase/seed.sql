-- supabase/seed.sql — GENERERT av scripts/generer-seed-sql.js (WEB-T00).
-- IKKE rediger for hånd — regenerer med: node scripts/generer-seed-sql.js
--
-- Gjenskaper appens seed-datasett LOKALT (samme som hosted instans):
--   * 130 produkter i 13 kategorier (Kortreist_Seed_varer.md / spec/04-seed-varer.md)
--   * 6 produsenter: Huseby Gård (ole@bonde.no) + 5 syntetiske *@seed.kortreist.test
--   * 1 nedslagsfelt «Larvik» (iVekst) fra packages/core/geo/felt-seed.ts —
--     ALLE produsenter i feltet med sted/nedslagsfelt_id/lokasjon_geo, og
--     hvert parti med hentested (lokalt REKO-/iVekst-punkt) + lokasjon_geo
--     (WEB-T29, kanon §18.5: lokal matching — ikke spredning over fylker)
--   * kunde kari@kunde.no
--   * 1 parti per produkt via DB-RPC pakk_signer_hendelse_a (Hendelse A: parti +
--     sporingspost + HACCP + salgsbilag-mal atomisk) — klasse A/B/E + rescue_story
--   * produkt.bilde_url → delt Storage-bucket «seed» (seedes automatisk fra
--     apps/mobil/assets/seed via supabase/seed-bilder, config.toml [storage.buckets.seed])
--
-- KUN LOKAL UTVIKLING: kjøres av `supabase db reset` (config.toml [db.seed]).
-- Passordet under er et lokalt test-fixture (scripts/lokal-forsokspersoner.js),
-- IKKE hosted-passordet. Idempotensvakt: hopper over alt hvis ole@bonde.no finnes.

do $seed$
begin
  -- Idempotensvakt: kjør aldri dobbelt (og aldri mot en database som allerede
  -- har forsøkspersonene — f.eks. hosted).
  if exists (select 1 from auth.users where email = 'ole@bonde.no') then
    raise notice '[seed] ole@bonde.no finnes allerede — hopper over seeding';
    return;
  end if;

  -- ==========================================================
  -- 1. Forsøkspersoner: auth.users + auth.identities
  --    (trigger trg_handle_new_auth_user oppretter public.bruker)
  -- ==========================================================
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values
    ('00000000-0000-0000-0000-000000000000', '5eed0001-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'ole@bonde.no', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0002-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'fisk@seed.kortreist.test', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0003-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'kjott@seed.kortreist.test', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0004-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'meieri@seed.kortreist.test', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0005-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'bakeri@seed.kortreist.test', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0006-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'drikke@seed.kortreist.test', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', '5eed0007-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'kari@kunde.no', extensions.crypt('kortreist-lokal-dev', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');

  insert into auth.identities (
    provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values
    ('5eed0001-0000-4000-8000-000000000001', '5eed0001-0000-4000-8000-000000000001', '{"sub":"5eed0001-0000-4000-8000-000000000001","email":"ole@bonde.no","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0002-0000-4000-8000-000000000002', '5eed0002-0000-4000-8000-000000000002', '{"sub":"5eed0002-0000-4000-8000-000000000002","email":"fisk@seed.kortreist.test","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0003-0000-4000-8000-000000000003', '5eed0003-0000-4000-8000-000000000003', '{"sub":"5eed0003-0000-4000-8000-000000000003","email":"kjott@seed.kortreist.test","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0004-0000-4000-8000-000000000004', '5eed0004-0000-4000-8000-000000000004', '{"sub":"5eed0004-0000-4000-8000-000000000004","email":"meieri@seed.kortreist.test","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0005-0000-4000-8000-000000000005', '5eed0005-0000-4000-8000-000000000005', '{"sub":"5eed0005-0000-4000-8000-000000000005","email":"bakeri@seed.kortreist.test","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0006-0000-4000-8000-000000000006', '5eed0006-0000-4000-8000-000000000006', '{"sub":"5eed0006-0000-4000-8000-000000000006","email":"drikke@seed.kortreist.test","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now()),
    ('5eed0007-0000-4000-8000-000000000007', '5eed0007-0000-4000-8000-000000000007', '{"sub":"5eed0007-0000-4000-8000-000000000007","email":"kari@kunde.no","email_verified":true,"phone_verified":false}'::jsonb, 'email', now(), now(), now());

  -- Roller + er_seed på bruker-radene (speiler seed.js: sett_min_rolle + er_seed)
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = false where auth_user_id = '5eed0001-0000-4000-8000-000000000001';
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = true where auth_user_id = '5eed0002-0000-4000-8000-000000000002';
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = true where auth_user_id = '5eed0003-0000-4000-8000-000000000003';
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = true where auth_user_id = '5eed0004-0000-4000-8000-000000000004';
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = true where auth_user_id = '5eed0005-0000-4000-8000-000000000005';
  update public.bruker set rolle = array['forbruker', 'produsent']::text[], er_seed = true where auth_user_id = '5eed0006-0000-4000-8000-000000000006';
  update public.bruker set rolle = array['forbruker']::text[], er_seed = false where auth_user_id = '5eed0007-0000-4000-8000-000000000007';

  -- ==========================================================
  -- Nedslagsfelt: Larvik/iVekst (T29 — kilde:
  -- packages/core/geo/felt-seed.ts LARVIK_FELT_SEED; alle seed-produsenter
  -- plasseres i dette feltet, kanon §18.5 / byggespec §10)
  -- ==========================================================
  insert into public.nedslagsfelt (
    id, navn, kopano_partner, region, kommuner, postnr_prefiks,
    senterpunkt, radius_km
  ) values (
    'a5b8c094-f149-4d28-837b-1698aa322540',
    'Larvik',
    'iVekst',
    'Vestfold',
    array['Larvik', 'Tjølling', 'Stavern', 'Kvelde', 'Hvarnes', 'Helgeroa']::text[],
    array['32']::text[],
    'SRID=4326;POINT(10.029 59.054)'::geography,
    35
  );

  -- ==========================================================
  -- Produsent: Huseby Gård (ole → ole@bonde.no)
  -- T29: Tjølling (Larvik-feltet) — hentested «REKO Larvik — Tjøllingvollen»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0001-0000-4000-8000-000000000001","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    '409f6e64-e9a2-a512-428b-f59cd589c265',
    (select id from public.bruker where auth_user_id = '5eed0001-0000-4000-8000-000000000001'),
    'Huseby Gård',
    'Familiegård på Husebyveien 70, 3280 Tjølling. Vi driver med egg, honning, grønnsaker, frukt og bær — og redder mat som ellers ville gått til spille.',
    array['Familiegård', 'Ung bonde', 'Generasjonsskifte']::text[],
    false,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Tjølling',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(10.116, 59.066), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '16027b50-a594-0562-89a7-80f1d3ffd9fa', 'produsent', '409f6e64-e9a2-a512-428b-f59cd589c265',
    'ksl', 'KSL-DEMO-OLE', (current_date - 30),
    null, 'selvdeklarert'
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '1121819d-5520-c33a-0bf3-dfa129dbf32e', 'produsent', '409f6e64-e9a2-a512-428b-f59cd589c265',
    'debio', 'DEBIO-DEMO-963', (current_date - 90),
    'https://debio.no', 'verifisert'
  );

  -- Mandelpotet (gronnsaker, 49 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6344a1b0-06d9-9b6e-0143-c2a1928066cc', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Mandelpotet', 'gronnsaker', 'kg',
    '{"energi_kj":340,"energi_kcal":80,"fett":0.1,"mettet_fett":0,"karbo":17.1,"sukker":1.7,"protein":1.9,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt 4–8 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/mandelpotet-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Muhamad Guruh Budi Hartono","fotograf_url":"https://www.pexels.com/@muhamad-guruh-budi-hartono-430167744","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '6344a1b0-06d9-9b6e-0143-c2a1928066cc'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 49, 'kjøl', 'seed', 0.150, null
  );

  -- Gulrot, norsk (gronnsaker, 35 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '80b35d9e-fd48-ceda-5a37-5c4fe4b49c68', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gulrot, norsk', 'gronnsaker', 'kg',
    '{"energi_kj":107,"energi_kcal":25,"fett":0,"mettet_fett":0,"karbo":5.3,"sukker":5.3,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/gulrot-norsk-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Natalia S","fotograf_url":"https://www.pexels.com/@planka","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '80b35d9e-fd48-ceda-5a37-5c4fe4b49c68'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 35, 'kjøl', 'seed', 0.150, null
  );

  -- Brokkoli, norsk (gronnsaker, 32 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '45267feb-b2d9-f12c-913f-a02ddd5a67f7', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Brokkoli, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":99,"energi_kcal":24,"fett":0,"mettet_fett":0,"karbo":2,"sukker":2,"protein":2.9,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/brokkoli-norsk-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Robert Owen-Wahl","fotograf_url":"https://www.pexels.com/@robert-owen-wahl-98047099","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '45267feb-b2d9-f12c-913f-a02ddd5a67f7'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 32, 'kjøl', 'seed', 0.150, null
  );

  -- Blomkål, norsk (gronnsaker, 38 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '7cdb6843-549f-f210-a970-575fc9ca2f3f', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Blomkål, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":80,"energi_kcal":19,"fett":0,"mettet_fett":0,"karbo":2.4,"sukker":2.4,"protein":1.7,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/blomkal-norsk-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Greta Hoffman","fotograf_url":"https://www.pexels.com/@greta-hoffman","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '7cdb6843-549f-f210-a970-575fc9ca2f3f'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 38, 'kjøl', 'seed', 0.150, null
  );

  -- Kålrot, norsk (gronnsaker, 25 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '861f83a3-6300-e071-2cd0-e6864764eca0', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Kålrot, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":118,"energi_kcal":28,"fett":0,"mettet_fett":0,"karbo":4.9,"sukker":4.9,"protein":0.8,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig 0–8 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/kalrot-norsk-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Atlantic Ambience","fotograf_url":"https://www.pexels.com/@freestockpro","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '861f83a3-6300-e071-2cd0-e6864764eca0'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 25, 'kjøl', 'seed', 0.150, null
  );

  -- Løk, gul, norsk (gronnsaker, 29 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6e4e3c3e-4e70-ed8d-82a1-bb6c71ace487', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Løk, gul, norsk', 'gronnsaker', 'kg',
    '{"energi_kj":124,"energi_kcal":30,"fett":0,"mettet_fett":0,"karbo":4.4,"sukker":4.4,"protein":1,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/lok-gul-norsk-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"阿凯 AARONK","fotograf_url":"https://www.pexels.com/@aaronk-594464238","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '6e4e3c3e-4e70-ed8d-82a1-bb6c71ace487'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 29, 'kjøl', 'seed', 0.150, null
  );

  -- Purreløk, norsk (gronnsaker, 22 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '3e6028c5-e44b-4be4-44d0-d1fcb22e23ef', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Purreløk, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":120,"energi_kcal":29,"fett":0,"mettet_fett":0,"karbo":3.9,"sukker":3.9,"protein":1.5,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/purrelok-norsk-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nataliya Vaitkevich","fotograf_url":"https://www.pexels.com/@n-voitkevich","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '3e6028c5-e44b-4be4-44d0-d1fcb22e23ef'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 22, 'kjøl', 'seed', 0.150, null
  );

  -- Rødbete, norsk (gronnsaker, 39 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '967cf396-27ae-f56b-1fcf-3f9f31278af6', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Rødbete, norsk', 'gronnsaker', 'kg',
    '{"energi_kj":206,"energi_kcal":49,"fett":0.2,"mettet_fett":0.1,"karbo":8.9,"sukker":8.8,"protein":1.6,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/rodbete-norsk-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nataliya Vaitkevich","fotograf_url":"https://www.pexels.com/@n-voitkevich","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '967cf396-27ae-f56b-1fcf-3f9f31278af6'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 39, 'kjøl', 'seed', 0.150, null
  );

  -- Spinat, norsk (gronnsaker, 30 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'de85f8fc-efaf-77fb-df64-98dc65bbaedc', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Spinat, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":68,"energi_kcal":16,"fett":0,"mettet_fett":0,"karbo":0.1,"sukker":0.1,"protein":2.8,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/spinat-norsk-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ready made","fotograf_url":"https://www.pexels.com/@readymade","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'de85f8fc-efaf-77fb-df64-98dc65bbaedc'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 30, 'kjøl', 'seed', 0.150, null
  );

  -- Isbergsalat, norsk (gronnsaker, 27 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '370794b3-f26d-d121-20d9-1b3a6400498d', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Isbergsalat, norsk', 'gronnsaker', 'stk',
    '{"energi_kj":48,"energi_kcal":11,"fett":0,"mettet_fett":0,"karbo":1.8,"sukker":1.8,"protein":1,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/gronnsaker/isbergsalat-norsk-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ready made","fotograf_url":"https://www.pexels.com/@readymade","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '370794b3-f26d-d121-20d9-1b3a6400498d'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 27, 'kjøl', 'seed', 0.150, null
  );

  -- Eple, Rød Aroma (frukt_baer, 45 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '555fa661-83b0-9e08-505b-5d6f30ed11c4', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Eple, Rød Aroma', 'frukt_baer', 'kg',
    '{"energi_kj":210,"energi_kcal":50,"fett":0.1,"mettet_fett":0,"karbo":11.2,"sukker":10.8,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/eple-rod-aroma-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Maharishi","fotograf_url":"https://www.pexels.com/@maharishi-463653549","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '555fa661-83b0-9e08-505b-5d6f30ed11c4'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 45, 'kjøl', 'seed', 0.150, null
  );

  -- Pære, norsk (frukt_baer, 52 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '17c93dc8-6f09-4f3e-b30b-7655e2016cb8', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Pære, norsk', 'frukt_baer', 'kg',
    '{"energi_kj":183,"energi_kcal":44,"fett":0.1,"mettet_fett":0,"karbo":8,"sukker":7.9,"protein":0.4,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/paere-norsk-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Pixabay","fotograf_url":"https://www.pexels.com/@pixabay","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '17c93dc8-6f09-4f3e-b30b-7655e2016cb8'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 52, 'kjøl', 'seed', 0.150, null
  );

  -- Plomme (frukt_baer, 69 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '1dc3aa75-0428-26b1-119d-2bac5137919f', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Plomme', 'frukt_baer', 'kg',
    '{"energi_kj":186,"energi_kcal":44,"fett":0.1,"mettet_fett":0,"karbo":9.3,"sukker":9.1,"protein":0.5,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/plomme-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Heather Brock","fotograf_url":"https://www.pexels.com/@heather-brock-31614773","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '1dc3aa75-0428-26b1-119d-2bac5137919f'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 69, 'kjøl', 'seed', 0.150, null
  );

  -- Jordbær (frukt_baer, 149 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'bc9ad0cb-20d1-5a2a-62a8-38c617240839', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Jordbær', 'frukt_baer', 'kg',
    '{"energi_kj":144,"energi_kcal":34,"fett":0.2,"mettet_fett":0,"karbo":6.6,"sukker":6.6,"protein":0.5,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/jordbaer-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Jane  T D.","fotograf_url":"https://www.pexels.com/@janetrangdoan","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'bc9ad0cb-20d1-5a2a-62a8-38c617240839'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 149, 'kjøl', 'seed', 0.150, null
  );

  -- Bringebær (frukt_baer, 169 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'baa67580-aa20-2ea3-0c70-bd9b88b8cebb', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Bringebær', 'frukt_baer', 'kg',
    '{"energi_kj":122,"energi_kcal":29,"fett":0.4,"mettet_fett":0,"karbo":3.2,"sukker":3.2,"protein":1.1,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/bringebaer-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Valeria Boltneva","fotograf_url":"https://www.pexels.com/@valeriya","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'baa67580-aa20-2ea3-0c70-bd9b88b8cebb'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 169, 'kjøl', 'seed', 0.150, null
  );

  -- Blåbær (frukt_baer, 159 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '45d550ef-2e1b-7e27-8c00-45d5c99239ba', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Blåbær', 'frukt_baer', 'kg',
    '{"energi_kj":215,"energi_kcal":51,"fett":0.9,"mettet_fett":0,"karbo":7.5,"sukker":7.5,"protein":1,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/blabaer-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Suzy Hazelwood","fotograf_url":"https://www.pexels.com/@suzyhazelwood","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '45d550ef-2e1b-7e27-8c00-45d5c99239ba'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 159, 'kjøl', 'seed', 0.150, null
  );

  -- Solbær (frukt_baer, 119 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'e16dc4b1-aa60-b978-3ac7-3f42ba3f9454', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Solbær', 'frukt_baer', 'kg',
    '{"energi_kj":230,"energi_kcal":55,"fett":1,"mettet_fett":0.1,"karbo":7.6,"sukker":7.6,"protein":1.3,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/solbaer-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Tima Miroshnichenko","fotograf_url":"https://www.pexels.com/@tima-miroshnichenko","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'e16dc4b1-aa60-b978-3ac7-3f42ba3f9454'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 119, 'kjøl', 'seed', 0.150, null
  );

  -- Rips (frukt_baer, 109 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '89aabee7-b172-d9a3-9c9b-cd36021c0211', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Rips', 'frukt_baer', 'kg',
    '{"energi_kj":223,"energi_kcal":53,"fett":1.2,"mettet_fett":0.3,"karbo":6.9,"sukker":6.9,"protein":1.2,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/rips-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Susanne Jutzeler, suju-foto","fotograf_url":"https://www.pexels.com/@suju","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '89aabee7-b172-d9a3-9c9b-cd36021c0211'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 109, 'kjøl', 'seed', 0.150, null
  );

  -- Tyttebær (frukt_baer, 99 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '32dcb2bc-9b0c-07bb-1fda-1d987a1c1bdf', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Tyttebær', 'frukt_baer', 'kg',
    '{"energi_kj":183,"energi_kcal":44,"fett":0.6,"mettet_fett":0,"karbo":7,"sukker":7,"protein":0.7,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/tyttebaer-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"AS Photography","fotograf_url":"https://www.pexels.com/@asphotography","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '32dcb2bc-9b0c-07bb-1fda-1d987a1c1bdf'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 99, 'kjøl', 'seed', 0.150, null
  );

  -- Multer (frukt_baer, 249 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f07e8cd0-9e62-5ea0-982b-91242a8640a4', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Multer', 'frukt_baer', 'kg',
    '{"energi_kj":191,"energi_kcal":46,"fett":1.1,"mettet_fett":0.1,"karbo":4.4,"sukker":4.4,"protein":1.6,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/frukt_baer/multer-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Valeria Boltneva","fotograf_url":"https://www.pexels.com/@valeriya","lisens":"Pexels"}'::jsonb, '{"opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'f07e8cd0-9e62-5ea0-982b-91242a8640a4'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 249, 'kjøl', 'seed', 0.150, null
  );

  -- Egg fra frittgående høns L (egg, 6 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'bdec594a-01e1-5a21-0516-356a781c2328', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Egg fra frittgående høns L', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/egg-fra-frittgaende-hons-l-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, '{"vektklasse":"L","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'bdec594a-01e1-5a21-0516-356a781c2328'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 6, 'kjøl', 'seed', 0.150, null
  );

  -- Egg fra beitehøns, økologisk (egg, 8 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '265fcf36-3015-6038-a5ad-fbf1c01ad155', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Egg fra beitehøns, økologisk', 'egg', 'stk',
    '{"energi_kj":606,"energi_kcal":146,"fett":10.5,"mettet_fett":2.8,"karbo":0.3,"sukker":0.3,"protein":12.5,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/egg-fra-beitehons-okologisk-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Jahra Tasfia Reza","fotograf_url":"https://www.pexels.com/@jahratreza","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Usortert","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '265fcf36-3015-6038-a5ad-fbf1c01ad155'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 8, 'kjøl', 'seed', 0.150, null
  );

  -- Gårdsegg str. L (egg, 5.5 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9b0be95b-d018-06d3-7680-cf936c52947b', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gårdsegg str. L', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/gardsegg-str-l-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Engin Akyurt","fotograf_url":"https://www.pexels.com/@enginakyurt","lisens":"Pexels"}'::jsonb, '{"vektklasse":"L","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '9b0be95b-d018-06d3-7680-cf936c52947b'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 5.5, 'kjøl', 'seed', 0.150, null
  );

  -- Gårdsegg str. M (egg, 5 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '0c2c286d-1e78-4ce2-3f26-554741d38975', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gårdsegg str. M', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/gardsegg-str-m-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Gustavo Denuncio","fotograf_url":"https://www.pexels.com/@gustavodenuncio","lisens":"Pexels"}'::jsonb, '{"vektklasse":"M","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '0c2c286d-1e78-4ce2-3f26-554741d38975'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 5, 'kjøl', 'seed', 0.150, null
  );

  -- Brune egg (egg, 5.5 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '1eac03ef-1c61-d7f7-a6af-f470f64907e4', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Brune egg', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/brune-egg-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Victoria Roca","fotograf_url":"https://www.pexels.com/@victoria-roca-213772852","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Usortert","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '1eac03ef-1c61-d7f7-a6af-f470f64907e4'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 5.5, 'kjøl', 'seed', 0.150, null
  );

  -- Dobbeltplomme-egg (egg, 9 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '8918b1d7-22ad-3d50-257f-64a4cdc6459f', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Dobbeltplomme-egg', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/dobbeltplomme-egg-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Eimi Vergara","fotograf_url":"https://www.pexels.com/@eimi-vergara-441807211","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Usortert","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '8918b1d7-22ad-3d50-257f-64a4cdc6459f'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 9, 'kjøl', 'seed', 0.150, null
  );

  -- Andeegg (egg, 12 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '338ba857-5e16-a916-3aea-a6c874632348', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Andeegg', 'egg', 'stk',
    '{"energi_kj":780,"energi_kcal":188,"fett":13.8,"mettet_fett":3.7,"karbo":1.4,"sukker":0.9,"protein":12.8,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/andeegg-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Ilo Frey","fotograf_url":"https://www.pexels.com/@couleur","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Usortert","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '338ba857-5e16-a916-3aea-a6c874632348'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 12, 'kjøl', 'seed', 0.150, null
  );

  -- Vaktelegg (egg, 4 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6cfc1842-5c43-dd17-1a98-8a26ba8168b7', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Vaktelegg', 'egg', 'stk',
    '{"energi_kj":660,"energi_kcal":158,"fett":11.1,"mettet_fett":3.6,"karbo":0.4,"sukker":0.4,"protein":13.1,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/vaktelegg-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Vero Lova","fotograf_url":"https://www.pexels.com/@verolova","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Usortert","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '6cfc1842-5c43-dd17-1a98-8a26ba8168b7'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 4, 'kjøl', 'seed', 0.150, null
  );

  -- Økologiske egg str. L (egg, 7.5 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2d16274b-4603-6819-04ae-52e99d5f7ea9', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Økologiske egg str. L', 'egg', 'stk',
    '{"energi_kj":606,"energi_kcal":146,"fett":10.5,"mettet_fett":2.8,"karbo":0.3,"sukker":0.3,"protein":12.5,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/okologiske-egg-str-l-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Doğan Alpaslan  Demir","fotograf_url":"https://www.pexels.com/@izafi","lisens":"Pexels"}'::jsonb, '{"vektklasse":"L","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '2d16274b-4603-6819-04ae-52e99d5f7ea9'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 7.5, 'kjøl', 'seed', 0.150, null
  );

  -- Smågårdsegg blandet str. (egg, 4.5 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9d745d64-aef4-30ef-2d5c-86f6da5271bc', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Smågårdsegg blandet str.', 'egg', 'stk',
    '{"energi_kj":620,"energi_kcal":149,"fett":10.7,"mettet_fett":3,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.4}'::jsonb, array['Egg']::text[],
    'Kjøl 0–4 °C', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/egg/smagardsegg-blandet-str-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Felicity Tai","fotograf_url":"https://www.pexels.com/@felicity-tai","lisens":"Pexels"}'::jsonb, '{"vektklasse":"Blandet str.","opprinnelsesland":"Norge"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '9d745d64-aef4-30ef-2d5c-86f6da5271bc'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 4.5, 'kjøl', 'seed', 0.150, null
  );

  -- Sommerhonning flytende (honning, 89 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'b3b60d7a-9a84-b16a-e62d-fda4819248c1', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Sommerhonning flytende', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/sommerhonning-flytende-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Ekaterina Belinskaya","fotograf_url":"https://www.pexels.com/@ekaterinabelinskaya","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'b3b60d7a-9a84-b16a-e62d-fda4819248c1'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 89, 'ambient', 'seed', 0.150, null
  );

  -- Lynghonning (honning, 119 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a76e3ae9-d104-0a65-341f-28045d9cd22a', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Lynghonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/lynghonning-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Vladi  Nikolov","fotograf_url":"https://www.pexels.com/@vladi-nikolov-2152632148","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'a76e3ae9-d104-0a65-341f-28045d9cd22a'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 119, 'ambient', 'seed', 0.150, null
  );

  -- Skogshonning (honning, 109 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '8599d626-a0b3-a8f2-88c7-d26505caf1ae', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Skogshonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/skogshonning-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"CGXL MEDIA","fotograf_url":"https://www.pexels.com/@cgxl-media-296477534","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '8599d626-a0b3-a8f2-88c7-d26505caf1ae'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 109, 'ambient', 'seed', 0.150, null
  );

  -- Blomsterhonning fast/krystallisert (honning, 95 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'ea8825a9-87e4-c911-99e8-0c28ef5ba1b2', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Blomsterhonning fast/krystallisert', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/blomsterhonning-fast-krystallisert-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nhà Mật","fotograf_url":"https://www.pexels.com/@nha-m-t-90665273","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'ea8825a9-87e4-c911-99e8-0c28ef5ba1b2'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 95, 'ambient', 'seed', 0.150, null
  );

  -- Kløverhonning (honning, 99 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '8fae5097-5210-2281-30d4-5e2ca22a0d8d', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Kløverhonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/kloverhonning-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Keegan Checks","fotograf_url":"https://www.pexels.com/@keeganjchecks","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '8fae5097-5210-2281-30d4-5e2ca22a0d8d'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 99, 'ambient', 'seed', 0.150, null
  );

  -- Rapshonning (honning, 85 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'aaff31c9-acde-aeac-2c8c-ed073d64ac09', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Rapshonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/rapshonning-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nhà Mật","fotograf_url":"https://www.pexels.com/@nha-m-t-90665273","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'aaff31c9-acde-aeac-2c8c-ed073d64ac09'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 85, 'ambient', 'seed', 0.150, null
  );

  -- Bringebærhonning (honning, 129 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f22c27a8-00aa-b1a4-912b-f32c4ca7487a', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Bringebærhonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/bringebaerhonning-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nhà Mật","fotograf_url":"https://www.pexels.com/@nha-m-t-90665273","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    'f22c27a8-00aa-b1a4-912b-f32c4ca7487a'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 129, 'ambient', 'seed', 0.150, null
  );

  -- Fjellblomsterhonning (honning, 139 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '7fcce2dc-5514-53a0-4ec6-7c2d1af51afc', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Fjellblomsterhonning', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/fjellblomsterhonning-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nhà Mật","fotograf_url":"https://www.pexels.com/@nha-m-t-90665273","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '7fcce2dc-5514-53a0-4ec6-7c2d1af51afc'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 139, 'ambient', 'seed', 0.150, null
  );

  -- Honning i vokstavle (honning, 179 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '1e5bc2e7-7a4c-04ea-8572-e9770df58fa1', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Honning i vokstavle', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/honning-i-vokstavle-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nhà Mật","fotograf_url":"https://www.pexels.com/@nha-m-t-90665273","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '1e5bc2e7-7a4c-04ea-8572-e9770df58fa1'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 179, 'ambient', 'seed', 0.150, null
  );

  -- Honning flytende squeeze (honning, 75 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9191131c-d9ac-f634-7ec5-93a7bbc08165', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Honning flytende squeeze', 'honning', 'stk',
    '{"energi_kj":1346,"energi_kcal":317,"fett":0,"mettet_fett":0,"karbo":78.9,"sukker":78.9,"protein":0.3,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/mørkt, romtemperatur', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/honning/honning-flytende-squeeze-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Haberdoedas Photography","fotograf_url":"https://www.pexels.com/@haberdoedas","lisens":"Pexels"}'::jsonb, '{"geografisk_opphav":"Huseby Gård, Tjølling"}'::jsonb
  );
  perform public.pakk_signer_hendelse_a(
    '9191131c-d9ac-f634-7ec5-93a7bbc08165'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 75, 'ambient', 'seed', 0.150, null
  );

  -- Jordbærsyltetøy (syltetoy_konserves, 75 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '3edf40cd-28b7-dec1-3fa9-21d8348e1628', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Jordbærsyltetøy', 'syltetoy_konserves', 'stk',
    '{"energi_kj":738,"energi_kcal":174,"fett":0,"mettet_fett":0,"karbo":42,"sukker":42,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/jordbaersyltetoy-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ROMAN ODINTSOV","fotograf_url":"https://www.pexels.com/@roman-odintsov","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '3edf40cd-28b7-dec1-3fa9-21d8348e1628'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 75, 'ambient', 'seed', 0.150, null
  );

  -- Bringebærsyltetøy (syltetoy_konserves, 79 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9b56451e-1619-d449-feee-b1f51bbda89e', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Bringebærsyltetøy', 'syltetoy_konserves', 'stk',
    '{"energi_kj":729,"energi_kcal":172,"fett":0,"mettet_fett":0,"karbo":41,"sukker":41,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/bringebaersyltetoy-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ready made","fotograf_url":"https://www.pexels.com/@readymade","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '9b56451e-1619-d449-feee-b1f51bbda89e'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 79, 'ambient', 'seed', 0.150, null
  );

  -- Blåbærsyltetøy (syltetoy_konserves, 85 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2a149f73-e1a2-04a3-0a01-8d0f4c9e1607', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Blåbærsyltetøy', 'syltetoy_konserves', 'stk',
    '{"energi_kj":766,"energi_kcal":181,"fett":0,"mettet_fett":0,"karbo":43,"sukker":42,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/blabaersyltetoy-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"cottonbro studio","fotograf_url":"https://www.pexels.com/@cottonbro","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '2a149f73-e1a2-04a3-0a01-8d0f4c9e1607'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 85, 'ambient', 'seed', 0.150, null
  );

  -- Tyttebærsyltetøy (rørt) (syltetoy_konserves, 89 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2cb381ce-f877-6d36-cbb2-7170ce9492f5', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Tyttebærsyltetøy (rørt)', 'syltetoy_konserves', 'stk',
    '{"energi_kj":668,"energi_kcal":157,"fett":0,"mettet_fett":0,"karbo":37,"sukker":36,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/tyttebaersyltetoy-rort-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Tibor Szabo","fotograf_url":"https://www.pexels.com/@tibszabo","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '2cb381ce-f877-6d36-cbb2-7170ce9492f5'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 89, 'ambient', 'seed', 0.150, null
  );

  -- Multesyltetøy (syltetoy_konserves, 149 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd43a8ff2-34e0-4c01-a02e-865bcea7dd95', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Multesyltetøy', 'syltetoy_konserves', 'stk',
    '{"energi_kj":596,"energi_kcal":141,"fett":0.5,"mettet_fett":0,"karbo":32,"sukker":28,"protein":0.7,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/multesyltetoy-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Torsten Dettlaff","fotograf_url":"https://www.pexels.com/@tdcat","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'd43a8ff2-34e0-4c01-a02e-865bcea7dd95'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 149, 'ambient', 'seed', 0.150, null
  );

  -- Solbærsaft drikkeklar (syltetoy_konserves, 95 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '08c0379e-5e25-7a92-effc-6ee872b7cc07', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Solbærsaft drikkeklar', 'syltetoy_konserves', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16.2,"sukker":16,"protein":0.1,"salt":0}'::jsonb, '{}'::text[],
    'Kjøl/tørt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/solbaersaft-drikkeklar-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"RDNE Stock project","fotograf_url":"https://www.pexels.com/@rdne","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '08c0379e-5e25-7a92-effc-6ee872b7cc07'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 95, 'ambient', 'seed', 0.150, null
  );

  -- Eplemos (uten tilsatt sukker) (syltetoy_konserves, 55 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2b538f96-7843-2c4b-2ff0-3264eb93ae5c', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Eplemos (uten tilsatt sukker)', 'syltetoy_konserves', 'stk',
    '{"energi_kj":164,"energi_kcal":39,"fett":0,"mettet_fett":0,"karbo":8,"sukker":8,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/eplemos-uten-tilsatt-sukker-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Valerie Sidorova","fotograf_url":"https://www.pexels.com/@valerie-sidorova-155326386","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '2b538f96-7843-2c4b-2ff0-3264eb93ae5c'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 55, 'ambient', 'seed', 0.150, null
  );

  -- Surkål (fermentert) (syltetoy_konserves, 69 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '0af7683f-c2ef-84aa-1bd8-6f88756f31ed', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Surkål (fermentert)', 'syltetoy_konserves', 'stk',
    '{"energi_kj":124,"energi_kcal":29,"fett":0,"mettet_fett":0,"karbo":5,"sukker":4,"protein":1,"salt":1}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/surkal-fermentert-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Jakub Zerdzicki","fotograf_url":"https://www.pexels.com/@jakubzerdzicki","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '0af7683f-c2ef-84aa-1bd8-6f88756f31ed'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 69, 'ambient', 'seed', 0.150, null
  );

  -- Sylteagurk (syltetoy_konserves, 59 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '8e6c8228-09ac-2648-4677-4ef3be1a4637', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Sylteagurk', 'syltetoy_konserves', 'stk',
    '{"energi_kj":156,"energi_kcal":37,"fett":0,"mettet_fett":0,"karbo":6,"sukker":6,"protein":0,"salt":1}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/sylteagurk-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ROMAN ODINTSOV","fotograf_url":"https://www.pexels.com/@roman-odintsov","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '8e6c8228-09ac-2648-4677-4ef3be1a4637'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 59, 'ambient', 'seed', 0.150, null
  );

  -- Rabarbrakompott (syltetoy_konserves, 65 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '1e3b71c3-a04e-a198-00af-526bb41eb4ad', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Rabarbrakompott', 'syltetoy_konserves', 'stk',
    '{"energi_kj":164,"energi_kcal":39,"fett":0,"mettet_fett":0,"karbo":8,"sukker":8,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt; åpnet kjøl', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/syltetoy_konserves/rabarbrakompott-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ROMAN ODINTSOV","fotograf_url":"https://www.pexels.com/@roman-odintsov","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '1e3b71c3-a04e-a198-00af-526bb41eb4ad'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 65, 'ambient', 'seed', 0.150, null
  );

  -- Basilikum fersk (urter_krydder, 35 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '057fd2e7-efaa-4d78-8c57-8d418c250a61', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Basilikum fersk', 'urter_krydder', 'stk',
    '{"energi_kj":97,"energi_kcal":23,"fett":0.6,"mettet_fett":0.1,"karbo":2,"sukker":0.3,"protein":3,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig/lys', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/basilikum-fersk-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Suzy Hazelwood","fotograf_url":"https://www.pexels.com/@suzyhazelwood","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '057fd2e7-efaa-4d78-8c57-8d418c250a61'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 35, 'ambient', 'seed', 0.150, null
  );

  -- Persille fersk (urter_krydder, 29 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '33bde257-9f8f-f0d8-10b0-61bd4118f9c2', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Persille fersk', 'urter_krydder', 'stk',
    '{"energi_kj":135,"energi_kcal":32,"fett":0.8,"mettet_fett":0.1,"karbo":2,"sukker":0.9,"protein":3,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/persille-fersk-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Noemí Jiménez","fotograf_url":"https://www.pexels.com/@noemiji","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '33bde257-9f8f-f0d8-10b0-61bd4118f9c2'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 29, 'ambient', 'seed', 0.150, null
  );

  -- Gressløk fersk (urter_krydder, 32 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'c056f4e5-e249-daf8-87d0-b7a23414ba33', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gressløk fersk', 'urter_krydder', 'stk',
    '{"energi_kj":100,"energi_kcal":24,"fett":0.6,"mettet_fett":0.1,"karbo":1.7,"sukker":1,"protein":2.8,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/gresslok-fersk-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"www.kaboompics.com","fotograf_url":"https://www.pexels.com/@karola-g","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'c056f4e5-e249-daf8-87d0-b7a23414ba33'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 32, 'ambient', 'seed', 0.150, null
  );

  -- Timian tørket (urter_krydder, 49 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'b8f664e0-c288-122d-03e3-e16c8533e2dc', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Timian tørket', 'urter_krydder', 'stk',
    '{"energi_kj":1183,"energi_kcal":285,"fett":7.4,"mettet_fett":2.5,"karbo":26.9,"sukker":1.7,"protein":9.1,"salt":0.1}'::jsonb, '{}'::text[],
    'Tørt/mørkt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/timian-torket-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Awais Mahmood","fotograf_url":"https://www.pexels.com/@awaismo","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'b8f664e0-c288-122d-03e3-e16c8533e2dc'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 49, 'ambient', 'seed', 0.150, null
  );

  -- Dill fersk (urter_krydder, 27 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6f14597a-c9c0-2613-95d0-b00e5b23ec3f', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Dill fersk', 'urter_krydder', 'stk',
    '{"energi_kj":200,"energi_kcal":48,"fett":1,"mettet_fett":0.1,"karbo":4,"sukker":0,"protein":3,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/dill-fersk-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Rachel Claire","fotograf_url":"https://www.pexels.com/@rachel-claire","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '6f14597a-c9c0-2613-95d0-b00e5b23ec3f'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 27, 'ambient', 'seed', 0.150, null
  );

  -- Dill tørket (urter_krydder, 45 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a48faeff-970c-7f9e-d9fa-0554795d3cf4', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Dill tørket', 'urter_krydder', 'stk',
    '{"energi_kj":1303,"energi_kcal":309,"fett":3,"mettet_fett":0.2,"karbo":42,"sukker":3,"protein":19,"salt":0.2}'::jsonb, '{}'::text[],
    'Tørt/mørkt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/dill-torket-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Helena Lopes","fotograf_url":"https://www.pexels.com/@helenalopes","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'a48faeff-970c-7f9e-d9fa-0554795d3cf4'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 45, 'ambient', 'seed', 0.150, null
  );

  -- Mynte fersk (urter_krydder, 33 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '12480956-9842-895e-1c0d-d3a4b383fe2d', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Mynte fersk', 'urter_krydder', 'stk',
    '{"energi_kj":180,"energi_kcal":44,"fett":0.7,"mettet_fett":0.2,"karbo":6,"sukker":0,"protein":3.3,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/mynte-fersk-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"www.kaboompics.com","fotograf_url":"https://www.pexels.com/@karola-g","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '12480956-9842-895e-1c0d-d3a4b383fe2d'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 33, 'ambient', 'seed', 0.150, null
  );

  -- Koriander fersk (urter_krydder, 31 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '027f83a2-15ec-8a06-f9fd-c0131455bf87', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Koriander fersk', 'urter_krydder', 'stk',
    '{"energi_kj":95,"energi_kcal":23,"fett":0.5,"mettet_fett":0,"karbo":1,"sukker":0.9,"protein":2,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/koriander-fersk-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"AS Photography","fotograf_url":"https://www.pexels.com/@asphotography","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '027f83a2-15ec-8a06-f9fd-c0131455bf87'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 31, 'ambient', 'seed', 0.150, null
  );

  -- Urtesalt (urter_krydder, 69 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'fd94bb84-6cbd-bc78-fdd9-8fb6fa26925b', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Urtesalt', 'urter_krydder', 'stk',
    '{"energi_kj":30,"energi_kcal":7,"fett":0.3,"mettet_fett":0,"karbo":1,"sukker":0.5,"protein":1,"salt":85}'::jsonb, '{}'::text[],
    'Tørt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/urtesalt-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Francesco Ungaro","fotograf_url":"https://www.pexels.com/@francesco-ungaro","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'fd94bb84-6cbd-bc78-fdd9-8fb6fa26925b'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 69, 'ambient', 'seed', 0.150, null
  );

  -- Urtete kamille (urter_krydder, 52 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'bcfb0553-51b9-7023-d1fc-8bc92de65cee', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Urtete kamille', 'urter_krydder', 'stk',
    '{"energi_kj":3,"energi_kcal":1,"fett":0,"mettet_fett":0,"karbo":0.2,"sukker":0.1,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/urter_krydder/urtete-kamille-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mateusz Feliksik","fotograf_url":"https://www.pexels.com/@mateusz-feliksik-1896604","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'bcfb0553-51b9-7023-d1fc-8bc92de65cee'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 52, 'ambient', 'seed', 0.150, null
  );

  -- Reddede epler (små/skjeve) (reddet_mat, 22 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'cfdcb50e-29db-920b-c1da-3e6de341e4f7', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddede epler (små/skjeve)', 'reddet_mat', 'kg',
    '{"energi_kj":206,"energi_kcal":49,"fett":0,"mettet_fett":0,"karbo":11,"sukker":10,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig/tørt', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddede-epler-sma-skjeve-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Markus Spiske","fotograf_url":"https://www.pexels.com/@markusspiske","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'cfdcb50e-29db-920b-c1da-3e6de341e4f7'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 22, 'kjøl', 'seed', 0.150, null
  );

  -- Reddede gulrøtter (krokete) (reddet_mat, 19 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2b0278ac-538c-4410-52f0-caefa9c60842', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddede gulrøtter (krokete)', 'reddet_mat', 'kg',
    '{"energi_kj":107,"energi_kcal":25,"fett":0,"mettet_fett":0,"karbo":5,"sukker":5,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddede-gulrotter-krokete-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"FramednFocussed WithLuv","fotograf_url":"https://www.pexels.com/@framednfocussed","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '2b0278ac-538c-4410-52f0-caefa9c60842'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 19, 'kjøl', 'seed', 0.150, null
  );

  -- Reddet brokkoli (kosmetisk) (reddet_mat, 15 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '3f7c4ba9-5950-5efc-fe2c-0c8712545fd9', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddet brokkoli (kosmetisk)', 'reddet_mat', 'stk',
    '{"energi_kj":140,"energi_kcal":34,"fett":0.4,"mettet_fett":0.1,"karbo":4,"sukker":1.7,"protein":2.8,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddet-brokkoli-kosmetisk-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"K","fotograf_url":"https://www.pexels.com/@kelly","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '3f7c4ba9-5950-5efc-fe2c-0c8712545fd9'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 15, 'kjøl', 'seed', 0.150, null
  );

  -- Reddede tomater (sprukne) (reddet_mat, 18 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '0191eceb-a997-7c8a-479d-c0066a14cf52', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddede tomater (sprukne)', 'reddet_mat', 'stk',
    '{"energi_kj":80,"energi_kcal":19,"fett":0.2,"mettet_fett":0,"karbo":3,"sukker":3,"protein":0.9,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddede-tomater-sprukne-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Elizabeth Makes Photos","fotograf_url":"https://www.pexels.com/@elizabeth-makes-photos-43381721","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '0191eceb-a997-7c8a-479d-c0066a14cf52'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 18, 'kjøl', 'seed', 0.150, null
  );

  -- Reddede overmodne bananer (reddet_mat, 12 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '70c39806-732d-22bf-4740-81078dcd5f58', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddede overmodne bananer', 'reddet_mat', 'kg',
    '{"energi_kj":373,"energi_kcal":89,"fett":0.3,"mettet_fett":0.1,"karbo":20,"sukker":17,"protein":1.1,"salt":0}'::jsonb, '{}'::text[],
    'Romtemp', 'Huseby Gård, Tjølling (mottatt overskudd)',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddede-overmodne-bananer-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Engin Akyurt","fotograf_url":"https://www.pexels.com/@enginakyurt","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '70c39806-732d-22bf-4740-81078dcd5f58'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 12, 'kjøl', 'seed', 0.150, null
  );

  -- Gårsdagens grovbrød (reddet_mat, 29 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'ff6964c8-523e-e78d-3d65-acb5a5d4751b', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gårsdagens grovbrød', 'reddet_mat', 'stk',
    '{"energi_kj":996,"energi_kcal":236,"fett":2,"mettet_fett":0.4,"karbo":41,"sukker":3,"protein":8,"salt":1}'::jsonb, array['Gluten', 'Kan inneholde melk/egg']::text[],
    'Tørt', 'Huseby Gård, Tjølling (mottatt fra Dalen Bakeri)',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/garsdagens-grovbrod-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Cup of  Couple","fotograf_url":"https://www.pexels.com/@cup-of-couple","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'ff6964c8-523e-e78d-3d65-acb5a5d4751b'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 29, 'kjøl', 'seed', 0.150, null
  );

  -- Gårsdagens loff (reddet_mat, 25 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '14e6ac42-76ce-0112-d560-65e9e292f711', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Gårsdagens loff', 'reddet_mat', 'stk',
    '{"energi_kj":1084,"energi_kcal":257,"fett":4.6,"mettet_fett":1,"karbo":43.1,"sukker":3,"protein":8.9,"salt":1.1}'::jsonb, array['Gluten', 'Kan inneholde melk']::text[],
    'Tørt', 'Huseby Gård, Tjølling (mottatt fra Dalen Bakeri)',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/garsdagens-loff-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"mali maeder","fotograf_url":"https://www.pexels.com/@mali","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '14e6ac42-76ce-0112-d560-65e9e292f711'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 25, 'kjøl', 'seed', 0.150, null
  );

  -- Reddet eplemost (kort dato) (reddet_mat, 35 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '0d1a4d73-71db-b93c-50f8-8059d30441a2', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddet eplemost (kort dato)', 'reddet_mat', 'l',
    '{"energi_kj":179,"energi_kcal":42,"fett":0.1,"mettet_fett":0,"karbo":10.2,"sukker":10,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddet-eplemost-kort-dato-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"mali maeder","fotograf_url":"https://www.pexels.com/@mali","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '0d1a4d73-71db-b93c-50f8-8059d30441a2'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 35, 'kjøl', 'seed', 0.150, null
  );

  -- Overskuddsegg fra gård (reddet_mat, 3 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '5e5b9fcc-649a-22d5-1934-ef14e3dbeeab', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Overskuddsegg fra gård', 'reddet_mat', 'stk',
    '{"energi_kj":603,"energi_kcal":144,"fett":10,"mettet_fett":2.7,"karbo":0.3,"sukker":0.3,"protein":13,"salt":0.3}'::jsonb, array['Egg']::text[],
    'Kjølig', 'Huseby Gård, Tjølling',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/overskuddsegg-fra-gard-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Cup of  Couple","fotograf_url":"https://www.pexels.com/@cup-of-couple","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '5e5b9fcc-649a-22d5-1934-ef14e3dbeeab'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 3, 'kjøl', 'seed', 0.150, null
  );

  -- Reddet leverpostei (kort dato) (reddet_mat, 24 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd277375e-294e-8553-e96b-a0084d8a92a1', '409f6e64-e9a2-a512-428b-f59cd589c265', 'Reddet leverpostei (kort dato)', 'reddet_mat', 'stk',
    '{"energi_kj":940,"energi_kcal":227,"fett":18.1,"mettet_fett":3.1,"karbo":5.7,"sukker":2,"protein":9.6,"salt":1.5}'::jsonb, array['Melk', 'Kan inneholde hvete']::text[],
    'Kjølig', 'Huseby Gård, Tjølling (mottatt fra Haug Gårdsslakteri)',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/reddet_mat/reddet-leverpostei-kort-dato-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Jonathan Borba","fotograf_url":"https://www.pexels.com/@jonathanborba","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'd277375e-294e-8553-e96b-a0084d8a92a1'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 24, 'kjøl', 'seed', 0.150, null
  );

  -- T29: hentested for Huseby Gård sine partier → «REKO Larvik — Tjøllingvollen»
  update public.parti p
     set hentested = 'REKO Larvik — Tjøllingvollen',
         lokasjon_geo = st_setsrid(st_makepoint(10.116, 59.066), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = '409f6e64-e9a2-a512-428b-f59cd589c265';

  -- ==========================================================
  -- Produsent: Berg Fiskemottak (fisk → fisk@seed.kortreist.test)
  -- T29: Stavern (Larvik-feltet) — hentested «Dampskipskaia, Stavern»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0002-0000-4000-8000-000000000002","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    'a88d4ae3-4697-5d00-203c-d12a79312dba',
    (select id from public.bruker where auth_user_id = '5eed0002-0000-4000-8000-000000000002'),
    'Berg Fiskemottak',
    'Lokalt fiskemottak ved Hardangerfjorden siden 1962.',
    array['Kystfiske', 'Småskala']::text[],
    true,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Stavern',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(10.035, 59.001), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '6a94bf12-6bf8-9acf-f4d7-dfbf7c00f8da', 'produsent', 'a88d4ae3-4697-5d00-203c-d12a79312dba',
    'ksl', 'KSL-DEMO-FISK', (current_date - 30),
    null, 'selvdeklarert'
  );

  -- Torsk, vill (filet) (fisk_sjomat, 219 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'cb213956-5e88-9167-5967-6c32bdfae657', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Torsk, vill (filet)', 'fisk_sjomat', 'kg',
    '{"energi_kj":332,"energi_kcal":79,"fett":1,"mettet_fett":0.1,"karbo":0,"sukker":0,"protein":17.4,"salt":0.2}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/torsk-vill-filet-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nguyen Ngoc Tien","fotograf_url":"https://www.pexels.com/@nguyen-ngoc-tien-1321490019","lisens":"Pexels"}'::jsonb, '{"art":"Torsk","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    'cb213956-5e88-9167-5967-6c32bdfae657'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 219, 'kjøl', 'seed', 0.150, null
  );

  -- Sei (filet) (fisk_sjomat, 149 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9caedb7c-a9ad-cbd2-c1a8-f55457ee0ccf', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Sei (filet)', 'fisk_sjomat', 'kg',
    '{"energi_kj":359,"energi_kcal":85,"fett":1.3,"mettet_fett":0.1,"karbo":0,"sukker":0,"protein":18.3,"salt":0.2}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/sei-filet-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nguyen Ngoc Tien","fotograf_url":"https://www.pexels.com/@nguyen-ngoc-tien-1321490019","lisens":"Pexels"}'::jsonb, '{"art":"Sei","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '9caedb7c-a9ad-cbd2-c1a8-f55457ee0ccf'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 149, 'kjøl', 'seed', 0.150, null
  );

  -- Laks (filet) (fisk_sjomat, 259 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd9e88d0b-14ec-4e4c-c75a-a6a67593ffae', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Laks (filet)', 'fisk_sjomat', 'kg',
    '{"energi_kj":927,"energi_kcal":223,"fett":15.9,"mettet_fett":2.3,"karbo":0,"sukker":0,"protein":19.9,"salt":0.1}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Vestlandet, oppdrett',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/laks-filet-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Przemek Leśniewski","fotograf_url":"https://www.pexels.com/@lesior","lisens":"Pexels"}'::jsonb, '{"art":"Laks","villfanget":false,"fangstomrade":"Vestlandet"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    'd9e88d0b-14ec-4e4c-c75a-a6a67593ffae'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 259, 'kjøl', 'seed', 0.150, null
  );

  -- Ørret (filet) (fisk_sjomat, 239 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '09334821-daff-c604-35c9-d2ebd22d27f8', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Ørret (filet)', 'fisk_sjomat', 'kg',
    '{"energi_kj":693,"energi_kcal":166,"fett":10,"mettet_fett":2,"karbo":0,"sukker":0,"protein":19,"salt":0.1}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Vestlandet, oppdrett',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/orret-filet-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Barnabas Davoti","fotograf_url":"https://www.pexels.com/@barnabas-davoti-31615494","lisens":"Pexels"}'::jsonb, '{"art":"Ørret","villfanget":false,"fangstomrade":"Vestlandet"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '09334821-daff-c604-35c9-d2ebd22d27f8'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 239, 'kjøl', 'seed', 0.150, null
  );

  -- Makrell (fisk_sjomat, 129 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '3b00303f-9f85-448a-f4c6-51d6e432a62a', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Makrell', 'fisk_sjomat', 'kg',
    '{"energi_kj":1185,"energi_kcal":286,"fett":24,"mettet_fett":4.7,"karbo":0,"sukker":0,"protein":17.5,"salt":0.1}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/makrell-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Andreas Berget","fotograf_url":"https://www.pexels.com/@fauske","lisens":"Pexels"}'::jsonb, '{"art":"Makrell","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '3b00303f-9f85-448a-f4c6-51d6e432a62a'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 129, 'kjøl', 'seed', 0.150, null
  );

  -- Sild (filet) (fisk_sjomat, 99 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'ea20ef28-eddd-070f-decb-067c13fe39a1', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Sild (filet)', 'fisk_sjomat', 'kg',
    '{"energi_kj":744,"energi_kcal":179,"fett":12.1,"mettet_fett":2.5,"karbo":0,"sukker":0,"protein":17.4,"salt":0.2}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/sild-filet-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Alexander Shch","fotograf_url":"https://www.pexels.com/@alexander-shch-2155375760","lisens":"Pexels"}'::jsonb, '{"art":"Sild","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    'ea20ef28-eddd-070f-decb-067c13fe39a1'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 99, 'kjøl', 'seed', 0.150, null
  );

  -- Kveite (fisk_sjomat, 349 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '2a914c68-fecd-4867-232f-bef6668a103e', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Kveite', 'fisk_sjomat', 'kg',
    '{"energi_kj":515,"energi_kcal":123,"fett":6.1,"mettet_fett":1,"karbo":0,"sukker":0,"protein":17,"salt":0.2}'::jsonb, array['Fisk']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/kveite-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Marek Piwnicki","fotograf_url":"https://www.pexels.com/@marek-piwnicki-3907296","lisens":"Pexels"}'::jsonb, '{"art":"Kveite","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '2a914c68-fecd-4867-232f-bef6668a103e'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 349, 'kjøl', 'seed', 0.150, null
  );

  -- Reker, kokt (fisk_sjomat, 299 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f307ddca-aa28-78cf-85a7-d882f08d005e', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Reker, kokt', 'fisk_sjomat', 'kg',
    '{"energi_kj":350,"energi_kcal":83,"fett":1.8,"mettet_fett":0.2,"karbo":0,"sukker":0,"protein":16.6,"salt":1.1}'::jsonb, array['Skalldyr']::text[],
    'Kjøl 0–4 °C', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/reker-kokt-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Kindel Media","fotograf_url":"https://www.pexels.com/@kindelmedia","lisens":"Pexels"}'::jsonb, '{"art":"Reker","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    'f307ddca-aa28-78cf-85a7-d882f08d005e'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 299, 'kjøl', 'seed', 0.150, null
  );

  -- Blåskjell (fisk_sjomat, 89 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '97cb8b5e-21d9-cfd6-86fa-0ecd1e17c74a', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Blåskjell', 'fisk_sjomat', 'kg',
    '{"energi_kj":309,"energi_kcal":73,"fett":2,"mettet_fett":0.4,"karbo":0,"sukker":0,"protein":13.8,"salt":0.8}'::jsonb, array['Bløtdyr']::text[],
    'Kjøl, levende', 'Hardangerfjorden, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/blaskjell-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Raul Ling","fotograf_url":"https://www.pexels.com/@raulling","lisens":"Pexels"}'::jsonb, '{"art":"Blåskjell","villfanget":true,"fangstomrade":"Hardangerfjorden"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '97cb8b5e-21d9-cfd6-86fa-0ecd1e17c74a'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 89, 'kjøl', 'seed', 0.150, null
  );

  -- Kongekrabbe, kokt (fisk_sjomat, 549 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '51be7808-765e-bfb9-71cc-ee632f63668a', 'a88d4ae3-4697-5d00-203c-d12a79312dba', 'Kongekrabbe, kokt', 'fisk_sjomat', 'kg',
    '{"energi_kj":315,"energi_kcal":75,"fett":1.4,"mettet_fett":0.1,"karbo":0,"sukker":0,"protein":15.5,"salt":1}'::jsonb, array['Skalldyr']::text[],
    'Kjøl/frys', 'Barentshavet, villfanget',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/fisk_sjomat/kongekrabbe-kokt-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"withatices ‏‏‏‏‏‏‏‏","fotograf_url":"https://www.pexels.com/@withatices-109306667","lisens":"Pexels"}'::jsonb, '{"art":"Kongekrabbe","villfanget":true,"fangstomrade":"Barentshavet"}'::jsonb || jsonb_build_object('fangstdato', (current_date - 2)::text)
  );
  perform public.pakk_signer_hendelse_a(
    '51be7808-765e-bfb9-71cc-ee632f63668a'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 549, 'kjøl', 'seed', 0.150, null
  );

  -- T29: hentested for Berg Fiskemottak sine partier → «Dampskipskaia, Stavern»
  update public.parti p
     set hentested = 'Dampskipskaia, Stavern',
         lokasjon_geo = st_setsrid(st_makepoint(10.035, 59.001), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = 'a88d4ae3-4697-5d00-203c-d12a79312dba';

  -- ==========================================================
  -- Produsent: Haug Gårdsslakteri (kjott → kjott@seed.kortreist.test)
  -- T29: Helgeroa (Larvik-feltet) — hentested «REKO Larvik — Helgeroa»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0003-0000-4000-8000-000000000003","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    '4ded4191-8891-e3c1-67c4-7eccc327229a',
    (select id from public.bruker where auth_user_id = '5eed0003-0000-4000-8000-000000000003'),
    'Haug Gårdsslakteri',
    'Gårdsslakteri med fokus på dyrevelferd og lokale raser. Korte transporter, ro før slakt.',
    array['Dyrevelferd', 'Lokal rase']::text[],
    true,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Helgeroa',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(9.86, 58.99), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '8b5a8d49-0c12-efa9-9efa-d83504ea6834', 'produsent', '4ded4191-8891-e3c1-67c4-7eccc327229a',
    'ksl', 'KSL-DEMO-KJOTT', (current_date - 30),
    null, 'selvdeklarert'
  );

  -- Lammelår (kjott, 229 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'b143f3e6-42c9-62c0-5dde-6096c33067a1', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Lammelår', 'kjott', 'kg',
    '{"energi_kj":567,"energi_kcal":135,"fett":6.1,"mettet_fett":2.8,"karbo":0.1,"sukker":0.1,"protein":20,"salt":0.2}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/lammelar-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Satmar  Meats","fotograf_url":"https://www.pexels.com/@satmar-meats-2152826192","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'b143f3e6-42c9-62c0-5dde-6096c33067a1'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 229, 'kjøl', 'seed', 0.150, null
  );

  -- Pinnekjøtt (kjott, 319 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '91f9eb0c-6d6d-4cc9-395a-b1a8e50de0b0', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Pinnekjøtt', 'kjott', 'kg',
    '{"energi_kj":951,"energi_kcal":229,"fett":17.5,"mettet_fett":8.5,"karbo":0.1,"sukker":0.1,"protein":17.8,"salt":0.2}'::jsonb, '{}'::text[],
    'Kjøl; vannes ut', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/pinnekjott-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '91f9eb0c-6d6d-4cc9-395a-b1a8e50de0b0'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 319, 'kjøl', 'seed', 0.150, null
  );

  -- Storfe entrecôte (kjott, 189 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a0f53abf-f494-dcef-677f-e459753264b2', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Storfe entrecôte', 'kjott', 'stk',
    '{"energi_kj":776,"energi_kcal":186,"fett":11.5,"mettet_fett":5.6,"karbo":0,"sukker":0,"protein":20.6,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/storfe-entrecote-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Jose  Fagundes","fotograf_url":"https://www.pexels.com/@jose-fagundes-161733207","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'a0f53abf-f494-dcef-677f-e459753264b2'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 189, 'kjøl', 'seed', 0.150, null
  );

  -- Kjøttdeig storfe 14 % (kjott, 89 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f794fe47-7e6a-51b6-6293-ebf4a66e2bbe', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Kjøttdeig storfe 14 %', 'kjott', 'stk',
    '{"energi_kj":814,"energi_kcal":195,"fett":13.7,"mettet_fett":6.7,"karbo":0,"sukker":0,"protein":17.9,"salt":1.1}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/kjottdeig-storfe-14-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Barbara Barbosa","fotograf_url":"https://www.pexels.com/@barbara-barbosa-2859157","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'f794fe47-7e6a-51b6-6293-ebf4a66e2bbe'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 89, 'kjøl', 'seed', 0.150, null
  );

  -- Svinekoteletter (nakke) (kjott, 119 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'cf37125f-6c34-f69c-7afd-12b10741d184', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Svinekoteletter (nakke)', 'kjott', 'stk',
    '{"energi_kj":857,"energi_kcal":206,"fett":14.8,"mettet_fett":5.3,"karbo":0.1,"sukker":0.1,"protein":18.3,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/svinekoteletter-nakke-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'cf37125f-6c34-f69c-7afd-12b10741d184'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 119, 'kjøl', 'seed', 0.150, null
  );

  -- Reinsdyrstek (vilt) (kjott, 449 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '54092535-55a4-8005-8dc2-75225aaf7d19', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Reinsdyrstek (vilt)', 'kjott', 'kg',
    '{"energi_kj":451,"energi_kcal":107,"fett":1.8,"mettet_fett":0.7,"karbo":0,"sukker":0,"protein":22.6,"salt":0.2}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Finnmark, vilt',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/reinsdyrstek-vilt-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Denniz Futalan","fotograf_url":"https://www.pexels.com/@denniz-futalan-339724","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '54092535-55a4-8005-8dc2-75225aaf7d19'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 449, 'kjøl', 'seed', 0.150, null
  );

  -- Elgstek (vilt) (kjott, 399 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '91749b99-6117-2964-8b9a-e50822b3f973', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Elgstek (vilt)', 'kjott', 'kg',
    '{"energi_kj":424,"energi_kcal":100,"fett":1.3,"mettet_fett":0.4,"karbo":0,"sukker":0,"protein":22.1,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Telemark, vilt',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/elgstek-vilt-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mario Amé","fotograf_url":"https://www.pexels.com/@imperioame","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '91749b99-6117-2964-8b9a-e50822b3f973'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 399, 'kjøl', 'seed', 0.150, null
  );

  -- Kyllingfilet (kjott, 129 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '899de172-70c8-610a-d91c-ba9ec56b544b', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Kyllingfilet', 'kjott', 'stk',
    '{"energi_kj":467,"energi_kcal":111,"fett":2.1,"mettet_fett":0.5,"karbo":0,"sukker":0,"protein":23,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/kyllingfilet-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '899de172-70c8-610a-d91c-ba9ec56b544b'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 129, 'kjøl', 'seed', 0.150, null
  );

  -- Hjortefilet (vilt) (kjott, 489 kr/kg)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '267863d1-3c80-d40d-6dac-b895ed2fdcf2', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Hjortefilet (vilt)', 'kjott', 'kg',
    '{"energi_kj":451,"energi_kcal":107,"fett":1.8,"mettet_fett":0.7,"karbo":0,"sukker":0,"protein":22.6,"salt":0.2}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Telemark, vilt',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/hjortefilet-vilt-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Samuel Devantier","fotograf_url":"https://www.pexels.com/@samuel-devantier-3866455","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '267863d1-3c80-d40d-6dac-b895ed2fdcf2'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 489, 'kjøl', 'seed', 0.150, null
  );

  -- Lammekarbonadedeig (kjott, 99 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '8274ced0-8d19-4fe9-4a61-5cce480d460d', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Lammekarbonadedeig', 'kjott', 'stk',
    '{"energi_kj":567,"energi_kcal":135,"fett":6.1,"mettet_fett":2.8,"karbo":0.1,"sukker":0.1,"protein":20,"salt":0.2}'::jsonb, '{}'::text[],
    'Kjøl/frys', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/kjott/lammekarbonadedeig-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anna Shvets","fotograf_url":"https://www.pexels.com/@shvetsa","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '8274ced0-8d19-4fe9-4a61-5cce480d460d'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 99, 'kjøl', 'seed', 0.150, null
  );

  -- Fenalår (palegg_spekevarer, 129 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '74177329-9db0-5253-d727-ab36324347b4', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Fenalår', 'palegg_spekevarer', 'stk',
    '{"energi_kj":1098,"energi_kcal":263,"fett":16.8,"mettet_fett":6.7,"karbo":0,"sukker":0,"protein":28,"salt":8}'::jsonb, '{}'::text[],
    'Kjølig/tørt', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/fenalar-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Julia Filirovska","fotograf_url":"https://www.pexels.com/@filirovska","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '74177329-9db0-5253-d727-ab36324347b4'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 129, 'kjøl', 'seed', 0.150, null
  );

  -- Spekeskinke (palegg_spekevarer, 99 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'df51f5b0-46a9-3206-3e48-be480216d980', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Spekeskinke', 'palegg_spekevarer', 'stk',
    '{"energi_kj":850,"energi_kcal":203,"fett":9.2,"mettet_fett":3,"karbo":0,"sukker":0,"protein":30,"salt":7.6}'::jsonb, '{}'::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/spekeskinke-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Julia Filirovska","fotograf_url":"https://www.pexels.com/@filirovska","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'df51f5b0-46a9-3206-3e48-be480216d980'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 99, 'kjøl', 'seed', 0.150, null
  );

  -- Morrpølse/spekepølse (palegg_spekevarer, 119 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'c274aba2-f04e-5357-ed14-c9f4106cc41e', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Morrpølse/spekepølse', 'palegg_spekevarer', 'stk',
    '{"energi_kj":1775,"energi_kcal":429,"fett":39,"mettet_fett":14,"karbo":1,"sukker":0.5,"protein":17,"salt":4}'::jsonb, array['Kan inneholde soya/melk']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/morrpolse-spekepolse-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Vilnis Husko","fotograf_url":"https://www.pexels.com/@vhusko","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'c274aba2-f04e-5357-ed14-c9f4106cc41e'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 119, 'kjøl', 'seed', 0.150, null
  );

  -- Spesialsalami norsk (palegg_spekevarer, 109 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '7b91233b-6899-a60f-6476-fe9583b83efa', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Spesialsalami norsk', 'palegg_spekevarer', 'stk',
    '{"energi_kj":1775,"energi_kcal":429,"fett":39,"mettet_fett":14,"karbo":1,"sukker":0.5,"protein":17,"salt":4}'::jsonb, array['Kan inneholde soya/melk']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/spesialsalami-norsk-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Nadine Ginzel","fotograf_url":"https://www.pexels.com/@nadine-ginzel-80607840","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '7b91233b-6899-a60f-6476-fe9583b83efa'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 109, 'kjøl', 'seed', 0.150, null
  );

  -- Servelat (palegg_spekevarer, 65 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'efdef6e4-43fd-f768-9071-fe694a77ee99', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Servelat', 'palegg_spekevarer', 'stk',
    '{"energi_kj":824,"energi_kcal":198,"fett":14,"mettet_fett":5,"karbo":7,"sukker":2,"protein":9,"salt":2.4}'::jsonb, array['Kan inneholde melk/soya']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/servelat-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Julia Filirovska","fotograf_url":"https://www.pexels.com/@filirovska","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'efdef6e4-43fd-f768-9071-fe694a77ee99'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 65, 'kjøl', 'seed', 0.150, null
  );

  -- Leverpostei ovnsbakt (palegg_spekevarer, 49 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6ef0bb99-eca2-2045-434d-85e236e0464b', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Leverpostei ovnsbakt', 'palegg_spekevarer', 'stk',
    '{"energi_kj":940,"energi_kcal":227,"fett":18.1,"mettet_fett":3.1,"karbo":5.7,"sukker":2,"protein":9.6,"salt":1.5}'::jsonb, array['Melk', 'Kan inneholde hvete']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/leverpostei-ovnsbakt-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Julia Filirovska","fotograf_url":"https://www.pexels.com/@filirovska","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '6ef0bb99-eca2-2045-434d-85e236e0464b'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 49, 'kjøl', 'seed', 0.150, null
  );

  -- Leverpostei fersk (palegg_spekevarer, 59 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '59f419ff-e9f4-d3c0-d431-5bd476166b84', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Leverpostei fersk', 'palegg_spekevarer', 'stk',
    '{"energi_kj":900,"energi_kcal":215,"fett":18,"mettet_fett":6,"karbo":3,"sukker":1,"protein":11,"salt":1.3}'::jsonb, array['Melk', 'Kan inneholde hvete']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/leverpostei-fersk-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Julia Filirovska","fotograf_url":"https://www.pexels.com/@filirovska","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '59f419ff-e9f4-d3c0-d431-5bd476166b84'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 59, 'kjøl', 'seed', 0.150, null
  );

  -- Kaviar (polarkaviar) (palegg_spekevarer, 45 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '09917ae3-de69-5e1c-1890-f837a786bbfb', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Kaviar (polarkaviar)', 'palegg_spekevarer', 'stk',
    '{"energi_kj":1859,"energi_kcal":450,"fett":43,"mettet_fett":6,"karbo":7,"sukker":6,"protein":8,"salt":4.3}'::jsonb, array['Fisk', 'Egg']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/kaviar-polarkaviar-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Yuen Tou  Zan","fotograf_url":"https://www.pexels.com/@tochtliyeung1996","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '09917ae3-de69-5e1c-1890-f837a786bbfb'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 45, 'kjøl', 'seed', 0.150, null
  );

  -- Kaviar av lodderogn (palegg_spekevarer, 79 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd6331407-93e5-cba3-c013-61f10a8dda0a', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Kaviar av lodderogn', 'palegg_spekevarer', 'stk',
    '{"energi_kj":457,"energi_kcal":109,"fett":5,"mettet_fett":1,"karbo":0,"sukker":0,"protein":14,"salt":5.4}'::jsonb, array['Fisk']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/kaviar-av-lodderogn-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Tito Zzzz","fotograf_url":"https://www.pexels.com/@tizzy","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'd6331407-93e5-cba3-c013-61f10a8dda0a'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 79, 'kjøl', 'seed', 0.150, null
  );

  -- Sylte (palegg_spekevarer, 89 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'c9bfd578-fe05-90c6-06e1-9ebda7f2e278', '4ded4191-8891-e3c1-67c4-7eccc327229a', 'Sylte', 'palegg_spekevarer', 'stk',
    '{"energi_kj":824,"energi_kcal":198,"fett":14,"mettet_fett":5,"karbo":7,"sukker":2,"protein":9,"salt":2.4}'::jsonb, array['Kan inneholde melk/soya']::text[],
    'Kjølig', 'Haug gård, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/palegg_spekevarer/sylte-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anthony Rahayel","fotograf_url":"https://www.pexels.com/@anthony-rahayel-125801377","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'c9bfd578-fe05-90c6-06e1-9ebda7f2e278'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 89, 'kjøl', 'seed', 0.150, null
  );

  -- T29: hentested for Haug Gårdsslakteri sine partier → «REKO Larvik — Helgeroa»
  update public.parti p
     set hentested = 'REKO Larvik — Helgeroa',
         lokasjon_geo = st_setsrid(st_makepoint(9.86, 58.99), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = '4ded4191-8891-e3c1-67c4-7eccc327229a';

  -- ==========================================================
  -- Produsent: Lia Gårdsysteri (meieri → meieri@seed.kortreist.test)
  -- T29: Hvarnes (Larvik-feltet) — hentested «REKO Larvik — Hvarnes»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0004-0000-4000-8000-000000000004","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    '45bf790f-92b4-6f54-924c-ab9b608bdef6',
    (select id from public.bruker where auth_user_id = '5eed0004-0000-4000-8000-000000000004'),
    'Lia Gårdsysteri',
    'Lite gårdsysteri som tar imot melk fra fem nærliggende gårder og foredler til ost, smør og rømme.',
    array['Håndverksmeieri', 'Kortreist']::text[],
    true,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Hvarnes',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(9.93, 59.32), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '4f280c24-5eb9-16d1-1068-a4ac405e8767', 'produsent', '45bf790f-92b4-6f54-924c-ab9b608bdef6',
    'ksl', 'KSL-DEMO-MEIERI', (current_date - 30),
    null, 'selvdeklarert'
  );

  -- Helmelk (meieri_ost, 32 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '03152b7d-de3c-3b83-0374-c8a7ebe9408c', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Helmelk', 'meieri_ost', 'l',
    '{"energi_kj":267,"energi_kcal":64,"fett":3.6,"mettet_fett":2.3,"karbo":4.5,"sukker":4.5,"protein":3.4,"salt":0.1}'::jsonb, array['Melk']::text[],
    'Kjøl ~4 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/helmelk-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '03152b7d-de3c-3b83-0374-c8a7ebe9408c'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 32, 'kjøl', 'seed', 0.150, null
  );

  -- Lettmelk (meieri_ost, 30 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'c56f52b6-34d2-5f5a-62cb-8c5c91473b6a', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Lettmelk', 'meieri_ost', 'l',
    '{"energi_kj":166,"energi_kcal":39,"fett":0.8,"mettet_fett":0.5,"karbo":4.5,"sukker":4.5,"protein":3.6,"salt":0.1}'::jsonb, array['Melk']::text[],
    'Kjøl ~4 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/lettmelk-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anna Shvets","fotograf_url":"https://www.pexels.com/@shvetsa","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'c56f52b6-34d2-5f5a-62cb-8c5c91473b6a'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 30, 'kjøl', 'seed', 0.150, null
  );

  -- Yoghurt naturell (meieri_ost, 45 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'b98719c9-2639-327d-9fe9-6886ea35f8b6', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Yoghurt naturell', 'meieri_ost', 'stk',
    '{"energi_kj":289,"energi_kcal":69,"fett":3.4,"mettet_fett":2.2,"karbo":5,"sukker":5,"protein":4,"salt":0.1}'::jsonb, array['Melk']::text[],
    'Kjøl ~4 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/yoghurt-naturell-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Mark Stebnicki","fotograf_url":"https://www.pexels.com/@nc-farm-bureau-mark","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'b98719c9-2639-327d-9fe9-6886ea35f8b6'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 45, 'kjøl', 'seed', 0.150, null
  );

  -- Seterrømme 35 % (meieri_ost, 49 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'caa80efb-adb9-c965-86bf-8485c3bbe2b4', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Seterrømme 35 %', 'meieri_ost', 'stk',
    '{"energi_kj":1378,"energi_kcal":335,"fett":35,"mettet_fett":22.2,"karbo":2.9,"sukker":2.9,"protein":2,"salt":0.1}'::jsonb, array['Melk']::text[],
    'Kjøl ~4 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/seterromme-35-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anna Shvets","fotograf_url":"https://www.pexels.com/@shvetsa","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'caa80efb-adb9-c965-86bf-8485c3bbe2b4'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 49, 'kjøl', 'seed', 0.150, null
  );

  -- Meierismør (meieri_ost, 79 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '5ccb7338-6bda-9f23-ed26-0d9eb358f6aa', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Meierismør', 'meieri_ost', 'stk',
    '{"energi_kj":3060,"energi_kcal":744,"fett":82,"mettet_fett":52,"karbo":0.5,"sukker":0.5,"protein":1,"salt":1.1}'::jsonb, array['Melk']::text[],
    'Kjøl', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/meierismor-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Joerg Mangelsen","fotograf_url":"https://www.pexels.com/@joerg-mangelsen-337913024","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '5ccb7338-6bda-9f23-ed26-0d9eb358f6aa'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 79, 'kjøl', 'seed', 0.150, null
  );

  -- Brunost Gudbrandsdalen (meieri_ost, 119 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'c59a5f52-512b-9cd9-72d5-4536c25244bd', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Brunost Gudbrandsdalen', 'meieri_ost', 'stk',
    '{"energi_kj":1716,"energi_kcal":412,"fett":28,"mettet_fett":17.7,"karbo":30,"sukker":30,"protein":10,"salt":0.8}'::jsonb, array['Melk']::text[],
    'Kjøl', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/brunost-gudbrandsdalen-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Sebastian Luna","fotograf_url":"https://www.pexels.com/@sebastian-luna-736234668","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'c59a5f52-512b-9cd9-72d5-4536c25244bd'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 119, 'kjøl', 'seed', 0.150, null
  );

  -- Norvegia gulost (meieri_ost, 109 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '3b4d7ba7-2f57-5d73-a7f4-4c3f5f9a75ee', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Norvegia gulost', 'meieri_ost', 'stk',
    '{"energi_kj":1458,"energi_kcal":351,"fett":27,"mettet_fett":17.1,"karbo":0,"sukker":0,"protein":27,"salt":1.2}'::jsonb, array['Melk']::text[],
    'Kjøl', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/norvegia-gulost-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Ana Belén González Hernández","fotograf_url":"https://www.pexels.com/@ana-belen-gonzalez-hernandez-742240489","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '3b4d7ba7-2f57-5d73-a7f4-4c3f5f9a75ee'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 109, 'kjøl', 'seed', 0.150, null
  );

  -- Jarlsberg gulost (meieri_ost, 115 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '45468e97-bb85-47a3-0ac9-961ac99cc9e9', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Jarlsberg gulost', 'meieri_ost', 'stk',
    '{"energi_kj":1458,"energi_kcal":351,"fett":27,"mettet_fett":17.1,"karbo":0,"sukker":0,"protein":27,"salt":1.1}'::jsonb, array['Melk']::text[],
    'Kjøl', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/jarlsberg-gulost-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Magda Ehlers","fotograf_url":"https://www.pexels.com/@magda-ehlers-pexels","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '45468e97-bb85-47a3-0ac9-961ac99cc9e9'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 115, 'kjøl', 'seed', 0.150, null
  );

  -- Gårdsis fløte/vanilje (meieri_ost, 99 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f6360fdd-2528-3613-22f9-3a9dac5a2398', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Gårdsis fløte/vanilje', 'meieri_ost', 'stk',
    '{"energi_kj":744,"energi_kcal":178,"fett":9.2,"mettet_fett":5.8,"karbo":20,"sukker":19.7,"protein":3.8,"salt":0.1}'::jsonb, array['Melk', 'Egg']::text[],
    'Frys −18 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/gardsis-flote-vanilje-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Theo Graber","fotograf_url":"https://www.pexels.com/@theo-graber-101150441","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'f6360fdd-2528-3613-22f9-3a9dac5a2398'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 99, 'kjøl', 'seed', 0.150, null
  );

  -- Kremfløte 37 % (meieri_ost, 39 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'b9cd4c62-ac60-2eac-17c4-0c88b3b61677', '45bf790f-92b4-6f54-924c-ab9b608bdef6', 'Kremfløte 37 %', 'meieri_ost', 'stk',
    '{"energi_kj":1452,"energi_kcal":353,"fett":37,"mettet_fett":23.4,"karbo":2.9,"sukker":2.9,"protein":2,"salt":0.1}'::jsonb, array['Melk']::text[],
    'Kjøl ~4 °C', 'Lia gårdsysteri, Gudbrandsdalen',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/meieri_ost/kremflote-37-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anna Shvets","fotograf_url":"https://www.pexels.com/@shvetsa","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'b9cd4c62-ac60-2eac-17c4-0c88b3b61677'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 39, 'kjøl', 'seed', 0.150, null
  );

  -- T29: hentested for Lia Gårdsysteri sine partier → «REKO Larvik — Hvarnes»
  update public.parti p
     set hentested = 'REKO Larvik — Hvarnes',
         lokasjon_geo = st_setsrid(st_makepoint(9.93, 59.32), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = '45bf790f-92b4-6f54-924c-ab9b608bdef6';

  -- ==========================================================
  -- Produsent: Dalen Bakeri & Mølle (bakeri → bakeri@seed.kortreist.test)
  -- T29: Kvelde (Larvik-feltet) — hentested «REKO Larvik — Kvelde»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0005-0000-4000-8000-000000000005","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    '22bdb639-497b-b358-fb8e-d819a1bc58bd',
    (select id from public.bruker where auth_user_id = '5eed0005-0000-4000-8000-000000000005'),
    'Dalen Bakeri & Mølle',
    'Vannmølle og bakeri i samme bygg. Vi maler kornet samme dag som vi baker brødet.',
    array['Egen mølle', 'Surdeig']::text[],
    true,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Kvelde',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(10.001, 59.232), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    'e1295a62-5c84-3ee5-59d3-25dc315e1174', 'produsent', '22bdb639-497b-b358-fb8e-d819a1bc58bd',
    'ksl', 'KSL-DEMO-BAKERI', (current_date - 30),
    null, 'selvdeklarert'
  );

  -- Grovbrød (75–100 %) (bakst_korn, 59 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9081e1a5-548b-1436-7d4a-e26036ece70a', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Grovbrød (75–100 %)', 'bakst_korn', 'stk',
    '{"energi_kj":996,"energi_kcal":236,"fett":2,"mettet_fett":0.4,"karbo":41,"sukker":2,"protein":8,"salt":1}'::jsonb, array['Gluten (hvete)']::text[],
    'Romtemp/frys', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/grovbrod-75-100-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Clem Onojeghuo","fotograf_url":"https://www.pexels.com/@conojeghuo","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '9081e1a5-548b-1436-7d4a-e26036ece70a'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 59, 'ambient', 'seed', 0.150, null
  );

  -- Loff (0–25 %) (bakst_korn, 49 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '082283f4-6ecf-f6e0-2785-7d47e9b92975', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Loff (0–25 %)', 'bakst_korn', 'stk',
    '{"energi_kj":1012,"energi_kcal":240,"fett":2,"mettet_fett":0.4,"karbo":42,"sukker":3,"protein":8,"salt":1}'::jsonb, array['Gluten (hvete)']::text[],
    'Romtemp/frys', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/loff-0-25-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Lauren Heaton","fotograf_url":"https://www.pexels.com/@lauren-heaton-76106296","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '082283f4-6ecf-f6e0-2785-7d47e9b92975'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 49, 'ambient', 'seed', 0.150, null
  );

  -- Surdeigsbrød (75 % sammalt) (bakst_korn, 79 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '289f0ac3-c105-44b2-42f7-aacaacb78fa9', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Surdeigsbrød (75 % sammalt)', 'bakst_korn', 'stk',
    '{"energi_kj":982,"energi_kcal":232,"fett":1.3,"mettet_fett":0.2,"karbo":42,"sukker":1,"protein":9.2,"salt":1}'::jsonb, array['Gluten (hvete)']::text[],
    'Romtemp/frys', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/surdeigsbrod-75-sammalt-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Daniel Dan","fotograf_url":"https://www.pexels.com/@daniel-dan-47825192","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '289f0ac3-c105-44b2-42f7-aacaacb78fa9'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 79, 'ambient', 'seed', 0.150, null
  );

  -- Knekkebrød rug (bakst_korn, 55 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a5dadddd-42bb-245d-010f-bfb3895cf7cc', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Knekkebrød rug', 'bakst_korn', 'stk',
    '{"energi_kj":1299,"energi_kcal":308,"fett":1,"mettet_fett":0.3,"karbo":55,"sukker":1,"protein":9,"salt":0.9}'::jsonb, array['Gluten (rug)']::text[],
    'Tørt', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/knekkebrod-rug-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Yasin Onuş","fotograf_url":"https://www.pexels.com/@yasin-onus-520099596","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'a5dadddd-42bb-245d-010f-bfb3895cf7cc'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 55, 'ambient', 'seed', 0.150, null
  );

  -- Flatbrød (bakst_korn, 45 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '74b2fbbf-bbfc-ab46-cc98-8d30510568e5', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Flatbrød', 'bakst_korn', 'stk',
    '{"energi_kj":1359,"energi_kcal":322,"fett":2,"mettet_fett":0.4,"karbo":57,"sukker":1,"protein":10,"salt":1.2}'::jsonb, array['Gluten']::text[],
    'Tørt', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/flatbrod-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Gustavo Fring","fotograf_url":"https://www.pexels.com/@gustavo-fring","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '74b2fbbf-bbfc-ab46-cc98-8d30510568e5'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 45, 'ambient', 'seed', 0.150, null
  );

  -- Potetlefse/lompe (bakst_korn, 42 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'dfa5b3e8-92b9-7f2d-7460-39a00d18150a', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Potetlefse/lompe', 'bakst_korn', 'stk',
    '{"energi_kj":696,"energi_kcal":164,"fett":0.4,"mettet_fett":0.1,"karbo":33.9,"sukker":1.9,"protein":4.8,"salt":0.8}'::jsonb, array['Gluten']::text[],
    'Kjøl/frys', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/potetlefse-lompe-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"hissetmehurriyeti","fotograf_url":"https://www.pexels.com/@hissetmehurriyeti-47135946","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'dfa5b3e8-92b9-7f2d-7460-39a00d18150a'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 42, 'ambient', 'seed', 0.150, null
  );

  -- Vafler (med egg) (bakst_korn, 25 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '40cc0411-f109-931e-d648-fc87802e55db', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Vafler (med egg)', 'bakst_korn', 'stk',
    '{"energi_kj":892,"energi_kcal":212,"fett":8.5,"mettet_fett":2.7,"karbo":26,"sukker":6.9,"protein":7.3,"salt":0.5}'::jsonb, array['Gluten', 'Egg', 'Melk']::text[],
    'Romtemp/frys', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/vafler-med-egg-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Gamroth Joerg","fotograf_url":"https://www.pexels.com/@insideportugal","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '40cc0411-f109-931e-d648-fc87802e55db'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 25, 'ambient', 'seed', 0.150, null
  );

  -- Havregryn (bakst_korn, 39 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '395e7564-cfbc-e372-004d-758aa4cca705', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Havregryn', 'bakst_korn', 'stk',
    '{"energi_kj":1553,"energi_kcal":369,"fett":6.7,"mettet_fett":1.2,"karbo":57.2,"sukker":1,"protein":14.1,"salt":0}'::jsonb, array['Gluten (havre)']::text[],
    'Tørt', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/havregryn-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Yasin Onuş","fotograf_url":"https://www.pexels.com/@yasin-onus-520099596","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '395e7564-cfbc-e372-004d-758aa4cca705'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 39, 'ambient', 'seed', 0.150, null
  );

  -- Hvetemel siktet (bakst_korn, 35 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '10f73185-ac06-b273-5ad5-210e280e5424', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Hvetemel siktet', 'bakst_korn', 'stk',
    '{"energi_kj":1451,"energi_kcal":343,"fett":1,"mettet_fett":0.2,"karbo":68,"sukker":0.8,"protein":12,"salt":0}'::jsonb, array['Gluten (hvete)']::text[],
    'Tørt', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/hvetemel-siktet-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"wal_ 172619","fotograf_url":"https://www.pexels.com/@wal_-172619-2156618639","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '10f73185-ac06-b273-5ad5-210e280e5424'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 35, 'ambient', 'seed', 0.150, null
  );

  -- Sammalt hvetemel grovt (bakst_korn, 38 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '6084fbb8-e2cb-f02e-ed62-c96e8273bf21', '22bdb639-497b-b358-fb8e-d819a1bc58bd', 'Sammalt hvetemel grovt', 'bakst_korn', 'stk',
    '{"energi_kj":1392,"energi_kcal":330,"fett":2,"mettet_fett":0.3,"karbo":57,"sukker":1,"protein":13,"salt":0}'::jsonb, array['Gluten (hvete)']::text[],
    'Tørt', 'Dalen Bakeri & Mølle',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/bakst_korn/sammalt-hvetemel-grovt-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"freestocks.org","fotograf_url":"https://www.pexels.com/@freestocks","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '6084fbb8-e2cb-f02e-ed62-c96e8273bf21'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 38, 'ambient', 'seed', 0.150, null
  );

  -- T29: hentested for Dalen Bakeri & Mølle sine partier → «REKO Larvik — Kvelde»
  update public.parti p
     set hentested = 'REKO Larvik — Kvelde',
         lokasjon_geo = st_setsrid(st_makepoint(10.001, 59.232), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = '22bdb639-497b-b358-fb8e-d819a1bc58bd';

  -- ==========================================================
  -- Produsent: Fjell Gårdsdrikke (drikke → drikke@seed.kortreist.test)
  -- T29: Larvik (Larvik-feltet) — hentested «REKO Larvik — Larvik torg»
  -- ==========================================================
  perform set_config('request.jwt.claims', '{"sub":"5eed0006-0000-4000-8000-000000000006","role":"authenticated"}', false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    'a56b5a39-53e5-3ea0-4793-3f3405c86523',
    (select id from public.bruker where auth_user_id = '5eed0006-0000-4000-8000-000000000006'),
    'Fjell Gårdsdrikke',
    'Vi presser, gjærer og fermenterer drikke av lokal frukt og bær. Ingen tilsatt sukker.',
    array['Småskala', 'Naturlig fermentering']::text[],
    true,
    true,
    '{A,B,E}'::text[],
    'aktiv',
    'Larvik',
    'a5b8c094-f149-4d28-837b-1698aa322540',
    st_setsrid(st_makepoint(10.029, 59.054), 4326)::geography
  );
  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '6e19507d-9d7a-3820-702c-d0d3a577f3d8', 'produsent', 'a56b5a39-53e5-3ea0-4793-3f3405c86523',
    'ksl', 'KSL-DEMO-DRIKKE', (current_date - 30),
    null, 'selvdeklarert'
  );

  -- Gårdseplemost naturell (drikke, 65 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'e9efdb9c-4058-5f43-93e9-e7f1f3183c30', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Gårdseplemost naturell', 'drikke', 'l',
    '{"energi_kj":179,"energi_kcal":42,"fett":0.1,"mettet_fett":0,"karbo":10.2,"sukker":10,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/gardseplemost-naturell-01.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Timur Weber","fotograf_url":"https://www.pexels.com/@timur-weber","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'e9efdb9c-4058-5f43-93e9-e7f1f3183c30'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 65, 'ambient', 'seed', 0.150, null
  );

  -- Alkoholfri eplecider (drikke, 49 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '1f2d3321-53ac-48c6-347b-5e96cfcfce47', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Alkoholfri eplecider', 'drikke', 'l',
    '{"energi_kj":179,"energi_kcal":42,"fett":0.1,"mettet_fett":0,"karbo":10,"sukker":10,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/alkoholfri-eplecider-02.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Snappr","fotograf_url":"https://www.pexels.com/@snappr","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '1f2d3321-53ac-48c6-347b-5e96cfcfce47'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 49, 'ambient', 'seed', 0.150, null
  );

  -- Solbærsaft drikkeklar (drikke, 89 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a371dfcb-b4c6-5fb7-f896-03188e12152c', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Solbærsaft drikkeklar', 'drikke', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16,"sukker":16,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/solbaersaft-drikkeklar-03.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"ROMAN ODINTSOV","fotograf_url":"https://www.pexels.com/@roman-odintsov","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'a371dfcb-b4c6-5fb7-f896-03188e12152c'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 89, 'ambient', 'seed', 0.150, null
  );

  -- Bringebærsaft drikkeklar (drikke, 85 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'a139bad8-8217-8a3b-c261-9ba01504ef06', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Bringebærsaft drikkeklar', 'drikke', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16,"sukker":16,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/bringebaersaft-drikkeklar-04.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Polina Tankilevitch","fotograf_url":"https://www.pexels.com/@polina-tankilevitch","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'a139bad8-8217-8a3b-c261-9ba01504ef06'::uuid, 'A', 19, 'produsent',
    (current_date + 90), 85, 'ambient', 'seed', 0.150, null
  );

  -- Rabarbrasaft drikkeklar (drikke, 79 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'f7edfd08-844e-980b-f32b-4023a85e9329', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Rabarbrasaft drikkeklar', 'drikke', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16,"sukker":16,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/rabarbrasaft-drikkeklar-05.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Tahir Xəlfə","fotograf_url":"https://www.pexels.com/@tahir","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'f7edfd08-844e-980b-f32b-4023a85e9329'::uuid, 'A', 22, 'produsent',
    (current_date + 90), 79, 'ambient', 'seed', 0.150, null
  );

  -- Plommesaft drikkeklar (drikke, 75 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd2872a68-1fe5-6701-0f3e-04a13e140354', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Plommesaft drikkeklar', 'drikke', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16,"sukker":16,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/plommesaft-drikkeklar-06.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Anton Massalov","fotograf_url":"https://www.pexels.com/@antonhansenphotography","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'd2872a68-1fe5-6701-0f3e-04a13e140354'::uuid, 'A', 25, 'produsent',
    (current_date + 90), 75, 'ambient', 'seed', 0.150, null
  );

  -- Tyttebærsaft drikkeklar (drikke, 95 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'd2389694-393c-a693-e27c-e3084fa37cfe', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Tyttebærsaft drikkeklar', 'drikke', 'l',
    '{"energi_kj":279,"energi_kcal":66,"fett":0,"mettet_fett":0,"karbo":16,"sukker":16,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt/kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/tyttebaersaft-drikkeklar-07.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Charlotte May","fotograf_url":"https://www.pexels.com/@charlotte-may","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'd2389694-393c-a693-e27c-e3084fa37cfe'::uuid, 'A', 28, 'produsent',
    (current_date + 90), 95, 'ambient', 'seed', 0.150, null
  );

  -- Kaldpresset gulrot-ingefær (drikke, 59 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    'abec26c6-64eb-34a9-8dee-2b287192a89d', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Kaldpresset gulrot-ingefær', 'drikke', 'l',
    '{"energi_kj":140,"energi_kcal":33,"fett":0.2,"mettet_fett":0,"karbo":6,"sukker":5,"protein":0.8,"salt":0.1}'::jsonb, '{}'::text[],
    'Kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/kaldpresset-gulrot-ingefaer-08.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"DS stories","fotograf_url":"https://www.pexels.com/@ds-stories","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    'abec26c6-64eb-34a9-8dee-2b287192a89d'::uuid, 'A', 10, 'produsent',
    (current_date + 90), 59, 'ambient', 'seed', 0.150, null
  );

  -- Kombucha original (drikke, 55 kr/l)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '0e177ebb-d5aa-4aa5-9bc8-a146ff0752d9', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Kombucha original', 'drikke', 'l',
    '{"energi_kj":110,"energi_kcal":26,"fett":0,"mettet_fett":0,"karbo":5,"sukker":4,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Kjølig', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/kombucha-original-09.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"23  Audiovisual","fotograf_url":"https://www.pexels.com/@23audiovisual","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '0e177ebb-d5aa-4aa5-9bc8-a146ff0752d9'::uuid, 'A', 13, 'produsent',
    (current_date + 90), 55, 'ambient', 'seed', 0.150, null
  );

  -- Urtete nype/hibiskus (drikke, 49 kr/stk)
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '9e4cdb45-e8a5-12c3-402e-160c27fa10ad', 'a56b5a39-53e5-3ea0-4793-3f3405c86523', 'Urtete nype/hibiskus', 'drikke', 'stk',
    '{"energi_kj":3,"energi_kcal":1,"fett":0,"mettet_fett":0,"karbo":0.2,"sukker":0.1,"protein":0,"salt":0}'::jsonb, '{}'::text[],
    'Tørt', 'Fjell Gårdsdrikke, Telemark',
    'http://127.0.0.1:54321/storage/v1/object/public/seed/drikke/urtete-nype-hibiskus-10.jpg', '{"kilde":"pexels","er_demo":true,"fotograf":"Polina Tankilevitch","fotograf_url":"https://www.pexels.com/@polina-tankilevitch","lisens":"Pexels"}'::jsonb, null
  );
  perform public.pakk_signer_hendelse_a(
    '9e4cdb45-e8a5-12c3-402e-160c27fa10ad'::uuid, 'A', 16, 'produsent',
    (current_date + 90), 49, 'ambient', 'seed', 0.150, null
  );

  -- T29: hentested for Fjell Gårdsdrikke sine partier → «REKO Larvik — Larvik torg»
  update public.parti p
     set hentested = 'REKO Larvik — Larvik torg',
         lokasjon_geo = st_setsrid(st_makepoint(10.029, 59.054), 4326)::geography
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = 'a56b5a39-53e5-3ea0-4793-3f3405c86523';

  -- ==========================================================
  -- Oles kvalitetsklasser (klasse E for reddet mat, B for 3+3, A ellers)
  -- ==========================================================
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'For små og skjeve for ordinær butikkhylle.' where produkt_id = 'cfdcb50e-29db-920b-c1da-3e6de341e4f7';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Krokete og ujevn størrelse – fullt spiselige.' where produkt_id = '2b0278ac-538c-4410-52f0-caefa9c60842';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Avvist for skjønnhetsfeil, ikke kvalitet.' where produkt_id = '3f7c4ba9-5950-5efc-fe2c-0c8712545fd9';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Sprukket skall – full smak igjen.' where produkt_id = '0191eceb-a997-7c8a-479d-c0066a14cf52';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Brune flekker – perfekt til smoothie og baking.' where produkt_id = '70c39806-732d-22bf-4740-81078dcd5f58';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Bakt i går – fortsatt ferskt nok til middag.' where produkt_id = 'ff6964c8-523e-e78d-3d65-acb5a5d4751b';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Dagsfersk overskudd fra bakeriet.' where produkt_id = '14e6ac42-76ce-0112-d560-65e9e292f711';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Kort dato igjen – like god i glasset.' where produkt_id = '0d1a4d73-71db-b93c-50f8-8059d30441a2';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Overskudd fra sesongtopp – nær best-før.' where produkt_id = '5e5b9fcc-649a-22d5-1934-ef14e3dbeeab';
  update public.parti set kvalitetsklasse = 'E', rescue_story = 'Kort dato i kjøledisken – fullt holdbar.' where produkt_id = 'd277375e-294e-8553-e96b-a0084d8a92a1';
  update public.parti set kvalitetsklasse = 'B' where produkt_id in ('3edf40cd-28b7-dec1-3fa9-21d8348e1628', '9b56451e-1619-d449-feee-b1f51bbda89e', '2a149f73-e1a2-04a3-0a01-8d0f4c9e1607', '555fa661-83b0-9e08-505b-5d6f30ed11c4', '17c93dc8-6f09-4f3e-b30b-7655e2016cb8', '1dc3aa75-0428-26b1-119d-2bac5137919f');

  -- Ordinær pris (rabatt-referanse) for ukurant/reddet (klasse B/E)
  update public.parti
     set ordinaer_pris = round(pris_grunnlag / 0.75, 2)
   where kvalitetsklasse in ('B', 'E') and pris_grunnlag is not null;

  -- Rydd auth-kontekst etter seeding.
  perform set_config('request.jwt.claims', '', false);

  raise notice '[seed] OK: % produkter, % produsenter, % forsøkspersoner, % nedslagsfelt',
    (select count(*) from public.produkt),
    (select count(*) from public.produsent),
    (select count(*) from public.bruker),
    (select count(*) from public.nedslagsfelt);
end
$seed$;
