# WEB-T36 — Kasse: betalingspliktig knapp + nøkkelopplysninger uten scroll (juridisk funn #13)
INPUT: angrerettloven §16 (bestillingsknapp merket betalingsplikt + nøkkelopplysninger fremhevet rett før bestilling — ellers ikke bundet); funcspec §4.4; T11 (checkout).
OUTPUT: bestillingsknapp eksplisitt merket med betalingsplikt («Bestill med betalingsplikt»); nøkkelopplysninger (vare, total inkl. mva, levering, angrerett-status fra T35, selger-av-rekord per linje) fremhevet rett før knappen uten at bruker må scrolle. Manglende §16-oppfyllelse → bestilling ikke bindende.
OPPRETT/ENDRE: apps/web/app/checkout/page.tsx, apps/web/components/Bestillingsoppsummering.tsx, scripts/verify-WEB-T36.js.
SCOPE-LÅS: KUN kasse-knapp + nøkkelopplysnings-blokk. IKKE betalingsflyt (T12). Felt-tak fra T11 (≤8) beholdt.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T36.js: DOM/curl viser knapp med betalingsplikt-tekst; nøkkelopplysninger i samme blokk umiddelbart før knapp (struktur/markør); total inkl. 15% mva til stede. Exit 0 kun hvis alle.
ARGUS-MÅL: "Kasseknappen er merket betalingsplikt og nøkkelopplysningene står rett før den uten scroll (angrl. §16)"
