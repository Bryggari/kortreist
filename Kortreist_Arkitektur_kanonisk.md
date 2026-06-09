# Kortreist — kanonisk arkitekturdokument (sannhetskilde for app-bygging)

**Status:** Kanonisk, **v3** (agent-lesbarhet foldet inn). Kilden Claude Code bygger appen fra (spec-first). Ved konflikt mellom kode og dokument vinner dokumentet.
**Sist oppdatert:** 2026-06-09 — v3: agent-lesbarhet som additive adaptere (SSR/JSON-LD, MCP, App Intents), §8.5 agent-sikkerhet, verifikasjonsmetadata på skjema, samtalebasert onboarding, M7–M9, ny §17. Kilde: `Kortreist_Agent_Integrasjon.md` + `byggepakke/Kortreist_Agent_Research_Innhenting.md` (rapport §19–20). Endringslogg i §14.
**v2 (2026-06-07):** rettet pakk→signer-atomisitet og agent/prinsipal-MVA, foldet inn review-løsninger, byggekontrakt (§15).

> **Arkitekturprinsipp (v3):** domenemodellen (§3) + managed backend ER sannhetsmodellen. Hver brukerflate er en **adapter** på samme backend: RN-app (menneske), SSR-web+JSON-LD (les for agent+SEO), MCP-server (handling for agent), App Intents (iOS-agent). Ny protokoll = ny adapter, ikke omskriving. Protokoller råtner (OpenAI trakk Instant Checkout in-chat mars 2026 [V]); domenemodellen skal overleve det. Detaljer §17.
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
`id, orgnr, navn, kontaktperson, telefon, epost, lokasjon(geo), matrikkel(gnr/bnr, nullable), mattilsynet_registrert(bool), reko_ring(ref), kvalitetsklasse_tillatelser[], sertifiseringer[](ref Verifikasjonsmetadata), status(aktiv/dvale), opprettet`
- Validering: orgnr mot Brreg (§ integrasjon). Mattilsynet-registrering kreves for kjøtt/meieri (§5).
- `matrikkel` + `lokasjon(geo)` → beregnbar matkilometer i JSON-LD/agent-flate (§17). [H designforslag]

### Produkt 🟢
`id, produsent_id, navn(norsk), kategori(egg|honning|fisk|grønt|bær|meieri_foredlet|kjøtt), enhet(kg/stk/l), juridisk_status(ref varematrise §5), beskrivelse, opphavshistorie(tekst), produksjonsmetode(tekst, nullable), sertifiseringer[](ref Verifikasjonsmetadata), bilde`
- **Juridisk hook:** opprettelse av produkt i regulert kategori tvinger sjekk mot varematrise (§5). Rå drikkemelk blokkeres (§5/§13).
- `opphavshistorie` + `produksjonsmetode` + `sertifiseringer` er **ikke-pris-verdien som data** — mates til JSON-LD `Offer` (§17). Fanges samtalebasert ved onboarding (§6.2). [H designforslag]

### Verifikasjonsmetadata 🟢 (agent-lesbarhet)
`id, eier(produsent_id|produkt_id), ordning(debio|nyt_norge|beskyttet_betegnelse|ksl|annet), ekstern_id, verifisert_dato, kilde_url, status(verifisert|selvdeklarert|utløpt)`
- Mønster `{ordning, ekstern_id, verifisert_dato}` per påstand → agenten kan slå opp, ikke bare tro (rapport §19/§20: verifiserbar attributtgraf er rangeringsdrivstoffet, ikke volum). `status=selvdeklarert` for ikke-registerverifiserte påstander (f.eks. fôr) — skilles eksplisitt fra `verifisert`. [H designforslag; verifikasjonskilder per ordning logget åpne, research §4]

### Parti / Batch 🟢 (kjerneentitet)
`id, produkt_id, kvalitetsklasse(1_kurant|2_ukurant), mengde_tilgjengelig, mengde_reservert, selger_av_rekord(produsent|kortreist), høste_pakkedato, holdbarhet, pris_grunnlag, spread_grunnlag(for ukurant), sporings_id(QR), haccp_data, lokasjon, version(optimistisk lås), status(pakket|i_transport|levert|utsolgt|kassert)`
- Klasse 2 (ukurant) → rabatt/premium-rebrand B2C + bulk B2B (§4). Driver matsvinn-motoren.
- `selger_av_rekord`: `kortreist` for ukurant kjøpt på spread (prinsipal), ellers `produsent` (agent/take-rate). Avgjør MVA/bilag/EHF/refusjon per linje (§7, §14-R4).
- Lager-konsistens: `mengde_tilgjengelig − mengde_reservert` er kjøpbar mengde; reservasjon med TTL + rad-lås (§14-R2).

### Kurv 🟢
`id, forbruker_id, linjer[parti_id, mengde], leveringsvalg(henting|levering), hentepunkt/adresse, voucher_id(nullable), status(åpen|bestilt)`
- **Mikset kurv på tvers av produsenter** er et must (løser REKO-smerte §11).

### Ordre 🟢
`id, kurv_id|b2b_avtale_id, type(b2c|b2b), beløp_brutto, leveringsgebyr, voucher_rabatt, avrunding_til_stiftelse, status(opprettet→reservert→betalt→plukket→levert→bekreftet|kansellert|refundert), rute_id`
- Tilstandsmaskin styrer hele flyten; hver overgang logges (revisjonsspor).

### Ordrelinje 🟢 (skilt ut — bærer selger-av-rekord)
`id, ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype(vare|levering|provisjon), selger_av_rekord(produsent|kortreist), mva_sats(0.15 vare | 0.25 tjeneste), take_rate_beløp|spread_beløp, refundert_mengde`
- **RLS:** produsent ser KUN egne ordrelinjer i en delt (mikset) ordre; forbruker ser hele sin ordre (§14-R3).
- MVA og bilag/EHF beregnes per linje fra `selger_av_rekord` + `mva_sats` (§7, §14-R4).

### Rute 🟢
`id, type(plukkerute|b2b_bulk), klynge/geo, ukesvindu, ordrer[], sjåfør_id, kjøl_soner[ambient|kjøl|frys], status, breakeven_referanse(§17.3)`
- Bulk og miksede forbrukeresker deler ikke bil (§3).

### Levering 🟢
`id, ordre_id, rute_id, status(planlagt|i_bil|levert), bekreftelse(QR_skann|signatur), tidspunkt, offline_synk_flagg`

### Betaling 🟢
`id, ordre_id, beløp, take_rate, spread, leveringsgebyr, avrunding_til_stiftelse, metode(vipps), status(initiert|fullført|feilet|refundert)`
- Frivillig avrunding → stiftelse, regnskapsmessig adskilt (§2/§7).

### Salgsbilag 🟢
`id, ordre_id|ordrelinje_id, utsteder(produsent|kortreist), linjer[mva_sats per linje], ehf_eksport, generert_tidspunkt`
- Blandede MVA-satser per bilag (vare 15 %, tjeneste 25 %). Utsteder følger `selger_av_rekord`: produsent for agent-linjer, Kortreist for prinsipal-linjer + provisjon/levering. EHF (B2B) utstedes av selger-av-rekord (§14-R4). **Endelig bilag genereres ved ordre-betalt, ikke ved pakking** (§4, §14-R1).

### HACCP-logg 🟢
`id, parti_id|levering_id, temp_sone, tidsstempel, signatur(bonde/sjåfør)`

### Sporingspost (chain-of-custody) 🟢 (§8)
`id, parti_id, sekvens, hendelse(pakket|i_bil|levert|mottatt), aktør_id, tid_enhet, tid_server, sted, signatur, prev_hash, post_hash, qr_ref`
- **Append-only håndhevet av RLS** (ingen update/delete-policy), ikke bare konvensjon (§14-R8).
- `tid_server` er autoritativ for rekkefølge/revisjon; `tid_enhet` lagres med skjevhets-flagg for offline-poster (§14-R5).
- Hash-kjede (`prev_hash`→`post_hash`) + digital signatur er Fase 2-herding mot forfalskning; MVP = RLS + servertid (§14-R8).

### ESG-/proveny-dokument 🔵
`id, b2b_ordre_id|periode, svinn_redusert, opphavsdata, csrd_felter, generert`

### Voucher 🔵 (§7)
`id, stiftelse_id, husholdning(verifisert ref), verdi, binding(grønt_forward), status(utstedt|innløst|utløpt)`
- **Lik pris i kassa**; rabatt belastes stiftelsen. Ingen individpris (art. 22). Kvalifisering via samtykkebasert inntektsdeling (§7), ikke kredittsjekk.

### Bruker 🟢
`id, rolle[], identitet, samtykker[], opprettet`

---

## 4. Backbone: «pakk→signer» (§12) — ryggraden 🟢

Den ene mekanikken hele compliance-fortrinnet hviler på. **Rettet i v2 (§14-R1):** artefaktene fordeler seg på *to* atomiske hendelser, ikke seks ved signer — fordi et parti pakkes *før* det selges.

**Hendelse A — pakk→signer (oppretter parti).** Synkron DB-transaksjon, atomisk (alt eller rollback):
1. **Parti** opprettes i katalogen.
2. **Sporingspost** (chain-of-custody startes).
3. **Merking** — ansvarlig produsent + varenavn (norsk) + opphavsmerking for kjøtt (§5).
4. **HACCP-loggpost** — kjøl-sone + tidsstempel + signatur.
5. **Salgsbilag-mal** — ikke endelig bilag; satser fra `mva_sats` per linjetype.

**Hendelse B — ordre betalt (når parti selges).** Synkron DB-transaksjon, atomisk:
1. **Betaling** bekreftet.
2. **Endelig salgsbilag** per `selger_av_rekord` (§14-R4).
3. **EHF-/regnskapseksport** — kun B2B-linjer (ikke for B2C).

**Eksterne sideeffekter holdes UTENFOR DB-transaksjonen (§14-R1):** QR genereres *deterministisk* fra `sporings_id` (URL-koding, rendres on-demand) — ingen ekstern tjeneste i transaksjonen. Produktbilde lastes ved produktopprettelse, ikke her.

**Designprinsipp (§12):** verktøyet er ikke noe bonden bruker *ved siden av* salget — det *er* salget, og compliance faller ut gratis. Dette er lock-in-mekanikken.

**Akseptansekriterium (rettet):** Hendelse A → parti + 4 artefakter konsistente eller full rollback. Hendelse B → betaling + endelig bilag (+ EHF kun B2B) konsistente eller full rollback. «6 ved signer» var feil og er forkastet.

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
- **Samtalebasert fangst (🔵, lag over skjemaet):** bonden kan *snakke* om gård/metode/sertifisering → AI fyller felt + henter verifiserbar data (orgnr→Brreg alt i steg 1; legg til Debio/matrikkel/geo) → bonden bekrefter. Strukturert skjema beholdes som **fallback** (50+-demografi, rapport §20). Funn (research §4): senk *skjemafriksjon*, ikke enhetsterskel — smarttelefon-internett er ~95–99 % også 65–79 [V]. Konsistent med §12 (AI senker terskel, ikke lønn): onboarding-verktøy, ikke «AI i drift».

### 6.2 Bonde — registrer parti + pakk→signer 🟢 (kjerneflyt)
1. Velg produkt (eller opprett) → 2. Sett kvalitetsklasse (1/2), mengde, holdbarhet, pris → 3. **Pakk** (skann/legg i eska, kjøl-sone) → 4. **Signer** → 5. Skjerm viser de genererte artefaktene (Hendelse A: sporing+merking+HACCP+bilag-mal; §4) → 6. Parti er live i katalogen.
- **Steg 2 er skjemaet samtale-laget angriper (🔵):** bonden beskriver varen → AI foreslår kvalitetsklasse + fyller `opphavshistorie`/`produksjonsmetode`, bonden bekrefter (opinionated defaults, §8.1). Samme fangst → tre bruk: app + JSON-LD + agent-rangering (§17).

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

Beregnes **per ordrelinje** (ikke per ordre), fordi selger-av-rekord varierer mellom linjer i samme miksede ordre (§14-R4):
- **Selger-av-rekord per linje** [V-prinsipp]: `produsent` = agent (Kortreist tar take-rate, produsent er selger, utsteder bilag/EHF); `kortreist` = prinsipal (Kortreist er selger på ukurant kjøpt på spread, utsteder bilag/EHF selv).
- **MVA-matrise per linjetype:** vare = 15 %, tjeneste (levering, provisjon) = 25 %. Bilag støtter blandede satser. → **krever regnskapsfører-bekreftelse (§14-BLOKKER-B2).**
- **Differensiert take rate** [E]: lav på ukurant/bulk, høy på premium. Konfigurerbar per kategori/klasse.
- **Spread** (prinsipal): for ukurant kjøpt nær 0 — differansen er inntekt.
- **Leveringsgebyr** (betinget — kun ved rutetetthet; verdi MOCK til discovery, §14-R7).
- **Refusjon** (§14-R6): per linje; delvis refusjon reverserer proporsjonal take-rate/spread; avrunding-til-stiftelse reverseres *ikke*.
- **Avrunding-til-stiftelse** (§14-R6): fanges i samme Vipps-transaksjon → depot/gjeldskonto → overføres stiftelse (adskilt regnskap, ikke Kortreist-inntekt, §2).
- **Voucher** (🔵): lik pris i kassa, rabatt belastes stiftelsen — *ikke* individpris (art. 22, §14-BLOKKER-B1).
- Alle satser er drivere som speiler `Kortreist_Enhetsokonomi.xlsx`.
- **Ordreutkast-API-kontrakt (for agent-flate, §17):** responsen MÅ eksponere **per ordrelinje** `selger_av_rekord` + `mva_sats` + linjebeløp, så MCP-checkout-tool (og ACP senere) viser korrekt totalpris og MVA-splitt (vare 15 % / tjeneste 25 %). Modellen støtter det alt (Ordrelinje §3); dette er en kontrakt-presisering, ikke ny logikk. Menneske-checkout (7–8 felt, §8.1) er uendret — agent-flaten kaller samme `beginOrder`→`betal_url`-vei headless.

---

## 8. Ikke-funksjonelle krav

### 8.1 Premium kommersiell UX (vinner-kanon — kilde: `Kortreist_Design_kanon.md`) 🟢
Glatt, bevegelsesrik, premium — «simple is difficult»: minimal overflate over tung infrastruktur. (Erstatter v1s epilepsi-styrte GUI.)
- **Deference (HIG):** UI trekker seg tilbake; produsentbilder/innhold fyller skjermen (Instagram-grepet). Restraint i farge, sterkt type-hierarki, raus luft (8pt), dybde/elevasjon.
- **Opplevd ytelse:** respons < 400ms (Doherty); optimistisk UI (oppdater straks, avstem etterpå); progressiv avsløring (maks 2 nivå).
- **Opinionated defaults:** appen foreslår, brukeren bekrefter (sterkeste atferdsspak — §2 i kanon).
- **Bevegelse som feedback:** motion-tokens fra `theme.ts` (enter 225 / exit 195 / standard 300 / tak 400ms; easing-kurver), alltid multiplisert med reduced-motion-skalar. Aldri pynt; aldri blinkende nedtelling/tapsaversjon (mørkt mønster + lovrisiko).
- **Tillit i kjøpsøyeblikket (konkurransefortrinn mot TGTG):** ekte produsentbilde + per-vare-proveny-historie + verifiserte anmeldelser. Vis ≥ 5 anmeldelser/vare; skjul ikke rating < 5,0 (4,0–4,7 optimalt); verifisert-kjøper-merke.
- **Checkout:** 7–8 felt, inline-validering, enkolonne, ingen tvungen konto før kjøp, totalpris tidlig (ingen skjulte kostnader).
- **Retensjon:** impact-teller (svinn reddet / CO2 spart); par evt. streak med tilgivelse-mekanikk.

**Tilgjengelighets-gulv (beholdes — lov + marked, ikke hensyn):** WCAG 2.1 AA (EU Accessibility Act i kraft 28.6.2025; Norge = EØS → lovpålagt); **ingen blinking > 3/sek (WCAG 2.3.1 nivå A — anfallssikkerhet, lovkrav uansett)**; `prefers-reduced-motion` (full bevegelse til alle, redusert kun ved OS-opt-in); target ≥ 24px (Apple/Google 44/48). Se §6 i design-kanon.

### 8.2 Personvern / GDPR 🟢(grunn) 🔵(voucher)
- Samtykkebasert inntektsverifisering via Skatteetatens inntektsdeling — *ikke* kredittsjekk (§7/§13).
- Ingen automatiske individavgjørelser om pris (art. 22).
- **Voucher-kvalifisering er sannsynligvis selv en art. 22-avgjørelse** (inntektsterskel → innvilg/avslå med vesentlig virkning), uavhengig av lik kassapris. Default: **menneske-i-løkken på avslag + eksplisitt samtykke + DPIA før M5.** → **krever jurist (§14-BLOKKER-B1).**
- Rettsgrunnlag + lagringstid for innhentede inntektsdata må fastsettes; DPIA er forutsetning for M5.
- Samtykkelogg; dataminimering; norsk datajurisdiksjon (managed backend i EU/EØS).

### 8.3 Juridiske hooks (§5) 🟢
- Varematrise håndheves ved produktopprettelse per kategori (egg/honning/fisk/grønt/bær/meieri/kjøtt).
- Rå drikkemelk blokkert. Kjøtt sporbart til dyr/dyregruppe. «Økologisk» krever Debio-referanse.

### 8.4 Drift 🟢
- Norsk språk gjennomgående.
- **Offline-toleranse for sjåfør** (bekreft-i-bil må fungere uten dekning + synke etterpå).
- **Offline-konfliktpolicy (§14-R5):** ordretilstand er *server-autoritativ*. Sjåførs offline-leveringsbekreftelse på en ordre som ble kansellert/endret server-side i mellomtiden auto-anvendes IKKE — den havner i en **manuell unntakskø** for avstemming.
- Revisjonsspor på alle tilstandsoverganger (sporbarhet + to regnskap).
- **To regnskap-mapping (§14-R9):** hver transaksjon tagges — selvbærende kjerne = take-rate/spread/leveringsgebyr/data; tilskudd = NAV lønnstilskudd/IN/SkatteFUNN/voucher-fra-stiftelse.

### 8.5 Agent-flate sikkerhet 🔵 (MCP-server, §17)
Kilde: MCP auth-spec rev. 2025-11-25 + security-best-practices [V] (research §3.2–3.3). Gjelder MCP-serveren foran Supabase/Vipps; uavhengig av menneske-appens auth.
- **OAuth 2.1 resource server** foran backend. **PKCE (`S256`) påkrevd.** RFC 9728 Protected Resource Metadata på `/.well-known/oauth-protected-resource`; RFC 8707 Resource Indicators — server MÅ validere `audience` per request. [V]
- **Minimale scopes** (`katalog:read`, `checkout:write`); ingen wildcard; step-up authorization; `scope` i `WWW-Authenticate` ved 401/403. [V]
- **Token-passthrough «explicitly forbidden»** — MCP-serveren bytter aldri agentens token videre mot Vipps/Supabase; egne kortlevde tokens + refresh-rotasjon. [V]
- **Sessions er ikke auth** (CSPRNG session-id, bind `<user_id>:<session_id>`). Navngitte mønstre å herde mot: confused deputy (eksakt `redirect_uri`-match, signert single-use `state`), session hijacking, SSRF (krev HTTPS, blokkér private IP-ranges). [V]
- **Tool-output behandles som upålitelig data, ikke instruksjoner** (prompt-injection/tool-poisoning er ikke i offisiell spec, men reelt [H]); immutable input-schema; versjonér/signér tool-definisjoner.
- **Rate-limit** håndheves server-side bundet til validert token-audience (spec gir ingen normative tall → implementasjonsvalg). [V]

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
| **SSR-web + JSON-LD** | Curl-/LLM-lesbar katalog + sporingsside (schema.org `Product`/`Offer`) | 🔵 (M7) | **Ny stack-komponent** — appen er RN, dette laget må være server-rendret web (§17) |
| **MCP-server** | Agent-handling: resources (katalog/søk/ordre) + tools (kurv/checkout) | 🔵 (M8) | OAuth 2.1 (§8.5); handlbar av OpenClaw + Claude-hoster i dag; ACP-fundament [V] |
| **Apple App Intents** | iOS-agent/Siri: custom `OfferEntity` + `PlaceOrderIntent` | 🔵 (M9) | Native Swift → Expo native-modul/config-plugin; Siri betaler ikke → `.foreground` åpner Vipps-checkout [V] |
| Debio / Kartverket (matrikkel) | Verifiserbare sertifiseringer + gårdsplassering | 🔵 | Mater Verifikasjonsmetadata (§3) + JSON-LD; register-tilgang re-verifiseres [H] |
| ~~Bixby (Samsung)~~ | — | **FORKASTET** | Stemmeassistent støtter ikke norsk; Marketplace dekker ikke Norge; Samsung nedprioriterer (Gemini default fra S25) [V]. Android-agent-vei = Gemini/AppFunctions, men alpha → vent |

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
| **M7** | SSR-web + JSON-LD (katalog/sporingsside, `Product`/`Offer` + Verifikasjonsmetadata) | M2 |
| **M8** | MCP-server (resources + tools, OAuth 2.1 §8.5) | M2, M7 |
| **M9** | iOS App Intents (`OfferEntity` + `PlaceOrderIntent` + App Shortcuts) | M8 |

M0–M2 = REKO-demo. M3+ etter discovery. **M7–M9 = agent-lesbarhet (§17), post-demo — rører ikke MVP.** Rekkefølge innen sporet: SSR/JSON-LD (billigst, treffer alle agenter) → MCP (handling i dag + ACP-fundament) → App Intents (dyrest, iOS-only). Bixby forkastet (§9).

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

## 14. Endringslogg

### v3 (2026-06-09) — agent-lesbarhet foldet inn
Kilde: `Kortreist_Agent_Integrasjon.md` + `byggepakke/Kortreist_Agent_Research_Innhenting.md` (rapport §19–20). Additivt — ingen MVP-endring.
- **Arkitekturprinsipp:** domenemodell + backend = sannhetsmodell; flater er adaptere (header + §17).
- **Skjema (§3):** ny entitet Verifikasjonsmetadata; `matrikkel` + `sertifiseringer` på Produsent/Produkt; `produksjonsmetode` på Produkt.
- **Onboarding (§6.1–6.2):** samtalebasert AI-fangst som lag over skjema, fallback beholdt (senk skjemafriksjon, ikke enhetsterskel — research §4 [V]).
- **Checkout (§7):** ordreutkast-API eksponerer per-linje `selger_av_rekord` + `mva_sats` for MCP/ACP.
- **NFR (§8.5):** agent-flate sikkerhet (OAuth 2.1, audience-binding, ingen token-passthrough).
- **Integrasjoner (§9):** SSR/JSON-LD, MCP-server, App Intents lagt til; **Bixby forkastet** (norsk ikke støttet [V]).
- **Roadmap (§11):** M7 SSR/JSON-LD → M8 MCP → M9 App Intents.
- **Korreksjon:** «ny Siri ruter eksklusivt via App Intents» **ikke** verifisert — App Intents er primær/anbefalt vei, ikke eneste [V]; Siri betaler ikke autonomt (ikke dokumentert) → `.foreground`-intent åpner app for Vipps-checkout [V].

### v2 (2026-06-07) — etter adversariell review

Review (GPT-5.5 Pro under spec-review-scaffold) stoppet ved 22 ÅPNE_SPØRSMÅL. Løsninger foldet inn:

- **R1 — Pakk→signer-atomisitet (RETTET FEIL):** to atomiske hendelser, ikke seks ved signer (§4). QR deterministisk fra `sporings_id`; eksterne sideeffekter utenfor DB-transaksjonen.
- **R2 — Lager-samtidighet:** reservasjon ved checkout med TTL (default 10 min); rad-lås (`SELECT … FOR UPDATE`) på parti; taper får «utsolgt»; ingen backorder. Felt `mengde_reservert` + `version` (§3).
- **R3 — Multi-tenancy/RLS:** tenant = produsent; REKO-ring = grupperingsattributt. Ordrelinje-RLS: produsent ser kun egne linjer i delt ordre, forbruker hele sin (§3). Auth = Supabase Auth baseline; Vipps = betaling, ikke identitet; BankID vurderes Fase 2.
- **R4 — Selger-av-rekord (RETTET FEIL):** per ordrelinje (`produsent`=agent | `kortreist`=prinsipal); styrer MVA/bilag/EHF/refusjon. MVA-matrise vare 15 % / tjeneste 25 % (§7).
- **R5 — Offline-konflikt:** server-autoritativ ordretilstand; manuell unntakskø; `tid_server` autoritativ, `tid_enhet` m/ skjevhets-flagg (§8.4).
- **R6 — Refusjon/avrunding:** refusjon per linje reverserer proporsjonal take-rate/spread; avrunding fanges i samme Vipps-tx → depot → stiftelse, reverseres ikke (§7).
- **R7 — Rutetetthet/leveringsgebyr-terskel:** MOCK/konfigurerbar for MVP; reelle tall fra REKO-discovery (§17.3).
- **R8 — Append-only-integritet:** MVP = RLS uten update/delete + servertid; Fase 2 = hash-kjede + digital signatur (§3).
- **R9 — To regnskap-mapping:** transaksjons-tagging (§8.4).

**Gjenstående blokkere (krever fagperson — ikke løsbart fra speken):**
- **BLOKKER-B1 (jurist):** voucher-kvalifisering art. 22 + menneske-i-løkken + DPIA + rettsgrunnlag/lagringstid for inntektsdata. **Stopper M5.**
- **BLOKKER-B2 (regnskapsfører):** MVA-behandling prinsipal vs. agent på samme ordre + EHF-utsteder + refusjonsbokføring. **Stopper M4.** (Datamodell forberedt via `selger_av_rekord`; behandling ubekreftet.)

**Allerede åpne (ikke nye):** full varematrise per kategori (§5 — MVP håndhever kun kjente regler, blokkerer bred kategoristøtte); reelle pris-/rutetetthet-tall (discovery).

---

## 15. Argus pre_task-byggekontrakt

For at /sjef + Argus skal bygge autonomt (jf. revisor-rapport fra CC). De 9 pre_task-punktene mappet:

1. **Mål:** per milepæl (§11) + demo-mål (§10).
2. **Ikke-mål:** §1 + §10 (utenfor demo).
3. **Scope:** §2 roller, §3 datamodell, §6 flyter.
4. **Berørte filer:** definert per ordre i `ordrer/` (byggepakke).
5. **Faser:** M0–M6 (§11), dekomponert i `plan.sjef.json`.
6. **Akseptkriterier:** per milepæl under.
7. **Tester/evidens:** `verify_command` per task (oppførselssjekk, exit 0 kun ved fysisk oppfylt); evidensnivå **E2** default, **E3** for betaling/MVA/sporing.
8. **Risiko:** §14 R1–R9 + blokkere.
9. **Stoppregler:** B1 stopper M5, B2 stopper M4; manglende varematrise stopper bred kategoristøtte.

**Akseptkriterier per milepæl (MVP M0–M2):**
- **M0:** skjema migrert, RLS aktiv — *test:* produsent A kan ikke lese produsent B's parti.
- **M1:** pakk→signer Hendelse A atomisk — *test:* indusert feil i ett ledd → ingen artefakter persistert (rollback); QR rendres deterministisk fra `sporings_id`.
- **M2:** mikset kurv (2 produsenter) → reservasjon m/ TTL → Vipps (test) → endelig bilag per selger-av-rekord; sporingsside viser kjede — *test:* 2 kjøpere på siste enhet → nøyaktig én vinner.

**Byggepakke (egne filer, se `byggepakke/README.md`):** `_arbeid/active-*.md` (Argus-invariants, demper Kontrollrom-bias), `spec/` (denne speken), `plan.sjef.json` (task-DAG), `ordrer/T*.md` (selvstendige ordrer), `CLAUDE.md` (prosjektkonvensjoner).

---

## 16. Visuell identitet og design-kanon

Grunnlag: `Kortreist_Design_kanon.md` (evidensbasert, kildefestet). Tokens: `theme.ts` (eneste kilde). Håndheving: `scripts/verify-design.js` v2 (lint-gate på hver UI-task).

- **Palett:** varm off-white bunn, dyp grønn primær, terrakotta proveny-aksent — med dybde/elevasjon (premium), ikke flatt-rolig.
- **Type:** serif til overskrift/historie (Sutherland-premium), sans til UI/data; modulær skala.
- **Bevegelse:** token-styrt (kanon §4), reduced-motion-respektert.
- **Mønster:** Deference (innhold fyller), progressiv avsløring, opinionated defaults, optimistisk UI.
- **Skjerm-prinsipper:** proveny-bilde + verifisert anmeldelse i kjøp; checkout 7–8 felt; impact-teller.

Lint v2 hard-feiler på: hardkodet farge utenfor `theme.ts`, font < 12, blinking > 3/sek (WCAG 2.3.1), bevegelse uten reduced-motion-skalar. Advarer på: target < 24px, infinite scroll i commerce-flyt. Visuell troskap sjekkes mot referanse-mockup som M2-akseptkriterium.

---

## 17. Agent-lesbarhet: flater, adaptere og rekkefølge 🔵

Strategi i `Kortreist_Agent_Integrasjon.md`; tekniske funn i `byggepakke/Kortreist_Agent_Research_Innhenting.md`; rapport §19–20. Alt her er **post-MVP** og rører ikke REKO-demoen (M0–M2).

**Tese.** Kortreist bygger ikke AI selv (§ rapport 12). Vi bygger maksimal agent-lesbarhet: hele katalogen + handlinger som strukturert, **verifiserbar** data + deklarerte intents, så eksterne agenter (Siri, ChatGPT, OpenClaw) leser alt og bestiller. Samme proveny/sporing-data brukt to ganger. Agent-lesbarhet er **anskaffelseskanal, ikke skjold**: en preferanse-bevisst agent vekter verifiserbar ikke-pris-verdi over tynn/uverifisert dokumentasjon (rapport §19). Verdien (proveny + kvalitetsklasse) MÅ følge med i strukturert data — ellers eksponerer vi bare pris (brudd på §1).

**Les åpent / transager gjennom oss.** Katalog + sporingsside er fritt curl-/LLM-lesbar (oppdagelse). Selve fulfillment er det komponerte kallet (logistikk + Vipps) som bærer take rate — den ureduserbare delen. «Direkte til bonde utenom oss» finnes ikke som vei, fordi bonden ikke har fulfillment (kilen, § rapport 9).

### 17.1 Tre adaptere på samme backend

| Flate | Rolle | Teknikk | Milepæl |
|---|---|---|---|
| **SSR-web + JSON-LD** | Lese (oppdagelse, agent + SEO) | Server-rendret katalog/sporingsside; schema.org `Product`/`Offer` + Verifikasjonsmetadata (§3); stabile URL-er; content negotiation; evt. `/llms.txt` | M7 |
| **MCP-server** | Gjøre (tverr-plattform agent) | resources = katalog/søk/ordrehistorikk; tools = kurv/checkout; OAuth 2.1 (§8.5); transport streamable-http | M8 |
| **App Intents** | Gjøre (iOS/Siri) | custom `OfferEntity` + `PlaceOrderIntent` + `AppShortcutsProvider`; `.foreground` → Vipps-checkout | M9 |

Alle tre leser/skriver mot samme Supabase-backend og gjenbruker RLS + `selger_av_rekord` + MVA-per-linje. Ingen ny forretningslogikk — kun adaptere.

### 17.2 Stack-konsekvens (eneste reelle utvidelse)
Expo/RN er app-først; «curl-bart» krever et **server-rendret web-lag** (M7) som ikke finnes i dagens stack. Det er den ene nye komponenten. MCP-server (M8) og App Intents (M9) er adaptere/native-broer, ikke ny stack.

### 17.3 Verifiserte rammer (research, [V] der merket)
- **Siri:** ingen ferdig handels-/checkout-schema hos Apple → alt custom [V]. Siri betaler ikke autonomt → `PlaceOrderIntent` forbereder ordre og åpner app for Vipps (regel 3.1.3(e) tillater Vipps for fysisk vare) [V]. Foundation Models trengs ikke [V]. «Eksklusivt via App Intents» ikke belagt [H].
- **MCP:** OpenClaw er ekte MCP-klient *og* -server → vår MCP-server er direkte handlbar uten browser-automasjon [V]. Sikkerhetsspec moden (§8.5) [V].
- **ACP (OpenAI/Stripe):** lever videre (beta, spec 2026-04-17) og **bruker MCP** → MCP-arbeid er fundament, ikke bortkastet. In-chat Instant Checkout trukket ~mars 2026 [V]. Bygg MCP først; legg ACP-konformitet på samme backend når ChatGPT-økosystemet ønskes.
- **Bixby:** forkastet for norsk produkt (§9) [V].
- **Digital literacy:** enhetsterskel er ikke barrieren (~95–99 % smarttelefon-internett 65–79) [V]; netthandel er (~14 % har kjøpt mat på nett) [V] → senk skjema-/checkout-friksjon (§6.1–6.2).

### 17.4 Åpne / re-verifiseres
Vipps delegert/agent-betaling (ACP «delegated payment token») [H]; register-tilgang Debio/Kartverket/Mattilsynet for live agent-oppslag [H]; «In-App Search»-domenet for varesøk [H]; EHF/literacy-andel blant bønder — ikke funnet i statistikk.

---

-----

*Kanonisk kjerne (1–11) er stack-uavhengig. Startpakke (12) er byttbar. Endringslogg + blokkere i §14. Byggekontrakt i §15. Visuell kanon i §16. **Agent-lesbarhet i §17 (post-MVP).** Dette er sannhetskilden CC bygger fra.*
