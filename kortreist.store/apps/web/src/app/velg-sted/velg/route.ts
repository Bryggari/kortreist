// POST /velg-sted/velg — WEB-T26: lagre stedsvalg som region-cookie (PRG,
// samme mønster som /api/auth/innlogging: vanlig HTML-form-post, alltid 303
// tilbake til /velg-sted, feilkode i query). By/postnr → nedslagsfelt løses
// med CORE-funksjonen byTilFelt over rader LEST fra `nedslagsfelt`-tabellen
// (offentlig select-RLS, 0016) — ingen geo-logikk i flaten. Cookien settes
// KUN ved validert felt-treff; ukjent sted gir ærlig feilkode uten cookie.
// Input valideres med zod (Regel 16); CSRF-vern via Origin-sjekk (opphav.ts).
//
// WEB-T44 (samtykke, ekomloven § 3-15 — se klassifiseringen i
// lib/region-cookie.ts): denne POST-en er samtykkehandlingen — skjemaet i
// RegionVelger informerer om lagringen (hva/formål/hvem/levetid/trekking)
// FØR innsending, og cookien settes aldri andre steder. Samtykket trekkes
// like lett som det gis: fjern=1 sletter cookien (maxAge 0) i samme rute.

import { byTilFelt } from "@kortreist/core/geo";
import { lagWebServerKlient } from "@kortreist/core/web/db";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import {
	REGION_COOKIE_NAVN,
	regionCookieAttributter,
	serialiserRegionValg,
} from "@/lib/region-cookie";

const VelgStedSkjema = z.object({
	by: z.string().trim().min(1).max(80),
});

/** Tilbaketrekking av samtykket: skjult felt fjern=1 fra «Fjern stedsvalg». */
const FjernSkjema = z.object({
	fjern: z.literal("1"),
});

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	const tilbake = (query?: Record<string, string>) => {
		const url = new URL("/velg-sted", request.url);
		for (const [navn, verdi] of Object.entries(query ?? {})) {
			url.searchParams.set(navn, verdi);
		}
		return NextResponse.redirect(url, 303);
	};

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake({ feil: "validering" });
	}

	// Trekk samtykket (WEB-T44): slett cookien like lett som den ble satt —
	// samme rute, samme CSRF-vern, ett trykk. maxAge 0 = utløpt umiddelbart.
	const fjern = FjernSkjema.safeParse({
		fjern: String(skjema.get("fjern") ?? ""),
	});
	if (fjern.success) {
		const lager = await cookies();
		lager.set(REGION_COOKIE_NAVN, "", {
			...regionCookieAttributter(request.nextUrl.protocol === "https:"),
			maxAge: 0,
		});
		return tilbake({ fjernet: "1" });
	}

	const resultat = VelgStedSkjema.safeParse({
		by: String(skjema.get("by") ?? ""),
	});
	if (!resultat.success) {
		return tilbake({ feil: "validering" });
	}
	const by = resultat.data.by;

	// Felt-rader fra DB — utledningen by→felt er core-logikk (kanon §18.3).
	const { data: felter, error } = await lagWebServerKlient()
		.from("nedslagsfelt")
		.select("*")
		.order("navn");
	if (error) {
		return tilbake({ feil: "teknisk", by });
	}

	const felt = byTilFelt(by, felter ?? []);
	if (!felt) {
		// Ærlig svar: stedet er ikke dekket — ingen cookie, konkret råd på siden.
		return tilbake({ feil: "ukjent", by });
	}

	const lager = await cookies();
	lager.set(
		REGION_COOKIE_NAVN,
		serialiserRegionValg({ feltId: felt.id, navn: felt.navn }),
		regionCookieAttributter(request.nextUrl.protocol === "https:"),
	);
	return tilbake({ ok: "1" });
}
