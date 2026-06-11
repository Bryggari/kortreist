// POST /min-side/favoritter/legg-i-kurv — WEB-T22: «legg alle tilgjengelige
// i kurv». Vanlig HTML-form-post (fungerer uten JavaScript); svaret er alltid
// 303 tilbake til /min-side/favoritter (PRG-mønster, resultat i query).
//
// Skjemaet har INGEN inputfelter (med vilje): hva som legges i kurven utledes
// utelukkende server-side av (1) brukerens egne favoritter (RLS 0027) og
// (2) katalogens tilgjengelighet — aldri av klient-input. Grenseflatevern er
// derfor samme-opphav + sesjon (jf. /api/auth/innlogging-mønsteret).
//
// Kurv-skrivingen går via DB-RPC legg_i_kurv (0013) — appens etablerte,
// atomiske kurv-vei (kanon §18.1.4: aldri klientside-reimplementasjon).
// Kurven er dermed DB-bevisbar (verify-WEB-T22 teller kurv.linjer-rader);
// webets klient-kurv (localStorage) kobles mot samme RPC i T10.
//
// «Tilgjengelig» = katalog-definisjonen (0006): status 'pakket' og kjøpbar
// mengde > 0 — filtrert eksplisitt i kode (erTilgjengelig), siden en
// innlogget PRODUSENT også ser egne ikke-kjøpbare partier via eier-RLS.
// Per favoritt-produkt velges ETT parti deterministisk (velgHandlelisteParti:
// kortest holdbarhet, svinn-først; så laveste id). Utilgjengelige favoritter
// hoppes over og telles ærlig i svaret.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { erTilgjengelig, velgHandlelisteParti } from "@/lib/favoritt";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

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

	// 1. Egne favoritt-produkter (RLS: kun egne rader).
	const favRes = await supabase
		.from("favoritt")
		.select("produkt_id")
		.not("produkt_id", "is", null);
	if (favRes.error) {
		return tilbake(request, { feil: "kurv" });
	}
	const produktIds = [
		...new Set(
			(favRes.data ?? [])
				.map((f) => f.produkt_id)
				.filter((id): id is string => id !== null),
		),
	];
	if (produktIds.length === 0) {
		return tilbake(request, { feil: "tom" });
	}

	// 2. Partier for favorittproduktene; tilgjengelighet avgjøres i kode med
	//    katalog-definisjonen (0006) — ikke av hva sesjonens RLS måtte vise.
	const partiRes = await supabase
		.from("parti")
		.select(
			"id, produkt_id, status, mengde_tilgjengelig, mengde_reservert, holdbarhet",
		)
		.in("produkt_id", produktIds)
		.eq("status", "pakket");
	if (partiRes.error) {
		return tilbake(request, { feil: "kurv" });
	}
	const partier = (partiRes.data ?? []).filter(erTilgjengelig);

	// 3. Ett deterministisk valgt parti per favoritt-produkt → legg_i_kurv-RPC
	//    (0013, summerer mengde på eksisterende linje). Mengde 1 per favoritt —
	//    samme semantikk som «Legg i kurv»-knappen.
	let lagt = 0;
	for (const pid of produktIds) {
		const valgt = velgHandlelisteParti(
			partier.filter((p) => p.produkt_id === pid),
		);
		if (!valgt) continue; // utilgjengelig favoritt — hoppes over
		const rpc = await supabase.rpc("legg_i_kurv", {
			p_parti_id: valgt.id,
			p_mengde: 1,
		});
		if (rpc.error) {
			return tilbake(request, {
				feil: "kurv",
				lagt: String(lagt),
			});
		}
		lagt += 1;
	}

	return tilbake(request, {
		lagt: String(lagt),
		utilgjengelig: String(produktIds.length - lagt),
	});
}

/** PRG-redirect tilbake til favorittsiden med resultat/feilkode i query. */
function tilbake(request: NextRequest, params: Record<string, string>) {
	const url = new URL("/min-side/favoritter", request.url);
	for (const [nokkel, verdi] of Object.entries(params)) {
		if (verdi && verdi !== "0") url.searchParams.set(nokkel, verdi);
	}
	return NextResponse.redirect(url, 303);
}
