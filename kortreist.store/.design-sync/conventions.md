# Kortreist — designkonvensjoner

Kortreist er en norsk kortreist-mat-markedsplass. Estetikk: **premium kommersiell, varm
og tillitsbyggende** — off-white lerret, dyp grønn som primær, terrakotta for proveny/
historie. «Simple is difficult»: minimal overflate, innholdet (ekte produsentbilder,
proveny, anmeldelser) fyller. Kilde: `spec/01-design-system.md`, tokens fra
`packages/core/theme.ts`.

## Oppsett
All styling skjer via **CSS-variabler i `styles.css`** (importér den én gang i roten).
Det finnes ingen provider/wrapper-komponent — variablene er definert på `:root`. Fonter
lastes via Google Fonts `@import` øverst i `styles.css` (EB Garamond + Inter); ikke legg
til egne fonter. Bevegelse må respektere `prefers-reduced-motion` — bruk
`var(--dur-*)`/`var(--ease-*)`, som allerede kollapser til 0 via `--motion-scalar`.

## Styling-idiom: bruk token-variablene, aldri råverdier
Hardkodet hex/px utenfor tokensettet er en HARD-FEIL i appen (`verify-design.js`). Style
alltid med `var(--*)`:

- **Farge:** `--color-canvas` (bunn), `--color-surface` (kort/flate), `--color-subtle`,
  `--color-border` / `--color-border-strong`, `--color-text-primary` (≈ `--color-ink`),
  `--color-text-secondary` (`--color-ink-2`), `--color-text-tertiary` (`--color-ink-3`),
  `--color-primary` (+ `--color-primary-pressed`, `--color-on-primary`), `--color-accent`
  (terrakotta, + `--color-accent-pressed`), `--color-success`/`--color-warning`/
  `--color-error`, `--color-rating-star`, badge-par `--color-badge-klasse2-*` og
  `--color-verifisert-*`. Vipps-knapp: `--ekstern-vipps` (kun betaling, ikke semantisk).
- **Type:** `--font-serif` (EB Garamond) til overskrifter + proveny-historie;
  `--font-sans` (Inter) til UI/data. Størrelser `--text-display|h1|h2|h3|body|small|micro`
  — aldri under `--text-min` (12px). Vekt `--font-weight-regular|medium|semibold`.
  Linjehøyde `--leading-tight|normal|relaxed`.
- **Avstand:** 8pt-rutenett `--space-0..7` (0,4,8,12,16,24,32,48). Radius `--radius-sm`
  (8), `--radius-md` (12, knapper), `--radius-lg` (16, kort), `--radius-pill`.
- **Dybde:** `--shadow-sm` (kort), `--shadow-md` (løftet). Premium, ikke flatt.
- **Touch:** alt klikkbart ≥ `--touch-target-min` (44px).

## Primitiver å komponere skjermer av (regler fra spec §3)
`Knapp` (primær = grønn fyll + `--color-on-primary`, min-høyde 44, `--radius-md`, pressed-
state) · `Kort` (`--color-surface` + `--shadow-sm`, `--radius-lg`, padding `--space-4`) ·
`Merkelapp` (klasse-2 / rabatt=success / verifisert-kjøper / advarsel=warning) ·
`Vurdering` (snitt + antall, ≥5 anmeldelser, verifisert-merke) · `ProvenyHistorie` (serif
+ produsentbilde) · `ListRad` / `SkjermSkall` / `Bunnfane` (synlig, ingen skjult
hamburger).

## Hvor sannheten ligger
- `styles.css` — alle tokens (les denne før du styler).
- `tokens/tokens.json` — maskinlesbar token-map.
- `guidelines/design-system.md` — fullt designsystem (prinsipper, layout per skjerm,
  a11y-gulv WCAG 2.1 AA).

## Idiomatisk eksempel (knapp + kort)
```html
<article style="background:var(--color-surface);box-shadow:var(--shadow-sm);
  border-radius:var(--radius-lg);padding:var(--space-4);font-family:var(--font-sans)">
  <h3 style="font-family:var(--font-serif);font-size:var(--text-h3);margin:0 0 var(--space-2)">
    Økologiske egg
  </h3>
  <p style="color:var(--color-ink-2);font-size:var(--text-small);margin:0 0 var(--space-3)">
    Huseby Gård · Vestby
  </p>
  <button style="min-height:var(--touch-target-min);background:var(--color-primary);
    color:var(--color-on-primary);border:0;border-radius:var(--radius-md);
    padding:0 var(--space-4);font:var(--font-weight-semibold) var(--text-body) var(--font-sans);
    transition:background var(--dur-fast) var(--ease-standard)">
    Legg i kurv
  </button>
</article>
```
