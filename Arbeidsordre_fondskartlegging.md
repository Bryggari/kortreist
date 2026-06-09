# Arbeidsordre — Kartlegging av norske støtteordninger for Kortreist (distrikt)

> Spec-first-kontrakt. Skal kjøres uten videre dialog. Utfører leverer xlsx + md-rapport per output-kontrakt (§9). Ved manglende info: list i ÅPNE_SPØRSMÅL (§11) og stopp — ikke gjett.

---

## INTENT
Levere en fullest mulig, kildefestet oversikt over støtteordninger (nasjonale, regionale, kommunale, private) som Kortreist kan søke, med eksplisitt kvalifisert/ikke-kvalifisert-vurdering per ordning og en vektet rangering av hvor mulighetene er størst — inkludert et kommune-lag som identifiserer mottakelige distriktskommuner der vi og kommunen slipper å skyte inn mye kapital selv.

## SØKERPROFIL (premiss for kvalifisering)
- **Org.form:** norsk AS **under registrering** (org.nr ikke tildelt ennå).
- **Konsekvens:** ordninger som krever tildelt org.nr / etablert selskap markeres `BETINGET — krever fullført registrering`. Ordninger for forprosjekt/etablerer/oppstart er i utgangspunktet i scope.
- **Fase:** oppstart/etablering. Ingen historiske regnskap.
- **Egenkapital til medfinansiering:** lav → egenandel-krav vektes tungt (§7).
- **Sektorprofil:** matmarkedsplass · matsvinn/ukurant vare · digital plattform · inkluderende distriktsarbeid (iVekst/NAV) · landbruks-/matprodusent-tilknytning.

## SCOPE
**IN:**
1. Nasjonale virkemidler (Innovasjon Norge, SIVA, Landbruksdirektoratet/LUF, NAV-tilskudd, departementale programmer).
2. Regionale midler (fylkeskommunale utviklings-/næringsmidler — per relevant fylke).
3. Kommunale næringsfond (og hvordan de er finansiert: stat-/fylkematet vs. kommunens egen pung).
4. Private/halvprivate (sparebankstiftelser, Gjensidigestiftelsen, Handelens Miljøfond, andre tema-stiftelser, Sametinget der relevant).
5. Sektorspesifikke potter: matsvinn, landbruks-/matbasert verdiskaping, arbeidsinkludering.
6. **Kommune-lag:** virkemiddelsone, kommuner i sonen, deres økonomi (frie inntekter, ROBEK), hva kommunen selv skriver om næringsetablering (næringsplan/nettsider), og kontor-/lokaltilgjengelighet (næringshage, kontorfellesskap, ledige næringslokaler).

**OUT:**
- Søknadsskriving (egen senere oppgave).
- Lån/garantier behandles bare som notat, ikke rangert som tilskudd.
- EU-/internasjonale midler (egen runde hvis ønsket).
- Ordninger som åpenbart ikke treffer sektor (f.eks. ren reiseliv-spesifikk) — noteres som «vurdert, utelatt: grunn».

## KILDEHVITLISTE (kun offisielle/primære)
innovasjonnorge.no · regjeringen.no (KDD) · distriktssenteret.no · siva.no · landbruksdirektoratet.no · nav.no · lovdata.no · ssb.no (KOSTRA/kommuneøkonomi) · fylkeskommunenes egne nettsider · kommunenes egne nettsider/næringsplaner · sametinget.no · fondenes/stiftelsenes egne sider · forskrift om differensiert arbeidsgiveravgift (soner) · ROBEK-listen (KDD).
Sekundærkilder (presse o.l.) kun for å *finne* en ordning, aldri som tallkilde. Tall hentes fra primærkilde.

## SKJEMA-KONTRAKT — én rad per ordning (xlsx ark «Ordninger»)
| Felt | Innhold |
|---|---|
| `ordning` | navn |
| `forvalter` | hvem tildeler |
| `nivaa` | nasjonal / regional / kommunal / privat |
| `pott_eller_tildeling` | total pott og/eller typisk tildelingsstørrelse (kr) |
| `geografi` | landsdekkende / tiltakssone / fylke / kommune |
| `fase` | idé / forprosjekt / etablering / vekst |
| `sektor_fit` | mat / matsvinn / digital / inkludering / landbruk (flagg) |
| `soekerkrav` | org.form, selskapsalder, andre vilkår |
| `egenandel` | kr og % som søker må stille |
| `krever_kommunal_medfin` | ja / nei / ukjent |
| `frist` | dato / løpende |
| `kvalifisert` | **JA / NEI / BETINGET** |
| `kvalifiseringsgrunn` | **paragraf/vilkår som avgjør** (obligatorisk) |
| `kilde_url` | primærkilde |
| `verifisert_dato` | dato hentet |
| `epistemisk` | [V] / [E] / ukjent |

## KOMMUNE-KONTRAKT — én rad per kandidatkommune (xlsx ark «Kommuner»)
| Felt | Innhold |
|---|---|
| `kommune` / `fylke` | |
| `virkemiddelsone` | distriktspolitisk sone (I–IV) + differensiert AGA-sats |
| `tiltakssone` | ja/nei (Finnmark + Nord-Troms) |
| `kommuneokonomi` | frie inntekter per innb. + netto driftsresultat (SSB/KOSTRA) |
| `robek` | ja/nei |
| `naeringsfond` | har eget? finansiert hvordan? størrelse? |
| `kommunen_om_naering` | hva kommunen selv skriver (næringsplan/nettside) + URL |
| `kontortilgang` | næringshage/kontorfellesskap/ledige lokaler (ja/nei + kilde) |
| `mottakelighet_score` | beregnet (§7) |
| `kilde_url` / `verifisert_dato` | |

> Seed (må verifiseres, ikke antas): tiltakssonen = Finnmark + Nord-Troms (Karlsøy, Kvænangen, Kåfjord, Lyngen, Nordreisa, Skjervøy, Storfjord). Troms og Finnmark ble delt i to fylker igjen fra 2024. Lofoten-kommuner ligger i Nordland. Bekreft gjeldende sone-forskrift og kommunelister mot lovdata/regjeringen.

## RANGERINGS-RUBRIKK (xlsx ark «Rangering», justerbare vekter)
Score 1–5 per driver, vekt × score, sortér synkende. Standardvekter (kan endres i arket):
| Driver | Vekt (default) | Retning |
|---|---|---|
| Pott/tildelingsstørrelse | 0,20 | større = bedre |
| Kvalifiseringssannsynlighet | 0,25 | høyere = bedre |
| Lav egenandel | 0,20 | lavere krav = bedre |
| Lav kommune-avhengighet | 0,10 | mindre kommunal medfin = bedre |
| Strategisk treff (etableringssted/sektor-synergi) | 0,10 | bedre = bedre |
| Lav søknadsinnsats vs. odds | 0,10 | lettere = bedre |
| Tidslinje (frist passer) | 0,05 | nærmere/løpende = bedre |
Output: topp 5–8 ordninger + topp 3–5 kommuner, med begrunnet rangering.

## VERIFIKASJONSREGEL
- Hver tall-celle: primær-URL + `verifisert_dato`. Satser/potter re-verifiseres mot gjeldende kilde.
- `kvalifisert` må siteres mot vilkår (`kvalifiseringsgrunn`), aldri magefølelse.
- Estimat merkes [E]; ukjent skrives «ukjent — ikke gjettet», ikke tom.
- Motstrid mellom kilder → noter begge + dato, ikke velg stille.

## OUTPUT-KONTRAKT
1. `Fondskartlegging_scorecard.xlsx` — ark: «Ordninger», «Kommuner», «Rangering» (justerbare vekter), «Kildelogg».
2. `Fondskartlegging_rapport.md` — seksjoner: (a) sammendrag + topp-anbefaling, (b) kommune-/sone-analyse med svar på «hvor er vi mest mottatt uten å måtte investere selv», (c) kvalifisert-tabell med paragraf, (d) ikke-kvalifisert + grunn, (e) hull/åpne spørsmål, (f) kildelogg med URL + dato. To regnskap holdes atskilt der relevant (kjernedrift vs. tilskuddsakselerasjon). Ingen oversell av tilknytning prosjektet ikke har.

## ARBEIDSFORM
To-pass: (1) bred sveip → fyll «Ordninger» for 15–25 ordninger + «Kommuner» for 8–15 kandidater; (2) dyp verifikasjon på topp 5–8 ordninger + topp 3–5 kommuner (les faktisk regelverk/forskrift, ikke bare oversiktsside).

## STOPPREGLER / ÅPNE_SPØRSMÅL
Stopp og list hvis: (a) en ordnings vilkår ikke kan avgjøres fra primærkilde; (b) søkerform (AS under registrering) gjør kvalifisering uavklart for en stor pott; (c) geografi-scope må snevres (hvilke fylker prioriteres hvis listen blir for lang). Ikke fyll DESIGN/rangering på gjetning.

---

**Spørsmål til deg før kjøring (besvar, så låser jeg og kjører):**
- Q1: Skal alle fylker dekkes, eller prioritere Nordland + Finnmark + Troms (Lofoten/Finnmark-vinkelen) i denne runden?
- Q2: «Code»/CC eller research her? (Min anbefaling: research her med websøk; CC bygger kun xlsx fra verifiserte data.)
- Q3: Skal lån/garantier (f.eks. IN lavrisikolån) tas helt ut, eller med som notat-kolonne?
