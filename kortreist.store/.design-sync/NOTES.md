# design-sync — notater (Kortreist)

## Form og avgrensning (2026-06-23, første sync)
- Repoet har **ingen bundlebar komponentpakke**: ingen `dist/`, ingen Storybook. UI-en er
  app-innebygd i to ulike runtimes — web (Next.js, `apps/web/src/components/`) og mobil
  (React Native/Expo, `apps/mobil/components/ui/`). Web-primitivene er Next-koblet
  (`Knapp` importerer `next/link`); RN-komponentene kan ikke kjøre i Claude Design sin
  web-runtime.
- **Valgt omfang: tokens + conventions** (besluttet av bruker). Mål: Claude Design bygger
  på ekte merkevare i stedet for oppfunne farger/fonter. Kompilerte komponenter er bevisst
  **ikke** synket.
- For full komponent-fidelity må primitivene først trekkes ut i en publiserbar,
  browser-bundlebar pakke (egen ordre). Da kan denne synken kjøres på nytt i `package`-form.

## Kilder (eneste sannhet)
- Tokens: `packages/core/theme.ts` (kanon §16) → generert til `apps/web/src/app/globals.css`
  `@theme`/`:root`. Bundle-ens `styles.css` er en tro kopi av den genererte blokken, med
  font-variabler tilpasset (next/font-indireksjon `--font-inter`/`--font-garamond` byttet
  til direkte `'Inter'`/`'EB Garamond'` + Google Fonts `@import`, siden next/font ikke
  finnes utenfor Next).
- Conventions: `spec/01-design-system.md`.

## Fonter
- Lastes i appen via `next/font/google` (EB Garamond, Inter). Ingen lokale font-filer →
  bundle refererer Google Fonts via `@import` i `styles.css`.
