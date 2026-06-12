# MOB-T08 — Anmeldelser: lese/skrive mot anmeldelse-tabellen + verifisert-kjøper-merke
INPUT: spec/07 (§P3.1); design-kanon §1/§3 (Vurdering ≥5, verifisert-kjøper-merke, vis ikke skjul <5,0); web T33; `anmeldelse`-tabell + RLS (WEB-T31, `verifisert_kjoper` utledet av ordrelinje, ikke fritt klient-flagg).
OUTPUT:
  - Les: vis snitt + antall (≥5 anmeldelser) på vare-/produsentside, verifisert-kjøper-merke.
  - Skriv: autentisert bruker som har kjøpt varen kan anmelde; `verifisert_kjoper` settes server-/DB-side fra ordrelinje, aldri av klienten.
OPPRETT/ENDRE: apps/mobil/app/vare/[parti_id].tsx (Vurdering-seksjon), ev. egen anmeld-skjerm, apps/mobil/components/ui/Vurdering.tsx (native paritet), scripts/verify-MOB-T08.js.
SCOPE-LÅS: KUN anmeldelser. Ingen ny atomisk logikk; skriv via samme vei som web.
EVIDENSKRAV: E3 (verifisert-kjøper-utledning = tilgang/integritet).
SELV-VERIFISERING: verify-MOB-T08.js: anmeldelse vises med snitt/antall/verifisert-merke; klient kan ikke sette `verifisert_kjoper` (forsøk avvises av RLS/DB); ikke-kjøper kan ikke skrive verifisert anmeldelse. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil leser/skriver anmeldelser med DB-utledet verifisert-kjøper-merke, i paritet med web og uten klient-satt flagg"
