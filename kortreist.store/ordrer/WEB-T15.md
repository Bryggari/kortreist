# WEB-T15 — Bonde-onboarding (/portal/onboarding): orgnr→Brreg, Mattilsynet, REKO
INPUT: §6.1, funksjonsspec §3.4/§4.7; packages/core/brreg.
OUTPUT: onboarding-flyt: orgnr → Brreg-oppslag fyller navn/adresse → bekreft Mattilsynet-registrering + kategorier → koble REKO-ring (valgfritt) → klar. Minimum publisere = tittel+pris. Dokumentasjon samles én gang.
OPPRETT/ENDRE: apps/web/app/portal/onboarding/page.tsx, scripts/verify-WEB-T15.js.
SCOPE-LÅS: KUN onboarding. Samtalebasert AI-fangst er Fase 2 — IKKE bygg her. Brreg må ha fallback: ved 404 skriv "ikke funnet", ikke gjett.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T15.js: gyldig orgnr fyller navn/adresse fra Brreg; ugyldig orgnr (404) gir "ikke funnet" uten å gjette; produsentprofil opprettet med Mattilsynet-flagg + kategorier. Exit 0 kun hvis Brreg-fyll + fallback + profil-opprett.
ARGUS-MÅL: "Onboarding fyller fra Brreg (orgnr), håndterer 404 som 'ikke funnet', og oppretter produsentprofil med kategorier"
