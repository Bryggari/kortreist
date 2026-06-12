# WCAG 2.1 AA-tilgjengelighetsaudit — kortreist.store (web)

- **Dato:** 2026-06-12
- **Oppgave:** WEB-T46
- **Standard:** WCAG 2.1 nivå AA (EN 301 549)
- **Metode:** axe-core 4.12.0 kjørt i Chromium (Playwright) mot faktisk SSR-rendret
  Next.js-server (`next build` + `next start`, lokal Supabase-stack på 54321/54322),
  supplert med manuelle visuelle sjekker (tastatur-fokus, fokus-synlighet,
  berøringsmål, prefers-reduced-motion, blink) i samme browser.
- **Regelsett kjørt:** `wcag2a, wcag2aa, wcag21a, wcag21aa`.

Audit-funnene under er FAKTISKE axe-resultater fra de rendrede sidene — ikke
antakelser. Tallene er node-tellinger (enkeltelementer) fra axe.

## 1. Dekning — ruter auditert

| Rute | Innloggingskrav | Status |
| --- | --- | --- |
| `/` (forside) | nei | auditert |
| `/butikk` (katalog) | nei | auditert |
| `/vare/[parti_id]` (produktside, ekte parti-id fra DB) | nei | auditert |
| `/produsent/[id]` (produsent-miniside, ekte id fra DB) | nei | auditert |
| `/tilgjengelighetserklaering` | nei | auditert |
| `/personvern` | nei | auditert |
| `/slik-rangerer-vi` | nei | auditert |

**Ærlig dekningsnote — innloggede ruter:** `/checkout`, `/min-side`, `/portal/*`
og `/ordre/*` er IKKE axe-kjørt i denne runden — de krever autentisert sesjon og
DB-tilstand (aktiv kurv/ordre) som ikke er reist i dette testoppsettet. De deler
samme designtokens, `Knapp`/`KnappLenke`-komponenter, `Header`/`Footer` og global
CSS som de auditerte rutene, så de tre rotårsakene under (token-kontrast,
lenke-knapp-kaskade, accent-knapp) er utbedret også for dem på komponentnivå.
Egen axe-kjøring av de innloggede flatene gjenstår som oppfølging.

## 2. Funn og utbedring

Alle funn fra automatisk axe-kjøring var av typen **`color-contrast`**
(WCAG 1.4.3 Kontrast (minimum), serious). Ingen funn på manglende
alt-tekst, manglende skjemaetiketter, ARIA, overskriftsstruktur, språk på
dokument, dokumenttittel eller landemerker. Tre rotårsaker forklarte samtlige
kontrastbrudd; alle tre er utbedret.

### Funn A — lenke-knapper arvet mørk tekst på mørk flate (FIKSET)

- **Suksesskriterium:** WCAG 1.4.3 (kontrast minimum).
- **Berørt innhold:** Alle primær- og accent-`KnappLenke` (lenke-stylet som
  knapp), f.eks. «Velg din by» / «Bli produsent» — mørk tekst `#1E2A22` på
  primær grønn `#2F5D3A`. Målt kontrast **1,94:1** (krav 4,5:1). Forekom på
  forside (2 noder) og butikk (3 noder).
- **Rotårsak:** Den håndskrevne resetten `a { color: inherit }` i `globals.css`
  lå UTENFOR Tailwinds `@layer base`. Bar `a {}` havnet da etter utility-laget i
  kaskaden og vant på lik spesifisitet — `text-on-primary` (hvit) ble overstyrt
  til arvet `text-ink`. Knappen så grønn ut med usynlig mørk tekst.
- **Utbedring:** `a`-resetten flyttet inn i `@layer base`
  (`apps/web/src/app/globals.css`). Utilities vinner nå; lenke-knapper får hvit
  tekst på grønn (7,64:1).

### Funn B — tertiærtekst-token for lys (FIKSET)

- **Suksesskriterium:** WCAG 1.4.3.
- **Berørt innhold:** All «tertiær» tekst (token `--color-text-tertiary` /
  `text-ink-3`): priser/enhetspriser, metadata, kategori-/filteretiketter,
  footer-tekst, datoer. Pervasiv — opp mot 157 noder på en enkelt produsentside.
- **Målte verdier (før):** `#8A8F84` ga 3,31:1 på hvit, 3,09:1 på canvas,
  2,91:1 på subtle-flate, 2,81:1 på enkelte tinter — alle under 4,5:1.
- **Rotårsak:** Selve fargetokenet var for lyst.
- **Utbedring:** `theme.color.textTertiary` endret `#8A8F84` → `#646960` i
  `packages/core/theme.ts` (eneste token-kilde), CSS-blokken regenerert via
  `packages/core/web/tokens-css.ts --skriv`. Ny token gir ≥4,62:1 mot alle reelle
  bakgrunner (hvit 5,63:1, canvas 5,26:1, subtle 4,78:1, accent-/badge-tinter
  ≥4,62:1) og beholder den muted tertiærkarakteren. Endringen forplanter seg også
  til mobil-appen (samme `@kortreist/core/theme`).

### Funn C — accent-pressed som tekst på accent-tint (FIKSET)

- **Suksesskriterium:** WCAG 1.4.3.
- **Berørt innhold:** Accent-merkelapptekst (`text-accent-pressed` på
  `bg-accent/12`-tint), f.eks. proveny-/historie-merker. Opp mot 70 noder på
  produsentside.
- **Målte verdier (før):** `#A65F1F` på `#F8EEE6` ga 4,29:1; på varmere tint
  `#F3E7D9` 4,03:1 — under 4,5:1.
- **Utbedring:** `theme.color.accentPressed` `#A65F1F` → `#9A5212`. Gir ≥4,80:1
  på alle accent-tinter (5,12:1 på `#F8EEE6`) og 5,85:1 som hvit-på-accent.

### Funn D — accent-knapp med hvit tekst (FIKSET — avdekket av A-fiksen)

- **Suksesskriterium:** WCAG 1.4.3.
- **Berørt innhold:** Accent-`Knapp`/`KnappLenke` (f.eks. «Bli produsent») og
  handlekurv-tellerbadge i `Header`. Hvit tekst på accent-base `#C2742D` =
  **3,60:1**. (Var maskert før Funn A-fiksen — der lå mørk tekst og ga annet
  brudd.)
- **Utbedring:** Accent-knappvarianten i `apps/web/src/components/Knapp.tsx` bruker
  nå `bg-accent-pressed` (#9A5212, hvit-på = 5,85:1) som hvileflate, med
  `hover:brightness-95` så også hover holder AA. Kurv-badgen i `Header.tsx` endret
  fra `bg-accent` til `bg-accent-pressed`.

## 3. Kjent avvik — IKKE utbedret (dokumentert)

### Avvik V1 — Vipps-hurtigkjøpsknapp, hvit tekst på Vipps-oransje

- **Suksesskriterium:** WCAG 1.4.3 (kontrast minimum), serious.
- **Berørt innhold:** «Hurtigkjøp med Vipps»-knappen på produktsiden
  (`apps/web/src/components/VippsExpress.tsx`). Hvit tekst `#FFFFFF` på
  Vipps-merkevarefarge `#FF5B24` (`theme.ekstern.vipps`). Målt **3,10:1**
  (krav 4,5:1 for normal tekst; teksten er 16px, under grensen for «stor tekst»).
  2 noder på produktsiden.
- **Status: åpent avvik, bevisst ikke endret.** `#FF5B24` med hvit wordmark er
  Vipps' egen merkevare- og knappespesifikasjon for betalingsknappen. Å mørkne
  fargen eller endre tekstfargen bryter tredjeparts designkrav. Tokenet er
  isolert i `theme.ekstern` (eksterne brandfarger), adskilt fra den semantiske
  paletten, nettopp fordi det ikke er Kortreists å justere fritt.
- **Avbøtende forhold (delvis):** Knappen identifiseres ikke ved farge alene —
  Vipps-ordmerket og «Hurtigkjøp»-teksten gir tekstlig identifikasjon; knappen er
  fullbredde med 44px høyde; «Vipps» er bold. Funksjonen er dessuten tilgjengelig
  via den ordinære, AA-konforme «Legg i kurv»→kasse-flyten rett under.
- **Plan:** Tas opp som merkevarekonflikt med Vipps / eskaleres til produkteier;
  alternativ er å avvente Vipps' egen tilgjengelige knappvariant. Inntil videre
  beholdt for å ikke bryte betalingsleverandørens designkrav.

## 4. Manuelle visuelle sjekker (utført i browser)

| Sjekk | Suksesskriterium | Resultat |
| --- | --- | --- |
| Synlig tastatur-fokus (Tab) | 2.4.7 Fokus synlig | OK — 2px solid primær-grønn outline med 2px offset på fokuserte element (bekreftet på `/butikk`, verifisert både via computed style og screenshot). |
| Berøringsmål ≥24px CSS-px | 2.5.8 Målstørrelse (minimum) | OK — alle interaktive element ≥24px; knapper bruker 44px-token (`min-h-[44px]`). Eneste «lille» element er hopp-til-innhold-lenken (sr-only 1×1 til fokus, deretter full størrelse — korrekt mønster). |
| prefers-reduced-motion respektert | 2.3.3 / 2.2.2 | OK — `@media (prefers-reduced-motion: reduce)` kollapser `--motion-scalar` til 0 OG har global `*`-reset av animation/transition-duration. Bekreftet i kjørende CSS. |
| Ingen blink > 3/sek | 2.3.1 Tre glimt | OK — ingen blinkende/blinkende innhold; all bevegelse er token-styrte inn-/ut-transisjoner (≤400ms, engangs). |
| Dokumenttittel + `lang` | 2.4.2 / 3.1.1 | OK — `<html lang="nb">`, unik `<title>` per side. |

## 5. Resultat

| Rute | axe-noder før | axe-noder etter |
| --- | --- | --- |
| `/` | 30 | 0 |
| `/butikk` | 87 | 0 |
| `/produsent/[id]` | 230 | 0 |
| `/vare/[parti_id]` | 20 | 2 (kun Vipps-avvik V1, dokumentert) |
| `/tilgjengelighetserklaering` | 3 | 0 |
| `/personvern` | — | 0 |
| `/slik-rangerer-vi` | — | 0 |

**Samsvarsstatus:** kortreist.store er **delvis i samsvar med WCAG 2.1 AA**.
Alle automatisk funne kritiske/serious brudd er utbedret med unntak av ett
dokumentert avvik (V1 — Vipps-betalingsknappens merkevarefarge, WCAG 1.4.3).
Manuelle sjekker av fokus, berøringsmål, bevegelse og blink er bestått.

## 6. Filer endret i utbedringen

- `packages/core/theme.ts` — tokens `textTertiary`, `accentPressed`.
- `apps/web/src/app/globals.css` — regenerert token-blokk + `a`-reset inn i
  `@layer base`.
- `apps/web/src/components/Knapp.tsx` — accent-knappvariant.
- `apps/web/src/components/Header.tsx` — kurv-badge.

## 7. Reproduksjon

```
node scripts/verify-WEB-T46.js
```

Scriptet bygger og starter web mot lokal Supabase, injiserer axe-core i en
Chromium-side per hovedrute og feiler (exit 1) ved kritiske/serious brudd som
ikke er på den dokumenterte unntakslisten (kun Vipps V1), samt ved
berøringsmål < 24px, manglende prefers-reduced-motion-håndtering, eller
«under verifisering» i erklæringens punkt 3.
