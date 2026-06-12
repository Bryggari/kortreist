# MOB-T09 — Kurv-paritet + cross-channel-kurv (samme RLS-kurv som agent/web)
INPUT: spec/07 (§P2, §P5); web T10 (mikset kurv, reservasjon TTL + rad-lås); RPC legg_i_kurv/oppdater_kurv_mengde/fjern_fra_kurv/reserver_for_kurv/frigjor_utlopte_reservasjoner; verifisert: mobil `kurv/index` har inline logikk.
OUTPUT:
  - Mobil-kurv leser **samme `kurv`-rader** som web og agent for innlogget bruker (RLS) — ingen app-lokal kurv. Det agenten (apps/json N2) la i kurv vises umiddelbart i appen.
  - Reservasjon med felles TTL: appen viser resterende tid fra basen, starter ikke ny klokke; utløp via `frigjor_utlopte_reservasjoner`.
  - All kurv-mutasjon via eksisterende RPC; totaler ferdigberegnet i core.
OPPRETT/ENDRE: apps/mobil/app/kurv/** + (tabs)/kurv.tsx (bytt inline mot core/RPC), scripts/verify-MOB-T09.js.
SCOPE-LÅS: KUN kurv + reservasjon. IKKE checkout-gater (T10), IKKE handoff-lenke-transport (T11).
EVIDENSKRAV: E3 (kurv/reservasjon/atomisitet).
SELV-VERIFISERING: verify-MOB-T09.js: vare lagt i kurv via RPC som «agent» (annen kanal, samme bruker) vises i mobil-kurv uten ny skriv; TTL vist fra DB (ikke app-klokke); dobbel mutasjon = idempotent effekt via RPC; totaler = core. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil-kurv er den delte RLS-kurven: det agenten/web la i kurv vises i appen med felles reservasjon-TTL og core-totaler, uten app-lokal logikk"
