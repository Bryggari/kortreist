# MOB-T02 — parti_id som kanonisk vare-ID (rute + navigasjon + tilstand)
INPUT: spec/07 (§P4); spec/06 §M5 (stabil parti_id); web-referanse `/vare/[parti_id]`; verifisert: mobil bruker `/vare/[produkt_id]` og grupperer/lenker på produkt.
OUTPUT:
  - Migrer vareruten `app/vare/[produkt_id].tsx` → `app/vare/[parti_id].tsx`; param, query og navigasjon bærer `parti_id`.
  - Katalogen kan fortsatt gruppere visuelt på produkt, men hver lenke/handling/tilstand (kurv, favoritt, anmeldelse, handoff) refererer kanonisk `parti_id` — paritet med web og agent-feed.
  - Oppdater alle interne `router.push`/`href` og dyplenke-mål til `parti_id`.
OPPRETT/ENDRE: apps/mobil/app/vare/** (rename + param), apps/mobil/app/katalog/** (lenking på parti_id), ev. komponenter som bygger vare-lenker, scripts/verify-MOB-T02.js.
SCOPE-LÅS: KUN ID-/rute-kanonisering. IKKE ny vareside-innhold (T07), IKKE katalog-berikelse (T05).
EVIDENSKRAV: E2 (rute/param, ingen atomisitet).
SELV-VERIFISERING: verify-MOB-T02.js: ingen rest av `[produkt_id]`-rute eller `produkt_id`-baserte vare-lenker; vare-navigasjon resolver mot eksisterende parti; deep link `kortreist://vare/<parti_id>` åpner riktig vare. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil bruker parti_id som kanonisk vare-ID i rute, navigasjon og tilstand, i paritet med web/agent"
