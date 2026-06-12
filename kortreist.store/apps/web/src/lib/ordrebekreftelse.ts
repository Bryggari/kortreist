// Re-eksportflate (MOB-T13, §P6 — samme mønster som lib/kjop-igjen.ts og
// lib/favoritt.ts): varig medium-motoren (WEB-T43 sendOrdrebekreftelse) bor
// i @kortreist/core og deles av web (api/vipps/retur, api/ordre/bekreftelse)
// og mobil (/ordre/[id]). Ingen lokal logikk her.
export * from "@kortreist/core/epost/send-ordrebekreftelse";
