// GET /api/eksport/[format] — WEB-T24: nedlastbar regnskapseksport (nivå 1)
// per produsent + periode. format ∈ csv | saft | ehf (kanon §9: fil-eksport;
// API-push mot Tripletex/Fiken/Visma er nivå 2, egen task).
//
// Tilgang: samme sesjons-/opphavsmønster som /api/ordre (sammeOpphav +
// cookie-bundet anon-klient). Uinnlogget → 401; innlogget uten produsent-
// rolle → 403. Datautvalget skjer under RLS (ordrelinje_select_produsent) +
// eksplisitt eierskapsfilter i lib/regnskapseksport — web tilfører ALDRI
// tilgang utover appens RLS (byggespec §10). Ingen skriving.
//
// Query: ?fra=YYYY-MM-DD&til=YYYY-MM-DD (validert, regel 16)
//        [&produsent=<uuid blant egne profiler>]
//        [&ordre=<uuid>] (kun ehf — én UBL-faktura per B2B-ordre)

import {
	byggBilagsgrunnlag,
	ehfKlareBilag,
	tilCsv,
	tilEhf,
	tilSafT,
} from "@kortreist/core/regnskapseksport";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { gyldigDato, hentEksportGrunnlag } from "@/lib/regnskapseksport";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const FORMATER = ["csv", "saft", "ehf"] as const;

// Samme uuid-form som portal/parti/ny/signer-ruta: Postgres' uuid-type (og
// seed-radene) er 8-4-4-4-12 hex uten RFC 9562-versjonskrav — z.uuid() er
// strengere enn basen og ville avvist gyldige rader.
const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const QuerySkjema = z
	.object({
		fra: z.string().refine(gyldigDato, "ugyldig dato"),
		til: z.string().refine(gyldigDato, "ugyldig dato"),
		produsent: z.string().regex(UUID_REGEX).optional(),
		ordre: z.string().regex(UUID_REGEX).optional(),
	})
	.refine((q) => q.fra <= q.til, {
		message: "fra må være før eller lik til",
	});

function feil(status: number, melding: string) {
	return NextResponse.json({ feil: melding }, { status });
}

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ format: string }> },
) {
	if (!sammeOpphav(request)) {
		return feil(403, "Ugyldig opphav.");
	}

	const { format } = await params;
	if (!FORMATER.includes(format as (typeof FORMATER)[number])) {
		return feil(404, "Ukjent eksportformat. Gyldige: csv, saft, ehf.");
	}

	const sp = request.nextUrl.searchParams;
	const parsed = QuerySkjema.safeParse({
		fra: sp.get("fra") ?? "",
		til: sp.get("til") ?? "",
		produsent: sp.get("produsent") ?? undefined,
		ordre: sp.get("ordre") ?? undefined,
	});
	if (!parsed.success) {
		return feil(400, "Ugyldig periode. Bruk ?fra=YYYY-MM-DD&til=YYYY-MM-DD.");
	}
	const query = parsed.data;

	// Identitet + rolle (samme vakt-regler som portalen, T14-mønsteret).
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return feil(401, "Logg inn for å laste ned regnskapseksport.");
	}
	const brukerRes = await supabase.from("bruker").select("id, rolle");
	if (brukerRes.error) {
		return feil(500, "Kunne ikke lese brukerrolle. Prøv igjen.");
	}
	const bruker = (brukerRes.data ?? [])[0] as
		| { id: string; rolle: string[] }
		| undefined;
	if (!bruker || !bruker.rolle.includes("produsent")) {
		return feil(403, "Regnskapseksport er kun for produsenter.");
	}

	let grunnlagSvar: Awaited<ReturnType<typeof hentEksportGrunnlag>>;
	try {
		grunnlagSvar = await hentEksportGrunnlag(
			supabase,
			bruker.id,
			{ fra: query.fra, til: query.til },
			query.produsent,
		);
	} catch {
		// DB-lesefeil — aldri detaljer ut (R-W1).
		return feil(500, "Kunne ikke lese eksportgrunnlaget. Prøv igjen.");
	}
	if (grunnlagSvar.status === "mangler_profil") {
		return feil(403, "Kontoen mangler produsentprofil — fullfør onboarding.");
	}
	if (grunnlagSvar.status !== "ok") {
		return feil(404, "Fant ingen produsentprofil med den id-en hos deg.");
	}

	const grunnlag = byggBilagsgrunnlag(
		grunnlagSvar.linjer,
		grunnlagSvar.produsent,
		{ fra: query.fra, til: query.til },
	);
	const filstamme = `kortreist-eksport-${query.fra}-${query.til}`;

	switch (format as (typeof FORMATER)[number]) {
		case "csv": {
			return new NextResponse(tilCsv(grunnlag), {
				headers: {
					"content-type": "text/csv; charset=utf-8",
					"content-disposition": `attachment; filename="${filstamme}.csv"`,
					"cache-control": "no-store",
				},
			});
		}
		case "saft": {
			return new NextResponse(tilSafT(grunnlag, new Date()), {
				headers: {
					"content-type": "application/xml; charset=utf-8",
					"content-disposition": `attachment; filename="${filstamme}.saf-t.xml"`,
					"cache-control": "no-store",
				},
			});
		}
		case "ehf": {
			// EHF er én UBL-faktura per B2B-ordre (utstedt av selger-av-rekord,
			// §14-R4). Uten ?ordre: nøyaktig én EHF-klar ordre i perioden lastes
			// ned direkte, ellers bes kalleren velge.
			const klare = ehfKlareBilag(grunnlag);
			const ordreId =
				query.ordre ?? (klare.length === 1 ? klare[0].ordreId : null);
			if (!ordreId) {
				return NextResponse.json(
					{
						feil:
							klare.length === 0
								? "Ingen B2B-ordrer med dine varelinjer i perioden — EHF gjelder kun B2B."
								: "Flere B2B-ordrer i perioden. Velg én med ?ordre=<id>.",
						b2b_ordrer: klare.map((b) => b.ordreId),
					},
					{ status: klare.length === 0 ? 404 : 400 },
				);
			}
			const xml = tilEhf(grunnlag, ordreId);
			if (!xml) {
				return feil(
					404,
					"Ordren er ikke en B2B-ordre med dine agent-linjer i perioden.",
				);
			}
			return new NextResponse(xml, {
				headers: {
					"content-type": "application/xml; charset=utf-8",
					"content-disposition": `attachment; filename="kortreist-ehf-${ordreId}.xml"`,
					"cache-control": "no-store",
				},
			});
		}
	}
}
