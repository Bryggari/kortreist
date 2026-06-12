// GET /resolve?sok=<navn|fritekst|parti_id> — entitetsresolvering (WEB-T49,
// spec/06 §M2/§M6): serveren — ikke modellen — finner kanonisk parti_id.
// Entydig treff → parti_id + flat vare-post; tvetydig → disambiguerings-
// SETT (aldri et gjett); ingen treff → maskinlesbar 404 med remediation.
// Åpen lesing (§M7: lesing er anonymt tilgjengelig) over samme katalog-RLS
// som alle kanaler. Ingen sideeffekt.

import { hentAgentKatalog } from "@kortreist/core/agent/lesing";
import { resolveVare } from "@kortreist/core/agent/resolve";
import { lagJsonKlient } from "@/lib/klient";
import { feilMedRemediation, feilSvar, jsonSvar, serverFeil } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	const url = new URL(request.url);
	const sok = (url.searchParams.get("sok") ?? "").trim();
	const feltId = url.searchParams.get("felt");

	if (!sok) {
		return feilMedRemediation(
			400,
			"sok_mangler",
			"Parameteren «sok» mangler.",
			"Kall /resolve?sok=<varenavn eller fritekst>. Hele katalogen finnes på /katalog.",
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
			remediation:
				"Bruk en felt-id fra gyldige_felt, eller utelat felt-parameteren.",
		});
	}

	const resultat = resolveVare(katalog.varer, sok);

	if (resultat.status === "ingen_treff") {
		return feilMedRemediation(
			404,
			"ingen_treff",
			resultat.melding,
			"Hent katalogen på /katalog (eller /feed.jsonl) og bruk en tittel eller parti_id derfra.",
			{ sok: resultat.sok },
		);
	}
	if (resultat.status === "tvetydig") {
		return jsonSvar({
			status: "tvetydig",
			melding: resultat.melding,
			antall_kandidater: resultat.antall_kandidater,
			kandidater: resultat.kandidater,
			remediation:
				"Velg riktig kandidat og bruk dens parti_id i /quote eller /checkout — ikke gjett.",
		});
	}
	return jsonSvar(resultat);
}
