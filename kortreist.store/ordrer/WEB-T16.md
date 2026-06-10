# WEB-T16 — Registrer parti + pakk→signer Hendelse A (atomisk) fra web
INPUT: §4 (backbone, RETTET v2), §3 (Parti/Sporingspost), §14-R1; eksisterende RPC (0004_pakk_signer, 0011_pakk_signer_v2).
OUTPUT: web-flyt: velg/opprett produkt → klasse(1/2)/mengde/holdbarhet/pris → pakk(kjøl-sone) → signer → viser de 5 genererte artefaktene. Kaller eksisterende atomiske RPC (Hendelse A), ingen ny logikk. Foto-først opprett.
OPPRETT/ENDRE: apps/web/app/portal/parti/ny/page.tsx, apps/web/lib/parti.ts (RPC-kall via core), scripts/verify-WEB-T16.js.
SCOPE-LÅS: KUN Hendelse A via eksisterende RPC. IKKE betaling/Hendelse B, IKKE EHF. Eksterne sideeffekter forbudt i transaksjonen.
EVIDENSKRAV: E3 (atomisitet).
SELV-VERIFISERING: verify-WEB-T16.js: normal signer fra web → parti + sporingspost + merking + HACCP + bilag-mal finnes; indusert feil i ett ledd → INGEN artefakter persistert (full rollback); QR deterministisk. Exit 0 kun hvis alle artefakter-eller-rollback + determinisme.
ARGUS-MÅL: "Web kaller eksisterende pakk→signer-RPC: Hendelse A er atomisk (rollback ved feil) og QR deterministisk"
