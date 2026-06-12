// GET /feed.jsonl — ACP-justert produktfeed (WEB-T48, spec/06 §M5/§M11):
// hele den kjøpbare katalogen, én kompakt JSON-post per linje, avledet fra
// SAMME core-spørring som /katalog og app/web (aldri mock). Skjemaet for én
// linje serveres på /feed.skjema.json.
//
// Komprimerbar (§M5 «strømbar/komprimerbar feed»): gzip håndteres eksplisitt
// her (node:zlib) når klienten sender Accept-Encoding: gzip — Next-serverens
// innebygde komprimering dekker ikke `application/jsonl` (ikke registrert
// som kompressibel MIME-type), målt 2026-06-11 mot next start 16.2.9.
// Komprimering er transport, ikke domenelogikk (kanon §18.2).

import { gzipSync } from "node:zlib";
import { tilFeedJsonl } from "@kortreist/core/agent/feed";
import { hentAgentKatalog } from "@kortreist/core/agent/lesing";
import { hentFeedBilder } from "@/lib/bilder";
import { lagJsonKlient } from "@/lib/klient";
import { originFra } from "@/lib/manifest";
import { serverFeil } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	let katalog: Awaited<ReturnType<typeof hentAgentKatalog>>;
	try {
		katalog = await hentAgentKatalog(lagJsonKlient());
	} catch (e) {
		return serverFeil(e);
	}
	if ("feil" in katalog) {
		// Uten ?felt kan hentAgentKatalog ikke returnere ukjent_felt; grenen
		// finnes for typesikkerhet (deterministisk fremfor antatt umulig).
		return serverFeil(new Error(katalog.melding));
	}

	// WEB-T52 (§M5b): branded bilde-blokk per vare — absolutt URL fra
	// faktisk serverende origin + FAKTISKE dimensjoner fra pipeline-
	// indeksen. Uten generert pipeline-cache utelates blokken (aldri
	// gjettede URL-er/dimensjoner).
	const bilder = await hentFeedBilder(
		katalog.varer,
		katalog.bilde_meta,
		originFra(request),
	);

	const jsonl = tilFeedJsonl(katalog.varer, bilder);
	const headere: Record<string, string> = {
		"Content-Type": "application/jsonl; charset=utf-8",
		"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
		"X-Content-Type-Options": "nosniff",
		Vary: "Accept-Encoding",
	};

	const aksepterer = request.headers.get("accept-encoding") ?? "";
	if (aksepterer.includes("gzip")) {
		return new Response(new Uint8Array(gzipSync(jsonl)), {
			status: 200,
			headers: { ...headere, "Content-Encoding": "gzip" },
		});
	}
	return new Response(jsonl, { status: 200, headers: headere });
}
