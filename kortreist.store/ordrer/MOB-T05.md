# MOB-T05 — Katalog-paritet: proveny, klasse, ferdigberegnet kr/kg + tilgjengelig + avstand
INPUT: spec/07 (§P3.1, §P4); design-kanon §5 (B2C-produkt-layout, proveny-forward); web T05/T27; core proveny-/format-/avstand-funksjoner (etter T01).
OUTPUT:
  - `(tabs)/handle`→`katalog` viser per vare: produsentbilde, klasse-merke (A/B/E «reddet»), serif-tittel, **proveny_andel-badge**, ferdigberegnet kr/kg + totalpris inkl. mva, `tilgjengelig` (utregnet i core), og **avstand** fra valgt nedslagsfelt (når satt, jf. T06).
  - Alle verdier fra core (§P2) — ingen inline regning.
  - Optimistisk, token-styrt respons (< 400 ms-følelse), reduced-motion-håndtert.
OPPRETT/ENDRE: apps/mobil/app/katalog/** + apps/mobil/components/ui/** (PartiKort/ProvenyBadge native-paritet), scripts/verify-MOB-T05.js.
SCOPE-LÅS: KUN katalog-visning/-berikelse. IKKE filter/sortering-UI (T06), IKKE vareside (T07).
EVIDENSKRAV: E2 (visning; tall fra core verifiseres lik web).
SELV-VERIFISERING: verify-MOB-T05.js: katalog rendrer proveny_andel + klasse + kr/kg + tilgjengelig fra core-symbol (ikke inline); samme seed → samme tall som web /butikk for ≥3 varer; design-lint grønt. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil-katalog er proveny-forward og viser samme core-beregnede pris/klasse/tilgjengelig/avstand som web for samme seed"
