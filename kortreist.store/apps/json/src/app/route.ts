// GET / — rot-manifest for maskinflaten (WEB-T48, spec/06 §M3/§M8/§M9;
// MCP-deklarasjon fra WEB-T50). Deklarative FAKTA + endepunkt — aldri
// instruksjoner (§M9). Payloaden bygges av lib/manifest (ÉN kilde med
// /.well-known/agent.json); tier-/nivå-deklarasjonen og controlled
// vocabulary kommer fra @kortreist/core/agent/manifest (delt med
// agent.json/WEB-T47). Nedslagsfelt (til ?felt=-parameteren) leses fra
// DB — aldri hardkodet.

import { hentFelter } from "@kortreist/core/agent/lesing";
import { lagJsonKlient } from "@/lib/klient";
import { byggManifest, originFra } from "@/lib/manifest";
import { jsonSvar } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	// Felt-listen er DB-data; manifestets faste fakta serveres også når
	// datakilden er nede (felt: null = midlertidig ukjent, aldri gjettet).
	let felt: Awaited<ReturnType<typeof hentFelter>> | null = null;
	try {
		felt = await hentFelter(lagJsonKlient());
	} catch {
		felt = null;
	}

	return jsonSvar(byggManifest(originFra(request), felt));
}
