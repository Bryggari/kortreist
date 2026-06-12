// sortering.ts — MOB-T06: katalog-sortering i paritet med web /butikk
// (WEB-T27, funksjonsspec §3.2/§4.1). SAMME verdiliste som webs
// SorteringsVelger (SORTERINGER) og SAMME komparatorer som webs
// app/butikk/page.tsx: avstand (core-haversine-kart, manglende avstand
// sist), sted (hentested-fallback, nb-collation), produsent (alfabetisk →
// sammenhengende klynger), pris (pris_grunnlag stigende). Deterministisk
// sekundærnøkkel = basisordenen (produktnavn nb, parti-id) — identisk `tie`
// som web. Uten sortering gjelder dagens T05-orden (kjøpbare først, stabil
// sort) — også det web-paritet.
//
// Modulen er REN (ingen react-native-import): verify-MOB-T06 transpilerer og
// kjører NØYAKTIG denne kodeveien mot seed og sammenligner rekkefølgen med
// servert web-HTML. Avstands-KARTET beregnes av kalleren med core avstandKm/
// senterpunktFor (lat/lon avledet i core fra `lokasjon_geo` — aldri egne
// kolonner, T25/§18.3).

import { type BeriketParti, kjopbarMengde } from "@kortreist/core/domene";

/** Samme gyldige verdier som webs SorteringsVelger (paritetsanker). */
export const SORTERINGER = ["avstand", "sted", "produsent", "pris"] as const;
export type Sortering = (typeof SORTERINGER)[number];

/** Chip-etiketter — samme tekster som webs SorteringsVelger. */
export const SORTERING_ETIKETT: Record<Sortering, string> = {
	avstand: "Avstand",
	sted: "Sted",
	produsent: "Produsent",
	pris: "Pris",
};

/**
 * Hentested for visning/nærhet: parti.hentested når satt (T31-felt), ellers
 * produsentens sted — samme `stedFor`-fallback som web /butikk.
 */
export function stedFor(b: BeriketParti): string {
	return b.parti.hentested || b.produsent.sted;
}

/**
 * Sorter katalogen slik web /butikk gjør. `sortering` undefined = dagens
 * T05-orden (kjøpbare først). `avstander` er core-beregnet kart
 * parti_id → km; partier uten avstand sorteres sist (Infinity — ærlig:
 * ukjent posisjon er ikke nær).
 */
export function sorterPartier(
	liste: readonly BeriketParti[],
	sortering: Sortering | undefined,
	avstander: ReadonlyMap<string, number>,
): BeriketParti[] {
	// Deterministisk sekundærnøkkel = basisordenen (produktnavn nb, parti-id).
	const tie = (a: BeriketParti, b: BeriketParti) =>
		a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
		a.parti.id.localeCompare(b.parti.id);

	if (!sortering) {
		// Dagens orden (T05): tilgjengelige først, deretter utsolgte
		// (stabil sort bevarer navn-orden) — identisk med webs else-gren.
		return [...liste].sort(
			(a, b) =>
				Number(kjopbarMengde(b.parti) > 0) - Number(kjopbarMengde(a.parti) > 0),
		);
	}

	return [...liste].sort((a, b) => {
		switch (sortering) {
			case "avstand":
				return (
					(avstander.get(a.parti.id) ?? Number.POSITIVE_INFINITY) -
						(avstander.get(b.parti.id) ?? Number.POSITIVE_INFINITY) || tie(a, b)
				);
			case "sted":
				return stedFor(a).localeCompare(stedFor(b), "nb") || tie(a, b);
			case "produsent":
				return (
					a.produsent.navn.localeCompare(b.produsent.navn, "nb") || tie(a, b)
				);
			default:
				return a.parti.pris_grunnlag - b.parti.pris_grunnlag || tie(a, b);
		}
	});
}
