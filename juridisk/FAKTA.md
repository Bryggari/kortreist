# FAKTA — teknisk grunnlag for personvernerklæring og kjøpsvilkår

Kilde: lokal kildekode i `/Users/stianb/Projects/kortreist/kortreist.store`
(pnpm-monorepo; Next.js 16-app i `apps/web`, delt kode i `packages/core`,
Supabase-migrasjoner i `supabase/migrations`). Hvert punkt er verifisert ved å
åpne filen og lese koden i kontekst. Der noe ikke finnes i kildekoden, står det
eksplisitt.

**Statusmerking brukt i dokumentet:**
- **VERIFISERT** = filen er åpnet og lest; sitatene under hvert punkt er
  ordrette utdrag med fil og linjenummer.
- **RAPPORTERT SØK** = negativt funn basert på grep/find; rå kommando og
  output står i vedlegget nederst.
- **MOCK** = koden finnes, men er eksplisitt simulert/ikke aktiv i drift.

Status per punkt: 1 Cookies = VERIFISERT (positive funn) + RAPPORTERT SØK
(fravær av cookies/banner) · 2 Auth = VERIFISERT (e-post/passord i core; demo
i web) + RAPPORTERT SØK (fravær av magic link/OAuth) · 3 Betaling = VERIFISERT
+ MOCK · 4 Nyhetsbrev = RAPPORTERT SØK (fravær) · 5 RLS = VERIFISERT (begge
filer lest i sin helhet) · 6 Hosting = RAPPORTERT SØK (ikke avgjørbart) ·
7 Analytics = RAPPORTERT SØK (fravær) + VERIFISERT (layout/package.json lest) ·
8 Juridiske sider = VERIFISERT (hele filer lest, gjengitt ordrett).

---

## 1. Cookies

**Funn: nettstedet setter ingen egne cookies i kildekoden. Klient-tilstand
lagres i `localStorage`. Ingen cookie-banner/samtykke-komponent finnes.**

- Søk etter `cookie` (case-insensitivt) i `apps/web/src` og `packages/`
  (`*.ts`, `*.tsx`, `*.js`): **0 treff**. Ingen `document.cookie`, ingen
  `cookies()` fra `next/headers`, ingen `Set-Cookie`.
- Ingen `middleware.ts`/`proxy.ts` i `apps/web/src` (innhold: `app`,
  `components`, `kurv`, `lib`).
- Komponentlisten i `apps/web/src/components/` inneholder ingen
  banner-/samtykke-komponent: `Footer.tsx, Header.tsx, JsonLd.tsx, Kart.tsx,
  Knapp.tsx, KrBilde.tsx, LeggIKurv.tsx, Merkelapp.tsx, PartiKort.tsx,
  ProvenyBadge.tsx, TekstSide.tsx, VippsExpress.tsx, Vurdering.tsx`.
- Det som faktisk lagres klient-side (localStorage, ingen utløpstid —
  ligger til brukeren sletter nettleserdata):

  `apps/web/src/kurv/KurvContext.tsx:18`
  ```ts
  const LAGER_NOKKEL = "kortreist:kurv:v1";
  ```
  (linje 38–53: handlekurvlinjer hydreres fra og skrives til
  `localStorage.setItem(LAGER_NOKKEL, JSON.stringify(linjer))`.)

  `apps/web/src/kurv/ordreLager.ts:7,52–58`
  ```ts
  const PREFIX = "kortreist:ordre:";
  ...
  localStorage.setItem(PREFIX + ordre.id, JSON.stringify(ordre));
  ```
  `LagretOrdre` (linje 26–37) inneholder personopplysninger:
  `kunde: { navn: string; epost: string; telefon: string }`, leveringsvalg,
  hentepunkt/adresse, ordrelinjer og totaler.

- **Avvik mot publisert tekst:** `apps/web/src/app/personvern/page.tsx:69–72`
  påstår «Vi bruker kun nødvendige informasjonskapsler for handlekurv og
  sesjon.» — i koden brukes localStorage, ikke informasjonskapsler, og ingen
  kapsler settes.
- Søkeordet «nedslagsfelt» gir treff, men gjelder et domenebegrep
  (geografisk dekningsområde), ikke cookies:
  `supabase/migrations/0016_nedslagsfelt.sql:1–3` («DB-hjem for nedslagsfelt
  (= catchment til lokal Kopano-partner …)») og
  `packages/core/domene.ts:40` (`export type NedslagsfeltRad = Tables<"nedslagsfelt">;`).

## 2. Auth

**Funn: Supabase Auth med e-post + passord finnes i delt pakke
(`packages/core/auth.ts`), men web-appen bruker den ikke i dag — portalen er
demo-innlogget. Ingen magic link. Ingen Vipps Login.**

- `packages/core/auth.ts`:
  - linje 29–32: `supabase.auth.signUp({ email, password })`
  - linje 49–52: `supabase.auth.signInWithPassword({ email, password })`
  - linje 66: `supabase.auth.signOut()`
  - linje 77, 89: `supabase.auth.getSession()`
  - linje 122: `supabase.auth.onAuthStateChange(...)`
  - Ingen `signInWithOtp` (magic link) og ingen OAuth/Vipps Login — ikke
    funnet i kildekoden.
- `packages/core/supabase.ts:1–34`: klienten er konfigurert for
  **Expo/React Native** (`AsyncStorage` som session-lager,
  `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_ANON_KEY`,
  `detectSessionInUrl: false`). Dette er mobilappens klient, ikke web.
- Web-appen importerer kun `@kortreist/core/web/*` (data, domene, qr, merking,
  theme, jsonld, format) — ingen auth-import i `apps/web/src`.
- `apps/web/src/app/portal/page.tsx:2`:
  ```
  // Demo: innlogget som Stiklestad Gård (ekte auth = @supabase/ssr i prod, §4).
  ```
- `apps/web/README.md`, «Vei videre til produksjon», pkt. 2:
  «**Auth:** `@supabase/ssr` cookie-sesjon for `/portal` (i dag demo-innlogget).»
- Kjøpsflyt er gjesteflyt uten konto: `apps/web/src/app/checkout/page.tsx:315`
  («Ingen konto nødvendig. Du sendes til Vipps for å fullføre …»).

## 3. Betaling (Vipps)

**Funn: betalingen er simulert (mock). Ingen kall mot Vipps' API. Ingen
kortdata. Ordre- og betalingsstatus lagres kun i nettleserens localStorage.**

- `packages/core/vipps.ts:2–7`:
  ```
  * lib/vipps.ts — Vipps testmodus.
  * MVP: mock-implementasjon. Skift til Vipps sandbox API når test-creds er klare.
  ```
  `opprettBetaling` (linje 22–34) gjør ingen nettverkskall — kun
  `setTimeout(100)` og returnerer
  `{ orderId: "vipps-test-<ordreId>-<Date.now()>", status: "fullført", belop, test: true }`.
  `bekreftBetaling` (linje 40–46) returnerer alltid `{ success: true }`.
- `apps/web/src/app/checkout/page.tsx:119–120`: «Vipps web-flyt: beginOrder →
  redirect til Vipps (her: simulert retur-landing).» —
  `router.push(\`/checkout/retur?ordre=${id}\`)`, ingen ekstern redirect.
- `apps/web/src/app/checkout/retur/page.tsx:20–25`: «Simulert
  Vipps-bekreftelse: marker betalt (idempotent).» — `settStatus(id, "betalt")`
  skriver til localStorage.
- Lagres lokalt om betaling/ordre (`apps/web/src/kurv/ordreLager.ts:26–37` +
  `checkout/page.tsx:95–117`): ordre-ID, tidsstempel, status, navn, e-post,
  telefon, leveringsvalg, hentepunkt eller adresse, frivillig avrunding,
  ordrelinjer (parti, produkt, produsent, mengde) og totalbeløp inkl. mva.
- **Avvik mot publisert tekst:** `apps/web/src/app/checkout/retur/page.tsx:72–74`
  viser «Kvittering er sendt til {ordre.kunde.epost}.» — ingen
  e-postutsending finnes i kildekoden (søk etter
  `resend/sendgrid/nodemailer/smtp/sendEmail`: 0 treff).
- DB-siden er forberedt: tabellen `betaling` har RLS-policy
  (`supabase/migrations/0002_rls.sql:221–230`) og RPC-parameter `p_vipps_ref`
  finnes i genererte typer (`packages/core/db.types.ts:1462`), men web-appen
  skriver ikke til databasen i dag (mock-data, se pkt. 6-notat under).

## 4. Nyhetsbrev

**Funn: ingen påmeldingsfunksjon, intet skjema, ingen dobbel opt-in — ikke
funnet i kildekoden.**

- Søk etter `nyhetsbrev/newsletter/opt-in/opt` i `apps/web/src` og `packages/`:
  eneste treff i UI er omtale i personvernerklæringen som eksempel på
  samtykkegrunnlag, `apps/web/src/app/personvern/page.tsx:43–45`
  («… basert på samtykke der det er aktuelt, for eksempel nyhetsbrev (art. 6
  nr. 1 a)»).
- `apps/web/src/components/Footer.tsx` inneholder kun lenkekolonner (Handle,
  For bønder, Selskap, Juridisk) — ingen `<form>`/`<input>` for e-post.
- DB-skjemaet har et generisk samtykkefelt `bruker.samtykker: Json`
  (`packages/core/db.types.ts:122`; leses i `packages/core/auth.ts:96`), men
  ingen nyhetsbrev-logikk bruker det.

## 5. RLS — tilgangsmodell i Supabase

Lest i sin helhet: `supabase/migrations/0002_rls.sql` og
`supabase/migrations/0005_fix_rls_rekursjon.sql`.

**0002_rls.sql** — «RLS for tenant isolation. Tenant = produsent (§14-R3).
Produsent A kan IKKE lese produsent B's parti.» (linje 1–3):

- Hjelpefunksjoner (SECURITY DEFINER): `gjeldende_bruker_id()` mapper
  `auth.uid()` → `public.bruker.id` (linje 8–16); `gjeldende_produsent_ids()`
  henter produsentene brukeren eier (linje 18–27).
- `bruker`: select/insert/update kun på egen rad (`auth_user_id = auth.uid()`,
  linje 32–41).
- `produsent`: eier (via `bruker_id`) kan select/insert/update (linje 46–56).
- `produkt`: full CRUD kun for eier-produsent (linje 61–74); offentlig katalog
  er kommentert som «egen view senere — T06» (linje 59).
- `parti`: full CRUD kun for eier-produsent via produkt-eierskap (linje 79–116).
- `kurv`: forbruker eier sin kurv, full CRUD (linje 121–134).
- `ordre`: forbruker ser/oppretter/oppdaterer egne (via kurv); produsent ser
  ordre som inneholder egne ordrelinjer (linje 139–162).
- `ordrelinje`: produsent ser kun egne linjer; forbruker ser linjer i egen
  ordre (linje 167–188).
- `rute`: RLS på **uten policy** = kun `service_role` («Ingen policies = ingen
  anon/authenticated tilgang», linje 191–194).
- `levering`, `betaling`, `salgsbilag`: lese-tilgang for forbruker via egen
  ordre, og for produsent via egne ordrelinjer/bilag (linje 199–252).
- `haccp`: select/insert kun eier-produsent via parti (linje 257–275).
- `sporingspost`: **append-only** — select/insert for eier, «INGEN
  UPDATE-policy. INGEN DELETE-policy.» (linje 280–300).
- `esg_proveny_dok`, `voucher`: RLS på, ingen policies (linje 305–306).

**0005_fix_rls_rekursjon.sql** — fikser uendelig rekursjon mellom
`ordre ↔ ordrelinje ↔ salgsbilag` (linje 1–3). Innfører fem
SECURITY DEFINER-funksjoner som bypasser RLS i policy-evaluering
(`mine_kurv_ids`, `mine_ordre_ids_som_forbruker`,
`mine_ordre_ids_via_ordrelinje`, `mine_ordrelinje_ids_som_produsent`,
`mine_ordrelinje_ids_som_forbruker`, linje 9–46) og gjenskaper policyene for
`ordre`, `ordrelinje`, `salgsbilag`, `levering`, `betaling` med samme
tilgangsmodell, men uten kryssoppslag direkte i policyen (linje 51–113).
`grant execute` på funksjonene til rollen `authenticated` (linje 118–122).

Samlet modell: produsent = tenant med isolasjon på egne produkter/partier/
sporingsdata; forbruker ser kun egen kurv/ordre/betaling; sporingslogg er
append-only; rute/voucher/ESG-dok er lukket for klienter.

## 6. Hosting

**Funn: hosting-leverandør er ikke avgjørbart fra repo.**

- Ikke funnet (søkt rot + `apps/web`, dybde 2, ekskl. `node_modules`):
  `vercel.json`, `.vercel/`, `Dockerfile`, `fly.toml`.
- `apps/web/next.config.ts` (hele filen, 14 linjer): kun
  `transpilePackages: ["@kortreist/core"]` og `images.remotePatterns` for
  `images.unsplash.com` og `images.pexels.com`. Ingen `output: 'standalone'`,
  ingen deploy-spesifikk konfig.
- README i repo-rot: finnes ikke. `apps/web/README.md` beskriver kun lokal
  kjøring («`npm run dev`», «`npm run build && npm start`») — ingen
  hosting-leverandør nevnt.
- Domene: `https://kortreist.store` er hardkodet som kanonisk URL i
  `apps/web/src/app/layout.tsx:20` og i `alternates.canonical` på
  juridiske sider.
- Datalagring: personvernsiden sier «Data lagres hos vår databehandler
  innenfor EU/EØS» (`personvern/page.tsx:50–51`); Supabase-region er ikke
  konfigurert i repoet (ikke funnet i kildekoden). Merk dessuten at web-appen
  i dag kjører på **mock-data**, ikke Supabase:
  `packages/core/web/data.ts:1–2` («mock-data som speiler Supabase-skjemaet …
  Erstattes av @supabase/ssr-spørringer når .env (URL/anon-key) er satt»).

## 7. Analytics / sporing

**Funn: ingen analyse- eller sporingsverktøy i bruk.**

- Søk etter `gtag, analytics, plausible, posthog, sentry, fathom, umami,
  hotjar, matomo` i `apps/web` (ekskl. `node_modules`): **0 treff**.
- `apps/web/src/app/layout.tsx` (hele filen lest): ingen `<script>`-tagger,
  ingen tredjeparts-komponenter — kun Header/Footer/KurvProvider og metadata.
- `apps/web/package.json` dependencies: `@kortreist/core`, `next`, `qrcode`,
  `react`, `react-dom` — ingen analytics-pakker.
- Fonter lastes via `next/font/google` (Inter, EB Garamond,
  `layout.tsx:2,8–18`) — Next self-hoster disse ved bygg; ingen
  runtime-forespørsler til Google fra besøkende.
- Potensiell tredjepartstrafikk: `next.config.ts` tillater eksterne bilder fra
  Unsplash/Pexels, men i dag er `bilde_url: ""` i mock-data og README oppgir
  «on-brand SVG-plassholdere» — så ingen faktiske tredjepartskall er
  konfigurert i innholdet.

## 8. Juridiske sider — fulltekst per i dag

### 8.1 `/vilkar` (`apps/web/src/app/vilkar/page.tsx`, hele filen lest)

Metadata: title «Kjøps- og brukervilkår»; description «Vilkår for kjøp på
Kortreist: parter, priser inkl. mva, betaling med Vipps, henting og levering,
angrerett og reklamasjon.»; canonical `https://kortreist.store/vilkar`.
Oppdatert-dato på siden: **10. juni 2026**.

> **Kjøps- og brukervilkår**
>
> Ingress: «Vilkårene gjelder for handel mellom deg som forbruker og
> produsentene på Kortreist, der Kortreist er teknisk tilrettelegger og
> betalingsformidler.»
>
> **Parter** — «Selger er den enkelte produsenten som er oppført på varen
> (selger-av-rekord). Kortreist AS drifter plattformen, formidler betaling via
> Vipps og samordner henting/levering.»
>
> **Priser og betaling** — «Alle priser til forbruker er oppgitt inkludert
> 15 % merverdiavgift på varer. Tjenester som levering belastes 25 % mva.
> Totalpris vises før du betaler. Betaling skjer med Vipps; beløp belastes i
> hele kroner.»
>
> **Henting og levering** — «Ved henting møter du opp på valgt REKO-punkt
> innenfor oppgitt vindu. Varene holdes kjølt i emballasjen. Ved hjemlevering
> leveres innenfor sonen mot oppgitt gebyr.»
>
> **Ferskvarer og angrerett** — «Angrerettloven gir 14 dagers angrerett, men
> næringsmidler som forringes raskt er unntatt (angrerettloven § 22
> bokstav d). Reklamasjon på kvalitet håndteres direkte — kontakt oss innen
> rimelig tid.»
>
> **Reservasjon og tilgjengelighet** — «Varer reserveres ved checkout med en
> tidsbegrenset reservasjon. Blir en vare utsolgt før betaling fullføres,
> kanselleres den aktuelle linjen og du belastes ikke for den.»
>
> **Frivillig avrunding** — «Du kan velge å runde opp kjøpet til en
> matsvinn-stiftelse. Beløpet holdes adskilt fra oppgjøret til bonden og er
> frivillig.»

### 8.2 `/tilgjengelighetserklaering`
(`apps/web/src/app/tilgjengelighetserklaering/page.tsx`, hele filen lest)

Metadata: title «Tilgjengelighetserklæring»; description «Kortreist følger
WCAG 2.1 AA og EN 301 549. Slik jobber vi med universell utforming, og hvordan
du melder fra om barrierer.»; canonical
`https://kortreist.store/tilgjengelighetserklaering`. Oppdatert-dato på siden:
**10. juni 2026**.

> **Tilgjengelighetserklæring**
>
> Ingress: «Kortreist skal kunne brukes av alle. Vi følger WCAG 2.1 nivå AA og
> EN 301 549, i tråd med EUs tilgjengelighetsdirektiv (EAA).»
>
> **Samsvarsstatus** — «Nettstedet er i hovedsak i samsvar med WCAG 2.1 nivå
> AA. Vi tester løpende og retter avvik fortløpende.»
>
> **Tiltak vi har gjort** —
> - «Semantisk HTML og ‘hopp til hovedinnhold’-lenke.»
> - «Synlig tastaturfokus på alle interaktive elementer.»
> - «Tekstalternativer for bilder og ikoner.»
> - «Respekt for `prefers-reduced-motion` — all bevegelse stoppes når du har
>   redusert bevegelse slått på.»
> - «Ingen blinkende innhold over tre ganger per sekund (WCAG 2.3.1).»
> - «Berøringsmål på minst 24 px, knapper minst 44 px.»
> - «Fargekontrast som oppfyller AA-kravene.»
> - «Skjemaer med tydelige etiketter og inline-feilmeldinger.»
>
> **Kjente begrensninger** — «Kart-illustrasjonene er forenklede og ikke
> interaktive. Stedsnavn og koordinater oppgis som tekst ved siden av.»
>
> **Meld fra om barrierer** — «Opplever du noe som ikke fungerer, vil vi
> gjerne vite det. Kontakt tilgjengelighet@kortreist.store — vi svarer så
> raskt vi kan. Du kan også klage til Tilsynet for universell utforming av
> ikt.»

### 8.3 Tillegg: `/personvern` (eksisterende erklæring)
(`apps/web/src/app/personvern/page.tsx`, hele filen lest — relevant som
utgangspunkt for ny erklæring)

Oppdatert-dato på siden: **10. juni 2026**. Kontakt:
`personvern@kortreist.store`. Hovedinnhold: behandlingsansvarlig Kortreist AS;
opplysninger (navn, e-post, mobilnummer, leverings-/hentevalg,
ordrehistorikk, Vipps-betalingsbekreftelse uten kortdata, orgnr for
produsenter); grunnlag art. 6 nr. 1 a/b/c; lagring i EU/EØS hos databehandler,
oppbevaring etter bokføringsloven; ingen automatiserte avgjørelser (art. 22);
rettigheter (innsyn, retting, sletting, begrensning, portabilitet, trekke
samtykke, klage til Datatilsynet); kapsel-avsnitt (se avvik i pkt. 1).

---

## Avvik kode ↔ publisert tekst (viktig for nye dokumenter)

1. Personvernsiden omtaler «informasjonskapsler for handlekurv og sesjon» —
   koden bruker localStorage og setter ingen kapsler
   (`personvern/page.tsx:69–72` vs. 0 cookie-treff i kildekoden).
2. Ordrebekreftelsen påstår at kvittering sendes på e-post — ingen
   e-postutsending finnes i kildekoden (`checkout/retur/page.tsx:72–74`).
3. Vilkårene beskriver Vipps-betaling som reell — betalingen er simulert i
   MVP (`packages/core/vipps.ts:4`, `checkout/page.tsx:119`).
4. Web-appen kjører på mock-data; Supabase/RLS er klargjort, men ikke koblet
   til web i dag (`packages/core/web/data.ts:1–2`).

---

## Vedlegg: rå verifikasjon av negative funn (kjørt 2026-06-10)

Alle «0 treff»-påstander over er re-kjørt med følgende kommandoer fra
repo-rot `/Users/stianb/Projects/kortreist/kortreist.store`
(`node_modules` ekskludert). Output er antall trefflinjer:

```
$ grep -rEni "cookie" apps/web/src packages --include=*.ts --include=*.tsx --include=*.js | grep -v node_modules | wc -l
0
$ grep -rEni "gtag|plausible|posthog|sentry|fathom|umami|hotjar|matomo|analytics" apps/web/src packages --include=*.ts --include=*.tsx --include=*.js | grep -v node_modules | wc -l
0
$ grep -rEni "nyhetsbrev|newsletter|opt-in" apps/web/src packages --include=*.ts --include=*.tsx --include=*.js | grep -v node_modules | wc -l
1        # eneste treff: apps/web/src/app/personvern/page.tsx:45 («nyhetsbrev» som eksempel)
$ grep -rEni "signInWithOtp|signInWithOAuth" apps/web/src packages --include=*.ts --include=*.tsx --include=*.js | grep -v node_modules | wc -l
0        # ingen magic link / OAuth (Vipps Login)
$ grep -rEni "resend|sendgrid|nodemailer|smtp|sendEmail" apps/web/src packages --include=*.ts --include=*.tsx --include=*.js | grep -v node_modules | wc -l
0        # ingen e-postutsending
$ find . apps/web -maxdepth 2 \( -name vercel.json -o -name fly.toml -o -name Dockerfile \) -not -path "*/node_modules/*" | wc -l
0
$ ls -d .vercel apps/web/.vercel
ls: .vercel: No such file or directory
ls: apps/web/.vercel: No such file or directory
$ ls README.md
ls: README.md: No such file or directory   # ingen README i repo-rot
```

Negative funn uten rå output over (f.eks. fravær av middleware.ts) er
rapportert søk basert på kataloglisting av `apps/web/src` (innhold: `app`,
`components`, `kurv`, `lib`) og `apps/web/src/components/` (13 filer listet i
pkt. 1).

## Forbehold

- Fulltekstene i pkt. 8 er gjengitt som de står i koden i dag. De er IKKE
  juridisk kvalitetssikret; lovhenvisningene i dem (angrerettloven § 22
  bokstav d, GDPR art. 6/22, WCAG/EN 301 549) må kontrolleres mot rettskilder
  før gjenbruk i nye dokumenter.
- Nye dokumenter må eksplisitt ta høyde for at betaling/e-post/auth er
  simulert/mock i dag (se «Avvik kode ↔ publisert tekst»), slik at
  erklæringene beskriver faktisk behandling — ikke planlagt.

---

Lest 2026-06-10.
