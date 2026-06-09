# Byggebrief til Claude Code — Kortreist handleopplevelse (M3)

**Til:** Claude Code (på Stians Mac, full repo + Supabase-egress)
**Fra:** spec/research (Cowork)
**Status:** fast scope. Bygg nøyaktig dette. Ikke utvid uten å spørre.
**Repo:** `~/Projects/kortreist/byggepakke` (Expo Router + Supabase).
**Referansefiler i `~/Projects/kortreist/`:** `Kortreist_Sprak_og_UX_spec.md` (språk §1, mønstre), `Kortreist_Seed_varer.md` (130 varer + produsent-tilordning), `Kortreist_Konkurrentrapport.md`.

---

## 1. Intent (hvorfor)

Dagens katalog lister **partier** (fysiske batcher) som flate kort uten vareside, gruppering, lagerkontroll eller navigasjon. Kunden står fast. Vi bygger en ekte handleopplevelse: bla i **produkter** gruppert i kategorier → åpne **vareside** med sporing/dokumentasjon/næringsinnhold fremtredende → legg i kurv med lagerkontroll → kasse. To ferdige testkonti (ole@bonde.no, kari@kunde.no) skal kunne demonstrere hele flyten + bonde-siden.

Posisjonering må gjenspeiles: sporing/proveny og matsvinn er fortrinnene, ikke pynt. Bondedata (høstedato, kvalitetsklasse, mengde) som uansett legges inn, gjenbrukes i kundeopplevelsen.

## 2. Scope — IN

### A. Datamodell (migrasjon, ny `0009_*.sql` + RLS der relevant)
1. **`produkt.kategori`** — utvid enum/CHECK til de 13 kanoniske: `gronnsaker, frukt_baer, egg, honning, fisk_sjomat, kjott, meieri_ost, bakst_korn, syltetoy_konserves, drikke, palegg_spekevarer, urter_krydder, reddet_mat`. Migrer eksisterende rader (`grønt→gronnsaker`, `bær→frukt_baer`, `fisk→fisk_sjomat`, `meieri_foredlet→meieri_ost`, behold egg/honning/kjøtt→kjott).
2. **`produkt` — nye felt:** `naering jsonb` (energi_kj, energi_kcal, fett, mettet_fett, karbo, sukker, protein, salt — pr. 100 g), `allergener text[]`, `oppbevaring text`, `opprinnelse text` (Norge/region), `enhet`-CHECK utvides med `ml` og `g`.
3. **`parti.kvalitetsklasse`** — reconcile til kanoniske klasser **A** (prima), **B** (avvik/klasse 2), **E** (reddet/matsvinn). Behold bakoverkompat ved mapping (`1_kurant→A`, `2_ukurant→B`) hvis enklere enn full enum-bytte; men appen viser A/B/E som **badge**, aldri i produktnavn.
4. **`parti` — nytt felt:** `rescue_story text null` (kun for klasse E / reddet mat). `hoste_pakkedato` finnes alt — bruk det.
5. **`produsent` — nye felt:** `historie text` (førstepersons «Møt bonden»), `bilde_url text`, `tags text[]` (f.eks. `{Familiegård,Ung bonde}`), `er_seed boolean not null default false`.
6. **`bruker`/auth:** legg `er_seed`-flagg-sti slik at alle syntetiske konti (`*@seed.kortreist.test`) kan slettes samlet med ett SQL-kall. Lever et ferdig `scripts/slett-seed.sql`.

### B. Skjermer
1. **Forside-navigasjon (`app/index.tsx`):** behold rolle-seksjonene, men gjør «Handle» til den primære inngangen. Innfør **bunn-tab-bar** (expo-router Tabs): **Handle · Handlekurv · Min side**. Bonde/sjåfør-innganger under «Min side» eller egne tabs når rollen finnes. Fikser «ingen navigasjon / står fast i kurv».
2. **Handle (`app/katalog/` → omdøp konseptuelt til «Handle»):**
   - Tittel **«Handle»**. Underoverskrift **«Kategorier»**.
   - **Grupper på produkt, ikke parti.** Vis ett kort per **produkt** (ikke per batch). Kort viser: produktnavn, produsent + kommune, fra-pris (laveste parti-pris), kategori, billigste tilgjengelige kvalitetsklasse-badge, «Få igjen»/«Utsolgt» på lager.
   - **Kategori-seksjoner** (13) med norske etiketter fra §1. **Søkefelt** øverst (filtrer på produktnavn/produsent). Hele lista scroll-bar (fiks at man ikke kan bla).
   - Tap på kort → **vareside**. Ikke «Legg i kurv» direkte fra lista (flytt til vareside).
3. **Vareside (NY: `app/vare/[produkt_id].tsx`):**
   - Bilde, produktnavn, **produsent + kommune som klikkbar lenke** → gårdsside (kan være filtrert Handle på produsent i v1).
   - **Sporing fremtredende:** seksjon «Sporing» med høste-/pakkedato, sporings_id, lenke til `app/sporing/[sporings_id]`. Vis **«Gård vs butikk»**-mini (Hvor er varen nå / Når høstet / Etterbehandling) — statisk tekst i v1.
   - **Dokumentasjon:** seksjon som viser at parti har signert Hendelse A (HACCP/sporingspost) — «Dokumentert pakking» med dato + status. Hvis dokument-URL finnes, vis lenke.
   - **«Næringsinnhold pr. 100 g»** tabell med rader: Energi (kJ/kcal), Fett, *hvorav mettede fettsyrer*, Karbohydrater, *hvorav sukkerarter*, Protein, Salt. Fra `produkt.naering`.
   - **«Om produktet»**, **«Allergener»**, **«Oppbevaring»**, **«Opprinnelse»**.
   - **Partivalg:** liste over tilgjengelige partier for produktet med kvalitetsklasse-badge (A/B/E), pris, ledig mengde, rescue-story (klasse E). Kunden velger parti.
   - **Mengdevelger** med +/− og lagerkontroll: kan ikke velge mer enn `mengde_tilgjengelig − mengde_reservert`. **«Legg i handlekurv»**.
4. **Handlekurv (`app/kurv/`):**
   - Tittel **«Handlekurv»**. Hver linje: produkt, produsent, valgt parti/klasse, mengde med **+/− validert mot parti-lager**, linjesum.
   - Endre mengde oppdaterer reservasjon i base (eksisterende `legg_i_kurv`/reservasjon-RPC). Fjern-linje. Tom-tilstand.
   - **«Fortsett å handle»** (tilbake til Handle) + **«Til kassen»**. Fikser «står fast i kurv».
5. **Bonde — vareregistrering (`app/bonde/parti/ny.tsx` + produkt-opprettelse):** mest mulig friksjonsfritt.
   - Bonde kan opprette **produkt** (navn, kategori-dropdown med 13, enhet, bilde, beskrivelse, næringsinnhold valgfritt/forhåndsutfylt der mulig, allergener, oppbevaring) og deretter **parti** (kvalitetsklasse A/B/E, mengde, pris, høstedato, rescue-story hvis E). Hendelse A-signering beholdes.
   - Gjenbruk: felt bonden legger inn (høstedato, klasse, mengde) skal automatisk drive kundeopplevelsen (ferskhet, badge, lager). Dokumentér i kode hvor dette skjer.

### C. Språk
Bruk §1-settet i `Kortreist_Sprak_og_UX_spec.md` **gjennomgående**. Erstatt «Katalog»→«Handle», «Til kurv»→«Handlekurv», innfør «Legg i handlekurv», «Til kassen», «Fortsett å handle», «Næringsinnhold pr. 100 g», «Utsolgt»/«Få igjen». Norsk, konsekvent.

### D. Seed (`scripts/seed.*` — kjør mot Supabase)
1. Brukere: **ole@bonde.no** (rolle produsent+forbruker), **kari@kunde.no** (forbruker). Sett passord, dokumentér i `scripts/seed.*` (ikke hemmelig — testdata).
2. Produsenter per `Kortreist_Seed_varer.md` tilordning: Ole eier Egg/Honning/Grønnsaker/Frukt & bær/Syltetøy/Urter/Reddet mat. Syntetiske (`*@seed.kortreist.test`, `er_seed=true`): Berg Fiskemottak, Haug Gårdsslakteri, Lia Gårdsysteri, Dalen Bakeri & Mølle, Fjell Gårdsdrikke.
3. **130 produkter** med næringsinnhold fra seed-fila. Hvert produkt ≥1 parti. Ole sine produkter: minst 3 klasse A, minst 3 klasse B, Reddet mat = klasse E med rescue-story. Hvert parti: mengde, pris, høstedato, signert Hendelse A → sporings_id + sporingspost.
4. Ole skal ha nok varer + partier til å teste ALL bonde- og kunde-funksjonalitet fra én innlogging.

## 3. Scope — OUT (ikke bygg nå)
- Ekte betaling/Vipps (behold mock-checkout).
- Ekte anmeldelser (behold mock eller fjern, ikke utvid).
- Native macOS/Windows-targets (egen beslutning). Web-target: se §5.
- Auth-herding (e-postbekreftelse, rate-limit) — egen oppgave, ikke her.
- Gårdsside som egen rik skjerm — v1 = filtrert Handle på produsent er nok.

## 4. Akseptkriterier (alt skal verifiseres)
1. Logg inn som **kari@kunde.no** → Handle viser 13 kategorier, hver med produkter, søk virker, lista scroller.
2. Åpne en vare → ser sporing (høstedato + lenke), dokumentasjon-status, næringsinnhold pr. 100 g, allergener, oppbevaring, produsent-lenke, partivalg med A/B/E-badge.
3. Reddet mat-vare viser rescue-story + klasse E.
4. Legg i kurv mer enn lager → blokkeres med tydelig melding. Lager i base oppdateres (reservasjon).
5. Handlekurv: endre mengde (validert), fjern linje, «Fortsett å handle» og «Til kassen» virker. Ikke mulig å stå fast.
6. Logg inn som **ole@bonde.no** → opprett nytt produkt + parti (klasse A og E), Hendelse A signeres, varen dukker opp i Handle for kunden.
7. `scripts/slett-seed.sql` fjerner alle `er_seed`-konti og deres data uten å røre ole/kari.
8. `npx tsc --noEmit` = 0 feil. Alle `scripts/verify-*.js` PASS mot live Supabase. Skriv nye verify for: kategori-migrering, næringsfelt, vareside-spørring, lagerkontroll-RPC.
9. Audit-spor oppdateres (`audit/` + `Bevis_sjef-build.jsonl`-mønster) — reproduserbart.

## 5. Testrigg (alle flater — egen verifikasjonsrunde etter bygg)
Legg til **web-target** (`app.json` platforms + `expo install react-native-web react-dom @expo/metro-runtime`) så appen kjører i nettleser. Da kan test-agenter navigere, ta skjermbilder og skrive rapport per flate. iOS + Android via simulator/emulator. macOS/Windows = web-bygg i desktop-nettleser (responsivt). Native desktop er ikke i scope.

## 6. Guardrails
- Ikke oversell statlig/forsknings-tilknytning. Testdata er testdata.
- Alle næringsverdier merket «~»/«generisk» i seed-fila skal bæres videre som «omtrentlig» i UI der det vises, eller ryddes mot ekte deklarasjon før reell handel (ikke kritisk for demo).
- Hold endringer i egen branch. Ikke rør låste arkitektur-beslutninger uten flagg.
- Rett feil, ikke skriv om fungerende moduler unødig.

## 7. Leveranse tilbake
Kort rapport: hva ble bygget, migrasjons-nr, nye ruter, verify-resultat (PASS/FAIL), og kommandoer for å kjøre appen + seed + slett-seed. Skriv til `~/Projects/kortreist/Revisorrapport_M3_handleopplevelse.md`.

---

## 8. Godkjente tillegg (gjelder FORAN §2 ved konflikt)

### Datamodell (utvider §2.A)
- `bruker.medlem_siden date not null default current_date` + `produsent.medlem_siden date not null default current_date`.
- Foto: behold `produkt.bilde_url`; legg `produkt.bilde_meta jsonb default '{}'` (bakgrunn/lys-prosessering). Bonde-foto knyttes til Hendelse A (sporingspost/haccp) med tidsstempel.
- **Ingen generisk «Klasse 2»-merkelapp kundevendt.** `parti.kvalitetsklasse` beholdes internt; UI mapper til kategori-bevisst visning (under). `parti.rescue_story` = «grunn».
- Kjøtt: ikke vis EUROP-klasse kundevendt. Valgfrie produkt-felt `modning text`, `rase text`, `dyrevelferd text` (eller i beskrivelse).

### Vareside (utvider §2.B.3 — opprinnelse/dok ØVERST)
- **Opprinnelse-blokk øverst:** gård + kommune + kart (`lokasjon_geo`) + «X km fra deg».
- **Sporbarhets-tidslinje:** `parti.status` + `hoste_pakkedato` → Høstet/pakket → underveis → levert. «Spor varen» → `app/sporing/[sporings_id]`.
- **Signatur-segl:** «Pakket og signert av [navn] — [dato]» + faksimile + verifisert-hake (fra Hendelse A).
- **«Gård vs butikk»-tabell** (statisk v1). Høstedato-kolonnen bruker verifisert ordlyd (se spec §7): butikk viser holdbarhetsdato (best før/siste forbruksdag), ikke innhøstingsdato; gård viser faktisk høstedato. Ikke påstå at butikk mangler *all* dato.
- **Merkelapp:** aldri «Klasse 2». Frukt/grønt + reddet → **«Reddet»** + rescue-story + besparelse. Kjøtt → ingen klasse; vis modning/rase/velferd.

### Min side / profil
- **Medlemskort «Medlem siden ÅÅÅÅ»** (Amex-stil) for kunde og produsent.

### Foto (utvider §2.B.5 — bonde)
- In-app kamera med rammeguide + auto hvitbalanse + bakgrunnsfjerning → ensartet stil. **Software-first.** Foto = del av Hendelse A (tidsstemplet, signert). Fysisk lyskasse = OUT of scope (valgfritt tilbehør senere).

### Flater (erstatter §5)
- Web via **react-native-web = FULL funksjonalitet** inkl. **bonde-dashboard** (responsiv), ikke bare test-rigg. iOS/Android primær for kamera/auto-dok. Ingen native macOS/Windows.

### Seed (utvider §2.D)
- Bytt ut ikke-gårdsutsalg-varer: kategori 10 «Ferskpresset appelsinjuice» → **Plommesaft**, «Appelsinjuice fra konsentrat» → **Tyttebærsaft** (norske gårdsutsalg-drikker). Behold resten av lista. Se oppdatert `Kortreist_Seed_varer.md`.

### Begrunnelse (fakta, kilder)
EU 543/2011 (klasse II = utseende, ikke smak): eur-lex.europa.eu · EUROP måler ikke spisekvalitet, Animalia: animalia.no · egg vektklasse=størrelse: mattilsynet.no · reframing virker (Intermarché +24 %): npr.org.

### Dyrevelferd (kjøtt — utvider vareside, «vis livet, ikke døden»)
- **Datamodell:** kjøtt-produkt får `velferd jsonb default '{}'` { `praksis` (tekst, relativ framing), `flokk_bilde_url text[]`, `gardsvideo_url text`, `slaktefakta_tekst` (slakteri/transport/metode), `dyrevern_merke boolean` }.
- **Vareside kjøtt — «Velferd & flokk»-blokk:** levende dyr/flokk-bilde, velferdspraksis (relativ framing), bondens ord. **ALDRI dødt/slaktet-dyr-bilde i hovedvisning** (Kunst & Hohle 2016 — senker kjøpsvilje).
- **Slaktefakta som tekst.** «Se mer»-knapp → opt-in detaljert slaktedokumentasjon (expandable/egen seksjon), skjult by default.
- Hvis `dyrevern_merke=true`: vis verifisert-merke. Ikke fremstill Nyt Norge som velferdsgaranti.
- OUT of scope nå: vilt/jakt som egen kanal.
- Kilder: Kunst & Hohle 2016 (sciencedirect.com), Eurobarometer 2023 (eurogroupforanimals.org), dyrevernmerket.no.

### Demo-bilder (illustrasjon på alt — utvider seed §2.D)
- `produkt.bilde_meta` får `{ kilde, er_demo: true, fotograf, lisens }`. UI viser **«Illustrasjonsfoto»**-merke når `er_demo=true`.
- `scripts/hent-seed-bilder.(js|ts)`: **Pexels API** (gratis nøkkel i `.env` som `PEXELS_API_KEY`), per produkt/kategori-nøkkelord → last ned til `assets/seed/<kategori>/<slug>.jpg`, sett `produkt.bilde_url` (lokal asset), skriv `assets/seed/ATTRIBUSJON.md`. Unsplash som fallback.
- Dyrevelferd: egne bilder (beite/utegang/frittgående) i `assets/seed/velferd/`, brukt i «Velferd & flokk»-blokken, merket illustrasjon.
- **Aldri** fremstill demo-bilde som den konkrete gårdens dyr/vare. Erstattes av bondens egne via foto-flyten.
- → `scripts/verify-m3-bilder.js` (alle produkter har bilde; alle demo-bilder merket `er_demo`).
- **Ekstern avhengighet:** bruker skaffer gratis Pexels API-nøkkel (pexels.com/api).
