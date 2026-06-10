# WEB-T26 — By-onboarding + region-velger + header-badge
INPUT: funcspec §3.0; byggespec §10; packages/core/geo (T25); design-kanon (header, ingen tvang).
OUTPUT: (a) by-/sted-spørring ved første besøk (modal eller dedikert /velg-sted), persistert i cookie; (b) header-badge «Din region: …» på alle sider, klikkbar → bytt felt; (c) felt-valg lest server-side (cookie) så SSR/katalog kan avgrense uten JS; (d) uten valg = be om by før handel. Norsk, WCAG (target ≥24px, tastatur, reduced-motion).
OPPRETT/ENDRE: apps/web/src/components/RegionVelger.tsx, apps/web/src/components/Header.tsx (badge), apps/web/src/app/velg-sted/page.tsx, apps/web/src/lib/region-cookie.ts (server+klient), scripts/verify-WEB-T26.js.
SCOPE-LÅS: KUN by-fangst + region-tilstand + header-badge. IKKE katalog-filtrering (T27), IKKE modell (T25). Ingen ny logikk i flate — bruk core/geo.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T26.js: uten cookie → /butikk ber om by; sette by=Larvik → cookie satt → SSR-HTML (curl uten JS) viser «Din region: Larvik»; bytte felt oppdaterer badge; tastaturnavigerbar, target ≥24px. Exit 0 kun hvis alle.
ARGUS-MÅL: "Bruker velger by ved inngang; nedslagsfelt persisteres i cookie og vises som region-badge i header, lesbart server-side uten JS"
