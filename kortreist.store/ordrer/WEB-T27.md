# WEB-T27 — Katalog: nedslagsfelt-filter + sortering (avstand/sted/produsent)
INPUT: funcspec §3.2/§4.1/§4.1b; byggespec §10; packages/core/geo (T25); region-cookie (T26); dagens apps/web/src/app/butikk/page.tsx.
OUTPUT: /butikk avgrenset til kjøperens nedslagsfelt (felt fra cookie via core/geo). Produsenter utenfor felt vises ikke. Ny sortering via searchParams: avstand (default, fra kjøper til hentested), sted (alfabetisk), produsent (gruppert/alfabetisk), pris. Hvert kort viser avstand i km. Beholder dagens filtre (kategori/klasse/rabatt/søk) + paginering. SSR, fungerer uten JS. ItemList JSON-LD reflekterer kun feltets varer.
OPPRETT/ENDRE: apps/web/src/app/butikk/page.tsx, apps/web/src/components/PartiKort.tsx (avstand-visning), apps/web/src/components/SorteringsVelger.tsx, packages/core (gjenbruk avstand/felt — ingen ny logikk), scripts/verify-WEB-T27.js.
SCOPE-LÅS: KUN katalog-avgrensing + sortering + avstandsvisning. IKKE region-velger (T26), IKKE forside (T30). Ingen infinite scroll, ingen karusell.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T27.js: med felt=Larvik gir curl-HTML (uten JS) kun produsenter i Larvik-feltet; produsent utenfor felt fraværende; sort=avstand → kort i ikke-synkende avstand; sort=produsent → gruppert/alfabetisk; hvert kort har km-tall; ItemList JSON-LD = feltets varer, validerer. Exit 0 kun hvis alle.
ARGUS-MÅL: "Katalog viser kun produsenter i kjøperens nedslagsfelt, sorterbar på avstand/sted/produsent/pris, med avstand per kort — server-rendret uten JS"
