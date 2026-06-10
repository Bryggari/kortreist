# Nettside (kortreist.store) — byggespec (Argus pre_task-gateable)

**Status:** kanonisk byggespec for web-markedsplassen. Skrevet av arkitekt (Cowork) for revisor (Argus-gate) → bygger (Claude Code / /sjef).
**Forankring:** funksjonsspec i `spec/03-nettside-funksjonsspec.md` (detalj); arkitektur v3 `../Kortreist_Arkitektur_kanonisk.md` (sannhetskilde, vinner ved konflikt). §-referanser peker til arkitektur v3 om ikke annet er nevnt.
**Plan:** `plan-web.sjef.json`. **Ordrer:** `ordrer/WEB-T*.md`.
**Epistemikk:** [V]/[E]/[H] som i kanon. Evidensnivå per task: **E2 default; E3 for betaling/MVA/atomisitet/sporing** (jf. revisorrapport §5).

> Dette dokumentet er strukturert til de 9 pre_task-punktene (revisorrapport §2) så Argus kan gi GRØNT uten scope-tvetydighet.

---

## 1. Mål (observerbart)
En server-rendret nettside på `kortreist.store` der (a) publikum kan oppdage→handle (mikset kurv→Vipps→spore) i paritet med appens B2C-flyt, (b) bønder logger inn og registrerer parti via pakk→signer, (c) offentlige sider er curl-/LLM-lesbare med `schema.org` JSON-LD — alt mot **samme Supabase-backend som appen**, uten ny forretningslogikk.

## 2. Ikke-mål (eksplisitt)
- Ikke ny backend/datamodell/RLS — gjenbrukes uendret (§3, §14-R3).
- Ikke ny forretningslogikk — web er en adapter (§0/§17).
- Ikke sjåfør-flate på web (offline-krav → forblir i app, §8.4).
- Ikke B2B/EHF, voucher, admin-full i denne planen → Fase 2, blokkert av B1/B2 (§14).
- Ikke Expo web (react-native-web) som leveranseflate — gir ikke SSR/JSON-LD (§17.2).
- Ikke MCP-server/App Intents her (M8–M9, eget spor).

## 3. Scope (komponenter som berøres)
**Doktrine (kanon §18):** app og web er to **kanaler på samme base** — ikke to systemer med feltlikhet. Én base = Supabase-skjema + `@kortreist/core` + RLS + én `seed.sql`. Forretningslogikk og dataform bor i basen, aldri i en kanal. Web tilfører ingen forretningslogikk.
- **Ny:** `apps/web/` (Next.js App Router), monorepo-rot (Turborepo/pnpm), `packages/core/` (promotert fra `byggepakke/lib/`), web-UI fra `theme.ts`-tokens.
- **Kollapses til ÉN kopi i `@kortreist/core`** (i dag duplisert/divergert mellom app og web — revisorrapport F3: `jsonld.ts` 284 vs 216 linjer, `qr.ts` 31 vs 20, `brreg.ts` kun app): `jsonld`, `qr`, `brreg`, domenelogikk (`selger_av_rekord`/MVA-per-linje, kurv/ordre, `byggOrdreUtkast` som pris-forhåndsvisning), `validering` (varematrise §5). Begge kanaler sletter sine duplikater og importerer core.
- **Gjenbruk uendret fra basen:** `supabase/migrations/*` (M0–M2 + v3 + nye fra §18.3), RLS, atomiske DB-RPC (`pakk_signer_hendelse_a(_v)`, `ordre_betalt_hendelse_b`, `reserver_for_kurv`, `legg_i_kurv` m.fl.) — **kalles**, aldri reimplementeres klientside (F4), auth-baseline (`lib/auth.ts`).
- **Skjemadrift løst i kanon §18.3:** hvert web-only-felt har ett hjem (DB-migrasjon eller core-presentasjonslag). Nye migrasjoner: `produsent.sted/grunnlagt`, `nedslagsfelt`-tabell + `produsent.nedslagsfelt_id`, `parti.hentested/proveny_andel/ordinaer_pris`, `juridisk_status text→jsonb`, `anmeldelse`-tabell. Avledet i core: lat/lon (fra `lokasjon_geo`), slug, kort_historie, rabatt-%.
- **Genererte typer (kanon §18.4-G4):** `supabase gen types` → `packages/core/db.types.ts`, eneste type-kilde for begge kanaler; CI drift-gate. Webs håndskrevne `domene.ts`-typer pensjoneres; `domene` reduseres til regler oppå genererte typer.
- **Backend:** ett delt, uendret Supabase-prosjekt (EU/EØS), app + web fra dag én (kanon §18.4-G5).

## 4. Berørte filer (per task i ordre-filene)
Full path-liste står i hver `ordrer/WEB-T*.md` under OPPRETT/ENDRE. Overordnet:
- Rot: `package.json` (workspaces), `pnpm-workspace.yaml`, `turbo.json`.
- `packages/core/**` (flyttet fra `byggepakke/lib/**`, re-eksportert).
- `apps/web/**` (Next.js: `app/`, `lib/supabase-ssr.ts`, `tailwind.config`, `app/globals.css`, route handlers for Vipps).
- `scripts/verify-WEB-T*.js` (én per task, opprettes av bygger).
- Eksisterende `apps/mobil/**` (dagens Expo-app) endres **kun** ved import-stier til `packages/core` (T01).

## 5. Faser/subfaser (sekvensiell — DAG i plan-web.sjef.json)
- **W0 fundament:** WEB-T01 monorepo+core · T02 Next.js-skall · T03 tokens→CSS · T04 Supabase SSR-auth.
- **W1 offentlig SSR+JSON-LD (= arkitektur M7):** T05 katalog · T06 produktside+merking · T07 produsentside · T08 sporingsside · T09 SEO-infra.
- **W2 nettbutikk B2C:** T10 mikset kurv · T11 checkout · T12 Vipps web-flyt · T13 ordre/status.
- **W3 bondeportal:** T14 portal-auth/dashboard · T15 onboarding · T16 registrer parti/pakk→signer · T17 varer/ordrer/oppgjør.
- **W4 presentasjon+jus:** T18 presentasjonssider · T19 juridiske sider.
- **W5 kundeparitet (dyrket.no/meny.no):** T20 fritekst-søk · T21 min side / ordrehistorikk + kjøp-igjen · T22 favoritter/handleliste · T23 nyhetsbrev. (Enhetspris kr/kg foldet inn i T05/T06.)
- **W6 regnskapseksport:** T24 eksport av salg/bilag/MVA til Visma/Tripletex/Fiken (fil 🟢, API-push 🔵).
- **W7 🔵 (utenfor denne planen):** B2B/EHF, voucher, admin-full — kun B1 (jurist) gjenstår som blokker for voucher.

## 6. Akseptkriterier (objektive, per task — sammendrag; fullt i ordre)
- **T01:** `apps/mobil` + `apps/web` bygger; `packages/core` importeres av begge; ingen logikkdiff i flyttet kode (re-eksport-test).
- **T02:** `apps/web` SSR svarer 200 på `/` med server-rendret HTML (ikke tom shell).
- **T03:** alle farger/spacing fra CSS-variabler generert av `theme.ts`; web-design-lint passerer (ingen hardkodet farge, font ≥12, ingen blink>3/sek, motion m/reduced-motion).
- **T04:** innlogget sesjon persisterer over SSR-navigasjon (cookie); RLS håndhever at bruker A ikke ser bruker B (samme policy som app).
- **T05–T08:** `curl <url>` returnerer fullstendig HTML + gyldig JSON-LD (`Product`/`Offer`/`ItemList`/sporing) **uten JS-kjøring**; schema validerer.
- **T06:** lovpålagt merking per kategori (fisk/honning/egg/grønt/bær) vist fra `juridisk_status` (§5).
- **T09:** `sitemap.xml` + `robots.txt` + OG-metadata finnes; alle offentlige ruter i sitemap.
- **T10:** mikset kurv på tvers av ≥2 produsenter; reservasjon m/ TTL + rad-lås (§14-R2); 2 kjøpere på siste enhet → nøyaktig én vinner.
- **T11:** totalpris (vare+levering+15 % mva) vist før betaling; ordreutkast-respons eksponerer per-linje `selger_av_rekord`+`mva_sats`+linjebeløp (§7).
- **T12 (E3):** Vipps web-flyt: `beginOrder`→redirect→retur-landing→ordre `betalt`; beløp i øre/heltall; avrunding→stiftelse i samme tx → depot (§14-R6).
- **T13:** ordrestatus-maskin (opprettet→…→bekreftet) vises; QR rendres deterministisk fra `sporings_id`.
- **T16 (E3):** pakk→signer Hendelse A atomisk fra web (parti+sporing+merking+HACCP+bilag-mal eller full rollback, §4).
- **T18:** `/`,`/om`,`/for-bonder`,`/slik-fungerer-det` SSR + `Organization` JSON-LD.
- **T19:** `/personvern`,`/vilkar`,`/tilgjengelighetserklaering` publisert (EAA/WCAG 2.1 AA-gulv, §8).

## 7. Tester/evidens (hvordan hvert kriterium bevises)
- **Default E2:** parsed datapunkt + kilde/utdrag per felt.
- **E3** (T12 Vipps, T16 atomisitet, sporings-determinisme): inline rå respons/tilstand + bevis på rollback/idempotens.
- `verify_command` per task = **oppførselssjekk** (ikke kompilering): SSR-curl + JSON-LD-schema-validering (T05–T08), reservasjons-race (T10), atomisitet/rollback (T16), Vipps-tilstandsovergang (T12). Exit 0 **kun** ved fysisk oppfylt kriterium. <30s, idempotent, ikke-interaktiv (revisorrapport §4/§7).
- Hver UI-task kjører i tillegg `node scripts/verify-design.js` (web-port).

## 8. Risiko (feilmoduser + mottiltak)
- **R-W1 SSR-lekkasje av hemmeligheter:** server-only Supabase-kall; service-role aldri til klient. Mottiltak: `@supabase/ssr` server/klient-splitt; verify sjekker at anon-key ≠ service-role i klientbundle.
- **R-W2 RLS-omgåelse via web:** web bruker samme anon-flyt + RLS; ingen ny tabell-tilgang. Verify: bruker A leser ikke B.
- **R-W3 Vipps web ≠ app-flyt:** re-verifiser gjeldende Vipps MobilePay API (eCom vs Checkout) før T12 [H]; idempotent retur-håndtering (dobbel-redirect → én ordre).
- **R-W4 JSON-LD/menneske-HTML driver fra hverandre:** generér begge fra samme `packages/core`-data; verify validerer schema mot DOM-felt.
- **R-W5 monorepo-flytt brekker app:** T01 er ren flytt + re-eksport, ingen logikkendring; app-bygg må passere før T01 PASS.
- **R-W6 design-drift:** tokens fra `theme.ts` som CSS-variabler; lint-gate på hver UI-task.
- Arvet: §14-R1..R9 (atomisitet, reservasjon, RLS, selger-av-rekord, offline, refusjon, rutetetthet-MOCK, append-only, to-regnskap).

## 9. Stoppregler (aborterer jobben)
- ~~BLOKKER-B2~~ **AVKLART 2026-06-10 — ikke blokker.** Kortreist fører ikke regnskap; bilag/MVA eksporteres til Visma/Tripletex/Fiken (WEB-T24, §9-integrasjon). Re-verifiser hvert regnskapssystems API/format før API-push (som Vipps) — ikke gjett endepunkt.
- **BLOKKER-B1 (jurist):** voucher art. 22 + DPIA → stopper voucher (W5).
- Manglende varematrise per kategori (§5) → T06 håndhever **kun** kjente kategorier; bred kategoristøtte stoppes.
- Vipps web-API ikke re-verifisert → T12 blokkeres (ikke gjett endepunkt).
- Manglende `.env` (Supabase URL/anon-key) → tasks som treffer DB feiler verify, blokkerer ikke på input (revisorrapport §7).

## 10. Prosjekt-invariants (mot Argus Kontrollrom-bias, revisorrapport §6)
Web-spesifikke invariants som revisor legger i `_arbeid/active-*.md` før kjøring, og som denne specen i `spec/` forankrer:
- Norsk UI gjennomgående.
- WCAG 2.1 AA / EN 301 549; ingen blink >3/sek; `prefers-reduced-motion`; target ≥24px (§8).
- Pris B2C inkl. 15 % mva; Vipps-beløp i øre/heltall.
- Proveny + kvalitetsklasse MÅ følge med i all strukturert data (anti-disintermediering, §1/§19).
- Ingen forhåndsavgift på bonde; ingen individpris (art. 22).
- Web tilfører ingen tilgang utover appens RLS.
- **Nedslagsfelt-invariant:** kjøper ser og handler KUN fra produsenter i eget nedslagsfelt (= catchment til lokal Kopano-partner; pilot Larvik/iVekst). Ingen kryss-regional distribusjon, ingen sentral hub (kanon-logistikk). By utledes til felt via region-tabell i `@kortreist/core`; oppdagelse (forside/butikk/søk) avgrenses til feltet. Geografi er fremtredende i UI, ikke skjult filter. Funcspec §3.0/§4.1b.
- **Felles base (kanon §18):** app og web er to **kanaler på samme base** (`@kortreist/core` + Supabase-skjema + RLS + én `seed.sql`), i ett monorepo. Ingen kanal eier data, regler eller tilgang alene. Kunden får samme produkter/priser/proveny/opphav uansett kanal.
- **Kanal-spesifikt er uttømmende (kanon §18.2):** kun (1) presentasjon/UX fra felles `theme.ts`-tokens, (2) plattformbegrensning — offline sjåførflate forblir app, SSR+JSON-LD forblir web, (3) klient-storage-adapter (AsyncStorage vs `@supabase/ssr`) injisert i core-factory. Alt annet er felles.
- **Ingen klientside-reimplementasjon** av atomiske DB-operasjoner (pakk→signer A, ordre-betalt B, reservasjon, kurv) — samme RPC i begge kanaler (F4). `apps/web/src/lib/data.ts`-mock pensjoneres; alle lesninger treffer DB.
## 11. Build-autonomi — database uten manuell SQL
Mål: /sjef bygger hele nettsiden uten at eier kjører SQL manuelt (bevarer autonomi).
- **Eksisterende skjema gjenbrukes:** M0–M2 + v3-migrasjonene er allerede definert. De fleste web-tasks rører IKKE SQL — ren TypeScript/React på eksisterende tabeller.
- **Nye migrasjoner (kanon §18.3, felles-base-korreksjon):** `produsent.sted/grunnlagt`, `nedslagsfelt`-tabell + `produsent.nedslagsfelt_id`, `parti.hentested/proveny_andel/ordinaer_pris`, `juridisk_status text→jsonb`, `anmeldelse`-tabell (G3) + favoritter (T22) + nyhetsbrev (T23). Alle som ordinære idempotente filer i delt `supabase/migrations/`. Avledede felt (lat/lon, slug, kort_historie, rabatt-%) krever ingen migrasjon — implementeres i `@kortreist/core`.
- **Lokal Supabase (WEB-T01):** byggeren kjører `supabase start` (Docker) og appliserer ALT via `supabase db reset` — re-applikerer migrasjoner + supabase/seed.sql idempotent. Ingen manuell SQL, ingen produksjonsrisiko, gratis å nullstille mellom tasks.
- **Seed automatisk:** 130 varer + Ole/Kari + bilde-kobling i supabase/seed.sql (WEB-T00) → reseedes ved hver reset.
- **verify_command treffer lokal DB:** RLS-/reservasjons-/atomisitet-tester kjører mot den lokale stacken, idempotent og ikke-interaktivt.
- **Produksjon er separat:** `supabase db push` mot hostet prosjekt er et manuelt, gatet steg ETTER at /sjef er grønt — utenfor autonomi-løpet, så du tar det bevisst én gang, ikke gang på gang.
