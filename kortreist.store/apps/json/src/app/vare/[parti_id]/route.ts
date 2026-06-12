// GET /vare/{parti_id} — én vare som flat, ferdigberegnet post (WEB-T48,
// spec/06 §M2/§M5). Stabil kanonisk parti_id; samme RLS som app/web (anon
// ser kun pakkede partier med ledig mengde) → ellers maskinlesbar 404.
// Content-negotiation: application/ld+json gir Product/Offer JSON-LD med
// hasMerchantReturnPolicy + eligibleQuantity(maxValue) + unitCode (§M5).

import { vareJsonLd } from "@kortreist/core/agent/jsonld";
import { hentAgentVare } from "@kortreist/core/agent/lesing";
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
	{ params }: { params: Promise<{ parti_id: string }> },
) {
	const { parti_id } = await params;
	const feltId = new URL(request.url).searchParams.get("felt");

	let res: Awaited<ReturnType<typeof hentAgentVare>>;
	try {
		res = await hentAgentVare(lagJsonKlient(), parti_id, feltId);
	} catch (e) {
		return serverFeil(e);
	}
	if (res === null) {
		return feilSvar(
			404,
			"ukjent_vare",
			`Ingen kjøpbar vare med parti_id «${parti_id}». Gyldige parti_id finnes i /katalog og /feed.jsonl.`,
		);
	}
	if ("feil" in res) {
		return feilSvar(400, res.feil, res.melding, {
			gyldige_felt: res.gyldige_felt,
		});
	}

	if (velgRepresentasjon(request) === "jsonld") {
		return jsonLdSvar(vareJsonLd(res.kilde, res.vare));
	}
	return jsonSvar(res.vare);
}
