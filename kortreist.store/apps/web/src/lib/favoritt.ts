// favoritt.ts (web-kanal) — WEB-T22/MOB-T01/MOB-T12: favoritter/handleliste.
// Handleliste-REGLENE (erTilgjengelig, velgHandlelisteParti — samme
// tilgjengelig-definisjon som katalog-RLS-policyen 0006) OG selve
// transporten (hentFavorittSett/settFavorittStatus mot favoritt-tabellen
// (0027) under RLS) er promotert til core-rot (@kortreist/core/favoritt,
// spec/07 §P1b/§P6: kjerne-i-rot) og re-eksporteres/delegeres her. Denne
// fila beholder KUN web-kanalens lag: browser-Supabase-klienten og
// sidelast-cachen (én spørring uansett antall varekort).

import {
	type FavorittSett,
	type FavorittType,
	hentFavorittSett,
	settFavorittStatus,
} from "@kortreist/core/favoritt";
import { lagSupabaseBrowserKlient } from "@/lib/supabase-ssr";

// Delte regler fra core-rot — samme flate som før (tsc uendret).
export {
	erTilgjengelig,
	type FavorittSett,
	type FavorittType,
	type HandlelisteParti,
	velgHandlelisteParti,
} from "@kortreist/core/favoritt";

// ------------------------------------------------------------------
// Klient-API (Client Components)
// ------------------------------------------------------------------

// Delt promise per sidelast: 24 varekort på /butikk gir ÉN favoritt-spørring.
// Nullstilles ved feil (neste interaksjon prøver på nytt) og ved full
// sidelast (login/logout er form-POST → 303 → ny JS-runtime).
let cache: Promise<FavorittSett | null> | null = null;

/**
 * Mine favoritter som id-sett, eller null når ingen sesjon finnes (ikke
 * innlogget). RLS garanterer at settet kun inneholder egne rader.
 */
export function hentMineFavoritter(): Promise<FavorittSett | null> {
	if (!cache) {
		cache = hentFavorittSett(lagSupabaseBrowserKlient()).catch((feil) => {
			cache = null; // ikke cache feil — neste kall prøver igjen
			throw feil;
		});
	}
	return cache;
}

/**
 * Slå favoritt av/på for innlogget bruker — core-transporten
 * (settFavorittStatus) eier insert/delete + 23505-idempotensen; her bindes
 * den til browser-klienten og sidelast-cachen holdes i synk.
 */
export async function settFavoritt(
	type: FavorittType,
	malId: string,
	skalVaereFavoritt: boolean,
): Promise<void> {
	await settFavorittStatus(
		lagSupabaseBrowserKlient(),
		type,
		malId,
		skalVaereFavoritt,
	);
	// Hold sidelast-cachen i synk så nye toggles/mounts ser riktig tilstand.
	const sett = await cache;
	if (sett) {
		if (skalVaereFavoritt) sett[type].add(malId);
		else sett[type].delete(malId);
	}
}
