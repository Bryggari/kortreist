// GET /.well-known/agent.json — maskin-først manifest for MASKINFLATENS
// origin (WEB-T50; §M8: det første en agent leser). Samme payload som
// rot-manifestet / (lib/manifest — én kilde), nå med AKTIV MCP-peker:
// mcp.url bygges fra faktisk serverende origin og svarer dermed per
// konstruksjon (§M9/SCOPE-LÅS: annonsér først når aktiv, ingen 404-peker).
//
// Merk skillet mot apps/web /.well-known/agent.json (WEB-T47, kanonisk
// kortreist.store): DER forblir mcp/maskinflate «planlagt» uten url til
// maskinflaten er offentlig deployet — kortreist.store kan ikke annonsere
// en URL som ikke svarer offentlig. Denne ruta er agent.json for
// json-originen selv, der /mcp beviselig svarer.

import { hentFelter } from "@kortreist/core/agent/lesing";
import { lagJsonKlient } from "@/lib/klient";
import { byggManifest, originFra } from "@/lib/manifest";
import { jsonSvar } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	let felt: Awaited<ReturnType<typeof hentFelter>> | null = null;
	try {
		felt = await hentFelter(lagJsonKlient());
	} catch {
		felt = null;
	}

	return jsonSvar(byggManifest(originFra(request), felt));
}
