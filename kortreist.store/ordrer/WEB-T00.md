# WEB-T00 — Data-, bilde- og referanse-paritet med appen (kjør først)
INPUT:
  - App-repo (Expo): byggepakke/ — datamodell, flyter, komponenter, theme.ts.
  - Samme Supabase-backend som appen (samme prosjekt/EU-region). Produkter, priser, produsenter og forsøkspersoner ligger ALLEREDE der.
  - Seed-data: supabase/migrations/0009_handleopplevelse.sql + 0012_velferd_demo.sql; dokument ../Kortreist_Seed_varer.md (130 varer, 13 kat.).
  - Forsøkspersoner: produsent Ole (ole@bonde.no, Huseby Gård), kunde Kari (kari@kunde.no), syntetiske *@seed.kortreist.test.
  - Bilde-assets: byggepakke/assets/seed/<kategori>/*.jpg + assets/seed/_metadata.jsonl.
  - App som visuell/innholds-referanse: byggepakke/app/** + skjermbilder byggepakke/_arbeid/dogfood-skjermbilder/*.png (kari-*, ole-*, redo-*).
OUTPUT:
  - Nettsiden bruker SAMME Supabase-backend → samme produkter/priser/produsenter/forsøkspersoner som appen, uten å duplisere eller endre data.
  - Samme bilder gjenbrukes: last seed-bildene opp til delt Supabase Storage-bucket (foretrukket — én kilde for app+web) og referer via URL fra begge flater; fallback: kopier assets/seed → apps/web/public/seed. Koble bilde→produkt via _metadata.jsonl.
  - Seed (varer/Ole/Kari) legges i supabase/seed.sql slik at `supabase db reset` reseeder automatisk — ingen manuell seed-kjøring.
  - App-skjermene brukes som referanse for hva sidene inneholder og uttrykket (foto-først, gårdsnavn+region, kvalitetsklasse, pris inkl. mva, proveny, reddet-mat-framing).
SCOPE-LÅS:
  - IKKE opprett nye produkter/priser/personer; IKKE divergér fra backend-data; IKKE endre seed.
  - IKKE 1:1-kopier RN-layouten — adaptér til web (SSR, bredere viewport, SEO). Appen er REFERANSE, ikke fasit.
  - Ved konflikt vinner spec/arkitektur (02-nettside-byggespec.md, Kortreist_Arkitektur_kanonisk.md) over app-koden.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T00.js: (a) web /butikk henter samme varer+priser som backend-seed (antall og priser matcher Ole + seed-produsenter); (b) produktbilder løser 200 (ikke 404) for et utvalg på tvers av kategorier; (c) kari@kunde.no kan logge inn og se samme katalog som i appen. Exit 0 kun hvis alle tre.
ARGUS-MÅL: "Nettsiden bruker samme backend-data (produkter, priser, Ole/Kari) og samme seed-bilder som appen; app-skjermene er referanse, spec vinner ved konflikt"
