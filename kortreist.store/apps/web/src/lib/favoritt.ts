// favoritt.ts (web-kanal) — WEB-T22/MOB-T01: favoritter/handleliste.
// Handleliste-REGLENE (erTilgjengelig, velgHandlelisteParti — samme
// tilgjengelig-definisjon som katalog-RLS-policyen 0006) er promotert til
// core-rot (@kortreist/core/favoritt, spec/07 §P1b/§P6: kjerne-i-rot) og
// re-eksporteres her. Denne fila beholder KUN web-kanalens transport:
// lesing/skriving av favoritt-tabellen (0027) via browser-Supabase-klienten
// under RLS, med sidelast-cache (én spørring uansett antall varekort).

import type { FavorittSett, FavorittType } from "@kortreist/core/favoritt";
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
		cache = lastFavoritter().catch((feil) => {
			cache = null; // ikke cache feil — neste kall prøver igjen
			throw feil;
		});
	}
	return cache;
}

async function lastFavoritter(): Promise<FavorittSett | null> {
	const sb = lagSupabaseBrowserKlient();
	const {
		data: { session },
	} = await sb.auth.getSession();
	if (!session) return null;
	const res = await sb.from("favoritt").select("produkt_id, produsent_id");
	if (res.error) {
		throw new Error(`Kunne ikke laste favoritter: ${res.error.message}`);
	}
	const sett: FavorittSett = { produkt: new Set(), produsent: new Set() };
	for (const rad of res.data ?? []) {
		if (rad.produkt_id) sett.produkt.add(rad.produkt_id);
		if (rad.produsent_id) sett.produsent.add(rad.produsent_id);
	}
	return sett;
}

/**
 * Slå favoritt av/på for innlogget bruker. Skriver direkte mot favoritt-
 * tabellen under RLS (kun egne rader); bruker_id settes av kolonne-default
 * gjeldende_bruker_id() i DB — klienten sender den aldri. Duplikat-insert
 * (23505, allerede favoritt) behandles som suksess (toggle-idempotens).
 * Kaster ved andre feil — kalleren reverterer optimistisk tilstand.
 */
export async function settFavoritt(
	type: FavorittType,
	malId: string,
	skalVaereFavoritt: boolean,
): Promise<void> {
	const sb = lagSupabaseBrowserKlient();
	const kolonne = type === "produkt" ? "produkt_id" : "produsent_id";
	if (skalVaereFavoritt) {
		const res = await sb
			.from("favoritt")
			.insert(
				type === "produkt" ? { produkt_id: malId } : { produsent_id: malId },
			);
		if (res.error && res.error.code !== "23505") {
			throw new Error(`Kunne ikke lagre favoritt: ${res.error.message}`);
		}
	} else {
		const res = await sb.from("favoritt").delete().eq(kolonne, malId);
		if (res.error) {
			throw new Error(`Kunne ikke fjerne favoritt: ${res.error.message}`);
		}
	}
	// Hold sidelast-cachen i synk så nye toggles/mounts ser riktig tilstand.
	const sett = await cache;
	if (sett) {
		if (skalVaereFavoritt) sett[type].add(malId);
		else sett[type].delete(malId);
	}
}
