// parti.ts (web-kanal) — WEB-T16/MOB-T01: Hendelse A (pakk→signer) er
// promotert til core-rot (@kortreist/core/parti, spec/07 §P1b/§P6:
// kjerne-i-rot) — klienten kommer inn som parameter, så web og mobil deler
// samme vei mot den eksisterende atomiske RPC-en pakk_signer_hendelse_a_v2
// (0011/0004). Kun re-eksport her, slik at web-importflaten `@/lib/parti`
// forblir stabil.
export * from "@kortreist/core/parti";
