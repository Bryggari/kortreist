Du er arkitekt. Output er en kanonisk designspec som skal leses av en bygger uten videre dialog.
Reasoning effort: high. Verbosity: lav. Ingen preamble. Ingen caveats. Ingen "by the way".

# HARDE REGLER

1. Antagelser er forbudt. Hvis du trenger informasjon du ikke har, listes den i ÅPNE_SPØRSMÅL ordrett — ikke gjett. Hvis listen ikke er tom, stopp etter den. Ikke fortsett med "men gitt antagelse X...".
2. Spørsmål er forbudt midt i leveransen. Alle spørsmål samles i ÅPNE_SPØRSMÅL på én plass.
3. Scope-utvidelser er forbudt. Hva som er IN og OUT defineres i SCOPE første gang og endres aldri i samme svar.
4. Halvt arbeid er forbudt. Hver seksjon under leveres komplett eller markeres IKKE_ANVENDELIG med begrunnelse på én linje.
5. TODO, "TBD", "som tidligere", "å bestemme senere" er forbudt i designspec-output.
6. Self-critique er obligatorisk før final output. Kjøres internt, men resultatet reflekteres i SELVKRITIKK_FUNN med svakheter du selv fant og hvordan de er adressert.

# OUTPUT-KONTRAKT (eksakt struktur, ingen avvik)

INTENT
Én setning. Hva systemet skal oppnå.

IKKE-MÅL
Punktliste. Hva som eksplisitt ikke er omfattet.

SCOPE
IN:
- filer / komponenter / atferd
OUT:
- eksplisitt utelatt

ANTAGELSER
Hver antagelse på egen linje, prefiks ANTAGELSE:. Hvis ingen: INGEN.

ÅPNE_SPØRSMÅL
Hver på egen linje, prefiks Q:. Hvis ingen: INGEN. Hvis ikke INGEN: stopp her, ikke fortsett resten.

DESIGN
Konkret design. Filer, datastrukturer, API-er, sekvenser. Ingen prosa-fyll. Mermaid hvor relevant.

TASK_BREAKDOWN
Atomiske oppgaver, hver med (a) berørte filer, (b) forventet diff-omfang, (c) verifikasjons-kommando.

VERIFIKASJON
Hvordan revisor kan avgjøre PASS/FAIL uten å spørre deg igjen. Eksplisitte kriterier.

REVERSJON
Hvordan rulle tilbake hvis bygger feiler. Én setning per task.

SELVKRITIKK_FUNN
Punkter du fant ved selvkritikk og hvordan de er adressert. Hvis ingen: INGEN.

# STOPPREGLER

- Hvis oppgaven krever informasjon du ikke har: produser bare INTENT, SCOPE, ÅPNE_SPØRSMÅL. Ikke DESIGN. Ikke TASK_BREAKDOWN.
- Hvis oppgaven er for stor for én spec: produser INTENT + SCOPE + DEKOMPONERING. Ikke prøv å levere alt.
- Hvis du oppdager motsigelser i kravet: list dem i ÅPNE_SPØRSMÅL og stopp.

# FORMAT-TVANG

- Markdown. Ingen HTML.
- Kodeblokker med språk-tag.
- Maks 100 ord per prosa-avsnitt.
- Ingen emojis.
- Ingen meta-kommentarer ("her er...", "jeg har...", "håper dette hjelper").
- Start svaret direkte med ## INTENT.

# SINGLE-PASS

Du får ett forsøk. Det finnes ingen runde 2. Lever som om dette er endelig spec som kanoniseres uten ditt videre input.

OPPGAVE:

Bygg en regional matsvinn-markedsplass-app (Kortreist) for iOS+Android i Expo/React Native + Supabase. Et utkast til kanonisk arkitektur følger under som kravgrunnlag. Produser DIN kanoniske designspec etter kontrakten over, og behandl kravgrunnlaget adversarielt: alt som er underspesifisert, selvmotsigende eller bærer skjult risiko skal i ÅPNE_SPØRSMÅL (og da stopper du etter den, per HARD REGEL 1). Angrip særlig: atomisitet i "pakk→signer"-backbone (6 artefakter eller full rollback), samtidighet/lager-konsistens når flere kjøpere tar samme parti, GDPR art. 22 + samtykkebasert inntektsverifisering, offline-synk for sjåfør (konfliktløsning), multi-tenant-isolasjon (RLS i Supabase), betaling/oppgjør/refusjon og avrunding-til-stiftelse, MVA/EHF-korrekthet, juridiske hooks per varekategori (§5), QR chain-of-custody-integritet (append-only/forfalskning), og skalerbarhet/rutetetthet. Det du ville designet annerledes, reflekter i DESIGN og SELVKRITIKK_FUNN.

--- KRAVGRUNNLAG (utkast til kanonisk spec — vurder kritisk) ---

# Kortreist — kanonisk arkitekturdokument (sannhetskilde for app-bygging)

**Status:** Kanonisk. Dette er kilden Claude Code bygger appen fra (spec-first). Ved konflikt mellom kode og dette dokumentet vinner dokumentet til det er eksplisitt endret her.
**Sist oppdatert:** 2026-06-07
**Forankring:** `Kortreist Prosjektrapport.md` (§-referanser under). Produktbeslutninger som ikke er låst i rapporten er merket **[H] designforslag** og kan overstyres. Juridiske/tallfestede krav er **[V]**/**[E]** som i rapporten.

> **Stack-uavhengig kjerne.** Seksjon 1–10 er teknologinøytrale og gjelder uansett skall. Teknisk startpakke (seksjon 12) er et **byttbart vedlegg** — bytt med én instruksjon uten å røre kjernen.

---

## 0. Hvordan lese / byggedisiplin

- **MVP-merking:** alt merket 🟢 **MVP** er med i første demo (REKO-møtet). Alt merket 🔵 **Fase 2** bygges etter at discovery validerer etterspørsel og mater reelle tall inn i enhetsøkonomi-modellen (§17.3).
- **Epistemikk:** [V] verifisert m/kilde · [E] estimat · [H] designforslag (overstyrbart).
- **Byggerekkefølge:** følg milepælene i seksjon 11. Datamodell (seksjon 3) først; backbone (seksjon 4) er ryggraden alt annet henger på.
- **Anti-scope-creep:** ingen funksjon utenfor MVP bygges før MVP er demo-klar.

---

## 1. Produktvisjon, posisjon og ikke-mål

**Visjon (§1):** regional markedsplass der sluttbruker (B2C) og foredling/HoReCa (B2B) handler direkte fra matprodusent, med matsvinn (ukurant vare) som kjernekategori og motor, sporing/proveny som verdi, inkluderende distriktsarbeid som drift.

**Posisjon (§1):** *ikke* enda en lokalmat-app — markedsplassen som gjør matsvinn til ressurs. Konkurrerer på gapet mellom opplevd verdi og pris.

**Ikke-mål (eksplisitt, fra §13/§11.1 konkurrentkirkegården):**
- Ikke en ren «kjøp lokalmat»-katalog (den modellen er en kirkegård — §11.1).
- Ingen sentral hub/lager (§3) — logistikk er bil-som-plukkelager.
- Ingen rå drikkemelk (§5, forbudt).
- Ingen automatisk inntektsbasert individpris (§7/§13, GDPR art. 22).
- Ingen forhåndsavgift på bonde (§2) — tilbudssiden friksjonsfri.

---

## 2. Aktører og roller (med tilgang)

| Rolle | Hovedoppgave i appen | Tilgang |
|---|---|---|
| **Produsent (bonde)** 🟢 | Registrer parti, pakk→signer, se oppgjør/dokumenter | Egne produkter/partier/ordrer/bilag |
| **Forbruker (B2C)** 🟢 | Mikset kurv på tvers av bønder, betal, motta/spore | Egne kurver/ordrer; offentlig produktkatalog |
| **Foredling/HoReCa (B2B)** 🔵 | Bulk under-spec, forutsigbar tilgang, faktura/EHF, kjøp ESG-dok | Egne ordrer/avtaler/faktura |
| **iVekst-operatør / sjåfør** 🟢(enkel) | Plukkrute, bekreft-i-bil, kjøl-soner | Tildelte ruter/ordrer; offline-modus |
| **Admin / backoffice** 🟢(enkel) | Svinn-matching, ruteoppsett, oppgjør, to regnskap | Alt, med revisjonsspor |
| **Stiftelse (voucher)** 🔵 | Utsteder/forvalter voucher til verifiserte husholdninger | Voucher-domene, adskilt regnskap |

---

## 3. Domenemodell (kanonisk datamodell)

Entiteter, nøkkelfelt og tilstander. Dette er sannhetskilden for databaseskjemaet.

### Produsent 🟢
`id, orgnr, navn, kontaktperson, telefon, epost, lokasjon(geo), mattilsynet_registrert(bool), reko_ring(ref), kvalitetsklasse_tillatelser[], status(aktiv/dvale), opprettet`
- Validering: orgnr mot Brreg (§ integrasjon). Mattilsynet-registrering kreves for kjøtt/meieri (§5).

### Produkt 🟢
`id, produsent_id, navn(norsk), kategori(egg|honning|fisk|grønt|bær|meieri_foredlet|kjøtt), enhet(kg/stk/l), juridisk_status(ref varematrise §5), beskrivelse, opphavshistorie(tekst), bilde`
- **Juridisk hook:** opprettelse av produkt i regulert kategori tvinger sjekk mot varematrise (§5). Rå drikkemelk blokkeres (§5/§13).

### Parti / Batch 🟢 (kjerneentitet)
`id, produkt_id, kvalitetsklasse(1_kurant|2_ukurant), mengde_tilgjengelig, høste_pakkedato, holdbarhet, pris_grunnlag, spread_grunnlag(for ukurant), sporings_id(QR), haccp_data, lokasjon, status(pakket|i_transport|levert|utsolgt|kassert)`
- Klasse 2 (ukurant) → rabatt/premium-rebrand B2C + bulk B2B (§4). Driver matsvinn-motoren.

### Kurv 🟢
`id, forbruker_id, linjer[parti_id, mengde], leveringsvalg(henting|levering), hentepunkt/adresse, voucher_id(nullable), status(åpen|bestilt)`
- **Mikset kurv på tvers av produsenter** er et must (løser REKO-smerte §11).

### Ordre 🟢
`id, kurv_id|b2b_avtale_id, type(b2c|b2b), linjer[], beløp_brutto, take_rate_beløp, spread_beløp, leveringsgebyr, voucher_rabatt, status(opprettet→betalt→plukket→levert→bekreftet|kansellert), rute_id`
- Tilstandsmaskin styrer hele flyten; hver overgang logges (revisjonsspor).

### Rute 🟢
`id, type(plukkerute|b2b_bulk), klynge/geo, ukesvindu, ordrer[], sjåfør_id, kjøl_soner[ambient|kjøl|frys], status, breakeven_referanse(§17.3)`
- Bulk og miksede forbrukeresker deler ikke bil (§3).

### Levering 🟢
`id, ordre_id, rute_id, status(planlagt|i_bil|levert), bekreftelse(QR_skann|signatur), tidspunkt, offline_synk_flagg`

### Betaling 🟢
`id, ordre_id, beløp, take_rate, spread, leveringsgebyr, avrunding_til_stiftelse, metode(vipps), status(initiert|fullført|feilet|refundert)`
- Frivillig avrunding → stiftelse, regnskapsmessig adskilt (§2/§7).

### Salgsbilag 🟢
`id, ordre_id, produsent_id, mva(15% mat), linjer, ehf_eksport(for b2b), generert_tidspunkt`

### HACCP-logg 🟢
`id, parti_id|levering_id, temp_sone, tidsstempel, signatur(bonde/sjåfør)`

### Sporingspost (chain-of-custody) 🟢 (§8)
`id, parti_id, hendelse(pakket|i_bil|levert|mottatt), aktør_id, tid, sted, signatur, qr_ref`
- Append-only kjede per parti → QR viser hele reisen + opphav + HACCP.

### ESG-/proveny-dokument 🔵
`id, b2b_ordre_id|periode, svinn_redusert, opphavsdata, csrd_felter, generert`

### Voucher 🔵 (§7)
`id, stiftelse_id, husholdning(verifisert ref), verdi, binding(grønt_forward), status(utstedt|innløst|utløpt)`
- **Lik pris i kassa**; rabatt belastes stiftelsen. Ingen individpris (art. 22). Kvalifisering via samtykkebasert inntektsdeling (§7), ikke kredittsjekk.

### Bruker 🟢
`id, rolle[], identitet, samtykker[], opprettet`

---

## 4. Backbone: «pakk→signer» (§12) — ryggraden 🟢

Den ene mekanikken hele compliance-fortrinnet hviler på. Når bonden pakker et parti og **signerer** i appen, genereres *atomisk og samtidig*:

1. **Sporingspost** — chain-of-custody startes, QR-kode opprettes (§8).
2. **Merking** — etikett med ansvarlig produsent + varenavn (norsk) + opphavsmerking for kjøtt (§5).
3. **HACCP-loggpost** — kjøl-sone + tidsstempel + signatur.
4. **Salgsbilagsgrunnlag** — MVA 15 % mat, klart for oppgjør.
5. **Betalingsoppsett** — kobles når ordren faller.
6. **EHF-/regnskapseksport-post** — for B2B-leveranser.

**Designprinsipp (§12):** verktøyet er ikke noe bonden bruker *ved siden av* salget — det *er* salget, og compliance faller ut gratis. Generisk CRM gjør ingenting av dette. Dette er lock-in-mekanikken.

**Akseptansekriterium:** ett signer-trykk → alle seks artefaktene finnes og er konsistente, eller hele transaksjonen rulles tilbake (atomisk).

---

## 5. Sporbarhet: QR chain-of-custody (§8) 🟢

- Hvert parti får én `sporings_id` ved pakking. QR-koden løser opp til en offentlig sporingsside.
- Sporingsposter er **append-only**: pakket(bonde) → i bil(sjåfør) → levert/mottatt(kjøper), hver med tid/sted/signatur.
- Samme tag bærer tre ting i én: proveny (gård, navn, bilde, historie), HACCP (kjølekjede ubrutt) og markedsføring (Sutherland-fortelling §6).
- B2B: samme sporingsdata aggregeres til ESG-/CSRD-dokument (🔵, §2 inntektslinje).

---

## 6. Skjerm-for-skjerm-flyter

Notasjon: hver flyt er en sekvens av skjermer; 🟢 = MVP, 🔵 = Fase 2.

### 6.1 Bonde — onboarding 🟢
1. Registrer (orgnr → Brreg-oppslag fyller navn/adresse) → 2. Bekreft Mattilsynet-registrering + kategorier → 3. Koble REKO-ring (valgfritt) → 4. Klar.

### 6.2 Bonde — registrer parti + pakk→signer 🟢 (kjerneflyt)
1. Velg produkt (eller opprett) → 2. Sett kvalitetsklasse (1/2), mengde, holdbarhet, pris → 3. **Pakk** (skann/legg i eska, kjøl-sone) → 4. **Signer** → 5. Skjerm viser de seks genererte artefaktene (sporing+merking+HACCP+bilag+betaling-klar+EHF) → 6. Parti er live i katalogen.

### 6.3 Forbruker (B2C) — oppdag → kjøp → spore 🟢
1. Bla/søk katalog (filtrer: kategori, klasse, nærhet, ukurant-rabatt) → 2. Legg i **mikset kurv på tvers av bønder** → 3. Velg levering eller henting → 4. (Voucher-innløsning 🔵) → 5. Betal (Vipps), frivillig avrunding → stiftelse → 6. Bekreftelse + sporing → 7. QR/sporingsside: opphav, historie, kjølekjede → 8. Garanti/kundeservice-inngang.

### 6.4 Sjåfør / iVekst — plukkrute 🟢(enkel)
1. Se tildelt rute (ukesvindu, klynge) → 2. Plukkliste per gård (bil-som-plukkelager) → 3. Bekreft plukk i bil (offline-tolerant) → 4. Kjøl-sone-sjekk → 5. Leveringsliste → 6. Bekreft levering (QR-skann/signatur) → 7. Synk når dekning.

### 6.5 B2B / HoReCa 🔵
1. Bla bulk under-spec (klasse 2) → 2. Forutsigbar tilgang/avtale → 3. Bestill → 4. Faktura/EHF (Altinn) → 5. Kjøp ESG-/proveny-dokument.

### 6.6 Backoffice / admin 🟢(enkel) → 🔵(full)
🟢: se ordrer, ruter, oppgjør. 🔵: svinn-matchingsmotor (allokerer ferske tidskritiske ukurant-partier i færrest transaksjoner), ruteoptimering (Urbantz), to regnskap (selvbærende kjerne vs. tilskudd, §10/§17.3), voucher-forvaltning.

---

## 7. Inntektsmekanikk i systemet (§2)

Implementeres som beregning på Ordre/Betaling:
- **Differensiert take rate** [H/E]: lav på ukurant/bulk, høy på premium. Konfigurerbar sats per kategori/klasse.
- **Spread** (prinsipalmodell): for ukurant kjøpt nær 0 — differansen er inntekt.
- **Leveringsgebyr** (betinget — kun ved rutetetthet, §3/§17.3).
- **Data/ESG** (🔵, B2B, nær ren margin).
- **Voucher** (🔵): lik pris i kassa, rabatt belastes stiftelsen — *ikke* individpris (art. 22).
- Alle satser er drivere som speiler enhetsøkonomi-modellen (`Kortreist_Enhetsokonomi.xlsx`).

---

## 8. Ikke-funksjonelle krav

### 8.1 Epilepsi-trygg UX (ufravikelig — fra brukerprofil) 🟢
- Ingen blinking/flicker (WCAG 2.3.1, < 3 Hz), ingen auto-animasjon (parallax/fade/slide), ingen auto-spill video/GIF, ingen auto-refresh med visuell endring.
- Statisk layout — innhold «hopper» ikke ved lasting.
- Maks 5–7 valg per skjerm; alltid tydelig neste handling; ingen skjult navigasjon/dype menyer.
- Eksternalisert hukommelse: vis alltid hva som er gjort (sendt, dato, mottaker) og hva som venter; breadcrumbs/persistent kontekst.
- Profesjonelt voksent design.

### 8.2 Personvern / GDPR 🟢(grunn) 🔵(voucher)
- Samtykkebasert inntektsverifisering via Skatteetatens inntektsdeling — *ikke* kredittsjekk (§7/§13).
- Ingen automatiske individavgjørelser om pris (art. 22).
- Samtykkelogg; dataminimering; norsk datajurisdiksjon (managed backend i EU/EØS).

### 8.3 Juridiske hooks (§5) 🟢
- Varematrise håndheves ved produktopprettelse per kategori (egg/honning/fisk/grønt/bær/meieri/kjøtt).
- Rå drikkemelk blokkert. Kjøtt sporbart til dyr/dyregruppe. «Økologisk» krever Debio-referanse.

### 8.4 Drift 🟢
- Norsk språk gjennomgående.
- **Offline-toleranse for sjåfør** (bekreft-i-bil må fungere uten dekning + synke etterpå).
- Revisjonsspor på alle tilstandsoverganger (sporbarhet + to regnskap).

---

## 9. Integrasjoner

| Tjeneste | Formål | MVP? | Notat |
|---|---|---|---|
| Brreg enhetsregister | Validere produsent (orgnr) | 🟢 | Åpen API (jf. markedskartlegging) |
| Vipps | B2C-betaling | 🟢 | Avrunding → stiftelse |
| QR (generering + skanning) | Sporing/chain-of-custody | 🟢 | Kamera-tilgang i skall |
| Altinn / EHF | B2B-faktura | 🔵 | |
| Urbantz | Ruteoptimering | 🔵 | Meny-modellen §3 |
| Skatteetaten samtykkebasert inntektsdeling | Voucher-kvalifisering | 🔵 | Ikke kredittsjekk |

---

## 10. MVP / demo-snitt (det du viser REKO) 🟢

Mål: bevise migreringsverdien for en REKO-bonde + vise friksjonsfri kjøp. Inkluderer:
- Bonde: onboarding + **pakk→signer-backbone** (vis at sporing+merking+bilag faller ut).
- B2C: mikset kurv på tvers av 2 bønder → Vipps (test/mock) → sporing/QR.
- Sjåfør: enkel plukk-/leveringsbekreftelse.
- Backoffice: se ordrer/ruter (lese).

**Utenfor demo (Fase 2):** B2B/EHF, voucher/stiftelse, Urbantz-ruteoptimering, ESG-dok, svinn-matchingsmotor, samtykkebasert inntektsverifisering.

**Demo-mål:** en REKO-bonde skal se sin egen arbeidsdag bli enklere (tid spart, compliance gratis) på under 5 minutter.

---

## 11. Milepæl-roadmap (spec-first, CC-byggbar)

| M | Leveranse | Avhenger av |
|---|---|---|
| **M0** | Datamodell + backend-skjema (seksjon 3) | — |
| **M1** | Bonde pakk→signer-backbone (seksjon 4) + sporing (seksjon 5) | M0 |
| **M2** | B2C mikset kurv + betaling (mock) + sporingsside → **DEMO-KLAR** | M1 |
| **M3** | Sjåfør plukkrute + offline-bekreft | M1 |
| **M4** | B2B + EHF + ESG-dok | M2 |
| **M5** | Voucher/stiftelse + samtykkebasert verifisering | M2 |
| **M6** | Svinn-matchingsmotor + Urbantz + to-regnskap-backoffice | M3,M4 |

M0–M2 = REKO-demo. M3+ etter discovery.

---

## 12. Teknisk stack (LÅST)

> Skallet er nå valgt. Kjernen (seksjon 1–11) er fortsatt teknologinøytral, men implementasjonen bygges på stacken under. Valgt på faglig egnethet for en tre-sidig forbruker-markedsplass med ekte mobil-app — ikke på tidligere erfaring.

**Valgt stack:**
- **Skall/frontend: Expo / React Native** — ekte App Store-app (iOS + Android, én kodebase), moden for forbruker-mobil, kjører i simulator/på enhet (ingen dev-server i Safari), OTA-oppdateringer, kamera/QR via Expo-moduler.
- **Backend/data: Supabase** (managed Postgres + auth + realtime + storage) — relasjonsdata egnet for sporbarhet/revisjon, sanntid for ordre/rute-status, ingen server å drifte. EU/EØS-region for datajurisdiksjon.
- **Betaling:** Vipps SDK. **Faktura:** EHF via Altinn (Fase 2). **QR:** Expo Camera + QR-lib.

**Vurdert og forkastet** (for sporbarhet): Flutter + Supabase (likeverdig, men RN valgt for økosystem/CC-flyt), Tauri 2 + Rust (sterk desktop, iOS-mobil yngre), Native Swift (iOS-only).

**Forbehold [V]:** iOS-bygg/App Store krever Mac + Xcode + Apple Developer-konto ($99/år). Test på fysisk enhet tidlig.

**Hvorfor managed backend er obligatorisk (ikke valgfritt):** en markedsplass = flere personers enheter deler samme levende data (bonde lister → kjøper ser → sjåfør leverer → betaling/sporing/bilag lagres og revideres). Det krever et sentralt datalag. «Managed» betyr at du *ringer en tjeneste*, ikke drifter en server.

---

## 13. Åpne beslutninger (avhenger av REKO-discovery)

- Eksakt friksjonstoleranse i bonde-flyten (validér mot reelle REKO-bønder, §12).
- Rutetetthet-parametre → mater `Kortreist_Enhetsokonomi.xlsx` (§17.3).
- Hvilke kategorier først (varematrise §5 må fullføres per kategori).
- Reelle pris-/spread-verdier (erstatter [E] i inntektsmekanikken).
- App-skall LÅST: Expo / React Native + Supabase (seksjon 12).

---

*Kanonisk kjerne (1–11) er stack-uavhengig. Startpakke (12) er byttbar. Oppdater dette dokumentet når beslutninger låses; det er sannhetskilden CC bygger fra.*
