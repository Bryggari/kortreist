# WEB-T24 — Regnskapseksport (Visma / Tripletex / Fiken)
INPUT: §7 (selger_av_rekord + MVA-per-linje 15/25), §9 (regnskapseksport-integrasjon), funksjonsspec §4.10. Kortreist fører IKKE regnskap.
OUTPUT: per produsent + periode: eksporter salg/bilag/MVA mappet fra ordrelinjer. Nivå 1 🟢: nedlastbar fil (CSV + SAF-T-kompatibel + EHF for B2B) fra /portal/oppgjor. Nivå 2 🔵 (egen task senere): API-push Tripletex/Fiken/Visma eAccounting med OAuth per bonde.
OPPRETT/ENDRE: packages/core/src/regnskapseksport.ts (mapping + filgeneratorer), apps/web/app/portal/oppgjor/eksport/page.tsx, apps/web/app/api/eksport/[format]/route.ts, scripts/verify-WEB-T24.js.
SCOPE-LÅS: KUN eksportfil (nivå 1). IKKE API-push i denne task (re-verifiser hvert systems API/format først — ikke gjett). Kun produsentens egne linjer (RLS).
EVIDENSKRAV: E3 (finansdata — korrekt MVA-splitt + selger-av-rekord bevises).
SELV-VERIFISERING: verify-WEB-T24.js: eksportfil for en testperiode har korrekt sum = sum ordrelinjer; MVA splittet vare 15% / tjeneste 25%; agent-linjer (produsent) vs prinsipal-linjer (kortreist) korrekt merket; produsent får KUN egne linjer (RLS); CSV-kolonner matcher avtalt skjema. Exit 0 kun hvis sum + MVA-splitt + selger-av-rekord + RLS + skjema stemmer.
ARGUS-MÅL: "Regnskapseksport-fil per produsent stemmer mot ordrelinjer med korrekt MVA-splitt (15/25) og selger-av-rekord, RLS-isolert"
