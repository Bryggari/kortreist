# WEB-T39 — Øreavrunding: aktivt opt-in, egen kvitteringslinje (juridisk funn #18)
INPUT: markedsføringsloven §11(4) (ingen forhåndskryssing / negativ avtalebinding); arkitektur §14-R6 (avrunding/refusjon → depot, adskilt regnskap); T11 (checkout), T12 (betaling); personvern.md §6, vilkar.md §10.
OUTPUT: øreavrunding til stiftelse er **aldri** forhåndsvalgt, krever **aktivt opt-in** i kassen, vises som **egen linje** på kvittering/ordre; beløp rutes til depot/stiftelse (adskilt regnskap), ikke Kortreist-inntekt; tilbakeføring ved feil.
OPPRETT/ENDRE: apps/web/app/checkout/page.tsx (opt-in, ingen pre-check), apps/web/app/ordre/[id]/page.tsx (egen linje), packages/core/vipps (avrunding→depot), scripts/verify-WEB-T39.js.
SCOPE-LÅS: KUN avrunding opt-in + visning + ruting til depot. IKKE annen betalingsendring. Ingen forhåndskryssing.
EVIDENSKRAV: E3 (penger + adskilt regnskap).
SELV-VERIFISERING: verify-WEB-T39.js: avrunding er av som standard (ingen pre-check i markup); aktivt valg legger egen linje på ordre/kvittering; beløp havner på depot, ikke Kortreist-inntekt. Exit 0 kun hvis alle.
ARGUS-MÅL: "Øreavrunding er aktivt opt-in (aldri forhåndsvalgt), egen kvitteringslinje, rutes til stiftelse-depot adskilt fra Kortreist-inntekt (mfl. §11)"
