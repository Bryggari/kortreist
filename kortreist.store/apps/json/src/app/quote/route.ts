// POST /quote — dry-run (WEB-T49, spec/06 §M6): ferdig total (vare +
// levering + mva), enhet, retur-status og «uvanlig mengde — krever
// bekreftelse»-flagg FØR bindende handling. INGEN sideeffekt: leser kun
// parti-rader under katalog-RLS og regner med samme core-kontrakt som
// web/mobil-kassen (utkastFraCheckoutLinjer → byggOrdreUtkast). Åpen
// (§M7: lesing/beregning uten skriv er anonymt tilgjengelig).

import {
	byggAgentQuote,
	hentPrisbareLinjer,
} from "@kortreist/core/agent/handel";
import { z } from "zod";
import { lagJsonKlient } from "@/lib/klient";
import { feilMedRemediation, jsonSvar, serverFeil } from "@/lib/svar";

export const dynamic = "force-dynamic";

const QuoteSkjema = z.object({
	linjer: z
		.array(
			z.object({
				parti_id: z.uuid(),
				mengde: z.number().positive().finite(),
			}),
		)
		.min(1)
		.max(100),
	leveringsvalg: z.enum(["henting", "levering"]).default("henting"),
});

export async function POST(request: Request) {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return feilMedRemediation(
			400,
			"ugyldig_json",
			"Forespørselskroppen er ikke gyldig JSON.",
			'Send JSON: {"linjer":[{"parti_id":"<uuid>","mengde":1}],"leveringsvalg":"henting"|"levering"}.',
		);
	}
	const parsed = QuoteSkjema.safeParse(body);
	if (!parsed.success) {
		return feilMedRemediation(
			400,
			"ugyldig_input",
			"Forespørselen har ikke gyldig form.",
			'Send {"linjer":[{"parti_id":"<uuid fra /katalog eller /resolve>","mengde":<tall over 0>}],"leveringsvalg":"henting"|"levering"}.',
			{
				valideringsfeil: parsed.error.issues.map(
					(i) => `${i.path.join(".")}: ${i.message}`,
				),
			},
		);
	}
	const input = parsed.data;

	// Duplikate parti_id gjør quoten flertydig — avvis deterministisk.
	const ider = input.linjer.map((l) => l.parti_id);
	if (new Set(ider).size !== ider.length) {
		return feilMedRemediation(
			400,
			"duplikat_linje",
			"Samme parti_id forekommer flere ganger.",
			"Slå sammen til én linje per parti_id med samlet mengde.",
		);
	}

	try {
		const { prisbare, utilgjengelige } = await hentPrisbareLinjer(
			lagJsonKlient(),
			input.linjer,
		);
		if (utilgjengelige.length > 0) {
			return feilMedRemediation(
				409,
				"linjer_utilgjengelige",
				"Noen parti_id kan ikke prises fra databasen akkurat nå (ukjent, utsolgt eller reservert).",
				"Fjern parti_id-ene i utilgjengelige fra forespørselen, eller finn tilgjengelige varer på /katalog.",
				{ utilgjengelige },
			);
		}
		const quote = byggAgentQuote(prisbare, input.leveringsvalg);
		return jsonSvar({
			leveringsvalg: input.leveringsvalg,
			linjer: quote.linjer,
			totaler: quote.totaler,
			paakrevde_bekreftelser_ved_fullforing:
				quote.paakrevde_bekreftelser_ved_fullforing,
			sideeffekter: "ingen",
		});
	} catch (e) {
		return serverFeil(e);
	}
}
