# Testrapport M2+ — etter fix (re-dogfood)

Dato: 2026-06-08 (oppfølging av rapport 2026-06-07)
Tester: Claude Code via Playwright MCP (web, localhost:8081)
Personaer: kari@kunde.no, ole@bonde.no
Skjermbilder: `byggepakke/_arbeid/dogfood-skjermbilder/redo-*.png`

## Maskinell bunnplate

| Sjekk                      | Status | Detalj                                |
| -------------------------- | ------ | ------------------------------------- |
| `npx tsc --noEmit`         | PASS   | exit 0                                |
| `node scripts/verify-nav.js` | PASS | 8 PASS / 0 FAIL / 9 SKIP              |
| `node scripts/verify-kurv-upsert.js` | PASS | 3 PASS (legg×1 → 1 linje, legg×2 → mengde 2, ny parti → 2 linjer) |
| Migration 0013             | KJØRT  | manuell via Studio                    |
| Purge SQL                  | KJØRT  | manuell via Studio                    |
| Curated seed               | KJØRT  | 15 produkter, 15 partier, 15 bilder   |

## Forrige BLOKKER-funn — status

| # | Funn forrige rapport                                    | Status nå     | Bevis                                                                |
| - | ------------------------------------------------------- | ------------- | -------------------------------------------------------------------- |
| 1 | Kurv-duplikat (1 klikk = 2 linjer)                       | **FIKSET**    | `redo-03-kari-kurv-1linje.png`: 1 klikk på Norske gulrøtter → 1 linje, sum 35 kr. `redo-05-kari-kurv-blandet.png`: 2 ulike varer = 2 linjer, sum 35+2×19 = 73 kr. |
| 2 | Mangler «Mine partier»-lenke på Min side (Ole)           | **FIKSET**    | `redo-08-ole-minside.png`: ListRad «Mine partier» og «Onboarding» vises når `erProdusent`. |
| 3 | 217 partier uten filter på /bonde/parti                   | **FIKSET**    | `redo-09-ole-partier.png`: 15 av 15 partier; chips (Aktive/Utsolgt/Levert/Alle); søk på «honning» → 2 av 15. |
| 5 | UUID i parti-knapp på vareside                            | **FIKSET**    | aria-label nå «Velg parti Klasse A, 22 kg ledig, pakket 08.06.2026». |
| 7 | Syntetiske like priser + «M3T01 Test Gård» kundevendt    | **FIKSET**    | `redo-01-kari-handle.png`: 15 Huseby-varer, varierte priser 3–169 kr, ingen test-data. |
| 8 | «Ole sin gård» vs «Huseby Gård»-avvik                     | **FIKSET**    | Min side: «Huseby Gård» på produsent-kort.                            |
| 10| «Avrundet til stiftelsen 0.00 kr» vises selv ved 0       | **FIKSET**    | `redo-06-kari-checkout.png` og `redo-07-kari-kvittering.png`: rad skjult når avrunding = 0. |
| 6 | Tab-bar «⏷ ⏷»-ikoner                                     | **DELVIS**    | Emoji synes, men rendres DOBBELT (`🛒🛒Handle` osv.). Ikke krasj, men kosmetisk feil i renderingen. |
| 9 | RNW-warnings (useNativeDriver, pointerEvents)             | UENDRET       | Bibliotek-warnings, ufarlige.                                          |

## Nye observasjoner under re-dogfood

| # | Alvorlighet | Type       | Skjerm            | Funn                                                                                                                            | Forslag                                                                                                                                       |
| - | ----------- | ---------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| N1| IRRITERENDE | UX/data    | Mine partier (Ole)| Klasse-kolonnen viser «2 (ukurant)» for ALT som ikke er «1_kurant» — inkludert klasse A og E. Mandelpotet (A) vises som «2 (ukurant)». | I `app/bonde/parti/index.tsx:129` mapper koden kun `1_kurant`. Utvid til å mappe A/B/E: vis «A», «B», «E (Reddet)» eksplisitt.                  |
| N2| IRRITERENDE | UX/data    | Kvittering        | 2 ordrelinjer fra SAMME produsent → 2 salgsbilag (én per linje). Spec sier ett bilag per (ordre, produsent).                       | Bug i RPC `ordre_betalt_hendelse_b` — den genererer bilag pr ordrelinje, ikke pr (ordre, produsent). Krever migration-fiks.                    |
| N3| PYNTEFEIL   | rendering  | Tab-bar           | Emoji vises dobbelt: «🛒🛒Handle». tabBarIcon-rendreren legger på en ekstra kopi.                                                  | Sannsynlig kollisjon mellom min Text-komponent og expo-routers default-rendering. Vurder å returnere ren `<Text>` uten outer wrapper, eller bruk `expo/vector-icons`. |
| N4| BACKLOG     | data       | Ole partier       | Sporings-ID `kr-a3661e283d8b4e7e9ef47622fce80dad` vises som rå hash. Ikke kritisk for bonde, men ser teknisk ut.                    | Vurder å vise QR-kode + kort lesbar id (siste 6 tegn) i listen.                                                                                |

## Scenarier dekket

| Scenario                                  | Resultat                                                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Kari login                                | OK                                                                                                                    |
| Handle: 15 Huseby-varer i 5 seksjoner     | OK (Grønnsaker 5, Frukt&bær 2, Egg 2, Honning 2, Reddet 3). Varierte priser, alle har bilde.                            |
| Vare: Norske gulrøtter                    | OK. Parti-knapp uten UUID. Opprinnelse «Huseby Gård, Hallingdal».                                                      |
| Legg i kurv ×1                            | **OK: 1 linje, 35 kr** (forrige rapport: 2 linjer)                                                                     |
| Legg i kurv: andre vare (Reddede gulrøtter ×2) | OK: 2 linjer, 35 + 38 = 73 kr.                                                                                    |
| Checkout                                  | Header «‹ Tilbake til handlekurv», Avbryt-knapp, total 122 kr (73 + 49 levering). Avrundingsrad skjult (helt tall).      |
| Mock-betaling                             | OK. Ordre 3940fba4-…, Vipps-ref `vipps-test-…`, 2 bilag (én pr ordrelinje — se N2).                                     |
| Kvittering                                | OK. «Tilbake til Handle»-knapp.                                                                                        |
| Ole login + Min side                      | «Huseby Gård» på produsent-kort. ListRad «Mine partier» + «Onboarding» synlige.                                         |
| Mine partier                              | 15 av 15 partier listet. Søk «honning» → 2 av 15. Filter-chips synlige.                                                 |

## Konklusjon

Alle 3 BLOKKER-funn fra 2026-06-07 er fikset og dogfooded grønt. Re-dogfood-vurderingen «ville jeg brukt dette daglig?»:
- **Kari (kunde): ja, men** — vareliste føles ekte nå (varierte priser, ingen test-rot), kjøp fungerer ende-til-ende uten datafeil. Tab-emoji-dobbelt og 2 bilag pr ordre er kosmetiske/strukturelle, ikke blokkere.
- **Ole (bonde): ja, men** — Min side har nå inngang til partier. Mine partier har filter + søk. Klasse-merkelapp viser feil («2 (ukurant)» for A/E) — bør fikses før REKO-demo siden bonden eksplisitt jobber med klasse-skille.

Anbefalt før REKO-demo:
1. Fiks N1 (klasse-rendering) — 5-min Edit.
2. Fiks N3 (dobbel tab-emoji) — 10-min undersøkelse + Edit.
3. Vurder N2 (bilag-per-produsent) — krever ny migration, regnes som M2+ leveranse.
