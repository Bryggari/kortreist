# KRAVREGISTER — juridiske sider kortreist.store

Hver rad: krav → kilde → hvor det dekkes. Hash-referanser løses opp i `KILDELOGG.md`.
«PV» = personvernerklæring, «VK» = vilkår, «TE» = tilgjengelighetserklæring, «B1» = voucher-notat, «BL» = beslutningsliste.

## A. Personvernerklæring (GDPR art. 13 + tilgrensende)

| ID | Kilde | Krav | Dekkes i |
|---|---|---|---|
| A1 | GDPR art. 13(1)(a) | Behandlingsansvarliges identitet og kontaktopplysninger | PV §1 |
| A2 | GDPR art. 13(1)(b) + art. 37(1) | Ombuds kontaktinfo hvis utpekt; plikt kun ved off. myndighet / storskala monitorering / storskala art. 9-10 | PV §1 + BL (ombud) |
| A3 | GDPR art. 13(1)(c) + art. 6(1) | Formål + rettslig grunnlag per behandling | PV §3 (tabell) |
| A4 | GDPR art. 13(1)(d) | Berettigede interesser angitt der art. 6(1)(f) brukes | PV §3 |
| A5 | GDPR art. 13(1)(e) | Mottakere/kategorier av mottakere (databehandlere, Vipps) | PV §4 |
| A6 | GDPR art. 13(1)(f) | Tredjelandsoverføring + garantier, eller bekreftet EU/EØS | PV §4 |
| A7 | GDPR art. 13(2)(a) | Lagringstid eller kriterier per kategori | PV §5 + BL (lagringstider) |
| A8 | GDPR art. 13(2)(b) | Rettighetene: innsyn, retting, sletting, begrensning, protest, portabilitet | PV §8 |
| A9 | GDPR art. 13(2)(c) | Rett til å trekke samtykke når som helst | PV §8 |
| A10 | GDPR art. 13(2)(d) | Klagerett til Datatilsynet | PV §8 |
| A11 | GDPR art. 13(2)(e) | Om avgivelse er nødvendig for avtalen + konsekvens av å la være | PV §3 |
| A12 | GDPR art. 13(2)(f) + art. 22 | Forekomst av automatiserte avgjørelser; per i dag: ingen — voucher-kvalifisering behandles i B1 før lansering | PV §6; B1 |
| A13 | Bokføringsloven § 13 annet ledd | Ordre/salgsbilag oppbevares 5 år etter regnskapsårets slutt; lagres atskilt (Datatilsynet-veileder) | PV §5 |
| A14 | Ekomloven § 3-15 | Cookies: informasjon + GDPR-samtykke; unntak for «strengt nødvendig … etter brukerens uttrykkelige forespørsel»; kun-nødvendige → banner verken nødvendig eller anbefalt (Datatilsynet 03.04.2025) | PV §7 + BL (cookie-løsning) |
| A15 | Mfl. § 15 (1) og (3) | Nyhetsbrev krever forutgående samtykke; unntak eksisterende kundeforhold m/ reservasjonsadgang | PV §6 |
| A16 | GDPR art. 13(3) / formålsbegrensning | `verifisert_kjoper`: kjøpshistorikk gjenbrukes til merke på anmeldelse — opplyses som eget formål | PV §6 |
| A17 | Mfl. § 11 fjerde ledd | Øreavrunding: uttrykkelig samtykke, aldri forhåndsavkrysset; ikke Kortreist-inntekt | PV §6 + VK §10 |
| A18 | GDPR art. 12 | Klart og enkelt språk, lett tilgjengelig | Hele PV (B1-språknivå) |

## B. Kjøps- og brukervilkår

| ID | Kilde | Krav | Dekkes i |
|---|---|---|---|
| B1 | Angrerettloven § 9a | Markedsplass-plikter: opplyse om selger er næringsdrivende, at forbrukervern ikke gjelder mot privat selger, pliktfordeling selger/plattform, rangeringsparametre | VK §2–§3 |
| B2 | Angrerettloven § 8(1)(h) | Opplyse om angrerett der den finnes + angreskjema | VK §5 |
| B3 | Angrerettloven § 8(1)(k) | Opplyse FØR kjøp når varen er unntatt angrerett etter § 22 | VK §5 + UI-krav i BL |
| B4 | Angrerettloven § 22(1)(b) | Unntak: varer som forringes eller raskt går ut på dato (ferskvarer) | VK §5; N1 |
| B5 | Fkjl § 3 | Vilkår kan ikke fravike loven til skade for forbruker | VK gjennomgående; N1, N3 |
| B6 | Fkjl § 15(2) | Klasse 2: avvik fra normalkrav krever «spesielt opplyst» + «uttrykkelig og særskilt akseptert» | VK §7; N2 |
| B7 | Fkjl § 16(1)(a) | Mangel = avvik fra det avtalte; klasse 2-egenskaper er avtalt egenskap, ikke mangel | VK §7–§8 |
| B8 | Fkjl § 27 | Reklamasjon: rimelig tid, min. 2 mnd fra oppdagelse, maks 2 år | VK §8 |
| B9 | Avtl § 36/§ 37 | Vilkår må ikke være urimelige; uklarhet tolkes mot den næringsdrivende | hele VK; N3 |
| B10 | Mfl. § 22 | Forbud mot urimelige avtalevilkår; balanse + klarhet | hele VK; N3 |
| B11 | Ehandelsloven § 8 | Navn, adresse, e-post, orgnr, MVA-status alltid tilgjengelig | VK §1 (+ footer) |
| B12 | Ehandelsloven § 9(2) | Totalkostnad inkl. avgifter og levering i forbrukerforhold | VK §9 |
| B13 | Ehandelsloven § 11(d) | Mulighet til å finne og rette inntastingsfeil før bestilling | VK §4; UI-krav i BL |
| B14 | Mfl. § 11 fjerde ledd | Tilleggsbetaling (øreavrunding) krever uttrykkelig aktivt samtykke | VK §10 |
| B15 | Angrerettloven § 8 femte ledd | Opplysninger på norsk ved markedsføring mot norske forbrukere | hele VK |
| B16 | Fkjl § 27 tredje ledd | Reklamasjon kan settes frem mot den som har påtatt seg å avhjelpe — relevans for Kortreist som kontaktpunkt | VK §8; N2 |

## C. Tilgjengelighetserklæring

| ID | Kilde | Krav | Dekkes i |
|---|---|---|---|
| C1 | LDL § 18 | Privat virksomhet rettet mot allmennheten plikter universell utforming av IKT-hovedløsning | TE §1 |
| C2 | IKT-forskriften § 4 | Lovgulv private: WCAG 2.0 A+AA unntatt 1.2.3/1.2.4/1.2.5 (35 kriterier) | TE §2 |
| C3 | Uu-tilsynet FAQ (04.02.2026) | Erklæring på uustatus.no er kun pålagt offentlig sektor; privat erklæring er frivillig og anbefalt | TE §1 (ærlig ramme) |
| C4 | Uu-tilsynet EAA-side (01.10.2025) | EAA ikke i norsk rett/EØS ennå; gjelder i EU fra 28.06.2025 ved salg til EU-land; EN 301 549 under revisjon som harmonisert standard | TE §5 |
| C5 | LDL §§ 35–36 + forskriften § 8 | Klage: Diskrimineringsnemnda; tilsyn: Uu-tilsynet (Digdir) m/ pålegg og tvangsmulkt | TE §4 |
| C6 | Arbeidsordre §7 (policy) | Frivillig ambisjon WCAG 2.1 AA over lovgulvet; erklæringen skiller lovkrav fra ambisjon | TE §2 |
| C7 | Jurist-ordren §7 (merknad) + S3 | Samsvarsstatus kan ikke påstås uten gjennomført audit → status «under verifisering» | TE §3 |

## D. Voucher-notat (B1)

| ID | Kilde | Krav | Dekkes i |
|---|---|---|---|
| D1 | GDPR art. 22(1) | Forbud mot helautomatisk avgjørelse m/ rettsvirkning/betydelig påvirkning — kvalifisering for støtte ER betydelig påvirkning for vanskeligstilt | B1 §2 |
| D2 | GDPR art. 22(2)(c)+(3) | Unntak v/ uttrykkelig samtykke MED rett til reell menneskelig inngripen, å uttrykke synspunkt, å bestride | B1 §2 |
| D3 | Datatilsynet art. 22-veileder (21.03.2025) | «Heilautomatisk» = menneske uten reell innvirkning; inngripen må være reell, ikke proforma | B1 §2 |
| D4 | GDPR art. 35(1)+(3)(a) + Datatilsynets DPIA-liste (27.07.2023) | DPIA: systematisk evaluering m/ betydelig virkning + sårbare registrerte + økonomi-prediksjon → DPIA påkrevd før lansering | B1 §3 |
| D5 | GDPR art. 5(1)(c) | Minimering: lagre kvalifiseringsresultat (ja/nei + utløp), ikke inntektsdokumentasjon | B1 §4 |
| D6 | GDPR art. 9 (avgrensning) | Inntekt er ikke art. 9-kategori, men «svært personlig» i DPIA-forstand — behandles deretter | B1 §4 |

## Sporbarhetsmatrise mot jurist-ordren

| Jurist-ordren | Dekkes av |
|---|---|
| §4.1 behandlingsansvarlig | A1, A2 → PV §1 |
| §4.2 grunnlag per formål | A3, A4, A11 → PV §3 |
| §4.3 minimering/lagringstid | A7, A13 → PV §5 + BL |
| §4.4 databehandlere/overføring | A5, A6 → PV §4 |
| §4.5 rettigheter | A8–A10 → PV §8 |
| §4.6 cookies/samtykke | A14 → PV §7 + BL |
| §4.7 anmeldelser/verifisert_kjoper | A16 → PV §6 |
| §4.8 barn/aldersgrense | GDPR art. 8 (samtykke barn) → PV §2 + BL |
| §5.1 partsforhold/markedsplass | B1 → VK §2–§3 |
| §5.2 avtaleinngåelse/mikset kurv | B11–B13 → VK §4 |
| §5.3 angrerett/policy/AI-agent | B2–B5, B9–B10 → VK §5–§6; N1, N3 |
| §5.4 reklamasjon/ansvar | B6–B8, B16 → VK §7–§8 |
| §5.5 priser/MVA/simulert betaling | B12 → VK §9 |
| §5.6 levering/henting/risiko | B5 (fkjl §§ 7, 14, 28 suppleres i VK) → VK §11 |
| §5.7 kvalitetsklasser | B6, B7 → VK §7 |
| §5.8 konto/anmeldelser/oppførsel | B9, B10 → VK §12 |
| §5.9 verneting/lovvalg/endring | B5 (fkjl § 3 annet ledd), B9 → VK §13 + BL |
| §6 øreavrunding | A17, B14 → PV §6 + VK §10 |
| §7 tilgjengelighet | C1–C7 → TE |
| §8 voucher-GDPR | D1–D6 → B1-notat |
