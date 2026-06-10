// POST /api/auth/innlogging — WEB-T04: epost + passord → cookie-sesjon (SSR).
// Vanlig HTML-form-post fra /login (fungerer uten JavaScript); svaret er
// alltid 303 tilbake til /login (PRG-mønster — feilkode i query, aldri
// detaljer som røper om eposten finnes). Sesjonscookies skrives av
// @supabase/ssr gjennom cookies() (Route Handler kan skrive cookies, og Next
// fester dem på redirect-svaret). Input valideres med zod (etablert
// bibliotek på ekstern grenseflate). KUN anon-nøkkel — RLS håndhever tilgang.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../opphav";

const InnloggingSkjema = z.object({
	epost: z.email().max(254),
	passord: z.string().min(1).max(256),
});

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	const tilbake = (feilkode?: string) =>
		NextResponse.redirect(
			new URL(feilkode ? `/login?feil=${feilkode}` : "/login", request.url),
			303,
		);

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake("validering");
	}

	const resultat = InnloggingSkjema.safeParse({
		epost: String(skjema.get("epost") ?? "").trim(),
		passord: skjema.get("passord"),
	});
	if (!resultat.success) {
		return tilbake("validering");
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const { error } = await supabase.auth.signInWithPassword({
		email: resultat.data.epost,
		password: resultat.data.passord,
	});
	if (error) {
		return tilbake(
			error.message.toLowerCase().includes("invalid login credentials")
				? "ugyldig"
				: "ukjent",
		);
	}
	return tilbake();
}
