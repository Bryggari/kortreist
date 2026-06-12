// POST /api/ordre — WEB-T11: beginOrder (§4.4). Tar checkout-skjemaet som
// JSON, validerer med zod (lib/ordre — samme skjema som klient-skjemaet) og
// svarer med ORDREUTKASTET: per ordrelinje selger_av_rekord + mva_sats
// (0.15 vare | 0.25 tjeneste — desimalformen fra ordrelinje-tabellen/0007)
// + linjebeløp; totalpris = sum (§7-kontrakten, delt med agent-flaten).
//
// Skriver INGEN ordre-rader: dette er pris-forhåndsvisningen før betaling.
// WEB-T12 kobler Vipps-redirect (betal_url) og DB-RPC-en
// ordre_betalt_hendelse_b på den samme responsen («utkast_klart»-steget).
// Sesjonen kommer fra cookie (samme RLS-vei som /kurv) — KUN anon-nøkkel.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { beginOrder } from "@/lib/ordre";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../auth/opphav";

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

	const supabase = lagSupabaseServerKlient(await cookies());

	let resultat: Awaited<ReturnType<typeof beginOrder>>;
	try {
		resultat = await beginOrder(supabase, body);
	} catch {
		// DB-lesefeil — aldri detaljer ut (R-W1), aldri et gjettet utkast.
		return NextResponse.json(
			{ feil: "Kunne ikke lage ordreutkast. Prøv igjen." },
			{ status: 500 },
		);
	}

	switch (resultat.status) {
		case "uinnlogget":
			return NextResponse.json(
				{ feil: "Logg inn for å fullføre kjøpet." },
				{ status: 401 },
			);
		case "validering":
			return NextResponse.json(
				{ feil: "Sjekk feltene og prøv igjen.", felter: resultat.felter },
				{ status: 400 },
			);
		case "tom_kurv":
			return NextResponse.json(
				{ feil: "Kurven er tom — legg til varer før kassen." },
				{ status: 409 },
			);
		case "linjer_utilgjengelige":
			return NextResponse.json(
				{
					feil: "Noen varer i kurven kan ikke prises akkurat nå. Gå tilbake til kurven og rydd opp i linjene.",
					utsolgte: resultat.utsolgte,
					reserverte_uprisbare: resultat.reserverte_uprisbare,
				},
				{ status: 409 },
			);
		case "avvik_ikke_akseptert":
			// WEB-T38 (fkjl. § 15 (2)): avviksklasse-linjer uten uttrykkelig
			// per-vare-aksept — utkastet avvises med de konkrete avvikene
			// (server-avledet fra DB-radene), så kassen kan vise dem ved linjen.
			return NextResponse.json(
				{
					feil: "Bekreft det opplyste avviket for hver merket vare før du går videre.",
					status: "avvik_ikke_akseptert",
					mangler: resultat.mangler,
				},
				{ status: 409 },
			);
		case "terskel_ikke_bekreftet":
			// WEB-T37 (ehandelsloven § 11 d / vilkår § 6): mengde over terskel
			// (per vare og/eller varesum) uten eksplisitt bekreftelse — utkastet
			// avvises med de konkrete kravene (server-avledet mengde/varenavn/
			// varesum), så kassen kan vise dem ved kontrollen.
			return NextResponse.json(
				{
					feil: "Bekreft de uvanlig store mengdene før du går videre.",
					status: "terskel_ikke_bekreftet",
					mangler: resultat.mangler,
				},
				{ status: 409 },
			);
		case "utkast_klart":
			return NextResponse.json(resultat);
	}
}
