# Kortreist — Funksjonsspec for nettside (www.kortreist.store)

**Status:** Funksjonsspesifikasjon, v1 (2026-06-10). Ekstrahert fra kanon: `Kortreist_Prosjektrapport.md`, `Kortreist_Arkitektur_kanonisk.md` (v3), `Kortreist_UX_Syntese.md`, `Kortreist_Design_kanon.md`. Ved konflikt vinner arkitekturdokumentet.
**Scope:** full web-markedsplass på `www.kortreist.store` — presentasjonsside + fullverdig nettbutikk (handel på linje med appen) + bondeportal (innlogging, vareinnlegging, oppgjør) + B2B + offentlig sporingsside.
**Epistemikk:** [V] verifisert m/kilde · [E] estimat · [H] designforslag (overstyrbart). 🟢 MVP-web · 🔵 Fase 2.
**Arkitekturprinsipp (arve fra v4 §18 + §0/§17):** det finnes **én base** — Supabase-skjema + `@kortreist/core` + RLS + én `seed.sql`. App og web er to **kanaler på samme base**, ikke to systemer med feltlikhet. Kunden får samme produkter/priser/proveny/opphav uansett kanal; kanalene skiller seg kun i presentasjon og plattformbegrensning (uttømmende liste: kanon §18.2). Nettsiden er **en kanal/adapter** — ikke et nytt system. Ingen ny forretningslogikk; ingen klientside-reimplementasjon av atomiske DB-operasjoner (kanon §18.1.4).

---

## 1. Posisjon, mål og ikke-mål for nettsiden

**Mål.** `kortreist.store` skal være tre ting i ett domene, på samme backend som appen:
1. **Presentasjonsside** for selskapet (konsept, proveny-løfte, for REKO-bønder/investor/søknad).
2. **Fullverdig nettbutikk** — oppdage → mikset kurv på tvers av bønder → Vipps → spore, i full paritet med appens B2C-flyt (arkitektur §6.3).
3. **Bondeportal** — innlogging, onboarding, registrer parti / pakk→signer, se oppgjør/dokumenter (arkitektur §6.1–6.2, §2).

**Strategisk hvorfor web i tillegg til app.** Web løser samtidig det arkitekturen alt har spesifisert som **M7 (SSR-web + JSON-LD)**: curl-/LLM-lesbar katalog + sporingsside for agent-lesbarhet og SEO (§17). Vi bygger ikke et separat M7-lag *og* en nettbutikk — **samme Next.js-app leverer begge**: server-rendret HTML for mennesker + maskin-lesbar `schema.org`-data i samme dokument. SEO + agent-anskaffelseskanal (§19) faller ut gratis.

**Ikke-mål (arve §1 i arkitektur):**
- Ikke «enda en lokalmat-katalog» (kirkegård, rapport §11.1) — proveny + matsvinn-motor er kjernen, ikke en vareliste.
- Ingen pris-først-eksponering uten proveny/kvalitetsklasse (§1, §19 — disintermedieringsfare).
- Ingen rå drikkemelk (§5, forbudt).
- Ingen automatisk inntektsbasert individpris (§7/§13, GDPR art. 22).
- Ingen forhåndsavgift på bonde (§2).

---

## 2. Stack- og språkvalg (svar på «hva er best for full integrasjon med appen»)

**Anbefaling: Next.js (App Router) + TypeScript, i en monorepo (Turborepo) sammen med Expo-appen, delt `@kortreist/core`-pakke.** Backend uendret: samme Supabase-prosjekt, samme RLS, samme Vipps.

### 2.1 Hvorfor Next.js — ikke Expo web

| Krav | Expo web (react-native-web) | **Next.js (App Router)** |
|---|---|---|
| SSR / curl-bar HTML (M7-krav §17.2) | Nei — client-rendret SPA, tom shell for agent/SEO | **Ja — server-rendret HTML** |
| JSON-LD `Product`/`Offer` i dokument (§17) | Krever egen workaround | **Native (metadata + RSC)** |
| SEO (presentasjonsside må rangere) | Svak | **Sterk** |
| Vipps-checkout-redirect (web-flyt) | Tungvint | **Native (route handlers)** |
| Deler språk/typer/logikk med appen | TypeScript/React | **TypeScript/React — samme** |

Arkitektur §17.2 sier eksplisitt: *«Expo/RN er app-først; ‹curl-bart› krever et server-rendret web-lag (M7) som ikke finnes i dagens stack.»* Next.js **er** det laget. Expo web ville gitt en SPA som verken løser SEO eller agent-lesbarhet — da måtte M7 bygges separat uansett.

### 2.2 Integrasjonsmodellen: delt kjerne, to skall

```
kortreist/ (monorepo, Turborepo + pnpm)
├─ apps/
│  ├─ mobil/        ← dagens Expo/RN-app (byggepakke/), uendret skall
│  └─ web/          ← NY: Next.js App Router (kortreist.store)
├─ packages/
│  └─ core/         ← FLYTTES UT av byggepakke/lib/, delt av begge skall
│     ├─ supabase   (klient + genererte typer fra skjema)
│     ├─ domene     (selger_av_rekord, MVA-per-linje, kurv-/ordre-regler)
│     ├─ vipps       (betalingsadapter)
│     ├─ jsonld      (Product/Offer/Verifikasjonsmetadata-generator)
│     ├─ brreg, qr   (orgnr-oppslag, QR-deterministisk fra sporings_id)
│     └─ validering   (varematrise §5, soner)
└─ supabase/        ← migrasjoner (delt sannhet, uendret)
```

**Konsekvens:** forretningsregler skrives **én gang** i `@kortreist/core` og brukes av app, web og (senere) MCP-server (§17 M8). Dagens `byggepakke/lib/` (`supabase.ts`, `vipps.ts`, `jsonld.ts`, `qr.ts`, `brreg.ts`, `auth.ts`, `motion.ts`) promoteres til pakken. **Merk (revisorrapport F3):** `jsonld`/`qr`/`brreg` finnes i dag i to divergerte kopier (app vs web) — disse **kollapses til én kopi i core**, ikke «gjenbrukes uendret». Genererte typer (`supabase gen types` → `core/db.types.ts`) er eneste type-kilde (kanon §18.4-G4); webs håndskrevne `domene.ts`-typer pensjoneres, `domene` reduseres til regler oppå genererte typer. **Klient-factory** (kanon §18.4-G2): core eksponerer `lagSupabaseKlient(adapter)`; app injiserer AsyncStorage, web `@supabase/ssr` — ingen delt klient-instans. RLS og `selger_av_rekord`/MVA-per-linje håndheves i databasen, identisk for begge kanaler (arkitektur §3, §7, §14-R3/R4).

**UI deles ikke 1:1.** RN-komponenter (`components/ui/*`) gjenskapes for web (DOM/CSS) fra **samme `theme.ts`-tokens** — `theme.ts` er allerede «eneste kilde» (§16). (Solito/RN-web-deling er mulig men gir merkostnad; anbefalt [H]: del *logikk og tokens*, ikke komponent-DOM.)

### 2.3 Web-stack i detalj [H, overstyrbart]
- **Rammeverk:** Next.js App Router, TypeScript, React Server Components.
- **Styling:** Tailwind + CSS-variabler generert fra `theme.ts`-tokens (palett, 8pt-spacing, type-skala, motion — §16, design-kanon §4/§7). Lint-gate `verify-design.js` v2 utvides til web.
- **Auth:** `@supabase/ssr` (cookie-basert sesjon, server + klient). Samme Supabase Auth-baseline som appen (§14-R3).
- **Betaling:** Vipps **eCom/Checkout web-flyt** (redirect/landing-side) — verifiser mot gjeldende Vipps MobilePay API før bygg (rapport-disiplin). Beløp i øre/heltall (§5).
- **Hosting:** Vercel eller selvhostet Node; EU/EØS-region for datajurisdiksjon (§8.2). DNS for `kortreist.store`.
- **Bildelagring:** Supabase Storage (delt med app).

---

## 3. Sidekart / ruter

🟢 = web-MVP · 🔵 = Fase 2. Offentlig = ingen innlogging kreves.

### 3.1 Presentasjon / offentlig (SSR, SEO + JSON-LD)
- `/` 🟢 — forside: posisjon (matsvinn → ressurs), proveny-løfte, utvalgte partier, CTA til butikk. `Organization` JSON-LD.
- `/om` 🟢 — selskap/konsept/verdikjede (motpart = midtledd, rapport §20). For REKO/investor/søknad.
- `/for-bonder` 🟢 — verdiløfte tilbudssiden (gratis, sparer tid, compliance gratis — §9), CTA «Bli produsent».
- `/slik-fungerer-det` 🟢 — kjøper- og henteflyt forklart (bil-som-plukkelager, kjøl i emballasjen).
- `/baerekraft` 🔵 — svinn reddet / CO2 spart (impact, design-kanon §1).
- `/personvern`, `/vilkar`, `/tilgjengelighetserklaering` 🟢 — lovpålagt (GDPR + EAA/WCAG, §8).

### 3.0 Inngang / by-onboarding 🟢 (geografi-først)
Ved første besøk (og over checkout/registrering) spør siden om **by/sted**. Byen utleder kjøperens **nedslagsfelt** = catchment til lokal Kopano-partner (pilot: Larvik / iVekst). Valget persisteres (cookie). Regionsbadge «Din region: …» vises i header på alle sider, med mulighet til å bytte. All oppdagelse (forside, butikk, søk) er deretter avgrenset til nedslagsfeltet. Ingen kryss-regional handel (§4.1b). Geografi er fremtredende, ikke skjult filter — «kortreist» er produktet.

### 3.2 Nettbutikk (B2C) — full paritet med app §6.3
- `/butikk` 🟢 — katalog: **avgrenset til kjøperens nedslagsfelt** (§4.1b); filtre (kategori, kvalitetsklasse, nærhet, ukurant-rabatt), **sortering (avstand/sted, produsent, pris)**, klassifiserte kurver (Phenix-stil). `ItemList` JSON-LD.
- `/vare/[parti_id]` 🟢 — produktside: foto-først, gårdsnavn → produsentprofil, lovpålagt merking per kategori (§5), proveny-badge, Vipps Express above the fold. `Product` + `Offer` + Verifikasjonsmetadata JSON-LD.
- `/produsent/[id]` 🟢 — produsent-mini-site (kart-pin, foto, historie, partier). Progressiv proveny-avsløring (§14 i rapport).
- `/kurv` 🟢 — mikset kurv på tvers av bønder; totalpris (vare + levering/henting + 15 % mva) **før** checkout.
- `/checkout` 🟢 — 7–8 felt, inline-validering, enkolonne, gjest-flyt default, Vipps Login tilbys ikke påtvinges; hentevalg (slot + kart) eller levering.
- `/checkout/retur` 🟢 — Vipps-redirect-landing → ordrebekreftelse.
- `/ordre/[id]` 🟢 — status (bekreftet → plukkes → klar/på vei), QR ved henting, ferskhets-/kjøl-narrativ.

### 3.3 Sporing (offentlig, M7-kjerne)
- `/sporing/[sporings_id]` 🟢 — offentlig chain-of-custody: opphav, historie, kjølekjede, kart. Curl-/LLM-lesbar, full JSON-LD. (QR løses hit; deterministisk fra `sporings_id`, §4/§5.)

### 3.4 Bondeportal (innlogget, rolle = produsent)
- `/portal` 🟢 — dashboard: aktive partier, ordrer på egne varer, oppgjør.
- `/portal/onboarding` 🟢 — orgnr→Brreg-oppslag, Mattilsynet-bekreftelse + kategorier, REKO-kobling (valgfritt). Samtalebasert AI-fangst som lag over skjema 🔵 (§6.1).
- `/portal/parti/ny` 🟢 — **registrer parti + pakk→signer** (kjerneflyt §6.2): velg/opprett produkt → klasse/mengde/holdbarhet/pris → pakk (kjøl-sone) → signer → viser genererte artefakter (Hendelse A). Foto-først opprett.
- `/portal/varer` 🟢 — egne produkter/partier, «legg ut restparti raskt»-knapp (ukurant, §4.3).
- `/portal/ordrer` 🟢 — egne ordrelinjer (RLS: kun egne i mikset ordre, §14-R3).
- `/portal/oppgjor` 🟢 — salgsbilag, oppgjør, dokumenter (samlet én gang, usynlig i drift §9).

### 3.5 B2B / HoReCa 🔵 (§6.5)
- `/b2b` — bulk under-spec (klasse 2), forutsigbar tilgang/avtale, «bestill igjen», faktura/EHF (Altinn/Peppol — obligatorisk 1.1.2027), kjøp ESG-/proveny-dokument. Net 30/60-logikk, ikke kort i sanntid.

### 3.6 Admin / backoffice 🟢(enkel) → 🔵(full)
- `/admin` 🟢: se ordrer, ruter, oppgjør (lese). 🔵: svinn-matching, ruteoppsett, to regnskap, voucher-forvaltning.
- **Sjåfør-flate** (§6.4) er offline-avhengig (bekreft-i-bil uten dekning) → **forblir i appen**, ikke web. Web-admin kan se rutestatus (lese).

---

## 4. Funksjonalitet per modul (ekstrahert, mappet til domenemodell)

Alle entiteter/regler refererer arkitektur §3–§8. Web implementerer flatene; logikken ligger i `@kortreist/core` + Supabase.

### 4.1 Katalog & oppdagelse 🟢
Søk/filtrer partier (kategori, klasse 1/2, nærhet via `lokasjon(geo)`, ukurant-rabatt), **sortering: avstand/sted, produsent (alfabetisk/gruppert), pris**. Kjøpbar mengde = `mengde_tilgjengelig − mengde_reservert`. Klassifiserte kurver, ikke blind mystery bag. Hvert kort: produkt, **foto (illustrasjonsmerke til ekte foto finnes, §4.2b)**, gård + region, kvalitetsklasse, pris inkl. 15 % mva, **hentested + avstand fra kjøper**, klikkbar proveny-badge. **Paginering/«last mer» i kjøpsflyt — ikke infinite scroll** (design-kanon §5). Ingen karusell på forsiden (§5).

### 4.1b Nedslagsfelt & geografisk avgrensning 🟢 (NY — kjerne)
**Invariant:** kjøper ser og kan handle KUN fra produsenter i eget **nedslagsfelt**. Ingen kryss-regional distribusjon (ingen Stavanger→Hamar). Lokal/regional matching, ingen sentral hub (kanon: logistikk-låst).
- **Nedslagsfelt = catchment til en lokal Kopano-partner.** Kopano er en landsdekkende kjede (38 arbeidsinkluderingsbedrifter); nasjonal rekkevidde = forbund av lokale operatører, ikke trucking på tvers. Drift i hvert felt kjøres av den lokale partneren (arbeidslinja, §rapport).
- **Pilot/demo:** Larvik / iVekst (org. 957 503 543, Kopano-partner). Alle seed-produsenter ligger i dette feltet.
- **Utledning:** by → nedslagsfelt via region-tabell i `@kortreist/core` (postnr/kommune → felt). Avstand fra kjøper til hentested beregnes fra `lokasjon(geo)` (haversine), brukes til sortering + visning.
- **Skalering:** nytt felt = onboarde ny Kopano-partner + registrere feltets grense. Ingen endring i flyt.

### 4.2b Produktfoto / illustrasjon 🟢
Foto-først (design-kanon). Til ekte produsentfoto finnes, vises **illustrasjonsfoto** fra `assets/seed/` (Pexels, CC0/Pexels-lisens) — kategorimatchet, med **tydelig «illustrasjonsfoto»-merke** i UI + attribusjon (ATTRIBUSJON.md). Aldri presentert som ekte produktbilde (jf. seed-attribusjonsnote). Ekte opplasting i pakk→signer (§4.7) overstyrer.

### 4.2 Produktvisning + lovpålagt merking 🟢
Per kategori, kontekstuelt (§5):
- **Fisk:** art, oppdrettet/villfanget, fangstområde/opprinnelsesland, fangst-/slaktedato.
- **Honning:** geografisk opphav + advarsel «ikke til barn under 12 mnd».
- **Egg:** opprinnelsesland (anbefalt) + kvalitets-/vektklasse.
- **Frukt/grønt/bær:** opprinnelsesland (obligatorisk).
- **Alle:** allergener alltid; pris inkl. 15 % mva (B2C).
Merkefelt rendres fra `Produkt.juridisk_status` (ref varematrise) — håndheves ved opprettelse, vises ved salg. Holdbarhetsdato på emballasje, ikke krav på siden.

### 4.3 Mikset kurv 🟢
Linjer på tvers av produsenter (`Kurv.linjer[parti_id, mengde]`) — løser REKO-smerten (§11). Reservasjon ved checkout med TTL (default 10 min) + rad-lås på parti (§14-R2); taper får «utsolgt», ingen backorder. Leveringsvalg henting/levering; voucher-felt 🔵.

### 4.4 Checkout & betaling 🟢
7–8 felt, inline-validering, enkolonne, ingen tvungen konto før kjøp, totalpris (inkl. levering + 15 % mva) tidlig (kveler 39 %-driveren, UX-syntese §1). Vipps Express above the fold (også på produktside). Web-flyt: `beginOrder` → Vipps-redirect → retur-landing → ordrebekreftelse. Frivillig avrunding → stiftelse (samme Vipps-transaksjon → depot, adskilt regnskap, §7/§14-R6). Tilstandsmaskin: `opprettet→reservert→betalt→plukket→levert→bekreftet` (§3 Ordre).

### 4.5 Inntektsmekanikk (per ordrelinje) 🟢
Beregnes per linje, ikke per ordre (§7/§14-R4):
- `selger_av_rekord`: `produsent` (agent, take-rate) | `kortreist` (prinsipal, spread på ukurant).
- MVA per linjetype: vare 15 %, tjeneste (levering/provisjon) 25 %. Blandede satser per bilag.
- Take rate differensiert per kategori/klasse [E]; spread for ukurant; leveringsgebyr betinget (MOCK til discovery §14-R7).
- **Ordreutkast-respons eksponerer per-linje `selger_av_rekord` + `mva_sats` + linjebeløp** — samme kontrakt som agent-flaten (§7), så web-checkout og senere MCP deler vei.
- **~~BLOKKER-B2~~ AVKLART 2026-06-10 — ikke blokker** (kanon §14): Kortreist fører ikke regnskap selv. MVA/bilag per `selger_av_rekord` **eksporteres** i korrekt format til bondens regnskapssystem (Visma/Tripletex/Fiken). EHF (B2B) er én eksportkanal blant flere. Re-verifiser hvert systems API/format før API-push.

### 4.6 Sporing / chain-of-custody 🟢
Offentlig side per `sporings_id`. Append-only poster (pakket→i bil→levert/mottatt), `tid_server` autoritativ. Samme tag = proveny + HACCP + markedsføring (§5). QR rendres deterministisk fra `sporings_id` (ingen ekstern tjeneste i transaksjon, §4).

### 4.7 Bondeportal: pakk→signer 🟢 (ryggraden, §4)
**Hendelse A (atomisk):** parti + sporingspost + merking + HACCP-loggpost + bilag-mal — alt eller rollback. **Hendelse B (ordre betalt):** betaling + endelig salgsbilag per selger-av-rekord (+ EHF kun B2B). Web må implementere samme atomisitet (kalles via Supabase RPC/transaksjon i `@kortreist/core`). Onboarding: orgnr→Brreg fyller navn/adresse; minimum publisere = tittel + pris; dokumentasjon én gang.

### 4.8 Anmeldelser & tillit 🟢
Vis ≥ 5 anmeldelser/vare; ikke skjul rating < 5,0 (4,0–4,7 optimalt, 5,0 leses falskt); verifisert-kjøper-merke (design-kanon §4). Ekte produsentbilde + per-vare-proveny = motsvar til TGTGs før-kjøp-tillitssvakhet (§1).

### 4.9 B2B 🔵 / Voucher 🔵 / Admin-full 🔵
B2B: bulk, avtale, EHF/Peppol, ESG-dok. Voucher: lik pris i kassa, rabatt belastes stiftelse, ingen individpris — ⚠️ **BLOKKER-B1 (jurist):** art. 22 + menneske-i-løkken + DPIA før M5 (§8.2/§14). Admin-full: svinn-matching, ruteoptimering (Urbantz), to regnskap, voucher.

---

## 5. Web-spesifikke ikke-funksjonelle krav

- **SSR + JSON-LD overalt på offentlige sider** (§17): `Organization`, `Product`, `Offer`, `ItemList`, sporing. Verifikasjonsmetadata-mønster `{ordning, ekstern_id, verifisert_dato}` → agenten kan slå opp, ikke bare tro (§3/§19). Stabile URL-er; content negotiation; vurder `/llms.txt`.
- **SEO:** semantisk HTML, metadata, sitemap, Open Graph. Presentasjonssiden må rangere på lokalmat/REKO-søk.
- **Ytelse:** respons < 400 ms (Doherty), optimistisk UI, < 10 s opplevd grense (design-kanon §3).
- **Tilgjengelighet (lovpålagt gulv, EAA i kraft 28.6.2025, EØS):** WCAG 2.1 AA / EN 301 549; ingen blinking > 3/sek; `prefers-reduced-motion` (full bevegelse default, redusert ved OS-opt-in); target ≥ 24px (design-kanon §6). `tilgjengelighetserklaering` påkrevd.
- **Personvern:** EU/EØS-datajurisdiksjon, samtykkelogg, dataminimering, cookie-samtykke (§8.2).
- **Sikkerhet:** Supabase RLS som primær autorisasjon (samme policyer som app); web legger ikke til ny tilgang. Senere MCP-server (§8.5) er eget OAuth-lag, ikke del av web-MVP.
- **Design-paritet:** tokens fra `theme.ts`; serif til overskrift/historie, sans til UI/data; restraint, dybde/elevasjon; deference (innhold fyller). Lint v2 håndhever (§16).

---

## 6. Gjenbruk vs. nybygg (mot eksisterende `byggepakke/`)

| Komponent | Status i dag | Web-handling |
|---|---|---|
| Supabase-skjema + RLS + migrasjoner (M0–M2) | Bygget (14 migrasjoner) | **Gjenbruk uendret** |
| `lib/supabase, vipps, jsonld, qr, brreg, auth, motion` | Bygget | **Promotér til `@kortreist/core`** |
| `theme.ts` (tokens) | Bygget | **Gjenbruk** → CSS-variabler |
| `components/ui/*` (RN) | Bygget | **Gjenskap for DOM** fra samme tokens |
| App-flyter (handle, kurv, checkout, vare, sporing, onboarding) | Bygget i RN | **Reimplementér som Next.js-ruter** mot samme kjerne |
| SSR/JSON-LD-lag (M7) | `lib/jsonld.ts` finnes; ikke server-rendret | **Web-appen ER M7** |
| Vipps web-checkout-flyt | App-flyt finnes | **Nytt: web-redirect-flyt** |
| Next.js-app + monorepo-oppsett | — | **Nybygg** |

**Netto nybygg:** monorepo-konfig, Next.js-app, web-UI-komponenter, Vipps web-flyt, SSR/SEO/JSON-LD-rendering, presentasjonssidene. **Alt domene-/data-/betalingslogikk gjenbrukes.**

**Datakilde (kanon §18.5):** webs `src/lib/data.ts`-mock **pensjoneres** — alle lesninger treffer Supabase-tabeller via core. Demo-data (Larvik-klyngen + Stavern Skalldyr) flyttes til én delt `supabase/seed.sql`; `db reset` reseedes idempotent → app og web viser **identisk katalog**. Skjemadrift mellom webs `domene.ts` og DB er løst per felt i kanon §18.3 (DB-migrasjon eller core-avledning); ingen kanal beholder felt den andre ikke kan lese.

---

## 7. Byggerekkefølge (web), forankret i arkitektur-milepæler

1. **W0** — monorepo (Turborepo/pnpm), flytt `lib/`→`@kortreist/core`, Next.js-skall, `theme.ts`→CSS-variabler, Supabase SSR-auth. *Avhenger: M0–M2 (ferdig).*
2. **W1** — offentlig katalog + produktside + produsentside + sporingsside, **alt SSR + JSON-LD** (= leverer M7). SEO.
3. **W2** — mikset kurv → checkout → Vipps web-flyt → ordrebekreftelse + status. = full B2C-nettbutikk.
4. **W3** — bondeportal: innlogging, onboarding, pakk→signer, varer, ordrer, oppgjør.
5. **W4** — presentasjonssidene (om, for-bonder, slik fungerer det, bærekraft) + juridiske sider.
6. **W5** 🔵 — B2B/EHF, voucher (etter B1/B2-avklaring), admin-full.

W1+W2+W3+W4 = lansérbar nettside. W1 dekker samtidig arkitekturens M7 — bygg den én gang.

---

## 8. Åpne beslutninger / arvede blokkere

1. **Vipps web-checkout** — re-verifiser gjeldende Vipps MobilePay API (eCom vs. Checkout web-flyt) før bygg [H].
2. **UI-delingsgrad** — del kun tokens+logikk (anbefalt [H]) vs. full RN-web-deling (Solito). Påvirker W0-kost.
3. **Hosting** — Vercel vs. selvhostet; må være EU/EØS (§8.2).
4. **BLOKKER-B1 (jurist):** voucher art. 22 + DPIA → stopper voucher-web (W5).
5. **~~BLOKKER-B2~~ AVKLART (kanon §14):** Kortreist fører ikke regnskap; bilag/MVA eksporteres til Visma/Tripletex/Fiken — ikke blokker. Re-verifiser API/format før push.
6. **Full varematrise §5** — fortsatt ikke komplett; web håndhever kun kjente regler, begrenser bred kategoristøtte (arve §14).
7. **Domene** — `kortreist.store` (DNS/sertifikat). Vurder også `.no`-redirect [H].

---

*Funksjonsspec ekstrahert fra kanon 2026-06-10. Domenemodell, RLS, selger-av-rekord/MVA og JSON-LD er arvet uendret fra arkitektur v3 — nettsiden er en adapter, ikke et nytt system. Oppdater ved låste beslutninger.*
