# WEB-T20 — Fritekst-søk på katalog
INPUT: funksjonsspec §4.1/§4.11; T05 (katalog); design-kanon §5 (informasjonsduft > klikktall).
OUTPUT: server-rendret søk på produkt/produsent/kategori (?q=), resultatside med samme varekort som /butikk, kombinerbart med eksisterende filtre. Tomt-resultat-tilstand med forslag.
OPPRETT/ENDRE: apps/web/app/sok/page.tsx, apps/web/components/Sokefelt.tsx, packages/core/src/sok.ts (spørring mot Supabase, ilike/tekstindeks), scripts/verify-WEB-T20.js.
SCOPE-LÅS: KUN søk + resultatvisning. IKKE ny rangerings-/AI-logikk. Gjenbruk varekort fra T05.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T20.js: kjent varenavn-spørring gir treff i rå curl-HTML; produsentnavn-spørring gir produsentens varer; tull-spørring gir tom-tilstand (ikke 500). Exit 0 kun hvis alle tre.
ARGUS-MÅL: "Fritekst-søk er server-rendret og curl-lesbart: varenavn og produsentnavn gir korrekte treff, tomt søk gir tom-tilstand uten feil"
