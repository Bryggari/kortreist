# WEB-T08 — Offentlig sporingsside SSR (/sporing/[sporings_id]) + JSON-LD (curl-bar)
INPUT: §5 (chain-of-custody), §8; lib/qr.ts (deterministisk); §17.
OUTPUT: offentlig sporingsside: opphav, historie, append-only kjede (pakket→i bil→levert/mottatt) m/ tid/sted, kjølekjede, kart. Full JSON-LD. QR løses hit.
OPPRETT/ENDRE: apps/web/app/sporing/[sporings_id]/page.tsx, packages/core/jsonld (sporing), scripts/verify-WEB-T08.js.
SCOPE-LÅS: KUN lesing av sporing. IKKE skriving av poster (skjer i app/portal).
EVIDENSKRAV: E3 (sporing er audit-kritisk; determinisme bevises).
SELV-VERIFISERING: verify-WEB-T08.js: curl gir hele kjeden i rekkefølge (tid_server-sortert) i rå HTML + gyldig JSON-LD; QR-URL for sporings_id er identisk over to kall og matcher lib/qr.ts. Exit 0 kun hvis kjede curl-lesbar + QR deterministisk.
ARGUS-MÅL: "Sporingsside er curl-lesbar med komplett append-only kjede + JSON-LD, og QR er deterministisk fra sporings_id"
