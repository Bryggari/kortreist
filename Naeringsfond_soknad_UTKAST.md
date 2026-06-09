# Søknad til næringsfond — Kortreist (UTKAST)

> Utkast. `[FYLL INN]`-felt krever input fra deg (fond, utlysning, beløp, målgruppe-tall). Disiplin beholdt: to atskilte regnskap, estimat merket, ingen oversell av statlig/forsknings-tilknytning. Liste over nødvendige inputs nederst (§14).

---

## 1. Søker
- Navn / organisasjonsform / org.nr: `[FYLL INN]`
- Kontaktperson: Stian B · `[FYLL INN e-post/tlf]`
- Etableringssted (drift/admin): `[FYLL INN — åpen beslutning 2: AGA-sone + tilskudd + sulten kommune + arbeidskraft]`

## 2. Fond og utlysning det søkes mot
- Fond: `[FYLL INN — f.eks. kommunalt/regionalt næringsfond]`
- Utlysning/program: `[FYLL INN]`
- Søknadsfrist: `[FYLL INN]`
- Omsøkt beløp: `[FYLL INN]` · Samlet prosjektkostnad: `[FYLL INN]`

## 3. Sammendrag
Kortreist er en regional 3-sidig markedsplass der sluttbruker (B2C) og foredling/HoReCa (B2B) handler direkte fra matprodusent, med matsvinn (ukurant vare) som kjernekategori og motor. Prosjektet kombinerer tre formål næringsfondet typisk vektlegger: verdiskaping i distriktet, reduksjon av matsvinn, og sysselsetting av en gruppe som ellers står utenfor — uutdannede unge voksne — via en AI-støttet arbeidsmodell der **AI senker kompetanseterskelen, ikke lønna**.

Det som skiller denne søknaden fra en idéskisse: arbeidsmodellen er **allerede demonstrert**. En person uten programmeringsbakgrunn har bygget en fungerende MVP (verifisert mot live database) med samme metodikk som er tenkt overført til distriktsansatte. Bevisene er kildefestet og etterprøvbare (§7).

## 4. Bakgrunn og behov
`[FYLL INN lokal kontekst: ledighet/utenforskap blant unge i kommunen, matprodusenter uten salgskanal, REKO-tetthet]`

Generelt belegg (verifisert): REKO-ringene har 700 000+ kunder i Norge med kjente svakheter (Facebook-avhengighet, ustrukturert bestilling, ingen integrert betaling) — et marked Kortreist migrerer fra. Kilde: `Kortreist_Prosjektrapport.md` §10 (USN-doktorgrad + LocalFood.no).

## 5. Mål og delmål
- Hovedmål: `[FYLL INN — f.eks. etablere drift i X kommune, Y arbeidsplasser innen Z mnd]`
- Delmål 1: pilotdrift i valgt region (åpen beslutning 1).
- Delmål 2: onboarde N matprodusenter fra REKO. `[FYLL INN N]`
- Delmål 3: lære opp M distriktsansatte til fagbrev-ekvivalent nivå 1 (uke 12-modell). `[FYLL INN M]`

## 6. Målgruppe og samfunnsnytte
Primær arbeidskraft-målgruppe: uutdannede unge voksne i distriktet, via iVekst/NAV-samarbeid (arbeidslinja). Opplæringsløpet er konkret og målbart: `Kortreist_Opplaering_uke_for_uke.md` definerer uke-for-uke-progresjon med eval-terskler, anti-offloading-krav og en mestringsstige mot fagbrev-ekvivalent nivå (12 uker → mnd 12 → mnd 36). Samfunnsnytte: redusert matsvinn, lokal verdiskaping, og en replikerbar modell for å gjøre lav-formell-kompetanse-arbeidskraft produktiv.

## 7. Gjennomførbarhet — dokumentert (søknadens kjerneargument)
Modellen er ikke en hypotese om at «AI gjør hvem som helst produktiv». Den er testet på den hardeste oppgaven — å bygge programvare — av en person uten kodebakgrunn, og resultatet er verifisert:

- **MVP bygget og bevist mot live database.** 8 av 8 byggeoppgaver PASS mot live Supabase; atomisitet, samtidighet og tilgangskontroll faktisk testet, ikke antatt. Kilde: `Revisorrapport_Kortreist_MVP_M0_M2.md`.
- **Metodikken bærer, ikke talentet.** «Det funker» er betinget av et verify-mot-live-lag som nekter å melde suksess uten bevis. Et tidligere prosjekt (kontrollrom) viser kontrasten: der besto et system fire godkjenningsrunder på mock-tester og feilet på første ekte kjøring — lærdommen ble systematisert til 6 harde regler som så gjorde det neste bygget rent. Kilde: `Byggemetodikk_kryssprosjekt_med_kontrollrom.md`.
- **Ærlig kostnadsbilde.** Friksjon er målt, ikke skjult: $28-overskridelse, 2,8× for lavt estimat, ~90 % tid på manuell relé, 8 byggefeil (6 prosedyremessige). Det viser at modellen har et reelt dømmekraftsgulv — og at det ligger i arbeidsflyt, ikke i å skrive kode. Kilde: samme rapport §11.

For en fondsforvalter er poenget: søkeren har allerede gjennomført den vanskeligste varianten av det opplæringsløpet som skal tilbys distriktsansatte, og kan dokumentere både hva som virker og hva som koster.

## 8. Aktiviteter og fremdrift
`[FYLL INN tidslinje]` — kritisk sti per prosjektrapport §17: AI-/distriktsarbeid-kartlegging → velg pilotregion + etableringssted → enhetsøkonomi-modell → discovery hos REKO-bønder → bonde-onboarding → GTM.

## 9. Organisering og roller
`[FYLL INN]` — iVekst/NAV-partner (gates pilotregion), driftsteam, opplæringsansvar. Rolleseparasjon og kvalitetssikring (verify-mot-live, eval-lag) er allerede utviklet og overførbar.

## 10. Budsjett — to atskilte regnskap
Per prosjektdisiplin holdes selvbærende kjernedrift og tilskuddsfinansiert akselerasjon adskilt.

**A. Selvbærende kjernedrift** (inntektsmiks: take rate + spread + data):
`[FYLL INN — krever enhetsøkonomi-modell, åpen beslutning 3, ikke bygget ennå]`

**B. Tilskuddsfinansiert akselerasjon** (det det søkes om her):
| Post | Beløp | Merknad |
|---|---|---|
| Opplæring/lønnstilskudd distriktsansatte | `[FYLL INN]` | NAV-tilskudd dekker fallende andel (40→30 %) |
| Etablering/utstyr | `[FYLL INN]` | |
| Pilotdrift | `[FYLL INN]` | |
| **Sum omsøkt** | `[FYLL INN]` | |

## 11. Finansieringsplan
`[FYLL INN — egenandel, andre tilskudd, lån, %-fordeling]`

## 12. Forventede resultater
- Arbeidsplasser: `[FYLL INN antall]` (helt/delvis tilskuddsfinansiert i oppstart, mål om overgang til kjernedrift).
- Matprodusenter med ny salgskanal: `[FYLL INN]`
- Matsvinn omsatt som ressurs: `[FYLL INN estimat — merkes [E]]`

## 13. Bærekraft og risiko
**Tilskuddstest** (prosjektets egen regel): «Forsvinner ordningen i morgen, overlever vi?» Kjernedriften (regnskap A) skal være selvbærende; tilskudd (B) finansierer akselerasjon, ikke drift. Dette må vises konkret når enhetsøkonomi-modellen er bygget (åpen beslutning 3).

**Risiko:** cold-start (rutetetthet) — avklares i enhetsøkonomi-modellen. Dømmekraftsgulv i AI-modellen — avbøtes av verify-mot-live + eval-lag (dokumentert). `[FYLL INN øvrige]`

**Ærlighet om tilknytning:** STYRK-rapporten er referanse, ikke en påstand om at noen institusjon står bak prosjektet. Ingen statlig/forsknings-backing utover det som faktisk foreligger.

## 14. Hva jeg trenger fra deg for å ferdigstille
1. **Fond + utlysning**: hvilket næringsfond, programnavn, frist, regelverk/maks beløp.
2. **Beløp**: omsøkt sum + samlet prosjektkostnad + egenandel.
3. **Søker**: org.form/org.nr (eller om det søkes som forprosjekt/privatperson).
4. **Sted + målgruppe-tall**: kommune, antall planlagte arbeidsplasser, antall ansatte i opplæring, antall produsenter.
5. **Lokal bakgrunn** (§4): ledighet/utenforskap-tall for kommunen hvis du har dem (ellers henter jeg fra SSB, kildefestet).
6. Vedlegg jeg foreslår: de to metodikk-rapportene + `Revisorrapport_Kortreist_MVP_M0_M2.md` + `Kortreist_Opplaering_uke_for_uke.md`.

Gi meg punkt 1–4 (minimum), så fyller jeg utkastet til ferdig søknad og henter resten kildefestet.
