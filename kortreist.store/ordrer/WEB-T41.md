# WEB-T41 — «Slik rangerer vi varer»-side, lenket fra tilbudslistene (juridisk funn #14)
INPUT: angrerettloven §9a(1)a (forklaring av rangeringsparametere ved søk/lister); funcspec §3.1/§4.1; T05 (katalog) / T27 (sortering), T18 (presentasjon); vilkar.md §2.
OUTPUT: offentlig SSR-side som forklarer rangerings-/sorteringsparametrene (avstand, pris, kvalitetsklasse, tilgjengelighet) og at det **ikke** er betalt plassering; lenket direkte fra tilbudslistene (/butikk og søk).
OPPRETT/ENDRE: apps/web/app/slik-rangerer-vi/page.tsx, lenke i apps/web/components (katalog/sorteringsvelger/footer), scripts/verify-WEB-T41.js.
SCOPE-LÅS: KUN rangeringsforklaring + lenking. IKKE endring av selve sorteringslogikken (T27).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T41.js: siden er SSR/curl-lesbar og forklarer hovedparametrene + «ingen betalt plassering»; lenke til siden finnes fra /butikk og søk. Exit 0 kun hvis alle.
ARGUS-MÅL: "«Slik rangerer vi varer» er publisert og lenket fra tilbudslistene, forklarer rangeringsparametrene uten betalt plassering (angrl. §9a)"
