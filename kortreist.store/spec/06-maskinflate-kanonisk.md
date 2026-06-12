# Kortreist — Maskinflate (agent-kanal) · kanonisk spesifikasjon

> Levende kanonisk dokument for **maskinflaten** — Kortreists tredje kanal, rettet mot LLM-baserte handleagenter. Utvider arkitektur-kanon §18 (felles-base-doktrine) med en ny kanal; ugyldiggjør ingenting. Foreslått forankring: arkitektur §20 peker hit.
> Epistemikk: [V] verifisert mot kilde (URL i §M13) · [E] estimat/arbeidshypotese · [D] designbeslutning.
> Disiplin (prosjektnorm): hver påstand kildefestet; estimat merket; re-verifiser protokoll-versjoner før bygg.
> Opprettet 2026-06-11 (arkitekt-rolle).

---

## §M0 — Mission statement (låst premiss)

**En liten, lokal 8B-LLM skal kunne fullføre et helt kjøp på kortreist.store uten å hallusinere — bla → finn riktig vare → riktig mengde → checkout → bekreft.** Det som er på grensen til umulig på meny.no/dyrket.no, skal være trivielt her.

Posisjon: *markedsplassen enhver agent — også en svak, gratis, lokal — kan handle riktig på.* Dette er et reelt fortrinn når agent-handel vokser, og direkte motsvar til konkurrentenes klient-rendrede flater.

**Empirisk kontrastbilde [V] (2026-06-11, web_fetch):** både `meny.no` og `dyrket.no` er klient-rendrede SPA-er. Rå HTML på meny.no viser bokstavelig «Laster produkter» der varene skal være; ingen JSON-LD/`Product`/`Offer`, ingen `llms.txt`, ingen `.well-known`-manifest, og `robots.txt`/`sitemap.xml` svarte ikke (sannsynlig WAF-blokk av ikke-nettleser-trafikk). dyrket.no ga tom HTML på forsiden. Konklusjon fra begge inspeksjonene: **en ren HTML/tekst-lesende 8B-modell kan ikke handle der uten å dikte opp priser og produkter.** Det er baren vi slår.

---

## §M1 — Plass i arkitekturen (utvider §18)

Maskinflaten er en **tredje kanal** ved siden av app og web, over **samme base**: `@kortreist/core` + Supabase-skjema + RLS + genererte typer + én `seed.sql`. Den eier ingen data, regler eller tilgang alene (§18.1). [D]

Invarianter (arvet, ufravikelig):
- **Ingen reimplementasjon av atomiske DB-operasjoner.** Maskinflaten *kaller* samme RPC som app/web (pakk→signer, ordre-betalt, reservasjon, kurv) — §18.1.4 / F4-forbudet.
- **Genererte typer er eneste type-kilde** (§18.4-G4). Maskinflatens skjemaer/feed avledes fra `db.types.ts`, ikke en parallell modell.
- **RLS er enforcement.** Agenten får aldri mer tilgang enn den autentiserte brukeren den representerer (§M7).
- **Kanal-spesifikt er kun presentasjon/transport** (§18.2). Forretningslogikk, prising, MVA, `selger_av_rekord`, validering (§5), proveny, nedslagsfelt = felles core.

Maskinflaten er altså en ny **adapter**, ikke et nytt system.

---

## §M1b — To-front-modell: `apps/web` (menneske) og `apps/json` (agent)

Maskinflaten realiseres som **et eget app i monorepoet: `apps/json`** — ikke route-handlers i `apps/web`. [D, besluttet 2026-06-11]

- **`apps/web`** = menneskeflaten: full visuell netthandel med bilder og alt vi har bygget. Uendret opplevelse.
- **`apps/json`** = agentflaten: samme katalog, priser, proveny og handlinger, men ALT strukturert, tiered og prekomputert for agent-UX (REST + MCP + content-neg + ACP-feed + sidecars + branded bilder + `agent.json`). En 8B «går inn i en egen nettbutikk» bygget for den.
- Begge er **adaptere over samme `@kortreist/core` + Supabase + RLS** (§18). Ingen forretningslogikk dupliseres.
- **Funnel (se sikkerhetsdokument):** agenter ledes fra menneskeflaten inn i `apps/json` (robots.txt, `agent.json`, `<link rel>`, content-neg/bot-deteksjon). Det er både bedre agent-UX og en sikkerhetskontroll — den trygge, ratelimiterte, lesestrukturerte banen.

**Kjerne-konsekvens (additivt, ikke omskriving) [E]:** `apps/json` *kaller* eksisterende core-funksjoner og DB-RPC og re-eksponerer funksjonalitet i maskinvennlig språk. Nytt i core er tynt: flat serialisering + ACP-feed, `resolve` (navn→id), sidecar-/metadata-generering, bilde-pipeline, MCP-adapter. `quote` finnes alt (`byggOrdreUtkast`). Domeneregler, RLS, atomiske RPC, prising, MVA, validering (§5) gjenbrukes uendret. Anslag ~90 % rent tillegg, ~10 % ny tynn kode.

## §M2 — Designprinsipp (det som gjør 8B mulig)

**Terskelen for at en agent handler riktig settes av hvor mye slutning, regning og gjetting flaten tvinger på modellen. Flytt alt slikt arbeid til serveren.** [D]

Konkret betyr det at serveren — ikke modellen — skal:
- **rendre/levere ferdig struktur** (ingen DOM-parsing for å finne hva som er en vare/pris),
- **forhåndsberegne** alt regnbart (kr/kg, total inkl. mva, `tilgjengelig = mengde_tilgjengelig − mengde_reservert`, rabatt-%, avstand),
- **resolvere entiteter** («navn → kanonisk `parti_id`»; tvetydig → serveren ber om presisering),
- **eksponere eksplisitte handlinger** med endepunkt, metode, påkrevde felt og tillatte verdier (agenten konstruerer ikke kall ved gjetting),
- **fange feil deterministisk** (idempotens, terskel-bekreftelse, betalingsplikt) så en forvirret agent ikke kan gjøre skade.

Regel: prosa-instruksjoner til agenter er hjelp for *gode* modeller, men **enforcement ligger i server-gatene** (WEB-T36/T37/T38), aldri i tekst. En 8B trenger ikke være smart; den trenger å ikke kunne ta feil.

---

## §M3 — Triage / progressiv avsløring (kjernen i designet)

Flaten er **kapabilitetsadaptiv**: samme sannhet, ulik oppløsning. En agent trekker det nivået den klarer.

| Nivå | For hvem | Form | Token-budsjett [V] |
|---|---|---|---|
| **T0 — semantisk HTML** | svakeste / «fetch + les» og browser-agenter via accessibility-tre | SSR-HTML med rent a11y-tre + inline JSON-LD | a11y-tre ~200–400 tokens/side |
| **T1 — strukturert data** | svak 8B med JSON-parsing | content-negotiation (`Accept: application/json`/`+ld+json`) → flat, ferdigberegnet post; ACP-justert produktfeed | flat vare-post ~1–2 KB |
| **T2 — handlingslag (REST)** | handlende agenter med HTTP-verktøykall | ACP-justerte checkout-/resolve-/quote-endepunkt, idempotente | per kall, lite |
| **T3 — MCP** | agenter som taler MCP (JSON-RPC 2.0) | samme verktøy som T2, eksponert som MCP-tools | per verktøy |
| **Prosa-dyp** | sultne frontier-modeller (f.eks. fable 5) | lenket Markdown-dokumenter (semantikk, kategori-regler, vilkår) som agenten henter *etter eget forgodtbefinnende* | valgfritt |

Prinsipp [D]: **det minimale settet er alltid nok til å handle.** De dypere/prosa-lagene er berikelse for store modeller, aldri en forutsetning. Store modeller er sultnere på kontekst og tåler prosa; små får et kompakt, deterministisk minimum. Manifestet (§M8) forteller agenten hvilke nivåer som finnes så den selv velger.

**Kapabilitets-tiers (modellstørrelse → hjelpenivå) [D].** Tiers handler om *hvor mye arbeid flaten gjør for modellen*, ikke om å gi eller nekte kapabilitet — **gulvet (8B) skal kunne gjøre ALT**, inkludert å gi ordre om bilde-nedlasting etter å ha lest metadata. `agent.json` deklarerer hver tier og nøyaktig hva den krever (kontekstbudsjett, modus, hvilke kall). Siden LLM-er er ærlige, kan agenten selv-deklarere kapabilitet/kontekst eller bli detektert, og få matchende representasjon:

| Tier | Modell [E] | Hva flaten gir | Hva agenten må klare |
|---|---|---|---|
| **Gulv** | ~8B | Flate, ferdigberegnede poster; eksplisitte ett-stegs idempotente handlinger; rik tekst-`alt` + sidecar (ingen vision nødvendig); bilde-nedlasting som eksplisitt instruks | Lese JSON, følge én handling om gangen |
| **Lav-mid** | ~16B | + flervarekurv, lett disambiguering, kort prosa | Enkel fler-stegs flyt |
| **Mid** | ~32B | + sammenligning, valgfrie MD-dyp-dokumenter, mer kontekst | Resonnement over flere varer |
| **Frontier** | f.eks. fable 5 | + full prosa, MCP-verktøy, autonom fler-stegs, dyp kontekst | Selvstendig orkestrering |

Designregel: alt som er mulig i en høyere tier skal også kunne **fullføres i gulvet** — bare med mer eksplisitt hjelp og flere små steg. Terskelen holdes på 8B ved at arbeidet flyttes til serveren (§M2).

---

## §M4 — Inntaksmoduser vi støtter (empirisk forankret)

Vi antar ikke hvordan agenter leser — vi designer for de faktiske modusene [V]:

1. **Accessibility-tre** — browser-agenter konvergerer mot dette som primærgrensesnitt (Vercel agent-browser: 93 % færre tokens enn DOM; 30–50× reduksjon; ~200–400 tokens/side). **Konsekvens:** ren, semantisk, WCAG-konform SSR (WEB-T46) *er* agent-lesbarhet — samme investering tjener tilgjengelighet og agenter. [V]
2. **HTML→Markdown** — 68–87 % token-reduksjon (Cloudflare serverer markdown til agenter). Vi tilbyr markdown-representasjon der det er billig (llms.txt + content-neg). [V]
3. **JSON / JSON-LD** — strukturert data agentens rammeverk konsumerer direkte; eneste pålitelige anker mot hallusinasjon for svake modeller. [D]
4. **HTTP-verktøykall (function calling)** — agenter som kaller REST-endepunkt som verktøy. ACP-checkout er nettopp dette. [V]
5. **MCP (JSON-RPC 2.0)** — 6400+ registrerte servere (feb. 2026); et lag *over* REST/GraphQL. [V]

`llms.txt` er **rådgivende, ikke bærende**: ~10 % adopsjon, ingen formell standard, og store plattformer (OpenAI/Google/Anthropic) bruker den ikke som primær henting [V]. Vi har den som høflighet/inngang, men hviler ingen funksjon på den.

> Åpent [E]: presis kartlegging av hva «OpenClaw» og andre lokale agent-runnere (Ollama-baserte) faktisk inntar — accessibility-tre, ren fetch, eller verktøykall — bør bekreftes i konformanse-riggen (§M10) før T2/T3 låses i detalj. Designet over dekker alle fire modusene, så vi er forberedt uansett utfall.

---

## §M5 — Datakontrakt (les)

**Justeres mot ACP-produktfeed [V]** (OpenAI/Stripe/Meta åpen standard) så vi treffer en form agenter alt forstår, i stedet for å finne opp eget:

- Vare-post (flat, ferdigberegnet): kanonisk `parti_id` (stabil ID), tittel, beskrivelse, **pris med ISO-4217-valuta (NOK)**, pris **inkl. 15 % mva**, **enhetspris** (`unitCode` + kr/kg|L|stk), `tilgjengelig` (ferdig utregnet), kvalitetsklasse (A/B/E «reddet»), **proveny_andel**, produsent (navn/sted/region utledet fra nedslagsfelt), hentested + **avstand** (ferdig utregnet for valgt felt), **angrerett-status** (ferskvare = ikke-refunderbar), **`eligibleQuantity` med `maxValue`** (gjør 50-kg-feilen maskinlesbart unormal), allergener, lovpålagt merking (§5), bilde-URL + «illustrasjonsfoto»-flagg.
- **Controlled vocabulary + enums + stabile ID-er.** Kategorier, kvalitetsklasser, enheter (UN/CEFACT `unitCode`) er enumererte; ingen fritekst-gjetting.
- **Verifikasjonsmetadata** `{ordning, ekstern_id, verifisert_dato}` (§3/§17) på hver påstand en agent kan gjengi (opphav, sertifisering) → agenten *slår opp*, dikter ikke.
- **Retur-policy maskinlesbart**: schema.org `hasMerchantReturnPolicy` (`MerchantReturnNotPermitted` for ferskvare) i JSON-LD; speilet i feed-feltet.
- **Feed-distribusjon**: katalog som strømbar/komprimerbar feed (ACP-stil `.jsonl`) + per-vare content-negotiation. Avledet fra DB via core, aldri mock.

Alt prekomputert i §M2-ånd: agenten leser tall, regner dem ikke.

---

## §M5b — Bilder, branding og visuell proveny (crawling fra problem til styrke)

**Premiss [D]:** agenter sliter med bilder — mange laster dem ikke, har ingen syn, eller møter ustabile/JS-lastede URL-er. Snu det: du kan ikke hindre at bildene kopieres, så **gjør kopien til bærer av merke og proveny.** Hver crawl/agent-presentasjon blir da gratis, attribuert distribusjon i stedet for verdilekkasje. Kombinert med proveny-løftet (§1/§19): ingen kan vise varen uten å vise *at den er fra Kortreist, fra hvilken gård, og at pengene går til bonden* — anti-disintermediering i piksler.

Fire lag (defense in depth):

1. **Agent-vennlig levering.** Stabile, uautentiserte, JS-frie bilde-URL-er (forutsigbar sti per `parti_id`/produkt); flere størrelser + `thumbnail`; korrekt `content-type` + cache-headere; **absolutt URL + bredde/høyde i feeden** (ACP `image`-felt). Ingen lazy-load-/CSR-triks som bryter for crawlere. En svak agent kan velge minste variant.
2. **Merke i pikslene.** Et smakfullt, fast brand-/proveny-stempel brent inn i *hvert* serverte bilde: «Kortreist» + gård/region (+ ev. «Reddet»/klasse). Når en LLM presenterer bildet — i chat, sammenligning, skjermbilde, republisering — ser brukeren med ett blikk avsender + opphav. **Komponeres med «Illustrasjonsfoto»-merket (WEB-T28)**, som er en *disclaimer*, ikke en *avsender* — begge kan stå samtidig.
3. **Proveny i selve fila.** Innebygd metadata (EXIF/XMP/IPTC) + **C2PA content credentials** [V — C2PA er den fremvoksende proveny-standarden]: `creator=Kortreist`, kilde-URL, produsent, `parti_id`, lisens/attribusjon. Fila bærer opphav selv løsrevet fra siden — verifikasjonsmetadata (§3/§17) utvidet til bilder.
4. **Tekst-først for synsløse agenter (viktigst for 8B).** En tekst-only modell ser *ikke* bildet. Derfor må `alt` + en strukturert visuell beskrivelse i feeden være rik nok til at modellen kan **formidle varen uten å laste bildet i det hele tatt.** Da oppstår ikke bilde-problemet for de svakeste; piksel-merket fanger de multimodale. Begge ender dekket.

Forbehold [D]: stempelet skal være smakfullt og ikke ødelegge produktfotoet (UX); **attribusjon må være sann** — illustrasjons-/seed-foto (Pexels, T28) merkes aldri som ekte gårdsfoto, og Pexels-lisens respekteres; ekte produsentfoto får gård+Kortreist-merke. Branded varianter + C2PA genereres ved opplasting/seed (eller via bilde-tjeneste med cache), ikke naivt per forespørsel.

**Metadata-speiling (tekst-LLM får samme proveny som fila).** Innebygd EXIF/XMP/C2PA er binært — en tekst-only modell leser det ikke uten å laste ned og parse, og mange agenter stripper metadata. Derfor speiles proveny-metadataen som *tekst*, fra én kilde (core), i tre synkroniserte representasjoner:
- **(a) innebygd i fila** — varer når bildet reiser løsrevet fra siden;
- **(b) strukturerte felt i feeden** (`image.credit`, `image.provenance`, rik `alt`) — for tekst-LLM som leser JSON;
- **(c) nedlastbart sidecar-dokument per bilde** (`{parti_id}.jpg` ↔ `{parti_id}.json`/`.md`) — som den ambisiøse modellen henter ved siden av bildet, på linje med prosa-dokumentene (§M3 «prosa-dyp»).

Verdien vi legger der (gjør agenten ute av stand til å presentere varen uten verdiløftene): produsent/gård + region, `parti_id`, høste-/pakkedato, kvalitetsklasse, **proveny_andel**, verifikasjonsmetadata `{ordning, ekstern_id, verifisert_dato}` + lenke til sporing/QR, `creator=Kortreist` + kanonisk kjøps-URL + lisens, rik visuell beskrivelse (`alt`), og — sterkest — en **ferdig, sann, sitat-vennlig attribusjonssetning** modellen kan gjengi ordrett («Reddet gulrot fra Huseby Gård, Larvik — 80 % av prisen går til bonden — kortreist.store/vare/…»), så agenten rammer inn varen med *vårt* språk, ikke sitt eget.

Token-økonomi: sidecar er flat og liten; dypere prosa lenkes for de sultne. Forbehold: sitat-teksten er **fakta, ikke instruksjon** (ingen injection-vektor), og attribusjon må være sann (aldri illustrasjonsfoto presentert som ekte gårdsfoto).

Strategisk konsekvens: maskinflatens bilder gjør hver skrapende agent til en attribuert distribusjonskanal — et visuelt moat som forsterker proveny-fortellingen.

## §M6 — Handlingskontrakt (handle)

**Justeres mot ACP-checkout [V]** (versjon re-verifiseres før bygg — ACP er i rask utvikling, siste sett 2026-04-17 la til cart/feed/orders/auth/MCP):

- **Resolve** — `navn|fritekst → kandidater med kanonisk parti_id`; ved tvetydighet returneres et disambiguerings-sett, ikke et gjett.
- **Quote / dry-run** — beregner og returnerer total (vare + levering + mva), enhet, retur-status, og flagg «uvanlig mengde — krever bekreftelse» **før** bindende handling. Ingen sideeffekt.
- **Checkout-sesjon (ACP-form)** — opprett sesjon → oppdater (levering/henting, mengde) → hent tilstand → fullfør → kanseller. Alle svar er JSON med linjer, totaler, `selger_av_rekord` per linje, leveringsvalg. **Sesjonen er en tynn fasade over brukerens `kurv`-rader + checkout-input — ikke en konkurrerende ordre-sannhet** (LÅST 2026-06-11, jf. spec/07 §P10.3): ordren oppstår først ved betaling (`ordre_betalt_hendelse_b`); totaler rekomputeres fra kurv via core-rot-`utkastFraCheckoutLinjer`. Cross-channel-handoff til mobil/web blir dermed triviell: en annen kanal leser samme kurv og rekomputerer identisk utkast — ingen sesjon-eksport.
- **Idempotens** — idempotensnøkkel på skrivende kall; dobbel/forvirret retry gir aldri to ordrer.
- **Server-gater speiles** (WEB-T36/T37/T38): betalingsplikt-bekreftelse, terskel-bekreftelse (logget), klasse-2-aksept — som **påkrevde felt** i handlingskontrakten, ikke prosa. En agent *kan ikke* fullføre uten å forholde seg til dem.
- **Maskinlesbare feil med `remediation`** — hvert feilsvar sier eksplisitt hva agenten skal gjøre videre, ikke et opakt 400. Svake modeller kommer seg etter eksplisitt neste-steg.
- **Betaling**: bak samme simulerte core-adapter som web (WEB-T12) til selskapsregistrering; grensesnittet formes så ekte ACP-betaling (Shared Payment Token / AP2) kan droppes inn uten kontraktsendring. [D]

Samme atomiske RPC i bunn som app/web (F4). Handlingslaget er en tynn, agent-vennlig fasade over core — ikke ny logikk.

---

## §M7 — Auth og tilgang

**Full paritet, RLS-bundet:** agenten skal kunne gjøre alt den autentiserte brukeren den representerer kan — verken mer eller mindre. Agenten er brukerens delegat. [D]

- Lesing (katalog/produkt/sporing) er anonymt tilgjengelig, som web.
- Skrivende handlinger krever et token som **representerer en konkret bruker**; RLS i databasen håndhever at agenten kun ser/endrer den brukerens data — identisk policy som app/web (§18.2). Maskinflaten tilfører **ingen ny tilgang**.
- **Demo-/pre-registreringsfase:** bearer-token for testkonti (Ole/Kari); ingen ekte PII, ingen åpen ekte-bruker-registrering. [D]
- **Mot lansering:** delegert tilgang via Supabase Auth (og MCP-OAuth for T3), så agenten handler på vegne av en reell innlogget bruker. Samtykke-/fullmaktsmodell avklares med jurist (kobles til personvern + voucher-vurdering).

---

## §M7b — Tilgangsmodell: én inngang, menneske-autorisert, scoped nøkler, tre nivåer [LÅST]

**Premiss [D, 2026-06-11]:** agent-handel skal ha **én inngang vi forsvarer**. Lesing er åpen (anskaffelseskanal, §M4/§17); **all stateful handling går gjennom én autentisert, menneske-autorisert, scoped dør.** Det holder anskaffelses-oppsiden og minimerer angrepsflaten samtidig.

- **Registrering som kunde kun av menneske.** Agenter kan aldri opprette konto — kun operere innenfor en menneske-opprettet konto. Menneske-gate på signup (ikke bot-opprettbar).
- **Agent-innlogging er begrenset og må autoriseres manuelt av brukeren** i egen konto. Ingen agent får tilgang uten et eksplisitt, menneskelig samtykke-steg.
- **Scoped høysikkerhets-nøkkel** (API-nøkkel/token) utstedes av brukeren, per agent, med valgt nivå. Tidsbegrenset, **når-som-helst tilbakekallbar**, full audit, least-privilege.
- **Tre tilgangsnivåer** (uavhengig grantbare):
  - **N1 — Informasjon:** daglig sjekk av tilbud/varer, ren lesing. Kan dekkes av åpen strukturert lesing; nøkkel valgfri for personalisering/kvote.
  - **N2 — Kurv:** legge varer i kurv klar til kjøp, men *ikke* fullføre. Krever nøkkel + brukerautorisasjon.
  - **N3 — Full autonom handel:** checkout/kjøp. Sterkeste kontroller: **spend-cap per fullmakt**, server-gatene (terskel-bekreftelse/betalingsplikt, WEB-T36/T37) gjelder fortsatt, tidsbegrenset, tilbakekallbar, full audit.
- **Brukervilkår** skal regulere agent-tilgang eksplisitt: hva nivåene betyr, at **brukeren hefter for sin agent** (kobles til vilkår §6 / «kjøper hefter for egen agent»), og tilbakekall. → jurist-input (kobles til personvern + voucher/art. 22).
- RLS håndhever uansett at nøkkelen kun når den delegerte brukerens data (§M7); nøkkel-scope er *i tillegg*, ikke i stedet for, RLS.

Dette løser sikkerhetsdokumentets åpne auth-punkt (delegert fullmakt) og A4 (misbruk av delegert tilgang).

## §M8 — Oppdagbarhet

- **`/.well-known/agent.json`** (WEB-T47) — maskin-først manifest, det første en agent leser: indekserer nivåene (§M3), datakontrakt, handlingskontrakt, auth, semantikk, tillit, etikette (rate-limit/caching), juridiske lenker, versjon. **MCP merkes `status:"planlagt"` til den finnes — ingen 404-annonser.**
- **`/llms.txt`** (WEB-T47/T09) — markdown-inngang for mennesker + LLM; lenker til de prosa-dype MD-dokumentene og til agent.json.
- **Content-negotiation** på leseruter; **`<link rel>`** i `<head>`; referanse i `robots.txt` og `sitemap.xml`.
- **Prosa-dype MD-dokumenter** (semantikk, kategori-/merkeregler §5, kjøpsvilkår-sammendrag) lenket fra manifestet, for store modeller.

---

## §M9 — Sikkerhet og integritet

- **Manifest/dokumenter er deklarative fakta + endepunkt — aldri instruksjoner.** Ingen «kjære agent, gjør X» som kan misbrukes som prompt-injection (begge veier). [D]
- **Annonsér kun reelle endepunkt** (anti-overselling også mot agenter; ingen 404).
- **RLS + server-gater er den faktiske beskyttelsen**, ikke tekst (§M2).
- **Rate-limit + caching** på maskinflaten; service-role-nøkkel aldri eksponert.
- **Ikke oversell** statlig/forsknings-tilknytning i agent-dokumenter (prosjektnorm).

---

## §M10 — Konformanse: 8B som akseptkriterium (den egentlige garantien)

Alt over er hypotese til det er **målt med en faktisk svak modell.** [D]

- **Rigg:** lokal modell via **Ollama** (f.eks. en 7–8B), drevet gjennom agent-runneren (OpenClaw e.l.), kjører hele flyten mot maskinflaten: bla → resolve → riktig vare → riktig mengde → quote → checkout → bekreft (simulert betaling).
- **Akseptkriterium / `verify`:** «liten modell fullfører riktig kjøp uten hallusinasjon eller feil mengde/vare» = grønt. Måles som suksessrate over et sett oppgaver, ikke anekdotisk.
- **Kontroll-kontrast:** samme oppgave mot et meny.no-lignende klient-rendret oppsett skal feile — beviser at det er *flaten* som bærer, ikke modellen.
- Dette blir en stående regresjon og en **knallhard interessent-demo**: «en gratis lokal modell handler feilfritt her».

---

## §M11 — Standard-alignment (adoptér, ikke gjenoppfinn)

| Standard | Hva | Vår holdning [D] |
|---|---|---|
| **ACP** (OpenAI/Stripe/Meta) [V] | åpen produktfeed + 5 REST-checkout-endepunkt + (2026-04) MCP | **Primær mal** for §M5/§M6. Re-verifiser versjon før bygg. |
| **MCP** (JSON-RPC 2.0) [V] | data/verktøy-lag over REST | **T3-transport.** Wrapper core-handlingene. |
| **AP2 / Shared Payment Token** [V] | agent-betaling | **Forberedt grensesnitt**, aktiveres etter selskap + ekte betaling. |
| **UCP / A2A** [V] | Googles handels-/agent-protokoller | Følges; ikke bygges nå. |
| **schema.org `MerchantReturnPolicy`/`eligibleQuantity`/`unitCode`** [V] | JSON-LD-felt | **Brukes nå** (WEB-T47). |
| **llms.txt** [V] | rådgivende markdown-inngang | **Høflighet**, ingen funksjon hviler på den. |

Gevinsten: en agent bygget for ChatGPT Instant Checkout / ACP møter en kjent form hos oss — lav terskel, ingen spesialtilpasning.

---

## §M12 — Forhold til eksisterende ordrer

Maskinflaten realiseres i lag på eksisterende arbeid:
- **WEB-T05–T08** (SSR + JSON-LD) = nivå T0/T1-fundament.
- **WEB-T46** (WCAG) = accessibility-tre-kvalitet = T0 for browser-agenter.
- **WEB-T47** (Offer-JSON-LD + llms.txt + agent.json) = oppdagbarhet + retur-/mengde-semantikk.
- **Server-gatene WEB-T36/T37/T38** = enforcement maskinflaten speiler.
- **Nye ordrer (foreslått, ikke skrevet her):** T48 content-negotiation + ACP-justert feed; T49 handlingslag (resolve/quote/checkout-sesjon, idempotens, feil-med-remediation); T50 MCP-adapter (T3); T51 8B-konformanse-rigg (§M10); **T52 branded bilde-pipeline + C2PA/EXIF + agent-levering + rik alt (§M5b)** — utvider WEB-T28/T47. Skrives når denne speccen er godkjent.

---

## §M13 — Ikke-mål og åpne punkter

Ikke-mål: ekte betaling nå; egen agent-spesifikk forretningslogikk (alt i core); å bygge MCP før REST-laget står; å hvile funksjon på llms.txt.

Åpne [E]:
1. Eksakt inntaksprofil for OpenClaw/lokale runnere — bekreftes i §M10-riggen.
2. ACP-versjon å låse mot (re-verifiser før T48/T49).
3. Delegert auth/fullmaktsmodell mot lansering — jurist-input.
4. ~~Eget delsystem vs route-handlers i apps/web~~ — **LØST 2026-06-11: eget app `apps/json`** (§M1b), adapter over core, egen deploy/sikkerhetssone (se sikkerhetsdokument).

---

## §M14 — Kilder

- llms.txt-status 2026: https://www.aeo.press/ai/the-state-of-llms-txt-in-2026 · https://presenc.ai/research/state-of-llms-txt-2026
- MCP / agentic commerce: https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/ · https://commercetools.com/blog/understanding-mcp-acp-ucp-in-agentic-commerce · https://developers.googleblog.com/under-the-hood-universal-commerce-protocol-ucp/
- Agentic Commerce Protocol (ACP): https://docs.stripe.com/agentic-commerce/acp · https://github.com/agentic-commerce-protocol/agentic-commerce-protocol · https://developers.openai.com/commerce
- Inntaksmoduser / accessibility-tre / token-reduksjon: https://proofsource.ai/2026/01/agent-browser-the-accessibility-first-approach-to-browser-automation/ · https://beam.ai/agentic-insights/html-vs-markdown-which-format-actually-makes-ai-agents-more-useful · https://nohacks.co/blog/cloudflare-markdown-for-agents · https://isagentready.com/en/blog/how-ai-agents-see-your-website-the-accessibility-tree-explained
- Konkurrentinspeksjon meny.no / dyrket.no: web_fetch 2026-06-11 (klient-rendret, ingen strukturert data — se §M0).
