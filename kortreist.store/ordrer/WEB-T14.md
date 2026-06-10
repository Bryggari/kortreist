# WEB-T14 — Bondeportal: auth-gating + dashboard (/portal)
INPUT: §2 (roller/tilgang), §14-R3 (RLS produsent ser kun egne); auth (T04).
OUTPUT: rolle-gatet /portal (kun produsent), dashboard: aktive partier, ordrer på egne varer, oppgjør-sammendrag.
OPPRETT/ENDRE: apps/web/app/portal/layout.tsx (rolle-guard), apps/web/app/portal/page.tsx, scripts/verify-WEB-T14.js.
SCOPE-LÅS: KUN gating + dashboard-lesing. IKKE onboarding (T15), IKKE pakk→signer (T16).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T14.js: ikke-innlogget → redirect login; forbruker-rolle → 403/ingen tilgang; produsent ser KUN egne partier/ordrelinjer (RLS, ikke andres). Exit 0 kun hvis gating + RLS-isolasjon holder.
ARGUS-MÅL: "Portal er rolle-gatet til produsent og viser kun egne data (RLS); andre roller avvises"
