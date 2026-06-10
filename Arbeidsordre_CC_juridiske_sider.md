# Arbeidsordre til Claude Code — Juridiske sider + GDPR-voucher-notat

**Avsender:** Kortreist (prosjekteier) · **Dato:** 2026-06-10
**Basis-spec:** `Arbeidsordre_jurist_juridiske_sider.md` (heretter «jurist-ordren»). Den er sannhet for scope og faktagrunnlag; denne ordren er eksekveringsplanen.
**Branch:** `juridiske-sider` · **Leveransekatalog:** `~/Projects/kortreist/juridisk/`
**Leveranser:** (1) personvernerklæring, (2) kjøps-/brukervilkår, (3) tilgjengelighetserklæring — publiserbar tekst limt inn i eksisterende sider — pluss (4) B1-notat om GDPR for voucher-funksjonen og (5) beslutningsliste til prosjekteier.

---

## 0. Rolle og epistemikk (les først)

- CC opptrer som **juridisk utreder**, ikke advokat. All leveransetekst merkes `UTKAST — til juristgjennomgang` til et menneske med juridisk ansvar har godkjent den. Dette fjernes ikke av CC.
- **Hver påstand om gjeldende rett SKAL ha kildeanker** (lov-id + paragraf/artikkel + hash, eller URL + dato for web-kilde). Påstand uten anker er feil, selv om den er riktig.
- **Ingen rettsregel skrives etter hukommelse.** Paragrafnummer, bokstaver i unntakslister og frister SKAL slås opp i kilde før de siteres. (Eksempel: nøyaktig hvilken bokstav i angrerettloven § 22 som unntar lett bedervelige varer — slås opp, hardkodes ikke her.)
- Jurist-ordrens `[E]`-merking (estimat/arbeidshypotese) videreføres i leveransene der avklaring mangler.
- Usikkerhet skjules ikke: der kildene ikke gir svar, skrives `[UAVKLART — krever jurist]` i teksten og punktet føres i BESLUTNINGSLISTE.md.

---

## 1. Kildeprotokoll

### 1.1 Mnemnon-speilet (primærkilde for norsk rett)

Verktøy: MCP-serveren `mnemnon-raw-jus` (`hent_lov`, `hent_forskrift`, `hent_karnov`, `hent_rettspraksis`, `sok_fulltekst`, `sok_filnavn`, `verifiser_hash`). Speilet ligger i `~/Projects/felles/mnemnon/raw/jus/` med proveniens (Lovdata Pro-URL, sha256, speilingsdato) per dokument.

**Kjerneverk — RAPPORTERT til stede i speilet ved planlegging 2026-06-10 (alle med Karnov-kommentar-PDF). Status er rapportert, ikke evidens: eksekverende sesjon SKAL re-verifisere hvert verk med `verifiser_hash` i Steg 1 før innholdet brukes, og føre hashen i KILDELOGG.md:**

| Verk | ID i speilet | Brukes til |
|---|---|---|
| Personopplysningsloven | `NL_lov_2018-06-15-38` | Leveranse 1 + 4. **Kjent defekt:** `canonical.md` er 56 bytes (kun stjernenote). Lovtekst leses fra `NL_lov_2018-06-15-38/`-katalogens HTML-kilde; kommentar fra `karnov/nl_lov_2018-06-15-38.pdf` (2,1 MB) via `pdftotext` |
| Angrerettloven | `NL_lov_2014-06-20-27` | Vilkår: angrerett-matrise, unntak for matvarer, opplysningsplikt før kjøp |
| Forbrukerkjøpsloven | `NL_lov_2002-06-21-34` | Vilkår: reklamasjon, ufravikelighet, mangler ved klasse 2-vare |
| Markedsføringsloven | `NL_lov_2009-01-09-2` | Vilkår: urimelige avtalevilkår; personvern: nyhetsbrev-samtykke (e-postmarkedsføring) |
| Avtaleloven | `NL_lov_1918-05-31-4` | Vilkår: lemping/urimelighet; «kjøper hefter for egen agent»-forankring |
| Ehandelsloven | `NL_lov_2003-05-23-35` | Begge: opplysningsplikt for tjenesteyter av informasjonssamfunnstjeneste |
| Bokføringsloven | `NL_lov_2004-11-19-73` | Personvern: lagringstid for ordre/bilag (rettslig forpliktelse) |
| Likestillings- og diskrimineringsloven | `NL_lov_2017-06-16-51` | Tilgjengelighetserklæring: plikt til universell utforming |
| Forskrift om universell utforming av IKT | `SF_forskrift_2013-06-21-732` | Tilgjengelighetserklæring: WCAG-referanse, hvem plikten gjelder, frister |

**Søk som SKAL kjøres i tillegg (funn kan utvide tabellen):**
- `sok_fulltekst("informasjonskapsler", kategori="lover")` — finne gjeldende cookie-hjemmel (ekomloven; ny lov kan ha erstattet § 2-7b).
- `sok_fulltekst("tilgjengelighetsdirektivet")` og `sok_fulltekst("EN 301 549", kategori="forskrifter")` — EAA-gjennomføring i norsk rett, jf. jurist-ordrens §7.4 `[E]`.
- `sok_fulltekst("angrerett", kategori="rettspraksis")` og `sok_fulltekst("formidler", kategori="rettspraksis")` — praksis om markedsplass-/agentrolle og unntak fra angrerett (75 608 avgjørelser i speilet).
- `sok_fulltekst("avtaleloven § 36", kategori="rettspraksis")` — tålegrense for strenge forbrukervilkår.

**Logging:** hver kilde som brukes føres i `juridisk/KILDELOGG.md` med rad-format
`| kilde | id/URL | sha256 (verifiser_hash) eller hentedato | brukt i (leveranse §) |`.
Hash-kolonnen fylles fra `verifiser_hash`-kall, ikke kopiert fra tidligere logg.

### 1.2 Eksterne kilder (kun der speilet ikke dekker)

Web-kilder brukes til forvaltningspraksis, veiledere og tredjeparters faktiske databehandling — aldri som erstatning for lovtekst som finnes i speilet. Ved motstrid vinner lovteksten. Hver web-kilde logges i KILDELOGG.md med URL + lesedato.

| Kilde | Brukes til |
|---|---|
| datatilsynet.no — veiledere om behandlingsgrunnlag, lagringstid, personvernombud, art. 22, og **listen over behandlinger som alltid krever DPIA** | Leveranse 1 + 4 |
| Forbrukertilsynet — veiledning om netthandel, angrerett og standardvilkår | Leveranse 2 |
| uutilsynet.no (Digdir) — krav til tilgjengelighetserklæringens innhold, uustatus.no, plikt for private virksomheter, EAA-ikrafttredelse | Leveranse 3 |
| EUR-Lex — konsolidert GDPR (2016/679) og EAA (direktiv (EU) 2019/882) | Fallback for forordnings-/direktivtekst hvis speilets HTML ikke dekker; artikkel-sitater |
| EDPB — guidelines om art. 22 og om samtykke | Leveranse 4 |
| Vipps MobilePay — personvernerklæring og vilkår | Faktagrunnlag: Vipps som egen behandlingsansvarlig (jurist-ordren §3) |
| Supabase — DPA og subprosessorliste | Databehandleravtale-punktet; bekrefte EU-region |
| Vercel — DPA (hvis Vercel-hosting bekreftes i Gate 0) | Samme |
| Mattilsynet — krav til merking ved netthandel (URL i jurist-ordren §9) | Vilkår §-ene om varepresentasjon |

---

## 2. Gate 0 — Faktagrunnlag fra repo (evidens, ikke antakelse)

> Alt i denne gaten er **planlagt arbeid** som produserer evidens-filer. Ingen leveransetekst skrives før Gate 0 er komplett. Tabell-listen i pkt. 1, audit-status og stub-beskrivelsen i pkt. 4 er **rapportert** fra planleggingen 2026-06-10 — de SKAL utledes på nytt fra repoet her, ikke gjenbrukes.

1. **Datakart →** `juridisk/DATAKART.md`. Kilde: `kortreist.store/supabase/migrations/0001–0019`. Per tabell (20 stk: `bruker`, `produsent`, `produkt`, `parti`, `kurv`, `ordre`, `ordrelinje`, `betaling`, `levering`, `reservasjon`, `anmeldelse`, `voucher`, `verifikasjonsmetadata`, `nedslagsfelt`, `salgsbilag`, `sporingspost`, `unntakskø`, `rute`, `haccp`, `esg_proveny_dok`): hvilke felt er personopplysninger, formål, og hvilket behandlingsgrunnlag jurist-ordren §4.2 tilordner. Migrasjon `0012_velferd_demo.sql` (voucher) og `0019_anmeldelse.sql` (`verifisert_kjoper`) leses i sin helhet.
2. **Kode-grep →** `juridisk/FAKTA.md` med grep-utdrag som evidens: cookie-setting for nedslagsfelt (jf. `0016_nedslagsfelt.sql` + web-appen), Supabase Auth-bruk, Vipps-integrasjonspunkter (simulert), nyhetsbrev-flyt (dobbel opt-in), RLS-policyer (`0002`, `0005`), `0018_juridisk_status_jsonb.sql`. Hosting-leverandør bekreftes fra repo/deploy-konfig — jurist-ordrens `[E]` om EU-hosting skal verifiseres eller stå som `[E]`.
3. **Tilgjengelighets-status:** les `Kortreist_Design_kanon.md`, `verify-design.js`-gaten og `audit/`-katalogen. Finnes det WCAG-audit-resultat? JA → grunnlag for samsvarsstatus. NEI → stoppregel S3 gjelder.
4. **Eksisterende stubber:** les de tre sidene (`apps/web/src/app/{personvern,vilkar,tilgjengelighetserklaering}/page.tsx`) og noter hvilke påstander som allerede står der og må korrigeres/kildebelegges (per 2026-06-10 inneholder de generisk tekst uten kildeankre).

**Gate-kriterium:** DATAKART.md + FAKTA.md ferdig, hosting avklart eller `[E]`-merket, audit-status avklart. Commit.

## 3. Steg 1 — Rettskildeinnhenting → `juridisk/KRAVREGISTER.md`

Hent verkene i §1.1, kjør søkene, og bygg kravregisteret. Rad-format:
`| krav-id | kilde (verk + § / art.) | hash-ref | hva kreves | dekkes i (leveranse + seksjon) |`

Minimum innhold:
- **GDPR art. 13/14**: hvert informasjonselement som egen rad (identitet, formål, grunnlag, mottakere, tredjelandsoverføring, lagringstid, rettigheter, klageadgang, automatiserte avgjørelser).
- **Angrerettloven**: opplysningsplikt før avtaleinngåelse, unntakene i § 22 relevant for matvarer, virkning av manglende opplysning.
- **Forbrukerkjøpsloven**: reklamasjonsregler og ufravikelighet; hva «mangel» betyr når redusert kvalitet (klasse 2) er avtalt egenskap.
- **Ehandelsloven**: opplysningsplikt om tjenesteyter, priser, avtaleprosess.
- **Markedsføringsloven**: urimelige vilkår; krav til samtykke for e-postmarkedsføring.
- **LDL + IKT-forskriften (+ ev. EAA-funn)**: hvem plikten gjelder, WCAG-nivå, erklæringskrav, fra når.
- **Bokføringsloven**: oppbevaringstid som styrer lagringstid for ordredata.
- **Cookie-hjemmel** (fra søk): krav til samtykke/informasjon for nedslagsfelt-cookien.

**Gate-kriterium:** alle rader har hash-ref i KILDELOGG.md; ingen rad med tomt kilde-felt. Commit.

## 4. Steg 2 — Analysenotater → `juridisk/notater/`

Hvert notat: konklusjon øverst, deretter begrunnelse med kildeankre, usikkerhet eksplisitt merket.

- **N1 Angrerett-matrise** (`N1-angrerett.md`): linjetype (`selger_av_rekord = produsent` / `kortreist`) × kundetype (B2C / B2B) → gjelder angrerett? hvilket unntak? hva må opplyses før kjøp? Svarer på jurist-ordrens §5.3, inkl. hvor langt «ikke-refunderbart, leverandørbeskyttende» faktisk holder rettslig.
- **N2 Partsforhold og markedsplassrolle** (`N2-partsforhold.md`): hvem er avtalepart per ordrelinje i mikset kurv; hvordan dette må kommuniseres i kjøpsøyeblikket; Kortreists ansvar som formidler vs. selger (§5.1, §5.2, §5.4).
- **N3 Kjøper hefter for egen AI-agent** (`N3-agentansvar.md`): avtale-/fullmaktsrettslig forankring for at bestilling via automatisert agent binder kjøperen; grensen mot urimelige vilkår (avtaleloven § 36, markedsføringslovens vilkårskontroll); den loggede «du bestiller 50 kg — bekreft»-flyten som bevissikring og informert binding (§5.3). Rettspraksis-søkene fra §1.1 brukes her.
- **N4 Voucher: art. 22 og DPIA** (`N4-voucher-gdpr.md`): utløser samtykkebasert inntektsverifisering art. 22; krav til menneske-i-løkken; er DPIA påkrevd (mot Datatilsynets liste); minimering og lagring av inntektsopplysninger (§8). Dette notatet er grunnlaget for leveranse 4.

**Gate-kriterium:** fire notater med konklusjon + ankre. Commit.

## 5. Steg 3 — Leveransetekster → `juridisk/leveranser/`

Skrives på klarspråk-nivå (B1); les `Bruker-profil_kognitiv_epilepsi.md` og hold setningene korte. Identifikatorer som ikke finnes ennå skrives `[utfylles ved registrering]` — aldri fabrikkeres. Ikke antyd statlig/forsknings-tilknytning (jurist-ordren §1, ramme).

1. `personvern.md` — komplett etter jurist-ordren §4.1–4.8, strukturert så hver seksjon refererer krav-id-er fra KRAVREGISTER. Dekker også øreavrunding til stiftelse (§6) og `verifisert_kjoper`-koblingen (§4.7).
2. `vilkar.md` — etter §5.1–5.9 + §6. Partsforhold per ordrelinje først; angrerett-seksjon bygget på N1; agentansvar på N3; klasse 2-forventning på N2/forbrukerkjøpsloven; simulert betaling eksplisitt til ekte Vipps er koblet.
3. `tilgjengelighetserklaering.md` — etter §7.1–7.4. Speiler faktisk audit-status fra Gate 0; uten audit leveres utkast merket «venter tilgjengelighetstest» (S3).
4. `B1_GDPR_voucher_notat.md` — eget notat etter §8, basert på N4, merket «forutsetning for at voucher kan bygges».
5. `BESLUTNINGSLISTE.md` — alle punkter prosjekteier må beslutte (minst: lagringstider per kategori, personvernombud ja/nei, cookie-løsning/banner, aldersgrense, verneting). Per punkt: CC-s forslag, alternativ, konsekvens.

**Gate-kriterium:** alle fem filer komplette uten TODO-er; `[UAVKLART]`-punkter speilet i BESLUTNINGSLISTE. Commit.

## 6. Steg 4 — Implementering i web-appen

- Lim leveransetekst 1–3 inn i de tre eksisterende `page.tsx`-filene. **Kun innhold** (`Seksjon`-blokker, tekst, `oppdatert`-dato) — ingen endring av `TekstSide`-komponent, ruting, metadata-struktur eller design.
- `pnpm exec tsc --noEmit` = 0 feil; sidene rendrer lokalt; design-gaten (`verify-design.js`) kjøres hvis den dekker disse rutene.
- Footer-lenkene til `/personvern`, `/vilkar`, `/tilgjengelighetserklaering` verifiseres.

**Gate-kriterium:** tsc grønn + tre sider rendrer med ny tekst. Commit per side, format `docs(juridisk): ...`.

## 7. Sluttgate — akseptkriterier (alle SKAL være oppfylt)

- **A1 Sporbarhet:** hvert punkt i jurist-ordrens §4, §5, §7 og §8 er mappet til en seksjon i en leveranse (sporbarhetsmatrise nederst i KRAVREGISTER.md). Udekkede punkter = blokker.
- **A2 Kildeanker:** hver rettslig påstand i leveransene har anker som løses opp i KILDELOGG.md (hash for speil-kilder, URL+dato for web).
- **A3 Ingen fabrikkerte identifikatorer:** grep over `juridisk/` og de tre sidene etter orgnr-/kontonr-/avtale-ID-mønstre (`\b\d{9}\b`, `\b\d{4}[. ]\d{2}[. ]\d{5}\b`) gir kun treff i `[utfylles ved registrering]`-kontekst.
- **A4 Beslutningsliste komplett** (minimumslisten i §5.5 over).
- **A5 Ingen hemmeligheter:** grep over alle nye/endrede filer etter nøkkel-mønstre (`SUPABASE`, `KEY`, `SECRET`, `TOKEN`, `eyJ`) = 0 treff; `.env*` er ikke sitert noe sted.
- **A6 Bygg:** `tsc --noEmit` = 0; sidene rendrer.
- **A7 UTKAST-merking:** alle tre sider + notat bærer «UTKAST — til juristgjennomgang»-merket.
- **A8 Leveransegate:** `~/.claude/bin/argus --mal "<jurist-ordrens leveransemål>" <diff>` er grønn før leveranse rapporteres.

## 8. Ikke-mål (gjør IKKE dette)

- Ikke selskapsregistrering, Vipps-avtale, ekte betalingsintegrasjon eller stiftelsesetablering.
- Ikke B2B-vilkår for Fase 2 utover det §5.3 eksplisitt ber om.
- Ikke gjennomføre DPIA — kun konkludere om den kreves, og levere mal/disposisjon.
- Ikke utføre WCAG-audit — erklæringen speiler foreliggende audit-resultat.
- Ikke endre datamodell, migrasjoner, komponentstruktur eller design.
- Ikke fjerne `[E]`-merker eller UTKAST-merket på egen hånd.

## 9. Risiko og stoppregler

| # | Situasjon | Regel |
|---|---|---|
| S1 | Personopplysningslovens/forordningens fulltekst kan ikke leses fra speilets HTML, Karnov-PDF eller EUR-Lex | STOPP leveranse 1 og 4. Skriv aldri GDPR-innhold etter hukommelse. Blokker og rapporter. |
| S2 | Et krav mangler kilde | Skriv `[UAVKLART — krever jurist]` i teksten + rad i BESLUTNINGSLISTE. Aldri gjett. |
| S3 | Ingen WCAG-audit-resultat foreligger | Lever erklæringsutkast merket «venter tilgjengelighetstest»; ingen samsvarspåstand publiseres. |
| S4 | N1-analysen viser at ønsket «ikke-refunderbar»-policy ikke holder for en linjetype/kundetype | Skriv det loven tillater, ikke det som er ønsket. Avviket fra ønsket policy føres øverst i BESLUTNINGSLISTE. |
| S5 | Karnov-PDF lar seg ikke ekstrahere med `pdftotext` | Les PDF-en direkte (Read-verktøyet håndterer PDF); hvis fortsatt uleselig: fortsett uten kommentar-støtte og merk det i KILDELOGG. |
| S6 | Web-kilde motsier lovtekst i speilet | Lovteksten vinner; avviket noteres i det relevante notatet. |

**Kjente risikoer:** (1) feilaktig juridisk slutning tross riktige kilder — mitigert av A2, S2 og UTKAST-merket; (2) utdaterte veiledere — mitigert av datostempel i KILDELOGG; (3) speilet er fra 2026-05-17 — lovendringer etter denne datoen fanges ikke; sjekk ikrafttredelses-noter i hentet tekst og merk usikkerhet.

## 10. Rapportering

Leveranseoppsummering (status, commits, A1–A8-resultat, blokkere) skrives til `kortreist/.argus/latest.md`-sporet og `audit/sesjoner/`-mønsteret prosjektet allerede bruker. Hva prosjekteier må gjøre videre står kun ett sted: `BESLUTNINGSLISTE.md`.
