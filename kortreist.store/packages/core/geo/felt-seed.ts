// felt-seed.ts — WEB-T25/T29: pilotfeltet «Larvik/iVekst» på Insert-form for
// `nedslagsfelt`-tabellen (0016). Verdiene er forankret i repoet:
//   - navn/partner/region/kommuner/postnr-prefiks: samme Larvik-rad som
//     T31-verifiseringen etablerte mot DB-hjemmet
//     (scripts/verify-WEB-T31.js: 'Larvik', 'iVekst', 'Vestfold',
//     '{Larvik}', '{32}').
//   - postnr-prefiks «32» dekker seed-produsenten Huseby Gård,
//     «… 3280 Tjølling» (supabase/seed.sql).
//   - senterpunkt (T29, grense-form 2 i 0016): «Larvik torg» — eneste
//     sentrums-koordinat forankret i repoet: web-mockens Larvik-klynge
//     (packages/core/web/data.ts: hentested «REKO Larvik — Larvik torg»,
//     hentested_lat 59.054 / hentested_lon 10.029; samme punkt som
//     mock-produsenten med sted «Larvik», lat 59.054 / lon 10.029).
//     EWKT-form (lon lat) — gyldig PostGIS geography-input både i SQL-cast
//     ('…'::geography i supabase/seed.sql) og via PostgREST.
//   - radius_km = 35 (T29-avledning, dokumentert — ingen web-oppslag):
//     minste hele 5 km-multiplum som dekker ALLE seedede klyngepunkter fra
//     mocken, målt med haversine (geo/avstand.ts, R = 6371.0088) fra
//     senterpunktet: Tjølling 5,15 km; Stavern 5,90 km; Helgeroa 12,01 km;
//     Kvelde 19,86 km; Hvarnes 30,11 km (maks) → 35 km. Dermed holder
//     ordrekravet «avstand kjøper (Larvik sentrum) → hentested < feltradius»
//     for alle seed-hentesteder.
//
// supabase/seed.sql seeder Larvik-raden fra denne konstanten (T29,
// scripts/generer-seed-sql.js transpilerer og leser den — ingen verdi-
// duplikat), slik at core-seed og DB-seed ikke kan drifte hver sin vei. Der
// raden alt finnes i DB, er DB-raden sannheten — verify-WEB-T25/T29
// sammenligner den mot denne konstanten.

import type { TablesInsert } from "../db.types";

/**
 * Larvik/iVekst-pilotens felt-rad (Kopano-partner-modellen, kanon §18.3).
 * KUN for seeding (T29) og verifisering: runtime-oppdagelse (byTilFelt,
 * produsenterIFelt, regionFor) leser ALLTID felt fra `nedslagsfelt`-tabellen
 * — aldri fra denne konstanten.
 */
export const LARVIK_FELT_SEED = {
	navn: "Larvik",
	kopano_partner: "iVekst",
	region: "Vestfold",
	// Stedslisten feltet dekker (byTilFelt-oppslag, 0016 form 1): kommunen
	// Larvik + klyngestedene fra web-mocken — mockens egne tekster plasserer
	// alle i Larvik («Tjølling, Larvik», «Kvelde, Larvik», «Hvarnes, Larvik»,
	// «Brunlanesheia ved Helgeroa», Stavern/REKO Larvik). En kjøper som
	// skriver et av disse stedene i /velg-sted skal løses til feltet, og
	// seed-produsentenes `sted`-verdier (T29) skal byTilFelt → Larvik.
	kommuner: ["Larvik", "Tjølling", "Stavern", "Kvelde", "Hvarnes", "Helgeroa"],
	postnr_prefiks: ["32"],
	senterpunkt: "SRID=4326;POINT(10.029 59.054)",
	radius_km: 35,
} satisfies TablesInsert<"nedslagsfelt">;
