// avstand.ts — WEB-T25: storsirkel-avstand (haversine) i km.
// Ren funksjon uten I/O — del av geo-modellen oppå DB-hjemmet (kanon §18.3:
// avledninger av eksisterende DB-data bor i core, i ÉN kopi delt app+web).

/**
 * Jordas middelradius i km (IUGG) — samme sfære som PostGIS bruker for
 * `ST_Distance(…, use_spheroid := false)` (6 371 008,8 m). Felles konstant
 * gjør core-avstand og DB-avstand sammenlignbare i verifisering.
 */
export const JORDRADIUS_KM = 6371.0088;

/**
 * Haversine-avstand i km mellom to WGS84-punkter gitt i grader:
 *   a = sin²(Δφ/2) + cosφ₁·cosφ₂·sin²(Δλ/2)
 *   d = 2R·asin(min(1, √a))
 * (min(1, …) verner asin mot flyttall-avrunding ved antipodale punkter.)
 * Avvik mot sfæroide (PostGIS-default) er < 0,5 % — godt innenfor behovet
 * for felt-/hentested-avstander (§4.1: «hentested/avstand» på varekort).
 */
export function avstandKm(
	lat1: number,
	lon1: number,
	lat2: number,
	lon2: number,
): number {
	const rad = Math.PI / 180;
	const dLat = (lat2 - lat1) * rad;
	const dLon = (lon2 - lon1) * rad;
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
	return 2 * JORDRADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}
