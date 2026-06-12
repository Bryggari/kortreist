// kjop-igjen.ts (web-kanal) — WEB-T21/MOB-T12: «kjøp igjen». Regelen
// (kjopIgjen: RLS-lest ordre → varelinjer → katalog-tilgjengelighet →
// legg_i_kurv-RPC) er promotert til core-rot (@kortreist/core/kjop-igjen,
// spec/07 §P1b/§P6: kjerne-i-rot) og re-eksporteres her — samme flate som
// før (tsc uendret). Web-kanalens transport (route-handler med zod +
// samme-opphav + PRG) bor i /min-side/ordrer/kjop-igjen/route.ts.

export { type KjopIgjenUtfall, kjopIgjen } from "@kortreist/core/kjop-igjen";
