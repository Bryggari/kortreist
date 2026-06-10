# WEB-T30 — Forside: «lokale bønder i ditt nedslagsfelt»-seksjon
INPUT: funcspec §3.0/§3.1 (forside); byggespec §10; region-cookie (T26); core/geo (T25); design-kanon §5 (ingen karusell).
OUTPUT: forsiden løfter geografi: hvis felt valgt → «Lokale bønder i {felt}» med produsent-kort fra feltet + utvalgte partier fra feltet; hvis ikke valgt → CTA «Velg din by» (→ T26-flyt). Posisjon (matsvinn→ressurs) + proveny-løfte beholdt. Organization JSON-LD. Ingen karusell, paginering/«se alle» → /butikk.
OPPRETT/ENDRE: apps/web/src/app/page.tsx, apps/web/src/components/LokaleBonder.tsx, scripts/verify-WEB-T30.js.
SCOPE-LÅS: KUN forside-seksjon + geografi-CTA. IKKE katalog (T27), IKKE region-velger-komponent (T26 leveres). Ingen karusell.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T30.js: uten felt → forside-curl viser «Velg din by»-CTA; med felt=Larvik → curl viser «Lokale bønder i Larvik» + ≥1 produsent fra feltet; ingen produsent utenfor felt; Organization JSON-LD validerer; ingen karusell-markør. Exit 0 kun hvis alle.
ARGUS-MÅL: "Forsiden gjør geografi fremtredende: viser lokale bønder i valgt nedslagsfelt, eller ber om by hvis ikke valgt — uten karusell, server-rendret"
