# WEB-T46 — WCAG 2.1 AA-audit + utbedring + ferdigstill tilgjengelighetserklæring
INPUT: design-kanon (WCAG 2.1 AA, EN 301 549); BESLUTNINGSLISTE #9 (uu@kortreist.store); SLUTTGATE «Design-/tilgjengelighetsevidens: audit IKKE gjennomført»; kjente funn fra M0–M2 (touch-target 20px<24, WCAG 2.5.8 i app); tilgjengelighetserklaering.md (status «under verifisering», S3). Erklæringen kan ikke ferdigstilles før denne kjøres.
OUTPUT:
  - Faktisk audit av web (og app-web-target): automatisk (axe-core / Lighthouse a11y) + manuelle sjekker (tastatur, skjermleser-stikkprøver, kontrast, fokus, target ≥24px, reduced-motion, ingen blink>3/sek).
  - Utbedring av funn, inkl. de kjente touch-target-advarslene.
  - Audit-resultat lagret i `audit/` (per avvik: suksesskriterium, berørt innhold, status).
  - **Ferdigstill `tilgjengelighetserklaering.md` punkt 3** med reell samsvarsstatus + dato (erstatter «under verifisering»); kjente avvik listet.
OPPRETT/ENDRE: scripts/verify-WEB-T46.js (axe/Lighthouse-kjøring + terskel), audit/wcag-rapport-<dato>.md, apps/web/** (utbedringer), apps/web/src/app/tilgjengelighetserklaering/page.tsx + juridisk/leveranser/tilgjengelighetserklaering.md (status fra audit), ev. apps/mobil-fikser for touch-target.
SCOPE-LÅS: KUN tilgjengelighet (audit + fiks + erklæring). IKKE ny funksjonalitet. Ingen fabrikerte samsvarspåstander — erklæringen speiler audit-resultatet.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T46.js: axe/Lighthouse a11y over hovedrutene uten kritiske brudd (eller alle dokumentert i audit/ med plan); ingen target <24px; reduced-motion respektert; tilgjengelighetserklæring punkt 3 har konkret status + dato, ikke «under verifisering». Exit 0 kun hvis alle.
ARGUS-MÅL: "WCAG 2.1 AA-audit kjørt og funn utbedret/dokumentert; tilgjengelighetserklæringen ferdigstilt med reell samsvarsstatus, ikke påstand"
