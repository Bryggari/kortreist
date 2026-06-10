# WEB-T22 — Favoritter / handleliste
INPUT: funksjonsspec §4.11; §3 (Bruker); T06 (produktside).
OUTPUT: lagre/fjerne favoritt-produkt og -produsent (innlogget); /min-side/favoritter; «legg alle tilgjengelige i kurv». Hjerte-toggle på varekort/produktside (optimistisk UI, design-kanon §3).
OPPRETT/ENDRE: supabase/migrations/00XX_favoritter.sql (tabell + RLS egne rader), apps/web/app/min-side/favoritter/page.tsx, apps/web/lib/favoritt.ts, scripts/verify-WEB-T22.js.
SCOPE-LÅS: KUN favoritter/liste. IKKE deling, IKKE prisvarsling. RLS: bruker ser kun egne favoritter.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T22.js: toggle favoritt persisterer; bruker A ser ikke B's favoritter (RLS); «legg alle i kurv» legger kun tilgjengelige partier. Exit 0 kun hvis persistens + RLS + kurv-fyll.
ARGUS-MÅL: "Favoritter persisterer per bruker (RLS), og handleliste kan legges samlet i kurv (kun tilgjengelige)"
