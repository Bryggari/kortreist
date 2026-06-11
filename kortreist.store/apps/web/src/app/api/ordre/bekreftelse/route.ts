// POST /api/ordre/bekreftelse — WEB-T43: idempotent (re-)trigger for
// ordrebekreftelsen på varig medium (angrl. § 18). SERVER-ONLY route
// handler: kjører kun i Node-runtime, eksponerer aldri kode/nøkler til
// klienten, og all tilgang håndheves av kjøperens RLS-sesjon.
//
// KOBLINGSPUNKTENE (dokumentert valg, ordre WEB-T43):
//   - PRIMÆR: /api/vipps/retur sender bekreftelsen rett etter vellykket
//     ordre_betalt_hendelse_b-RPC (det naturlige stedet — ordren ER betalt).
//   - DENNE RUTEN: sikkerhetsnett/re-trigger. Krasjet prosessen mellom
//     RPC og sending, eller feilet utsendingen, kan bekreftelsen trigges
//     på nytt — utboksens unik-constraint (0029) garanterer at dobbel/
//     parallell trigger aldri gir mer enn ÉN melding per ordre.
//
// Svar: 200 {status:"sendt"|"allerede_sendt"}; 401 uinnlogget; 404 ukjent/
// fremmed ordre (RLS gjør andres ordrer usynlige — samme ingen-lekkasje som
// /ordre/[id]); 409 ordre ikke betalt / e-post mangler; 500 teknisk feil.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sendOrdrebekreftelse } from "@/lib/ordrebekreftelse";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../../auth/opphav";

const BekreftelseSkjema = z.object({
	ordre_id: z.uuid(),
});

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ feil: "Ugyldig forespørsel." }, { status: 400 });
	}
	const parsed = BekreftelseSkjema.safeParse(body);
	if (!parsed.success) {
		return NextResponse.json(
			{ feil: "Ugyldig ordre-referanse." },
			{ status: 400 },
		);
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.json(
			{ feil: "Logg inn for å få ordrebekreftelsen." },
			{ status: 401 },
		);
	}

	const utfall = await sendOrdrebekreftelse(supabase, parsed.data.ordre_id);
	switch (utfall.status) {
		case "sendt":
			return NextResponse.json({ status: "sendt" });
		case "allerede_sendt":
			return NextResponse.json({ status: "allerede_sendt" });
		case "ukjent_ordre":
			// RLS skjuler andres ordrer — samme svar for «finnes ikke» og
			// «ikke din» (ingen lekkasje av at ordren eksisterer).
			return NextResponse.json({ feil: "Fant ikke ordren." }, { status: 404 });
		case "ikke_betalt":
			return NextResponse.json(
				{ feil: "Ordren er ikke betalt ennå." },
				{ status: 409 },
			);
		case "mangler_epost":
			return NextResponse.json(
				{ feil: "Kontoen mangler e-postadresse." },
				{ status: 409 },
			);
		default:
			return NextResponse.json(
				{ feil: "Kunne ikke sende bekreftelsen. Prøv igjen." },
				{ status: 500 },
			);
	}
}
