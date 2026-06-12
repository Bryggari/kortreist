# MOB-T06 — Nedslagsfelt: region-velger (by→felt) + katalog-filter/sortering på avstand
INPUT: spec/07 (§P3.1); web T25 (core by→felt/avstand), T26 (region-velger + header-badge), T27 (filter/sortering); nedslagsfelt-tabell (WEB-T31) + core-logikk.
OUTPUT:
  - Region-velger-skjerm (paritet `/velg-sted`): bruker velger by → nedslagsfelt; valg lagres i basen (RLS) eller brukerprofil, ikke kun lokalt, så det følger på tvers av kanaler.
  - Header-/badge-indikasjon av valgt nedslagsfelt i appen.
  - Katalog-filter + sortering (avstand/sted/produsent) via core-avstand (lat/lon avledet i core fra `lokasjon_geo`, ikke egne kolonner — T25).
OPPRETT/ENDRE: apps/mobil/app/velg-sted/** (ny), apps/mobil/app/katalog/** (filter/sortering), apps/mobil/components/ui/** (RegionVelger/SorteringsVelger native), scripts/verify-MOB-T06.js.
SCOPE-LÅS: KUN nedslagsfelt + filter/sortering. IKKE samtykke-/cookie-klassifisering (web T44 er web-spesifikk; mobil-ekvivalent vurderes separat).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-MOB-T06.js: valg av by setter nedslagsfelt persistent (synlig etter relogin); avstandssortering gir samme rekkefølge som web for samme felt+seed; region-badge vises. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil lar bruker velge nedslagsfelt persistent og filtrere/sortere katalog på core-avstand, i paritet med web"
