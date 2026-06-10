# WEB-T42 — Produsent-egenerklæring «næringsdrivende» i onboarding (juridisk funn #15)
INPUT: angrerettloven §9a(1)b (markedsplass må opplyse om selger er næringsdrivende); funcspec §3.4/§4.7; T15 (onboarding); vilkar.md §2.
OUTPUT: onboarding krever at produsenten bekrefter status som **næringsdrivende** (egenerklæring, logget med tidsstempel); statusen bæres til varekortet («Selges av [næringsdrivende]») slik at forbrukeren får riktig vern-informasjon per vare.
OPPRETT/ENDRE: apps/web/app/portal/onboarding/page.tsx (egenerklæring-steg), packages/core (lagring/flagg + eksponering til varekort), scripts/verify-WEB-T42.js.
SCOPE-LÅS: KUN egenerklæring + logging + visning. IKKE registerverifikasjon (Brreg dekkes av T15).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T42.js: onboarding kan ikke fullføres uten næringsdrivende-bekreftelse; bekreftelsen logges (tidsstempel); flagg tilgjengelig for varekort. Exit 0 kun hvis alle.
ARGUS-MÅL: "Produsent bekrefter næringsdrivende-status i onboarding (logget); status bæres til varekort (angrl. §9a)"
