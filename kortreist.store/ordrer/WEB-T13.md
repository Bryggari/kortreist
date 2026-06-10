# WEB-T13 — Ordrebekreftelse + status (/ordre/[id]) + QR ved henting
INPUT: §3 (Ordre tilstandsmaskin), funksjonsspec §3.5; lib/qr.ts.
OUTPUT: ordreside med tilstand (opprettet→reservert→betalt→plukket→levert→bekreftet), ferskhets-/kjøl-narrativ, QR ved henting (deterministisk fra sporings_id).
OPPRETT/ENDRE: apps/web/app/ordre/[id]/page.tsx, scripts/verify-WEB-T13.js.
SCOPE-LÅS: KUN visning av ordrestatus. IKKE endre tilstand (skjer via sjåfør-app/backoffice).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T13.js: ordreside viser korrekt tilstand fra DB; RLS gir kjøper hele sin ordre; QR-koden matcher lib/qr.ts for ordrens sporings_id. Exit 0 kun hvis status korrekt + QR deterministisk.
ARGUS-MÅL: "Ordreside viser korrekt tilstandsmaskin og deterministisk QR; kjøper ser hele sin ordre (RLS)"
