# MOB-T10 — Checkout: juridiske gater (betalingsplikt, terskel, klasse-2, angrerett, øreavrunding)
INPUT: spec/07 (§P2, §P5.3); design-kanon §5 (lav-friksjons checkout, 7–8 felt, totalpris tidlig); web T11 + server-gater T36 (betalingspliktig knapp + nøkkelopplysninger uten scroll), T37 (terskel-bekreftelse logget), T38 (klasse-2-aksept per vare), T35 (angrerett-status), T39 (øreavrunding aktivt opt-in, egen kvitteringslinje).
OUTPUT:
  - Checkout speiler hver server-gate som **påkrevd felt**, ikke app-prosa: betalingspliktig knapp + nøkkelopplysninger synlig uten scroll; terskel-bekreftelse ved uvanlig mengde (logget server-side); klasse-2-aksept per vare; angrerett-status synlig; øreavrunding kun ved aktivt opt-in med egen kvitteringslinje.
  - **Blokkeringen kalles fra core-rot, ikke re-implementeres (revisor-funn F1, 2026-06-11).** Mobil-kassen kaller den delte `validerKjøpsgater`-funksjonen (avvik/terskel-avvisning løftet fra `apps/web/src/lib/ordre.ts` til core-rot i MOB-T01) og avviser uakseptert avvik / ubekreftet terskel med samme utfall som web. Terskler avledes ALDRI lokalt — kun fra `packages/core/ordre.ts` (`UVANLIG_MENGDE_TERSKEL`/`terskelKravFor`). Logging ≠ håndheving: mobil må *blokkere*, ikke bare logge.
  - Hvis en gate alt er bekreftet i en annen kanal (agent N3, §P5.3), vis status og krev ikke ny; ellers håndhev i appen — samme utfall som web.
  - 7–8 felt, inline-validering, enkolonne, ingen tvungen konto før kjøp, totalpris uten skjulte kostnader; betaling bak simulert core-adapter (WEB-T12).
OPPRETT/ENDRE: apps/mobil/app/checkout/** (gater + felt), scripts/verify-MOB-T10.js.
SCOPE-LÅS: KUN checkout-gater/-felt. IKKE handoff-resolve (T11), IKKE ordrebekreftelse-side (T13).
EVIDENSKRAV: E3 (juridiske gater/betaling/atomisitet).
SELV-VERIFISERING: verify-MOB-T10.js: kjøp uten betalingsplikt-bekreftelse blokkeres; uvanlig mengde uten terskel-bekreftelse blokkeres (og bekreftelse logges); klasse-2 krever aksept per vare; angrerett-status vist; avrunding kun ved opt-in m/ kvitteringslinje; gate bekreftet i annen kanal kreves ikke på nytt; **statisk: mobil-kassen kaller core-rot `validerKjøpsgater` og avleder ingen terskel lokalt (F1)**. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil-checkout håndhever de samme server-gatene (betalingsplikt/terskel/klasse-2/angrerett/avrunding) som web, og respekterer bekreftelser gjort i en annen kanal"
