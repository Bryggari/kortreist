// agent/resolve.ts — navn/fritekst → kanonisk parti_id (WEB-T49, spec/06
// §M2/§M6). Serveren — ikke modellen — resolverer entiteter: et entydig
// treff gir kanonisk parti_id; ved tvetydighet returneres et
// DISAMBIGUERINGS-SETT, aldri et gjett (§M6 «Resolve»). Ren utvalgslogikk
// over de ferdigberegnede agent-postene (./lesing tilFlatVarePost) — ingen
// ny domenelogikk, ingen ny tilgang (samme katalog-RLS som alle kanaler).
//
// Deterministisk matching (ingen sannsynlighetsgjetting):
//   1. parti_id direkte (uuid i søket) → entydig.
//   2. Eksakt tittel-match (case-insensitiv, normalisert whitespace) —
//      nøyaktig én → entydig; flere (samme navn fra to produsenter) →
//      tvetydig sett.
//   3. AND-tokenmatch: HVERT søkeord må finnes i varens søkbare tekst
//      (tittel + kategori-etikett + produsentnavn/-sted + klasse-etikett).
//      Nøyaktig én kandidat → entydig; flere → tvetydig; ingen →
//      ingen_treff.
// Kandidatlisten er deterministisk sortert (tittel, parti_id — ren
// kodepunkt-sammenligning, ikke locale-avhengig).

import type { FlatVarePost } from "./lesing";

/** Maks kandidater i et disambiguerings-sett (token-budsjett, §M3-gulvet). */
export const RESOLVE_MAKS_KANDIDATER = 25;

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kompakt kandidat-post for disambiguering — nok til å velge, lite nok
 *  for et 8B-kontekstvindu (§M3). */
export type ResolveKandidat = {
	parti_id: string;
	tittel: string;
	produsent_navn: string;
	produsent_sted: string;
	kategori_etikett: string;
	kvalitetsklasse_etikett: string;
	pris_inkl_mva: number;
	valuta: "NOK";
	salgsenhet: string;
	tilgjengelig: number;
	kjops_url: string;
};

export type ResolveResultat =
	| {
			status: "entydig";
			/** Hva som gjorde treffet entydig — data, ikke prosa-forklaring. */
			treff_grunnlag: "parti_id" | "eksakt_tittel" | "entydig_tekstmatch";
			parti_id: string;
			vare: FlatVarePost;
	  }
	| {
			status: "tvetydig";
			melding: string;
			antall_kandidater: number;
			kandidater: ResolveKandidat[];
	  }
	| {
			status: "ingen_treff";
			melding: string;
			sok: string;
	  };

function normaliser(tekst: string): string {
	return tekst.toLowerCase().replace(/\s+/g, " ").trim();
}

function sokbarTekst(v: FlatVarePost): string {
	return normaliser(
		[
			v.tittel,
			v.kategori_etikett,
			v.produsent_navn,
			v.produsent_sted,
			v.produsent_region,
			v.kvalitetsklasse_etikett,
		]
			.filter(Boolean)
			.join(" "),
	);
}

function tilKandidat(v: FlatVarePost): ResolveKandidat {
	return {
		parti_id: v.parti_id,
		tittel: v.tittel,
		produsent_navn: v.produsent_navn,
		produsent_sted: v.produsent_sted,
		kategori_etikett: v.kategori_etikett,
		kvalitetsklasse_etikett: v.kvalitetsklasse_etikett,
		pris_inkl_mva: v.pris_inkl_mva,
		valuta: v.valuta,
		salgsenhet: v.salgsenhet,
		tilgjengelig: v.tilgjengelig,
		kjops_url: v.kjops_url,
	};
}

/** Deterministisk sortering: tittel (kodepunkter), så parti_id. */
function sorterKandidater(varer: FlatVarePost[]): FlatVarePost[] {
	return [...varer].sort((a, b) => {
		if (a.tittel < b.tittel) return -1;
		if (a.tittel > b.tittel) return 1;
		return a.parti_id < b.parti_id ? -1 : a.parti_id > b.parti_id ? 1 : 0;
	});
}

function tvetydig(treff: FlatVarePost[], sok: string): ResolveResultat {
	const sortert = sorterKandidater(treff);
	return {
		status: "tvetydig",
		melding: `«${sok}» matcher ${treff.length} varer. Velg riktig kandidat og bruk dens parti_id.`,
		antall_kandidater: treff.length,
		kandidater: sortert.slice(0, RESOLVE_MAKS_KANDIDATER).map(tilKandidat),
	};
}

/**
 * Resolver fritekst mot katalogens ferdigberegnede poster. Ren funksjon —
 * IO (hentAgentKatalog) gjøres av kalleren, så resolve kan testes uten DB
 * og kanalen kan gjenbruke et allerede lastet katalog-svar.
 */
export function resolveVare(
	varer: readonly FlatVarePost[],
	sok: string,
): ResolveResultat {
	const normalisert = normaliser(sok);

	// 1. Direkte parti_id (uuid) — stabil kanonisk ID (§M5).
	if (UUID_REGEX.test(normalisert)) {
		const treff = varer.find((v) => v.parti_id.toLowerCase() === normalisert);
		if (treff) {
			return {
				status: "entydig",
				treff_grunnlag: "parti_id",
				parti_id: treff.parti_id,
				vare: treff,
			};
		}
		return {
			status: "ingen_treff",
			melding: `Ingen kjøpbar vare med parti_id «${sok}».`,
			sok,
		};
	}

	// 2. Eksakt tittel-match.
	const eksakte = varer.filter((v) => normaliser(v.tittel) === normalisert);
	if (eksakte.length === 1) {
		return {
			status: "entydig",
			treff_grunnlag: "eksakt_tittel",
			parti_id: eksakte[0].parti_id,
			vare: eksakte[0],
		};
	}
	if (eksakte.length > 1) return tvetydig(eksakte, sok);

	// 3. AND-tokenmatch over søkbar tekst.
	const tokener = normalisert.split(/[\s,;/]+/).filter((t) => t.length >= 2);
	if (tokener.length === 0) {
		return {
			status: "ingen_treff",
			melding: `Søket «${sok}» har ingen søkbare ord (minst 2 tegn).`,
			sok,
		};
	}
	const treff = varer.filter((v) => {
		const tekst = sokbarTekst(v);
		return tokener.every((t) => tekst.includes(t));
	});
	if (treff.length === 1) {
		return {
			status: "entydig",
			treff_grunnlag: "entydig_tekstmatch",
			parti_id: treff[0].parti_id,
			vare: treff[0],
		};
	}
	if (treff.length > 1) return tvetydig(treff, sok);

	return {
		status: "ingen_treff",
		melding: `Ingen varer i katalogen matcher «${sok}».`,
		sok,
	};
}
