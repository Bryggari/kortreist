# MOB-T13 — Ordrebekreftelse + status + QR ved henting + varig-medium-kobling
INPUT: spec/07 (§P3.1); design-kanon §5 (sporing/QR); web T13 (ordrebekreftelse + status + QR), T43 (e-post-ordrebekreftelse på varig medium).
OUTPUT:
  - Dedikert ordreside (paritet `/ordre/[id]`): status, linjer m/ per-linje `selger_av_rekord`, totaler fra core, QR ved henting (core `qr`).
  - Kobling til e-post-ordrebekreftelse på varig medium (T43-vei); appen utløser/viser, dupliserer ikke logikk.
OPPRETT/ENDRE: apps/mobil/app/ordre/[id].tsx (ny), apps/mobil/components/ui/** (QR-visning), scripts/verify-MOB-T13.js.
SCOPE-LÅS: KUN ordrebekreftelse/-status/QR. IKKE checkout-gater (T10).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-MOB-T13.js: ordreside viser status/linjer/totaler fra core + QR; varig-medium-bekreftelse utløses via felles vei (ikke app-lokal e-postlogikk); RLS: kun egen ordre synlig. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil viser ordrebekreftelse/status/QR fra core og utløser varig-medium-bekreftelse via felles vei, i paritet med web"
