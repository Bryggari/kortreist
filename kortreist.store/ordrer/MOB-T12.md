# MOB-T12 — Min side: ordrehistorikk + «kjøp igjen» + favoritter/handleliste
INPUT: spec/07 (§P3.1); web T21 (ordrehistorikk + kjøp-igjen), T22 (favoritter); verifisert: mobil `(tabs)/min-side` delvis.
OUTPUT:
  - Ordrehistorikk fra basen (RLS), med «kjøp igjen» som re-legger samme varer i den delte kurven via RPC.
  - Favoritter/handleliste persistert i basen (RLS) — følger på tvers av kanaler; «legg favoritt i kurv».
  - Bruk core-funksjoner web bruker (kjop-igjen, favoritt), ikke ny logikk.
OPPRETT/ENDRE: apps/mobil/app/(tabs)/min-side.tsx + undersider (ordrer, favoritter), apps/mobil/components/ui/HjerteToggle (native), scripts/verify-MOB-T12.js.
SCOPE-LÅS: KUN min side. IKKE ordrebekreftelse-side (T13).
EVIDENSKRAV: E2 (kjøp-igjen skriver kurv via RPC — bekreft idempotens).
SELV-VERIFISERING: verify-MOB-T12.js: ordrehistorikk viser brukerens ordrer (RLS A≠B); kjøp-igjen legger varer i delt kurv via RPC; favoritt persisterer etter relogin og synlig vei til kurv. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil Min side viser RLS-ordrehistorikk, kjøp-igjen mot delt kurv og base-persisterte favoritter, i paritet med web"
