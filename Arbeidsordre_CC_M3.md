# Arbeidsordre til Claude Code — M2+ B2C-løft (omdøpt fra «M3»)

> **OMDØPT:** Dette er **M2+ B2C-løft**, IKKE kanonisk M3 (= sjåførrute). Branch `m2plus-b2c-loft`; gi `verify-m3-*` nytt navn `verify-m2plus-*`. Se `Patch_M2plus_nav_og_testrigg.md` (gjør Patch A nav først). Les «m3» under som «m2plus».

**Kontekst:** CC fullfører nå **M2-verify (`verify-m2-t01.js` m.fl.)**. Denne ordren tar over **når M2 er grønn**. Ikke bland M2-fix og M2+ i samme commit.

**Spesifikasjon (les før start):**
- `~/Projects/kortreist/Byggebrief_CC_handleopplevelse.md` — fast scope. **§8 «Godkjente tillegg» gjelder FORAN §2 ved konflikt.**
- `~/Projects/kortreist/Kortreist_Sprak_og_UX_spec.md` — språk §1 (låst) + §7 beslutninger (opprinnelse/dok, member since, reframing, foto, dyrevelferd, flater).
- `~/Projects/kortreist/Kortreist_Seed_varer.md` — 130 varer + produsent-tilordning.

---

## Gate 0 — fullfør M2 (gjør ferdig pågående jobb først)
1. Fullfør `verify-m2-t01.js` og resten av M2-verify.
2. **M2 må være grønn:** alle `verify-m2-*.js` PASS mot live Supabase + `npx tsc --noEmit` = 0.
3. Commit M2 ferdig på gjeldende branch. Oppdater audit-spor (`Bevis_sjef-build.jsonl`-mønster).
4. **Først da** opprett branch `m3-handleopplevelse` fra den grønne M2-commiten.

## Sekvens M3 (hvert steg: bygg → eget verify → commit. Ikke gå videre på rødt.)

**1. Migrasjon `0009_handleopplevelse.sql` (+ RLS)**
- `produkt.kategori` → 13 kanoniske + migrer eksisterende rader.
- `produkt`: `naering jsonb`, `allergener text[]`, `oppbevaring text`, `opprinnelse text`; `enhet`-CHECK + `ml`,`g`.
- Kjøtt: `modning text`, `rase text`, `dyrevelferd text`, `velferd jsonb default '{}'`.
- `parti`: `rescue_story text null`; kvalitetsklasse reconcile A/B/E (map `1_kurant→A`,`2_ukurant→B`).
- `produsent`: `historie text`, `bilde_url text`, `tags text[]`, `er_seed boolean default false`, `medlem_siden date default current_date`.
- `bruker`: `medlem_siden date default current_date`.
- `produkt`: `bilde_meta jsonb default '{}'`.
- → `scripts/verify-m3-migrasjon.js`

**2. Seed + sletteskript**
- **PURGE FØRST:** fjern gammelt test-seed (1326-produkt-settet, «M3T01 Test Gård *», uniform 50 kr-pris) før nytt seed lastes. Dogfood-rapporten (2026-06-07) viser at dette lekker kundevendt og bryter skala (217 partier).
- Brukere `ole@bonde.no`, `kari@kunde.no`; syntetiske `*@seed.kortreist.test` (`er_seed=true`). Produsentnavn for Ole = **Huseby Gård** (ikke «Ole sin gård»).
- Varierte, realistiske priser pr. produkt (ikke uniform 50 kr).
- 130 produkter m/ næringsinnhold fra seed-fila; hvert produkt ≥1 parti; Ole: ≥3 klasse A, ≥3 B, Reddet mat = E + rescue_story; hvert parti signert Hendelse A → sporings_id + sporingspost.
- `scripts/slett-seed.sql` (fjerner alle `er_seed` uten å røre ole/kari).
- → `scripts/verify-m3-seed.js`

**2b. Demo-bilder (illustrasjon på alt)**
- `scripts/hent-seed-bilder.(js|ts)`: **Pexels API** (`PEXELS_API_KEY` i `.env`; Unsplash fallback), per produkt/kategori-nøkkelord → last ned til `assets/seed/<kategori>/<slug>.jpg`, sett `produkt.bilde_url` (lokal asset), `produkt.bilde_meta = { kilde, er_demo:true, fotograf, lisens }`, skriv `assets/seed/ATTRIBUSJON.md`.
- Dyrevelferd-bilder (storfe beite / frittgående høns / gris utmark) i `assets/seed/velferd/`.
- UI viser **«Illustrasjonsfoto»**-merke når `er_demo=true`. Aldri fremstilt som gårdens egne dyr/vare.
- → `scripts/verify-m3-bilder.js` (alle produkter har bilde; alle demo-bilder merket).
- **Prereq:** bruker legger gratis Pexels API-nøkkel i `.env` før dette steget.

**3. Handle-skjerm + navigasjon**
- «Handle» (ikke «Katalog»). Grupper på **produkt**, 13 kategori-seksjoner, søkefelt, scroll. Bunn-tab-bar: Handle · Handlekurv · Min side.
- → `scripts/verify-m3-handle.js`

**4. Vareside `app/vare/[produkt_id].tsx`**
- Opprinnelse-blokk øverst (gård+kommune+kart+«X km fra deg»); sporbarhets-tidslinje; signatur-segl (Hendelse A); gård-vs-butikk-tabell.
- Næringsinnhold pr. 100 g; Om produktet; Allergener; Oppbevaring; Opprinnelse.
- Partivalg m/ kvalitetsklasse-badge; mengdevelger med **lagerkontroll**; «Legg i handlekurv».
- Reframing: aldri «Klasse 2». Frukt/grønt+reddet → «Reddet»+rescue_story+besparelse. Kjøtt → **«Velferd & flokk»-blokk (levende dyr, relativ framing, slaktefakta som tekst, «se mer» bak ett klikk)**, ingen EUROP, ingen dødt-dyr-bilde.
- → `scripts/verify-m3-vare.js`

**5. Handlekurv**
- «Handlekurv»; linje m/ +/− **validert mot parti-lager**; fjern linje; tom-tilstand; «Fortsett å handle» + «Til kassen».
- → `scripts/verify-m3-kurv.js`

**6. Min side + medlemskort + bonde-foto**
- Medlemskort «Medlem siden ÅÅÅÅ» (Amex-stil) for kunde og produsent.
- Bonde-vareregistrering friksjonsfri (produkt+parti, Hendelse A). **In-app kamera:** rammeguide + auto hvitbalanse + bakgrunnsfjerning; foto knyttes til Hendelse A (tidsstemplet). Software-first; fysisk lyskasse out of scope.
- → `scripts/verify-m3-profil.js`, `scripts/verify-m3-foto.js`

**7. Web-target (full funksjonalitet)**
- `react-native-web` + `app.json` platforms; appen kjører i nettleser med FULL funksjonalitet inkl. bonde-dashboard. Ingen native macOS/Windows.

## Sluttgate
- `npx tsc --noEmit` = 0.
- **Alle** `verify-m2-*.js` + `verify-m3-*.js` PASS mot live Supabase.
- Audit-spor oppdatert; `scripts/slett-seed.sql` testet.
- Skriv `~/Projects/kortreist/Revisorrapport_M3_handleopplevelse.md`: bygget, migrasjons-nr, nye ruter, verify-resultat, kommandoer (kjør app + seed + slett-seed + web).

## Guardrails
- Ikke rør låste arkitektur-beslutninger uten flagg.
- Rett feil i egen commit, uten å skrive om fungerende moduler unødig.
- Ikke oversell statlig/forsknings-tilknytning. Testdata er testdata.
- Scope er fast: ikke bygg betaling, ekte anmeldelser, auth-herding eller native desktop nå.
