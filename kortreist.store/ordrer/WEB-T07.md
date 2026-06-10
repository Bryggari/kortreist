# WEB-T07 — Produsentside SSR (/produsent/[id]), progressiv proveny [REVIDERT 2026-06-10: sted/region fra T31, lat/lon avledet i core]
INPUT: §3 (Produsent), funksjonsspec §3.2/§4.2; rapport §14 (progressiv avsløring); kanon §18.3 (`produsent.sted`/`grunnlagt` + region via `nedslagsfelt` DB, T31; lat/lon, slug, kort_historie avledet i core fra `lokasjon_geo`/`historie`); genererte typer (T32). Leser fra DB via core, ikke mock.
OUTPUT: produsent-mini-site server-rendret: gårdsnavn + `sted` + region (utledet fra nedslagsfelt, T25/T31), evt. `grunnlagt`-år, kart-pin (lat/lon avledet fra `lokasjon_geo` i core), foto, historie (+ avledet kort_historie), liste over aktive partier. SEO-URL via core-`slug`. Lenket fra produktside.
OPPRETT/ENDRE: apps/web/app/produsent/[id]/page.tsx, apps/web/components/ProvenyHistorie.tsx (web), scripts/verify-WEB-T07.js.
SCOPE-LÅS: KUN produsentvisning. IKKE bonde-innlogging (T14+).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T07.js: curl /produsent/[id] gir gårdsnavn + `sted` + region (utledet fra nedslagsfelt) + historie + partiliste i rå HTML; kart-pin-koordinat avledet fra `lokasjon_geo` finnes når geo er satt; ingen lesing fra mock. Exit 0 kun hvis proveny-felt server-rendret.
ARGUS-MÅL: "Produsentside er server-rendret med proveny (navn, region, historie, geo, partiliste)"
