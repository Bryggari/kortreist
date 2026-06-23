# Kortreist — design-system

Premium kommersiell, varm og tillitsbyggende markedsplass for kortreist mat. Off-white
lerret, dyp grønn primær, terrakotta for proveny/historie. Eneste token-kilde:
`packages/core/theme.ts` (kanon §16).

> **Bruk token-variablene fra `styles.css` — aldri råverdier.** Hele styling-idiomet,
> primitivene og et byggeeksempel ligger i konvensjonsdelen under (les den først).

## I denne pakka
- `styles.css` — alle design-tokens som CSS-variabler + base + Google-fonter. Importér i roten.
- `tokens/tokens.json` — maskinlesbar token-map.
- `guidelines/design-system.md` — fullt designsystem (prinsipper, layout per skjerm, a11y).
- `components/foundations/` — visuelle token-kort (farge, type, avstand/radius, dybde/bevegelse).

## Avgrensning
Tokens + conventions-import. Kompilerte komponenter er ikke synket (repoet har ingen
bundlebar komponentpakke — web=Next.js, mobil=React Native). Design bygger derfor
on-brand med tokenene; for kompilert-komponent-fidelity må primitivene trekkes ut i en
publiserbar pakke (egen ordre).

---
