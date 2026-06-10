# WEB-T40 — Allergener synlige før kjøp for alle varer (juridisk funn #19)
INPUT: matinformasjonsforskriften (Mattilsynet-veileder — allergener må opplyses, også ikke-ferdigpakkede); kanon §5; `allergener[]` finnes (0009); T05 (katalog), T06 (produktside).
OUTPUT: allergener vises **før bestilling** for ALLE matvarer (også ikke-ferdigpakkede) på produktside; vare uten allergen-data håndteres per §5 (core-`validering` blokkerer publisering/kjøp ELLER tydelig «ikke oppgitt»-håndtering — aldri skjult). Konsistent med øvrig merking (T06).
OPPRETT/ENDRE: apps/web/app/vare/[parti_id]/page.tsx, packages/core/validering (allergen-krav per §5), scripts/verify-WEB-T40.js.
SCOPE-LÅS: KUN allergen-synlighet + validering. IKKE annen lovpålagt merking (T06 dekker resten).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T40.js: hver matvare viser allergener før kjøp i curl-HTML; vare uten allergen-data håndteres per §5-regel (blokk/«ikke oppgitt»), ikke skjult. Exit 0 kun hvis alle.
ARGUS-MÅL: "Allergener vises før kjøp for alle matvarer; manglende data håndteres per §5, aldri skjult (matinformasjonsforskriften)"
