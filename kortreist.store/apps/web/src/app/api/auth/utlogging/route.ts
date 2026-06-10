// POST /api/auth/utlogging — WEB-T04: avslutt cookie-sesjonen. signOut()
// revokerer refresh-token hos Auth-serveren og rydder sesjonscookies via
// @supabase/ssr (setAll med tomme verdier — Next fester Set-Cookie på
// redirect-svaret). Uten aktiv sesjon er kallet et no-op; svaret er uansett
// 303 tilbake til /login (PRG-mønster, fungerer uten JavaScript).

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../opphav";

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	// Feil her (f.eks. allerede utlogget) endrer ikke utfallet: tilbake til /login.
	await supabase.auth.signOut();

	return NextResponse.redirect(new URL("/login", request.url), 303);
}
