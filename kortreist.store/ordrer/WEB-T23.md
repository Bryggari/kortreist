# WEB-T23 — Nyhetsbrev-påmelding
INPUT: funksjonsspec §4.11; §8.2 (GDPR samtykke); design-kanon (ikke mørke mønstre §5).
OUTPUT: e-post-påmelding i footer + på presentasjonssider; dobbel-opt-in-samtykke logget; lenke til personvern. Lagres i Supabase (eller adapter mot e-postverktøy senere).
OPPRETT/ENDRE: supabase/migrations/00XX_nyhetsbrev.sql (e-post + samtykke + tidsstempel), apps/web/components/NyhetsbrevSkjema.tsx, apps/web/app/api/nyhetsbrev/route.ts, scripts/verify-WEB-T23.js.
SCOPE-LÅS: KUN påmelding + samtykkelogg. IKKE utsending/kampanjer. Ingen forhåndskrysset boks (GDPR).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T23.js: gyldig e-post lagres med samtykke-tidsstempel; ugyldig e-post avvises; ingen forhåndskrysset samtykke i markup. Exit 0 kun hvis lagring + validering + ingen pre-check.
ARGUS-MÅL: "Nyhetsbrev-påmelding lagrer e-post med eksplisitt samtykke (ingen forhåndskryssing), avviser ugyldig e-post"
