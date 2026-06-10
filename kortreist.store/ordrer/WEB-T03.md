# WEB-T03 — theme.ts → CSS-variabler + Tailwind + web-design-lint
INPUT: theme.ts (eneste token-kilde, §16); design-kanon §4/§7; scripts/verify-design.js.
OUTPUT: tokens (palett, 8pt-spacing, type-skala, motion + reduced-motion-skalar, elevasjon) eksponert som CSS-variabler i web; Tailwind-config leser variablene. verify-design.js utvidet til å dekke apps/web.
OPPRETT/ENDRE: apps/web/app/globals.css (genererte CSS-variabler), apps/web/tailwind.config.ts, packages/core/src/tokens-css.ts (generator fra theme.ts), scripts/verify-design.js (web-glob), scripts/verify-WEB-T03.js.
SCOPE-LÅS: KUN design-fundament. IKKE sider/innhold.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T03.js: CSS-variabler matcher theme.ts (diff tom); deretter `node scripts/verify-design.js` på apps/web passerer (ingen hardkodet farge, font ≥12, ingen blink>3/sek, all motion m/reduced-motion-skalar). Exit 0 kun hvis begge.
ARGUS-MÅL: "Web-styling drives utelukkende av theme.ts-tokens via CSS-variabler; web-design-lint passerer"
