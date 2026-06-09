# Testrapport M2+ — Dogfooding + Patch B crawl

Dato: 2026-06-07
Tester: Claude Code via Playwright MCP (web-target på localhost:8081)
Personaer: kari@kunde.no (kunde), ole@bonde.no (bonde)
Skjermbilder: `byggepakke/_arbeid/dogfood-skjermbilder/`

## Maskinell bunnplate

| Sjekk                      | Status | Detalj                              |
| -------------------------- | ------ | ----------------------------------- |
| `npx tsc --noEmit`         | PASS   | exit 0                              |
| `node scripts/verify-nav.js` | PASS | 8 PASS / 0 FAIL / 9 SKIP             |
| Web-bundle (Metro)         | PASS   | etter `npm i @opentelemetry/api`    |
| Test-konti login           | PASS   | passord = `«test-passord» (sett i `verify-M3-T03.js` linje 112; ikke gjengitt her)`           |
| Seed                       | PASS   | 1326 produkter, Ole har 114A/6B/11E |

## Prioritert feilliste (handles før dogfooding fortsetter)

| # | Alvorlighet | Type        | Skjerm                | Funn                                                                                                                                            | Fiks                                                                                                                                  |
| - | ----------- | ----------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1 | BLOKKER     | krasj/data  | Kurv + Kasse          | React key-duplikat: én klikk på «Legg i kurv» gir TO identiske kurvlinjer (samme parti_id, 1 stk hver). Sum dobles. Genererer 2 salgsbilag.       | `reserver_for_kurv`/`oppdater_kurv_mengde` må upsert på `parti_id` i `kurv.linjer`-arrayet — ikke append. Reproducer: kari-04-kurv.png |
| 2 | BLOKKER     | UX-friksjon | Min side (Ole)        | Bonde har INGEN lenke til «Mine partier» eller «Mine produkter». Må skrive `/bonde/parti` i URL manuelt. MVP-blokker for bonde-flyt.                | Legg til ListRad «Mine partier» i `app/(tabs)/min-side.tsx` når `erProdusent === true`.                                                |
| 3 | BLOKKER     | UX-friksjon | Mine partier (Ole)    | 217 partier i én lineær liste uten kategori-filter, søk eller status-filter (aktiv/utløpt). Ole finner aldri en spesifikk vare.                    | Legg på filter (kategori, klasse, status) og søk i `app/bonde/parti/index.tsx`. Min: en søkeboks.                                       |
| 4 | IRRITERENDE | UX-friksjon | Nytt parti (Ole)      | 70+ produkter som radio-liste uten kategori-gruppe eller søk. Tar tid å finne riktig produkt.                                                     | Gruppér radio-listen etter kategori, eller bytt til combobox/søk.                                                                       |
| 5 | IRRITERENDE | UX-friksjon | Vare-skjerm           | Parti-knapp viser rå UUID: «Velg parti 91bbec9e-c9fc-49ac-bc44-fa7fa80008ca». Kunde aner ikke hva det er.                                          | Vis høstedato + mengde + klasse på partiknappen, ikke UUID.                                                                              |
| 6 | IRRITERENDE | UX-friksjon | Handle (alle)         | Tab-bar viser «⏷ ⏷» for ikoner — react-native-web rendrer expo-router default-ikoner som unicode-pilkarakter.                                       | Legg til egne `tabBarIcon` i `app/(tabs)/_layout.tsx` (lucide-react-native eller emojier).                                              |
| 7 | IRRITERENDE | datakvalitet| Handle (Grønnsaker)   | Alle 11 grønnsaker har samme pris 50,00 kr. Føles syntetisk, kunde mister tillit til at prisene er ekte.                                            | Variér seed-priser pr. produkt. Også: «M3T01 Test Gård 98058a20» vises kundevendt — fjern test-data fra produsent-listen.                |
| 8 | IRRITERENDE | datakvalitet| Min side (Ole)        | Produsentnavn er «Ole sin gård», men spec/brukerordre snakker om «Huseby Gård». Avvik mellom dokumentert demo-navn og seed.                          | Avgjør: endre seed til «Huseby Gård», eller oppdater spec til «Ole sin gård».                                                            |
| 9 | PYNTEFEIL   | varsel      | Hele appen            | Console-warning: `useNativeDriver` is not supported (react-native-web). 2 warninger per skjerm. Også: `props.pointerEvents is deprecated`.            | RNW-baseline. Trygt å ignorere, men støy i logger. Vurder å filtrere bort i dev.                                                         |
| 10| PYNTEFEIL   | tekst       | Kvittering            | «Avrundet til stiftelsen 0.00 kr» når summen tilfeldigvis er heltall. Linje er teknisk korrekt, men skrives ut selv når 0.                          | Skjul rad hvis avrunding == 0.                                                                                                          |

### Regress fanget under dogfooding

| # | Skjerm           | Funn                                                                                                              | Status     |
| - | ---------------- | ----------------------------------------------------------------------------------------------------------------- | ---------- |
| R1| Min side (Kari)  | Hovedvisning hadde tilbakepil i header — fra Patch A: jeg satte kun `visHeader={false}` på loading-gren.            | FIKSET i `app/(tabs)/min-side.tsx` linje 118 (`<SkjermSkall visHeader={false}>`). |

## Scenario 1 — Ole legger ut varer (delvis, avbrutt før Hendelse A)

| Steg | Skjerm                | Skjermbilde            | Observasjon                                                                                              |
| ---- | --------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| 1    | /login                | ole-01-minside.png*    | Login med ole@bonde.no + «test-passord» (sett i `verify-M3-T03.js` linje 112; ikke gjengitt her) fungerer. Velkommen tilbake.                                       |
| 2    | /min-side             | ole-01-minside.png     | Medlemskort + Produsentkort. **MANGLER**: lenke til Mine partier. Måtte navigere via URL.                  |
| 3    | /bonde/parti          | ole-02-mine-partier.png| 217 partier i én liste. Tilbakepil OK. Nytt parti-knapp synlig. Filter/søk mangler.                        |
| 4    | /bonde/parti/ny       | ole-03-nytt-parti.png  | 70+ radio-buttons (alle Oles produkter). Pakk og signer-seksjon synlig. Foto-flyt ikke testet (krever kamera). |

*Login-skjermen er identisk for begge personaer; gjenbrukt skjermbilde fra Kari.

Friksjon Ole oppsummert:
- Kommer ikke fra Min side til Mine partier uten URL-trick. Ekte bonde gir opp.
- For mange produkter i radio-liste; trenger søk eller kategori.
- Foto-flyt med kamera er ikke testbart i Playwright (krever fysisk enhet).

## Scenario 2 — Kari handler (komplett)

| Steg | Skjerm                                | Skjermbilde              | Console-feil | Vei ut       | Invariant-status                                                  |
| ---- | ------------------------------------- | ------------------------ | ------------ | ------------ | ---------------------------------------------------------------- |
| 1    | /login                                | kari-01-login.png        | 0            | n/a (entry)  | OK                                                                |
| 2    | /handle                               | kari-02-handle.png       | 0            | tab-bar      | Tab-bar viser «⏷ ⏷»; ellers OK. 13 kategorier. Pris=50.00 alle.    |
| 3    | /vare/3572d098-... (Blomkål)          | kari-03-vare.png         | 0            | ‹ Tilbake    | OK. Bilde, opprinnelse, sporbarhet, Hendelse A signert. Parti-UUID synlig. |
| 4    | /kurv (etter 1× «Legg i kurv»)        | kari-04-kurv.png         | **1 ERROR**  | 2 utveier    | **FAIL**: 2 linjer i kurv etter 1 klikk. React key-duplikat.        |
| 5    | /checkout                             | kari-05-checkout.png     | 5 ERRORS     | header + Avbryt | **FAIL**: 2 linjer vises. Totalbeløp doblet. Skjema 7 felter OK.   |
| 6    | /checkout (kvittering)                | kari-06-kvittering.png   | 15 ERRORS    | Tilbake til Handle | OK funksjonelt. 2 salgsbilag (duplikat-effekt). Avrunding 0.00 vises. |
| 7    | /kurv (etter ordre)                   | kari-07-tom-kurv.png     | 0            | «Til Handle» | Tom-kurv-tekst + knapp OK.                                          |
| 8    | /min-side                             | kari-08-minside.png      | 0            | (regress R1) | Medlemskort + Mine ordrer + Bli bonde + Logg ut.                    |

Friksjon Kari oppsummert:
- Kjøp gjennomført uten krasj, men data-buggen (kurv-duplikat) påvirker beløp og bilag.
- Tab-bar-ikoner er stygge.
- UUID på parti-knapp gjør at hun ikke vet hva hun velger.
- Alle priser like (50 kr) føles syntetisk.

## Scenario 3 — Kanttilfeller

| Case              | Observasjon                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Utsolgt vare      | Vist riktig: «Utsolgt»-merkelapp i kategori-listen, pris «—». Eksempel: «Gulrot, norsk» fra «M3T01 Test Gård 98058a20». Krasjer ikke. |
| Tom kurv          | Vennlig melding + «Til Handle»-knapp. OK.                                                                  |
| Vare uten bilde   | Ikke observert — alle varer hadde bilde fra Pexels-seed.                                                    |
| 0 kr-pris         | Ikke testet (ingen i seed).                                                                                |
| Lang produsenthistorie | Ikke observert i Kari-flyten.                                                                          |
| Test-data lekker  | «M3T01 Test Gård 98058a20» synlig kundevendt — ikke direkte krasj men friksjon (se feilliste #7).         |

## Backlog (ideer notert, ikke bygget)

- Variér seed-priser per produkt for å fjerne syntetisk inntrykk.
- Vurder å vise antall ledd i kjeden + tidsstempel som tooltip på «Hendelse A signert».
- Vurder å gruppere kategorier i Handle-skroll (sticky kategori-header).
- Vurder «Re-handle disse»-knapp på Mine ordrer (gjenkjøp av samme kurv).

## Stoppregler oppfylt før dogfooding

- [x] Patch A grønn (verify-nav.js).
- [x] Web-target bygger (etter @opentelemetry/api fix).
- [x] Test-konti login.
- [x] Seed-data minimum.
- [ ] Patch B regresjons-rigg automatisert. **DELVIS**: én manuell crawl gjennomført; ikke automatisert som kjørbart skript ennå.
- [ ] iOS-sim flate. **SKIPPED**: agent kan ikke drive simulator.

## Konklusjon

Web-flyten er funksjonell ende-til-ende: login → handle → vare → kurv → kasse → kvittering → tilbake. Patch A-utveiene fungerer som spesifisert (verifisert visuelt på vare-, kasse-, og kvittering-skjermer + tom-kurv). Tre BLOKKER-funn må fikses før dogfooding kan svare ja på «ville jeg brukt dette daglig?»:

1. **Kurv-duplikat** (data-integritet, påvirker beløp).
2. **Manglende «Mine partier» på Min side** (bonde-flyt brutt).
3. **217 partier uten filter** (bonde-skala brutt).

Friksjon-funnene (UUID-knapp, tab-ikoner, syntetiske priser) er ikke blokkere men gir et amatørmessig førsteinntrykk og bør pusses før REKO-demo.
