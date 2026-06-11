// nedslagsfelt.ts — WEB-T25: core-LOGIKK oppå DB-hjemmet `nedslagsfelt`
// (migrasjon 0016/WEB-T31, kanon §18.3). Region og felt-tilhørighet KOMMER
// FRA DB: alle funksjoner her er rene og opererer på rader lest fra
// `nedslagsfelt`-tabellen og `produsent.nedslagsfelt_id` (FK) — ingen
// parallell datamodell, ingen hardkodede felt-/kommunelister. Hvilken
// klient som leser radene er kanal-valg (G2); modellen er datakilde-nøytral.
//
// Grense-former (0016, nedslagsfelt_grense_definert-constraint):
//   form 1: administrative lister — kommuner[] / postnr_prefiks[] → `byTilFelt`
//   form 2: geometrisk — senterpunkt (geography) + radius_km     → `punktIFelt`

import type { Tables } from "../db.types";
// §18.3 (e): lat/lon avledes ALLTID av `lokasjon_geo`/geography — aldri egne
// kolonner, aldri to kodekopier. Parseren (hex-EWKB → {lat, lon}) bor i dag i
// core/web/db.ts (delt @kortreist/core-pakke, ren funksjon uten kanal-
// avhengigheter); geo-modulen gjenbruker den. Flytting av parser-hjemmet er
// utenfor T25-scope (scope-lås: eksisterende core-moduler røres ikke).
import { lokasjonTilLatLon } from "../web/db";
import { avstandKm } from "./avstand";

/**
 * Ett nedslagsfelt = én rad fra `nedslagsfelt`-tabellen. Genererte typer
 * (db.types, WEB-T32) er eneste type-sannhet — ingen håndskrevet feltliste.
 */
export type Nedslagsfelt = Tables<"nedslagsfelt">;

/** Minste produsent-form felt-funksjonene trenger: FK-en fra 0016. */
export type ProdusentIFeltRef = Pick<Tables<"produsent">, "nedslagsfelt_id">;

/** Navnenormalisering for kommune-/by-sammenligning (case/whitespace). */
function normaliser(verdi: string): string {
	return verdi.trim().toLowerCase();
}

/**
 * Finn nedslagsfeltet for en by/kommune ELLER et 4-sifret postnummer, blant
 * felt LEST fra `nedslagsfelt`-tabellen (sendes inn — aldri hardkodet her).
 *   - 4 sifre → matches mot `postnr_prefiks[]` (prefiks-match, 0016 form 1).
 *   - ellers  → matches mot `kommuner[]` (hele navn, case-/space-ufølsomt).
 * Grense-form 2 (senterpunkt + radius) kan ikke løse et NAVN uten geokoding
 * (ingen estimering) — bruk `punktIFelt` med koordinater for den formen.
 * Returnerer null når ingen felt dekker input (ærlig svar = oppdagelse
 * avgrenses, byggespec §10-invariant). Ved overlappende felt vinner første
 * treff i gitt rekkefølge — kall-stedet bestemmer sorteringen.
 */
export function byTilFelt(
	byEllerPostnr: string,
	felter: readonly Nedslagsfelt[],
): Nedslagsfelt | null {
	const input = normaliser(byEllerPostnr);
	if (!input) return null;
	if (/^\d{4}$/.test(input)) {
		return (
			felter.find((felt) =>
				felt.postnr_prefiks.some(
					(prefiks) =>
						prefiks.trim().length > 0 && input.startsWith(prefiks.trim()),
				),
			) ?? null
		);
	}
	return (
		felter.find((felt) =>
			felt.kommuner.some((kommune) => normaliser(kommune) === input),
		) ?? null
	);
}

/**
 * Produsentene som hører til ett felt — filtrert via FK
 * `produsent.nedslagsfelt_id` (0016 Del B). null-FK = ikke felt-plassert
 * ennå og er ALDRI med (samme regel som kolonnekommentaren i 0016: vises
 * ikke i felt-avgrenset oppdagelse).
 */
export function produsenterIFelt<P extends ProdusentIFeltRef>(
	felt: Pick<Nedslagsfelt, "id">,
	produsenter: readonly P[],
): P[] {
	return produsenter.filter((p) => p.nedslagsfelt_id === felt.id);
}

/**
 * Region for en produsent — UTLEDET av feltet
 * (produsent.nedslagsfelt_id → nedslagsfelt.region), aldri egen
 * produsent-kolonne (§18.3). Samme avledning som `produsent_katalog`-viewet
 * (0023) gjør DB-side; denne er core-paret for rader som ikke går via
 * viewet. null = ikke felt-plassert, ukjent felt-id, eller felt uten
 * regionnavn (ærlig fallback — ingen gjetting).
 */
export function regionFor(
	produsent: ProdusentIFeltRef,
	felter: readonly Nedslagsfelt[],
): string | null {
	if (!produsent.nedslagsfelt_id) return null;
	const felt = felter.find((f) => f.id === produsent.nedslagsfelt_id);
	return felt?.region ?? null;
}

/**
 * Feltets senterpunkt som {lat, lon} — avledet av `senterpunkt` (geography,
 * hex-EWKB over PostgREST/pg) via den ENE delte parseren. null når feltet
 * bruker administrativ grense (form 1) eller verdien ikke er et punkt.
 */
export function senterpunktFor(
	felt: Pick<Nedslagsfelt, "senterpunkt">,
): { lat: number; lon: number } | null {
	return lokasjonTilLatLon(felt.senterpunkt);
}

/**
 * Er et koordinat innenfor feltets GEOMETRISKE grense (0016 form 2:
 * senterpunkt + radius_km)? false når feltet ikke har komplett geometrisk
 * grense — da gjelder administrativ grense (form 1) via `byTilFelt`.
 */
export function punktIFelt(
	lat: number,
	lon: number,
	felt: Pick<Nedslagsfelt, "senterpunkt" | "radius_km">,
): boolean {
	const senter = senterpunktFor(felt);
	if (senter === null || felt.radius_km === null) return false;
	return avstandKm(lat, lon, senter.lat, senter.lon) <= felt.radius_km;
}
