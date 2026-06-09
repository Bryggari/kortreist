# Aktører – kortreist mat Norge

**Berikelsesdato:** 2026-06-06
**Omfang:** Eksakt de 16 radene fra grunnmatrise juni 2026. Ingen nye aktører.
**Berikelseskilder (alle åpne API):**
- Brreg enhetsregister: `https://data.brreg.no/enhetsregisteret/api/enheter/{orgnr}`
- Brreg regnskapsregister: `https://data.brreg.no/regnskapsregisteret/regnskap/{orgnr}`
- Aktivitetssjekk: live HTTP-fetch mot oppgitt URL per aktør 2026-06-06.

**Status-definisjon (objektiv regel — ikke tolkning):**
- **DØD** = `slettet=true` eller `konkurs=true` i Brreg enhetsregister.
- **DVALE** = selskap registrert og ikke slettet/konkurs, men `driftsinntekter` siste leverte år < 100 000 kr.
- **LIVE** = selskap registrert, ikke slettet/konkurs, og enten driftsinntekter ≥ 100 000 kr, eller (for ENK/forening uten regnskapsplikt) bekreftet ferskt innhold på nettstedet ≤ 6 mnd gammelt.
- **REBRANDET** = juridisk enhet aktiv under nytt navn; opprinnelig merke avviklet.

Felt merket «ikke funnet» = ikke registrert i åpen Brreg-respons eller ikke publisert på nettstedet. Ingen verdier gjettet.

---

## 1. Strukturmatrise (uendret fra grunnmatrise — 16 rader)

| # | Aktør | Type | Geografi | B2C/B2B | Logistikk | Betaling | Status (grunnrapp.) | Kortreist-påstand | URL |
|---|---|---|---|---|---|---|---|---|---|
| 1 | REKO-ringen | FB-basert nettverk | Hele Norge (~140+ ringer) | B2C | Henting fast sted/tid | Vipps manuelt | Live, dominerende | Ekte | smabrukarlaget.no |
| 2 | LocalFood | App-markedsplass | Hele Norge, tyngde Østfold | B2C | REKO + hentepunkt | Vipps via produsent | Live | Ekte | localfood.no |
| 3 | Fuud | App-markedsplass | Hele Norge | B2C | Avtalt sted/tid | I app | Live | Ekte | fuud.no |
| 4 | Matfra.no | Web-markedsplass | Flere steder | B2C | Henting hos bonde | På nett | Live | Ekte | matfra.no |
| 5 | MAT24.no | Katalog/markedsplass | Hele Norge | B2C + B2B | Produsent setter selv | Direkte til produsent | Live | Ekte | mat24.no |
| 6 | Dyrket.no | Kuratert nettbutikk | Østland-tyngde | B2C | Hjemlevering | På nett | Live | Premium, dokumentert opphav | dyrket.no |
| 7 | Lokalmatringen AS | Distributør + nettbutikk | Regional | B2C | Hjemlevering via terminal | På nett | Live | Ekte | lokalmatringen.no |
| 8 | Gudbrandsdalsmat SA | Regionalt samvirke | Gudbrandsdalen | B2B | Via Tine | Faktura | Live | Ekte | gudbrandsdalsmat.no |
| 9 | Rørosmat SA | Regional merkevare/samvirke | Røros-traktene | B2B + B2C | Samvirke-distribusjon | — | Live | Ekte | rorosmat.no |
| 10 | Mat og drikke fra Innlandet SA | Samvirke | Innlandet | B2B + offentlig | — | — | Live | Ekte | — |
| 11 | Godt Lokalt / DLVRY | B2B-grossist | Landsdekkende | B2B (HoReCa+dagligvare) | Grossist-logistikk | Faktura | Live, dominerende B2B | Ekte | godtlokalt.no / dlvry.no |
| 12 | Dagens | B2B-salgskanal | Oslo m.fl. | B2B (storkjøkken/restaurant) | — | — | Live | Ekte | dagens.farm |
| 13 | Oslo Kooperativ | Food coop | Oslo | B2C (medlem) | Henting | Medlem | Live | Ekte | kooperativet.no |
| 14 | lokalmat.no (Stiftelsen Norsk Mat) | Katalog + compliance | Hele Norge | Plumbing | — | — | Live | Infrastruktur | lokalmat.no |
| 15 | HANEN | Medlemsorg/agroturisme | Hele Norge | Nettverk | — | — | Live | Nettverk | hanen.no |
| 16 | Bondens Marked | Fysisk marked | Hele Norge | B2C | Oppmøte | Kontant/Vipps | Live | Ekte | bondensmarked.no |

---

## 2. Berikelse — 16 rader, én per aktør

Hver rad linker direkte til Brreg-oppslaget brukt. «Aktivitets-URL» = nettsted slått opp 2026-06-06 for å bekrefte at innholdet lever.

### Rad 1 — REKO-ringen
- **Juridisk eier av varemerket:** Norsk Bonde- og Småbrukarlag (REKO selv er nettverk uten eget org.nr)
- **Org.nr:** 970167943
- **Form:** Forening/lag/innretning (FLI)
- **Stiftet:** 1913-06-21
- **Kommune:** Oslo
- **Ansatte:** 11
- **Omsetning siste år:** ikke funnet (forening, regnskap ikke åpent i Brreg regnskapsregister)
- **Status:** LIVE (Småbrukarlaget registrert, ikke slettet/konkurs)
- **Brreg-evidens:** https://data.brreg.no/enhetsregisteret/api/enheter/970167943
- **Aktivitets-URL:** https://smabrukarlaget.no
- **Sist verifisert:** 2026-06-06

### Rad 2 — LocalFood
- **Juridisk navn:** LOCAL FOOD AS
- **Org.nr:** 913535782
- **Form:** Aksjeselskap (AS)
- **Stiftet:** 2014-04-15
- **Kommune:** Moss
- **Ansatte:** ikke funnet (`antallAnsatte` = null i Brreg)
- **Omsetning siste år:** 0 kr (regnskapsår 2024); driftsresultat −297 550 kr; årsresultat −751 865 kr
- **Status:** DVALE (driftsinntekter 0 < 100 000 kr — møter DVALE-regel; appen viser ferske produkter juni 2026, transaksjoner går utenom selskapet)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/913535782
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/913535782
- **Aktivitets-URL:** https://localfood.no (verifisert 2026-06-06: REKO-events juni 2026, produktlister aktive)
- **Sist verifisert:** 2026-06-06

### Rad 3 — Fuud
- **Juridisk navn:** SHARENOTWASTE AS
- **Org.nr:** 924540397
- **Form:** Aksjeselskap (AS)
- **Stiftet:** 2020-01-20
- **Kommune:** Trondheim
- **Ansatte:** ikke funnet (`antallAnsatte` = null)
- **Omsetning siste år:** 1 269 kr (regnskapsår 2024); driftsresultat −2 563 432 kr; årsresultat −2 563 393 kr
- **Status:** DVALE (driftsinntekter 1 269 < 100 000 kr — møter DVALE-regel)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/924540397
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/924540397
- **Aktivitets-URL:** https://fuud.no (verifisert 2026-06-06: nettsted oppe, footer viser «2020», 12 produsenter listet, ingen dato på siste innlegg)
- **Sist verifisert:** 2026-06-06

### Rad 4 — Matfra.no
- **Juridisk navn:** MATFRA.NO AS
- **Org.nr:** 921646755
- **Form:** Aksjeselskap (AS)
- **Stiftet:** ikke funnet (Brreg returnerer ikke stiftelsesdato for slettet enhet)
- **Kommune:** ikke funnet (samme grunn)
- **Ansatte:** ikke funnet
- **Omsetning siste år:** ikke funnet (ingen regnskap tilgjengelig etter sletting)
- **Status:** DØD (`slettet=true`, slettedato 2025-08-07)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/921646755
- **Aktivitets-URL:** matfra.no (ikke aktivert)
- **Sist verifisert:** 2026-06-06

### Rad 5 — MAT24.no
- **Juridisk navn:** DELES ARE TERJESEN (enkeltpersonforetak)
- **Org.nr:** 925992720
- **Form:** Enkeltpersonforetak (ENK)
- **Stiftet:** ikke funnet (ENK har ikke `stiftelsesdato` i Brreg; registreringsdato 2020-11-19)
- **Kommune:** Ørland
- **Ansatte:** ikke funnet
- **Omsetning siste år:** ikke funnet (ENK uten regnskapsplikt; ingen åpne tall)
- **Status:** LIVE (Brreg aktiv + nettsted med blogginnlegg datert 12. mars 2026 og 5. mars 2026)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/925992720
- **Aktivitets-URL:** https://www.mat24.no (verifisert 2026-06-06: «Siste annonser» aktiv, copyright «© 2026 MAT24»)
- **Sist verifisert:** 2026-06-06

### Rad 6 — Dyrket.no
- **Juridisk navn:** DYRKET.NO AS
- **Org.nr:** 913736818
- **Form:** Aksjeselskap (AS)
- **Stiftet:** 2014-06-02
- **Kommune:** Hole
- **Ansatte:** 12
- **Omsetning siste år:** 48 690 055 kr (regnskapsår 2024); driftsresultat −11 572 706 kr; årsresultat −11 867 656 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/913736818
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/913736818
- **Aktivitets-URL:** https://www.dyrket.no
- **Sist verifisert:** 2026-06-06

### Rad 7 — Lokalmatringen AS
- **Juridisk navn:** LOKALMATRINGEN AS
- **Org.nr:** 919022418
- **Form:** Aksjeselskap (AS)
- **Stiftet:** ikke funnet i Brreg-respons (Proff oppgir 2017-05-23 — ikke verifisert direkte fra Brreg fordi enheten er slettet)
- **Kommune:** ikke funnet i Brreg-respons (Proff oppgir Bergen)
- **Ansatte:** ikke funnet
- **Omsetning siste år:** ikke funnet
- **Status:** DØD (`slettet=true`, slettedato 2025-05-30)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/919022418
- **Aktivitets-URL:** https://www.lokalmatringen.no (nettsted aktivt, melder «inaktiv på ubestemt tid»)
- **Sist verifisert:** 2026-06-06

### Rad 8 — Gudbrandsdalsmat SA
- **Juridisk navn:** GUDBRANDSDALSMAT SA
- **Org.nr:** 989815253
- **Form:** Samvirkeforetak (SA)
- **Stiftet:** 2006-03-30
- **Kommune:** Sel
- **Ansatte:** 5
- **Omsetning siste år:** 14 458 198 kr (regnskapsår 2025); driftsresultat −335 221 kr; årsresultat −368 154 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/989815253
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/989815253
- **Aktivitets-URL:** lokalmat.no/produsenter-liste/produsentnettverk/gudbrandsdalsmat
- **Sist verifisert:** 2026-06-06

### Rad 9 — Rørosmat SA
- **Juridisk navn:** RØROSMAT SA
- **Org.nr:** 980930882
- **Form:** Samvirkeforetak (SA)
- **Stiftet:** 1999-06-30
- **Kommune:** Røros
- **Ansatte:** 13
- **Omsetning siste år:** 48 953 333 kr (regnskapsår 2024); driftsresultat −320 769 kr; årsresultat −1 677 888 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/980930882
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/980930882
- **Aktivitets-URL:** https://hanen.no (Rørosmat profilert der)
- **Sist verifisert:** 2026-06-06

### Rad 10 — Mat og drikke fra Innlandet SA
- **Juridisk navn:** MAT & DRIKKE FRA INNLANDET SA
- **Org.nr:** 934400631
- **Form:** Samvirkeforetak (SA)
- **Stiftet:** 2024-09-27
- **Kommune:** Lillehammer
- **Ansatte:** ikke funnet (`antallAnsatte` = null)
- **Omsetning siste år:** ikke funnet (Brreg regnskapsregister returnerer 404 — ingen regnskap levert ennå, stiftet sep 2024)
- **Status:** LIVE (Brreg-status aktiv; for ny til driftsinntekt-baseert evaluering, faller tilbake på registreringsstatus)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/934400631
- **Aktivitets-URL:** ikke funnet (ingen offisiell egen URL i grunnrapport; referert via Innovasjon Norge)
- **Sist verifisert:** 2026-06-06

### Rad 11 — Godt Lokalt / DLVRY
- **Juridiske enheter (3 — paraply med søsterselskaper):**
  - GODT LOKALT AS — **org.nr 962178278**, AS, stiftet 1991-08-16, Larvik, 5 ansatte. Omsetning 2024: 28 208 791 kr; driftsresultat +200 723 kr; årsresultat +178 175 kr.
  - GODT LOKALT ØST AS — **org.nr 995752204**, AS, stiftet 2010-05-28, Frogn, 14 ansatte. Omsetning 2024: 71 389 470 kr; driftsresultat −553 863 kr; årsresultat −572 100 kr.
  - DLVRY AS — **org.nr 926493353**, AS, stiftet 2021-01-01, Oslo, 40 ansatte. Omsetning 2024: 47 091 541 kr; driftsresultat −41 813 204 kr; årsresultat −59 274 678 kr.
- **Sum 3 enheter, omsetning 2024:** 146 689 802 kr
- **Status:** LIVE (alle tre registrert, ingen slettet/konkurs)
- **Brreg enhet (eksempler):** https://data.brreg.no/enhetsregisteret/api/enheter/962178278 ; https://data.brreg.no/enhetsregisteret/api/enheter/995752204 ; https://data.brreg.no/enhetsregisteret/api/enheter/926493353
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/962178278 ; https://data.brreg.no/regnskapsregisteret/regnskap/995752204 ; https://data.brreg.no/regnskapsregisteret/regnskap/926493353
- **Aktivitets-URL:** https://www.dlvry.no
- **Sist verifisert:** 2026-06-06
- **Merknad — grunnrapportens «>1 mrd kr 2025»:** ikke funnet i åpne regnskap for noen enkelt enhet i paraplyen. Summen over (147 MNOK) er kun de 3 sentrale selskapene 2024. 1 mrd-tallet må gjelde aggregert nettverk inkl. franchise/regionseiere som ikke er kartlagt her, eller 2025-tall som ikke er publisert i regnskapsregisteret per 2026-06-06. Re-verifisering kreves mot NHO Reiseliv-kilden før bruk i søknad.

### Rad 12 — Dagens
- **Juridisk navn (nåværende):** FOOVI AS (Dagens-merket rebrandet)
- **Org.nr:** 927356139 (FOOVI HOLDING AS: 927356112)
- **Form:** Aksjeselskap (AS)
- **Stiftet:** 2021-05-21
- **Kommune:** Oslo
- **Ansatte:** ikke funnet (`antallAnsatte` = null)
- **Omsetning siste år:** 23 181 312 kr (regnskapsår 2024); driftsresultat −10 520 476 kr; årsresultat −13 571 983 kr
- **Status:** REBRANDET (selskapet LIVE under nytt navn; dagens.farm 301-redirect → foovi.no)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/927356139
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/927356139
- **Aktivitets-URL:** https://foovi.no (verifisert 2026-06-06: aktiv B2B-software for matsalg/innkjøp)
- **Sist verifisert:** 2026-06-06

### Rad 13 — Oslo Kooperativ
- **Juridisk navn:** KOOPERATIVET SA
- **Org.nr:** 911798956
- **Form:** Samvirkeforetak (SA)
- **Stiftet:** 2013-04-02
- **Kommune:** Oslo
- **Ansatte:** ikke funnet (`antallAnsatte` = null)
- **Omsetning siste år:** ikke funnet (Brreg regnskapsregister ikke åpent for denne SA)
- **Status:** LIVE (Brreg aktiv + nettsted publiserer «Kalender utlevering 2026», fast adresse Mathallen Vulkan 5)
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/911798956
- **Aktivitets-URL:** https://www.kooperativet.no (verifisert 2026-06-06)
- **Sist verifisert:** 2026-06-06

### Rad 14 — lokalmat.no (Stiftelsen Norsk Mat)
- **Juridisk navn:** STIFTELSEN NORSK MAT
- **Org.nr:** 990675627
- **Form:** Stiftelse
- **Stiftet:** 2006-12-18
- **Kommune:** Oslo
- **Ansatte:** 24
- **Omsetning siste år:** 108 472 688 kr (regnskapsår 2025); driftsresultat −1 184 574 kr; årsresultat −1 020 787 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/990675627
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/990675627
- **Aktivitets-URL:** https://www.lokalmat.no
- **Sist verifisert:** 2026-06-06

### Rad 15 — HANEN
- **Juridisk navn:** NÆRINGSORGANISASJONEN HANEN – FOR GARDSMAT OG BYGDETURISME
- **Org.nr:** 987257024
- **Form:** Forening/lag/innretning (FLI)
- **Stiftet:** 2004-06-18
- **Kommune:** Oslo
- **Ansatte:** 8
- **Omsetning siste år:** 12 333 990 kr (regnskapsår 2024); driftsresultat +265 142 kr; årsresultat +276 481 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/987257024
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/987257024
- **Aktivitets-URL:** https://www.hanen.no
- **Sist verifisert:** 2026-06-06

### Rad 16 — Bondens Marked
- **Juridisk navn:** STIFTELSEN BONDENS MARKED NORGE
- **Org.nr:** 995680254
- **Form:** Stiftelse
- **Stiftet:** 2010-04-27
- **Kommune:** Oslo
- **Ansatte:** ikke funnet (`antallAnsatte` = null)
- **Omsetning siste år:** 4 168 159 kr (regnskapsår 2024); driftsresultat +732 378 kr; årsresultat +839 786 kr
- **Status:** LIVE
- **Brreg enhet:** https://data.brreg.no/enhetsregisteret/api/enheter/995680254
- **Brreg regnskap:** https://data.brreg.no/regnskapsregisteret/regnskap/995680254
- **Aktivitets-URL:** https://www.bondensmarked.no
- **Sist verifisert:** 2026-06-06

---

## 3. Statusendringer vs. grunnmatrise

Per status-definisjonen i toppen:

- **Rad 4 Matfra.no:** «Live» → **DØD** (Brreg slettedato 2025-08-07).
- **Rad 7 Lokalmatringen AS:** «Live» → **DØD** (Brreg slettedato 2025-05-30).
- **Rad 3 Fuud:** «Live» → **DVALE** (driftsinntekter 1 269 kr 2024 < 100 000-grensen).
- **Rad 2 LocalFood:** «Live» → **DVALE** (driftsinntekter 0 kr 2024 < 100 000-grensen; merknad: appen er aktiv på nettstedet, transaksjonsstrøm går utenom selskapet).
- **Rad 12 Dagens:** «Live» → **REBRANDET** (juridisk enhet Foovi AS lever; dagens.farm redirecter til foovi.no).
- **Rad 11 Godt Lokalt / DLVRY:** status uendret LIVE, men grunnrapportens omsetningstall «>1 mrd kr 2025» er ikke verifiserbart i åpne regnskap per 2026-06-06 — se merknad under rad 11.

Øvrige 10 rader: status uendret LIVE.

---

## 4. Hva som mangler i Brreg-evidensen

Felt der «ikke funnet» dukker opp:
- Ansatte for SA/FLI/Stiftelse/ENK: Brreg returnerer ofte `antallAnsatte: null` selv for aktive enheter (registreres ikke for alle organisasjonsformer).
- Omsetning for foreninger (REKO/Småbrukarlaget), enkeltpersonforetak (MAT24) og enkelte SA (Oslo Kooperativ): regnskapsregisteret returnerer 404 — disse har ikke regnskapsplikt på samme måte som AS.
- Stiftelsesdato/kommune for slettede enheter (Matfra.no, Lokalmatringen): Brreg `SlettetEnhet`-respons inneholder bare navn, org.nr, organisasjonsform, slettedato.

Ingen verdier i tabellen er gjettet. Der Brreg ikke leverte verdi, står «ikke funnet» eksplisitt.
