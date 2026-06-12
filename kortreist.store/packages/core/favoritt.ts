// favoritt.ts (core-rot) — favoritter/handleliste-regler (WEB-T22,
// funksjonsspec §3.2). Promotert fra apps/web/src/lib/favoritt.ts (MOB-T01,
// spec/07 §P1b/§P6: kjerne-i-rot): reglene er plattformnøytrale og deles av
// alle tre skall. Fra MOB-T12 bor også selve favoritt-TRANSPORTEN her
// (hentFavorittSett/settFavorittStatus — lesing/skriving av favoritt-
// tabellen (0027) under RLS), med klienten inn som parameter (web:
// browser-klient; mobil: AsyncStorage-klient) — samme mønster som kurv.ts.
// Kanal-laget (sidelast-cache på web, skjerm-tilstand på mobil) bor i
// skallene.
//
// «Tilgjengelig» bruker SAMME definisjon som katalog-RLS-policyen
// parti_select_offentlig_katalog (0006): status = 'pakket' og kjøpbar mengde
// (tilgjengelig − reservert) > 0. Valget av ETT parti per favoritt-produkt er
// deterministisk: kortest holdbarhet først (svinn-først, nulls sist),
// deretter laveste id.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./db.types";
import { kjopbarMengde } from "./domene";

type Klient = SupabaseClient<Database>;

export type FavorittType = "produkt" | "produsent";

export type FavorittSett = {
	produkt: Set<string>;
	produsent: Set<string>;
};

/** Minimumsfeltene reglene trenger fra en parti-rad. */
export type HandlelisteParti = {
	id: string;
	produkt_id: string;
	status: string;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	holdbarhet: string | null;
};

/**
 * Tilgjengelig = samme definisjon som katalog-RLS-policyen
 * parti_select_offentlig_katalog (0006): pakket og kjøpbar mengde > 0.
 */
export function erTilgjengelig(
	p: Pick<
		HandlelisteParti,
		"status" | "mengde_tilgjengelig" | "mengde_reservert"
	>,
): boolean {
	return p.status === "pakket" && kjopbarMengde(p) > 0;
}

/**
 * Velg ETT parti per favoritt-produkt, deterministisk: kortest holdbarhet
 * først (svinn-først; null/ukjent holdbarhet sist), deretter laveste id.
 * Returnerer null når ingen av partiene er tilgjengelige.
 */
export function velgHandlelisteParti<T extends HandlelisteParti>(
	partier: readonly T[],
): T | null {
	const kandidater = partier.filter(erTilgjengelig);
	if (kandidater.length === 0) return null;
	return kandidater.reduce((beste, p) => {
		const bh = beste.holdbarhet;
		const ph = p.holdbarhet;
		if (bh === ph) return p.id < beste.id ? p : beste;
		if (ph === null) return beste;
		if (bh === null) return p;
		return ph < bh ? p : beste;
	});
}

// ------------------------------------------------------------------
// Transport (alle kanaler — klienten inn som parameter, RLS avgjør)
// ------------------------------------------------------------------

/**
 * Innlogget brukers favoritter som id-sett, eller null når ingen sesjon
 * finnes (ikke innlogget). RLS (0027) garanterer kun egne rader.
 */
export async function hentFavorittSett(
	supabase: Klient,
): Promise<FavorittSett | null> {
	const {
		data: { session },
	} = await supabase.auth.getSession();
	if (!session) return null;
	const res = await supabase
		.from("favoritt")
		.select("produkt_id, produsent_id");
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
export async function settFavorittStatus(
	supabase: Klient,
	type: FavorittType,
	malId: string,
	skalVaereFavoritt: boolean,
): Promise<void> {
	const kolonne = type === "produkt" ? "produkt_id" : "produsent_id";
	if (skalVaereFavoritt) {
		const res = await supabase
			.from("favoritt")
			.insert(
				type === "produkt" ? { produkt_id: malId } : { produsent_id: malId },
			);
		if (res.error && res.error.code !== "23505") {
			throw new Error(`Kunne ikke lagre favoritt: ${res.error.message}`);
		}
	} else {
		const res = await supabase.from("favoritt").delete().eq(kolonne, malId);
		if (res.error) {
			throw new Error(`Kunne ikke fjerne favoritt: ${res.error.message}`);
		}
	}
}
