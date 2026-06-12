// GET /sporing/{sporings_id} — chain-of-custody som flat post (WEB-T48,
// spec/06 §M5; kanon §5/§4.6). Samme to offentlige veier inn som app/web
// (parti.sporings_id under katalog-RLS + sporingspost.qr_ref): QR-en på
// emballasjen løser hit også etter kjøp — `vare` er null når partiet er
// ute av katalogen (ærlig, aldri gjettet). Persondata serialiseres ALDRI
// (aktor er rolle-avledning, 0025). Content-neg: ld+json = Dataset/Product.

import { sporingJsonLd } from "@kortreist/core/agent/jsonld";
import { hentAgentSporing } from "@kortreist/core/agent/lesing";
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
	{ params }: { params: Promise<{ sporings_id: string }> },
) {
	const { sporings_id } = await params;

	let res: Awaited<ReturnType<typeof hentAgentSporing>>;
	try {
		res = await hentAgentSporing(lagJsonKlient(), sporings_id);
	} catch (e) {
		return serverFeil(e);
	}
	if (res === null) {
		return feilSvar(
			404,
			"ukjent_sporing",
			`Ingen sporingskjede for «${sporings_id}». Gyldige sporings_id finnes i vare-postene (feltet sporings_id).`,
		);
	}

	if (velgRepresentasjon(request) === "jsonld") {
		return jsonLdSvar(sporingJsonLd(res.kilde_beriket, res.kilde_sporing));
	}
	return jsonSvar(res.sporing);
}
