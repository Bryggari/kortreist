// favoritt.ts (core-rot) — favoritter/handleliste-regler (WEB-T22,
// funksjonsspec §3.2). Promotert fra apps/web/src/lib/favoritt.ts (MOB-T01,
// spec/07 §P1b/§P6: kjerne-i-rot): reglene er plattformnøytrale og deles av
// alle tre skall. Kanal-transporten (browser-klient + sidelast-cache på web)
// bor i apps/web/src/lib/favoritt.ts.
//
// «Tilgjengelig» bruker SAMME definisjon som katalog-RLS-policyen
// parti_select_offentlig_katalog (0006): status = 'pakket' og kjøpbar mengde
// (tilgjengelig − reservert) > 0. Valget av ETT parti per favoritt-produkt er
// deterministisk: kortest holdbarhet først (svinn-først, nulls sist),
// deretter laveste id.

import { kjopbarMengde } from "./domene";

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
