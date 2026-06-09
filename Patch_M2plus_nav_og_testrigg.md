# Patch + testrigg til Claude Code — M2+ B2C-løft

**Omdøping — UTSATT (ikke del av denne patchen).** For å ikke trigge pre-flight scope-flagg: **behold `verify-m3-*.js` som de er nå.** Masseomdøping `verify-m3-*` → `verify-m2plus-*` og branch-navn gjøres som egen, separat opprydding senere — IKKE her. Handleopplevelsen er konseptuelt M2+ B2C-løft (ikke kanonisk M3/sjåfør), men navnefiksen venter.

**Patch A er en additiv UI-bugfiks** på eksisterende B2C-skjermer: ingen tabeller, RPC eller Kontrollrom-arkitektur berøres.

---

## PATCH A — Navigasjon / «kom deg ut» (haster, gjør før resten av M2+)

**Symptom:** bruker står fast i Handlekurv og Kasse; ingen tilbakepil; ingen vei tilbake.

**Krav (invariant):** *Ingen skjerm uten en synlig vei ut.* Hver skjerm som åpnes med `router.push` skal ha tilbakepil; hver commerce-skjerm skal ha en eksplisitt utvei.

1. **Tilbakepil i `components/ui/SkjermSkall`** (eller egen `Header`): vis venstrejustert «‹ Tilbake» når `router.canGoBack()` er true → `router.back()`. Gjelder alle pushede skjermer (vare, kurv, kasse, sporing, bonde-skjermer, onboarding).
2. **Handlekurv (`app/kurv`):** legg synlig **«Fortsett å handle»** (→ `/` eller Handle) + **«Til kassen»**. Tilbakepil i header.
3. **Kasse (`app/checkout`):** **«‹ Tilbake til handlekurv»** + **«Avbryt»** (→ Handle). Etter fullført mock-betaling: kvitteringsskjerm med **«Tilbake til Handle»**. Aldri en tilstand uten knapp videre/ut.
4. **Global (følger M2+ tab-bar):** bunn-tab Handle · Handlekurv · Min side gir alltid en utvei selv om header mangler.
5. **Verify `scripts/verify-nav.js`:** statisk sjekk — for hver fil i `app/**` som ikke er en tab-rot: bekreft at den rendrer en tilbake-/utvei-komponent (header med back ELLER eksplisitt utvei-knapp). Feil hvis en pushed skjerm mangler begge.

---

## PATCH B — Auto-testrigg: agenter som banker ut dumme feil

Mål: kjør agenter som går gjennom appen «opp og ned» og fanger krasj, dødpunkt, console-feil og brutte invarianter — automatisk og repeterbart.

**Delt i to:** **B1 = web-target** (forutsetning for ALL agent-testing OG agent-dogfooding — uten den kan agenter ikke drive appen). **B2 = crawler/invariant-rigg.** Gjør B1 før dogfooding.

### B1 — Forutsetning: web-target
Bygg `react-native-web` (additiv platform-target, ingen arkitekturendring) så appen kjører på `localhost` i nettleser. Web er det agentene kan drive direkte. **Forbehold:** kamera/foto-flyten virker ikke på web — den dogfoodes på iOS-sim (menneske).

### B2 — Crawler/invariant-rigg

### 2. Crawler-agenter (Claude in Chrome)
Kjør 2 personaer parallelt mot web-bygget:
- **Kari (kunde, `kari@kunde.no`):** logg inn → besøk HVER rute → åpne hver kategori → åpne ≥1 vare per kategori → legg i kurv → prøv å overskride lager → gå til kasse → fullfør mock → tilbake. På hver skjerm: `read_console_messages` + skjermbilde + sjekk «finnes vei ut».
- **Ole (bonde, `ole@bonde.no`):** logg inn → opprett produkt + parti (klasse A og E) → signer Hendelse A → bekreft at varen dukker opp hos Kari. Foto-flyt.

### 3. Invarianter agentene asserter (rapport = PASS/FAIL per punkt)
- Ingen røde console-feil / uncaught exceptions på noen skjerm.
- Ingen dødpunkt: hver skjerm har back/utvei (Patch A).
- Kurv-mengde kan ikke overstige `mengde_tilgjengelig − reservert`.
- Tom kategori / tom kurv / utsolgt vare gir vennlig tilstand, ikke krasj.
- Hver vare har bilde (eller «Illustrasjonsfoto»-placeholder), pris, produsent, sporing, næringsinnhold.
- Språk er §1 (ingen «Katalog», «Klasse 2» kundevendt).

### 4. Leveranse
Agentene skriver `~/Projects/kortreist/Testrapport_M2plus_<dato>.md`: per persona, per skjerm — status, skjermbilde, console-feil, brutte invarianter, og en prioritert feilliste. Kjøres på nytt som regresjon etter hver M2+-commit.

### 5. Maskinell bunnplate (utfyller agentene)
- `npx tsc --noEmit` = 0 (fanger typefeil før runtime).
- `expo-doctor` grønn (fanger versjons-mismatch som SDK-rotet).
- Alle `scripts/verify-m2plus-*.js` PASS mot live Supabase.
- (Senere, valgfritt) Detox for native iOS/Android E2E hvis web-crawl ikke er nok.

---

## Rekkefølge
1. Omdøp m3→m2plus (branch + verify).
2. Patch A (nav) + `verify-nav.js` grønn.
3. Resten av M2+ (migrasjon → seed → bilder → Handle → vare → kurv → Min side/foto → web).
4. Patch B testrigg kjøres mot web-bygget; fiks feillisten til Testrapport er ren.
