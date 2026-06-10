# WEB-T21 — Min side: ordrehistorikk + «kjøp igjen»
INPUT: §3 (Ordre/Ordrelinje, RLS), funksjonsspec §4.11; T13 (ordreside).
OUTPUT: /min-side (innlogget): liste over egne ordrer m/ status, klikk → ordredetalj (T13), «kjøp igjen»-knapp som legger samme linjer i kurv (kun for partier fortsatt på lager; utsolgte merkes og hoppes over).
OPPRETT/ENDRE: apps/web/app/min-side/page.tsx, apps/web/app/min-side/ordrer/page.tsx, apps/web/lib/kjop-igjen.ts, scripts/verify-WEB-T21.js.
SCOPE-LÅS: KUN B2C ordrehistorikk + reorder. IKKE B2B-avtaler, IKKE abonnement/CSA.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T21.js: bruker ser KUN egne ordrer (RLS); «kjøp igjen» på en ordre fyller kurv med tilgjengelige linjer og hopper over utsolgte med varsel. Exit 0 kun hvis RLS-isolasjon + reorder-håndtering av utsolgt.
ARGUS-MÅL: "Min side viser kun egne ordrer (RLS); kjøp-igjen gjenoppretter kurv fra tilgjengelige linjer og merker utsolgte"
