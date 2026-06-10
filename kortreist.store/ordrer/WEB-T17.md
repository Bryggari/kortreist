# WEB-T17 — Portal: varer/restparti + ordrer + oppgjør
INPUT: §4.3 (drift, restparti), §3 (Ordrelinje RLS), §9 (dokumenter samlet); funksjonsspec §3.4.
OUTPUT: /portal/varer (egne produkter/partier + «legg ut restparti raskt» for ukurant), /portal/ordrer (egne ordrelinjer, RLS), /portal/oppgjor (salgsbilag/oppgjør/dokumenter).
OPPRETT/ENDRE: apps/web/app/portal/varer/page.tsx, apps/web/app/portal/ordrer/page.tsx, apps/web/app/portal/oppgjor/page.tsx, scripts/verify-WEB-T17.js.
SCOPE-LÅS: KUN visning/restparti-publisering. IKKE B2B-faktura/EHF (Fase 2, B2-blokkert).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T17.js: «legg ut restparti» oppretter klasse-2-parti via pakk→signer-vei; produsent ser KUN egne ordrelinjer i en mikset ordre (RLS); oppgjør lister egne bilag. Exit 0 kun hvis restparti-publisering + RLS-isolasjon + bilag-liste.
ARGUS-MÅL: "Portal lar bonde publisere restparti og se kun egne ordrelinjer/bilag (RLS)"
