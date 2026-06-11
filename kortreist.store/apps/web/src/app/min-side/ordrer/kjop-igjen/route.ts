// POST /min-side/ordrer/kjop-igjen — WEB-T21: «kjøp igjen» for én ordre.
// Vanlig HTML-form-post (fungerer uten JavaScript); svaret er alltid 303
// tilbake til /min-side/ordrer (PRG-mønster, resultat i query — samme
// kontrakt som /min-side/favoritter/legg-i-kurv, T22).
//
// Skjemaets ENESTE felt er ordre-id-en (zod-validert UUID — etablert
// bibliotek på ekstern grenseflate, som /api/auth/innlogging). HVA som
// legges i kurven utledes utelukkende server-side i lib/kjop-igjen.ts av
// (1) ordrens varelinjer under kjøperens RLS (0005: andres ordrer er
// usynlige → «ukjent», ingen lekkasje) og (2) katalogens tilgjengelighet
// (0006-definisjonen via erTilgjengelig). Kurv-skrivingen går via DB-RPC-en
// legg_i_kurv (0013) — appens etablerte, atomiske kurv-vei (byggespec §3:
// aldri klientside-reimplementasjon). Grenseflatevern: samme-opphav + sesjon.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { kjopIgjen } from "@/lib/kjop-igjen";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const KjopIgjenSkjema = z.object({ ordre: z.uuid() });

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.redirect(new URL("/login", request.url), 303);
	}

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake(request, { feil: "ukjent" });
	}
	const resultat = KjopIgjenSkjema.safeParse({
		ordre: String(skjema.get("ordre") ?? "").trim(),
	});
	if (!resultat.success) {
		return tilbake(request, { feil: "ukjent" });
	}

	const utfall = await kjopIgjen(supabase, resultat.data.ordre);
	if (!utfall.ok) {
		return tilbake(request, {
			feil: utfall.feil,
			lagt: String(utfall.lagt),
		});
	}
	return tilbake(request, {
		ordre: resultat.data.ordre,
		lagt: String(utfall.lagt),
		utsolgt: String(utfall.utsolgt),
	});
}

/** PRG-redirect tilbake til ordrelisten med resultat/feilkode i query. */
function tilbake(request: NextRequest, params: Record<string, string>) {
	const url = new URL("/min-side/ordrer", request.url);
	for (const [nokkel, verdi] of Object.entries(params)) {
		if (verdi && verdi !== "0") url.searchParams.set(nokkel, verdi);
	}
	return NextResponse.redirect(url, 303);
}
