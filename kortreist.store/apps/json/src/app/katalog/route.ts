// GET /katalog — hele den kjøpbare katalogen som flate, ferdigberegnede
// poster (WEB-T48, spec/06 §M2/§M5). SAMME katalog som app/web: core-
// spørringen hentBerikedePartier under samme anon-RLS (kanon §18.5/§19).
// Content-negotiation: application/json (default) = flate poster;
// application/ld+json = schema.org ItemList (samme data).
//
// Parametre (alle valgfrie, validert mot controlled vocabulary — ugyldig
// verdi gir maskinlesbar 400 med gyldige verdier, §M2 deterministisk feil):
//   ?felt=<nedslagsfelt-id> → avstand_km ferdig utregnet per vare
//   ?kategori=<enum>        → kategorifilter
//   ?klasse=A|B|E           → kanonisk kvalitetsklassefilter

import { itemListJsonLd } from "@kortreist/core/agent/jsonld";
import {
	type FlatVarePost,
	hentAgentKatalog,
} from "@kortreist/core/agent/lesing";
import { type BeriketParti, KATEGORIER } from "@kortreist/core/domene";
import { lagJsonKlient } from "@/lib/klient";
import {
	feilSvar,
	jsonLdSvar,
	jsonSvar,
	serverFeil,
	velgRepresentasjon,
} from "@/lib/svar";

export const dynamic = "force-dynamic";

const KANONISKE_KLASSER = ["A", "B", "E"] as const;
type KanoniskKlasse = (typeof KANONISKE_KLASSER)[number];

export async function GET(request: Request) {
	const url = new URL(request.url);
	const feltId = url.searchParams.get("felt");
	const kategori = url.searchParams.get("kategori");
	const klasse = url.searchParams.get("klasse");

	// Controlled vocabulary (§M5): ugyldige verdier avvises deterministisk
	// med gyldig verdiliste som DATA — agenten retter seg uten å gjette.
	if (kategori && !(KATEGORIER as readonly string[]).includes(kategori)) {
		return feilSvar(400, "ukjent_kategori", `Ukjent kategori «${kategori}».`, {
			gyldige_kategorier: [...KATEGORIER],
		});
	}
	if (klasse && !(KANONISKE_KLASSER as readonly string[]).includes(klasse)) {
		return feilSvar(
			400,
			"ukjent_klasse",
			`Ukjent kvalitetsklasse «${klasse}».`,
			{
				gyldige_klasser: [...KANONISKE_KLASSER],
			},
		);
	}

	let katalog: Awaited<ReturnType<typeof hentAgentKatalog>>;
	try {
		katalog = await hentAgentKatalog(lagJsonKlient(), feltId);
	} catch (e) {
		return serverFeil(e);
	}
	if ("feil" in katalog) {
		return feilSvar(400, katalog.feil, katalog.melding, {
			gyldige_felt: katalog.gyldige_felt,
		});
	}
	// const-binding etter guarden: narrowing av `let` når ikke inn i closures.
	const data = katalog;

	// Filtrering er ren utvalgslogikk over ferdigberegnede poster (ingen
	// regning) — par av (post, kilde) holdes synkront for JSON-LD-formen.
	let par: { post: FlatVarePost; kilde: BeriketParti }[] = data.varer.map(
		(post, i) => ({ post, kilde: data.kilder[i] }),
	);
	if (kategori) par = par.filter(({ post }) => post.kategori === kategori);
	if (klasse)
		par = par.filter(
			({ post }) => post.kvalitetsklasse === (klasse as KanoniskKlasse),
		);

	if (velgRepresentasjon(request) === "jsonld") {
		return jsonLdSvar(itemListJsonLd(par.map(({ kilde }) => kilde)));
	}

	return jsonSvar({
		antall: par.length,
		felt: data.felt,
		varer: par.map(({ post }) => post),
	});
}
