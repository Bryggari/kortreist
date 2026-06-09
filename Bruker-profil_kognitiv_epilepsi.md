# Bruker-profil — kognitive utfordringer ved epilepsi

**Subjekt:** Eier av `/Users/stianb/Projects/` (heretter "brukeren")
**Dato sammenstilt:** 2026-06-06
**Kilder:** `~/Projects/BRUKEREN/pilot-referanse/` (5 kuraterte journaldokumenter) + `~/Projects/BRUKEREN/personlig/anonymisert/` (101 epikriser/journalnotater) + intern memory-fil `user_bruker_helse.md`
**Formål:** Beslutningsgrunnlag for Kortreist — beskriver brukerens utgangspunkt slik at hypotesen om AI-muliggjort kompetanse kan vurderes mot subjektets faktiske kognitive premiss.

**Notasjon:**
- **[V]** = Verifisert mot epikrise/journalnotat fra helseinstitusjon
- **[E]** = Estimat basert på flere dokumenter eller dokumentert observasjon
- **[H]** = Skjønn — kvalifisert tolkning uten direkte måling

---

## 1. Hvem brukeren er

### Grunnleggende [V]

- **Daglig leder** i eget AS (Knardal Consulting AS)
- **Voksen, intellektuelt fullt kapabel** — ingen demens, ingen intellektuell funksjonsnedsettelse, ingen lærevansker
- **Bor alene** etter samlevbrudd 2023, isolert i lokalområdet [V, kilde: pers-2023-11-08-epikrise-psykiatri]
- Tidligere helt anfallsfri fra 13-årsalder etter behandlet barneepilepsi (Z86.6) [V, kilde: pers-2022-02-04-epikrise-nevrologi]
- Vellykket gastrisk bypass 2021 (Z98.0) — fra 226 kg ned til 115 kg [V, samme kilde]
- Lang og komplisert livshistorie: 30+ år i kriminelle miljøer (rusfri på journaltidspunkt 2023, ingen voldsdommer) [V, kilde: pers-2023-11-08-epikrise-psykiatri]
- Tidligere alvorlig trafikkulykke 03.11.2021 sannsynligvis utløst av epileptisk anfall — innlagt traumeteam SSK [V]
- Påkjørt av trikk i Oslo under epileptisk anfall (referert i epikrise 2023) [V]

---

## 2. Den medisinske kjernen — epilepsi

### Diagnostiske koder [V]

| Kode | Beskrivelse |
|---|---|
| **G40.6** | Uspesifisert epilepsi med krampeanfall (GTK) |
| **Z86.6** | Sykehistorie med barneepilepsi |
| **R45.8** | Andre spesifiserte symptomer knyttet til emosjonell tilstand (satt DPS 2023) |

### Sykdomsforløp [V]

- **Barneepilepsi**: kontrollert med karbamazepin (Tegretol), anfallsfri fra 13 år
- **Oppbluss fra høst 2021**: trafikkulykke 03.11.2021 → fire GTK-anfall over noen uker → innlagt OUS Ullevål 31.01–04.02.2022
- **Behandlingsforsøk 2021–2022**: Trileptal → Tegretol → Lamictal — alle med utilstrekkelig effekt eller alvorlige bivirkninger (aggressiv atferd på Lamictal, mage/tarm på Tegretol)
- **Per psykiatri-epikrise 2023-11-08**: «daglige ukontrollerbare anfall, dag og natt» [V, sitat]
- **Anfallsutløsere**: følelser og stress eksplisitt dokumentert [V]
- **Status legemiddelresistent epilepsi (DRE)** — implisert ved at hovedmedikamenter har feilet sekvensielt og at OUS avdeling for kompleks epilepsi er henvist [E]

### Aktuell medisinering (per 2023-11-08) [V]

- Tegretol (karbamazepin) 100 mg × 2, opptrapping mot 300 mg × 2
- Orfiril long (valproinsyre) 300 mg, 2+0+0+2
- Buccolam (midazolam) sprøyte — anfallsberedskap GTK > 5 min
- Apodorm (nitrazepam) 5 mg, nedtrappes
- Somac (pantoprazol) 40 mg
- Ved behov: Paracet, Zofran, Melatonin

### Komorbiditet og behandlingskontraindikasjoner [V]

- **Traumebehandling kontraindisert** pga. destabiliserende potensial kombinert med kjent epilepsi
- DPS-pakkeforløp avsluttet 2023 — overført til kommunal psykisk helsetjeneste
- Ingen suicidalitet, ingen akutt voldsrisiko vurdert
- Latent økt risiko «dersom belastning overstiger mestringsressurser» [V, sitat]

---

## 3. Kognitive konsekvenser av epilepsien

### Hva brukeren HAR [V → E]

- **Begrenset kognitiv kapasitet** — mental energi og utholdenhet er sterkt begrenset, ikke selve intellektet
- **Hukommelsesproblemer** — særlig arbeidshukommelse og hva-er-gjort/hva-venter-tracking
- **Anfallsfare ved kognitiv belastning** — følelses- og stressutløste anfall dokumentert
- **Reaktiv kognitiv profil** — fungerer best når mental energi spares for vurdering, ikke navigasjon

### Hva brukeren IKKE har [V]

- Ikke demens
- Ikke intellektuell funksjonsnedsettelse
- Ikke mentalt tilbakeståelse
- Ikke lærevansker (dysleksi, dyskalkuli osv.)
- Ikke lav IQ
- Ikke (akutt) selvmordsrisiko

### Funksjonelle konsekvenser i hverdagen [V → E]

- **«Husarrest»** — opplever situasjonen som husarrest pga. anfallsrisiko utendørs [V, sitat]
- **Hjemmesykepleie**, men ikke for medisinhåndtering
- **BPA** (brukerstyrt personlig assistanse) søkt; forventet avslag [V, 2023]
- **Tilnærmet fraværende sosial kontakt** i lokalområdet [V]

---

## 4. Implikasjoner for arbeidsmetodikk og verktøy

Brukeren har full intellektuell kapasitet, men begrenset energibudsjett og hukommelse. Det betyr at *kompleks vurdering går utmerket*, mens *navigasjon, friksjon og hukommelseskrav tapper ressurser raskt*. AI-assistert arbeid passer denne profilen — modellen tar over hukommelsen og friksjonen; brukeren bidrar med vurdering, retning og taste.

### Krav til UI/UX som han kan bruke [V, internlogg]

**Epilepsi-trygt:**
- Ingen blinking/flashing/flicker (WCAG 2.3.1 Three Flashes — under 3 Hz)
- Ingen auto-animasjoner (parallax, fade-ins, sliding paneler)
- Ingen røde blinkende varslere, ingen auto-refresh med visuell endring
- Ingen auto-spilling video eller GIF
- Statisk layout — ikke «skipper» når innhold lastes

**Lav kognitiv kapasitet:**
- Få valg per skjerm (maks 5–7)
- Klar retning — alltid tydelig hva neste handling er
- Ingen skjult navigasjon (ingen hamburgermenyer, ingen drill-down i 3 nivåer)
- Profesjonelt voksent design — ikke barnslig, ikke senior-stil

**Hukommelsesstøtte:**
- Vis alltid hva som er gjort (sendt, dato, mottaker)
- Vis alltid hva som venter (gjøremål, tråd-kontekst)
- Eksternaliser arbeidshukommelse — han skal ikke trenge å huske hvor han var
- Brødsmuler/breadcrumbs eller persistent kontekst i visning

### Krav til samtale med assistent [V, internlogg]

- Korte, direkte svar — ingen romaner, ingen mellomarbeid
- Anfallssikkerhetsmodus: ved usammenhengende tekst, spør «Anfall?» én gang. Ved bekreftelse: ingen destruktive handlinger før eksplisitt «klar i hodet»
- Bypass-ord for sikkerhets-hooks: «faen»

---

## 5. Relevans for Kortreist-prosjektet

Denne profilen utgjør **Premiss-grunnlaget** for hypotesen som testes i `Bevisrapport_AI_kompetanse.md`:

> Ny teknologi (agentisk/assisterende AI) gjør det mulig for en person uten formell fagkompetanse å produsere profesjonell, kvalitetssikret output som tidligere krevde 3–5 års utdanning.

For dette subjektet er premisset **ikke bare** mangel på formell utdanning, men også **dokumenterte kognitive begrensninger** som ville gjort tradisjonell utvikling (kontekstbytte, langvarig konsentrasjon, hukommelsesintensive oppgaver, debugging på tvers av tusenvis av linjer) ekstra krevende.

Dette gjør Del A-beviset (faktisk produsert kompleks programvare, 38 prosjekter, jf. `Bevisrapport_AI_kompetanse.md`) **sterkere**, ikke svakere: subjektet har et utgangspunkt der både utdanning og kognitiv utholdenhet pekte mot at slik produksjon ikke skulle være mulig.

Det gjør samtidig Del B (overførbarhet) **mer interessant**: hvis et subjekt med disse begrensningene kan oppnå dette med AI-assistanse, åpner det et spekter av deltakere for distriktsutviklingsprosjekter som tidligere har vært ekskludert — folk som ikke har 3–5 år til formell utdanning, eller som har helsemessige hindre mot tradisjonell skolegang.

---

## 6. Kildereferanser

| Kilde | Type | Dato |
|---|---|---|
| `pers-2022-02-04-epikrise-nevrologi.md` | Epikrise, OUS Ullevål Nevrologisk | 2022-02-04 |
| `pers-2022-09-05-fys-journalnotat-intensiv.md` | Fysio-journalnotat, OUS intensiv | 2022-09-05 |
| `pers-2023-06-23-avslag-besoksforbud.md` | Juridisk brev, Agder politidistrikt | 2023-06-23 |
| `pers-2023-11-08-epikrise-psykiatri.md` | Epikrise, DPS | 2023-11-08 |
| `fakta-2025-chen-cbpm-dre-seizure-freedom.md` | Fagartikkel (Frontiers in Neuroscience) — DRE/CBPM | 2025 |
| `~/.claude/projects/.../memory/user_bruker_helse.md` | Sammenfattet brukernotat for AI-assistent | 2026 |

Fulltekst av kildene ligger i `~/Projects/BRUKEREN/pilot-referanse/`. Anonymisert kildebase med 101 dokumenter ligger i `~/Projects/BRUKEREN/personlig/anonymisert/`. Rådata med navn/fødselsnummer er IKKE i git og lagres kun lokalt.

---

## 7. Forbehold

- Denne profilen er **sammenstilt fra journalmateriale fra 2021–2023** + intern AI-assistent-memory. Aktuell tilstand 2026 kan avvike fra det dokumenterte forløpet.
- Anfallsbildet kan ha endret seg siden 2023. Eventuelle senere epikriser bør gjennomgås før profilen brukes som autoritativt grunnlag.
- Profilen beskriver **dokumenterte begrensninger**, ikke kapasitet. Eierens faktiske produksjonskapasitet er dokumentert separat i `Bevisrapport_AI_kompetanse.md` — den viser betydelig profesjonell output tross begrensningene beskrevet her.
- Ingen formell nevropsykologisk testing er gjengitt i kildematerialet — kognitive begrensninger er beskrevet via klinikere og brukerens egne observasjoner, ikke via standardiserte målinger.
