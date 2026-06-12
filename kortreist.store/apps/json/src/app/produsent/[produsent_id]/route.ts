// GET /produsent/{produsent_id} — én produsent + alle kjøpbare varer som
// flate, ferdigberegnede poster (WEB-T48, spec/06 §M5). Leser via samme
// produsent_katalog-view som app/web (0023 — kun ikke-personlige felt,
// GDPR art. 5/25); verifikasjonsmetadata (§3/§17) følger med. Maskinlesbar
// 404 utenfor viewet. Content-neg: ld+json = schema.org LocalBusiness.

import { produsentJsonLd } from "@kortreist/core/agent/jsonld";
import { hentAgentProdusent } from "@kortreist/core/agent/lesing";
import { lagJsonKlient } from "@/lib/klient";
import {
	feilSvar,
	jsonLdSvar,
	jsonSvar,
	serverFeil,
	velgRepresentasjon,
} from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ produsent_id: string }> },
) {
	const { produsent_id } = await params;
	const feltId = new URL(request.url).searchParams.get("felt");

	let res: Awaited<ReturnType<typeof hentAgentProdusent>>;
	try {
		res = await hentAgentProdusent(lagJsonKlient(), produsent_id, feltId);
	} catch (e) {
		return serverFeil(e);
	}
	if (res === null) {
		return feilSvar(
			404,
			"ukjent_produsent",
			`Ingen produsent med id «${produsent_id}». Gyldige produsent_id finnes i /katalog-postene.`,
		);
	}
	if ("feil" in res) {
		return feilSvar(400, res.feil, res.melding, {
			gyldige_felt: res.gyldige_felt,
		});
	}

	if (velgRepresentasjon(request) === "jsonld") {
		return jsonLdSvar(produsentJsonLd({ produsent: res.kilde }));
	}
	return jsonSvar(res.produsent);
}
