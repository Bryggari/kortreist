// index.ts — @kortreist/core/geo (WEB-T25): nedslagsfelt-modell og
// geo-avledninger som CORE-LOGIKK OPPÅ DB-HJEMMET (0016/WEB-T31, kanon
// §18.3). Felt/region leses fra `nedslagsfelt`-tabellen, lat/lon avledes fra
// `lokasjon_geo`, avstand beregnes her — ÉN kopi delt av apps/mobil og
// apps/web. Ingen UI, ingen klient: rene funksjoner over DB-rader.

// §18.3 (e): lat/lon + hentested_lat/lon avledes av lokasjon_geo med ÉN
// parser (hex-EWKB → {lat, lon}) — re-eksportert hit som geo-flatens
// kanoniske avledning. Lagres aldri som egne kolonner.
export { lokasjonTilLatLon } from "../web/db";
export { avstandKm, JORDRADIUS_KM } from "./avstand";
export { LARVIK_FELT_SEED } from "./felt-seed";
export {
	byTilFelt,
	type Nedslagsfelt,
	type ProdusentIFeltRef,
	produsenterIFelt,
	punktIFelt,
	regionFor,
	senterpunktFor,
} from "./nedslagsfelt";
