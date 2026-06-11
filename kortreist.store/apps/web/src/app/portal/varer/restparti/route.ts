// POST /portal/varer/restparti — WEB-T17: «legg ut restparti raskt»
// (funcspec §3.4: ukurant-knappen på /portal/varer; kanon §3 Parti: klasse 2
// driver matsvinn-motoren/rabattsporet).
//
// Restparti ER et pakk→signer-parti med kvalitetsklasse LÅST til 2_ukurant:
// ruta gjenbruker den EKSISTERENDE Hendelse A-veien fra WEB-T16
// (@/lib/parti → atomisk RPC pakk_signer_hendelse_a_v2, 0011 → 0004) og
// tilfører INGEN ny pakk/signer-logikk (byggespec §10: ingen klientside-
// reimplementasjon av atomiske DB-operasjoner). selger_av_rekord settes av
// lib-en til 'produsent' — spread-sporet ('kortreist') settes aldri herfra.
//
// Vanlig HTML-form-post (fungerer uten JavaScript); svar alltid 303 (PRG):
// suksess → /portal/varer?publisert=<parti_id> (siden leser artefaktene
// tilbake under eier-RLS), feil → ?feil=<kode>. Input valideres med zod
// (regel 16); RPC-ens eier-sjekk + RLS er autoritativ for tilgang.

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { pakkSignerHendelseA } from "@/lib/parti";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Samme feltregler som signer-ruta (T16) — minus kvalitetsklasse, som er
// låst til 2_ukurant for restparti.
const RestpartiSkjema = z.object({
	produktId: z.string().regex(UUID_REGEX),
	mengde: z.number().positive().finite(),
	pris: z.number().positive().finite(),
	holdbarhet: z
		.string()
		.regex(DATO_REGEX)
		.refine((s) => !Number.isNaN(Date.parse(s)), "ugyldig dato"),
	tempSone: z.enum(["ambient", "kjøl", "frys"]),
});

/** Skjematall med norsk desimaltegn → number (NaN avvises av z.number()). */
function tall(verdi: FormDataEntryValue | null): number {
	return Number(
		String(verdi ?? "")
			.trim()
			.replace(",", "."),
	);
}

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake(request, "verdier", "");
	}

	const produktIdRå = String(skjema.get("produkt_id") ?? "");
	const resultat = RestpartiSkjema.safeParse({
		produktId: produktIdRå,
		mengde: tall(skjema.get("mengde")),
		pris: tall(skjema.get("pris")),
		holdbarhet: String(skjema.get("holdbarhet") ?? ""),
		tempSone: String(skjema.get("temp_sone") ?? ""),
	});
	if (!resultat.success) {
		const produktFeil = resultat.error.issues.some(
			(i) => i.path[0] === "produktId",
		);
		// Kun et gyldig uuid bevares i retur-URL-en (preselektert produkt).
		const trygtProdukt = UUID_REGEX.test(produktIdRå) ? produktIdRå : "";
		return tilbake(request, produktFeil ? "produkt" : "verdier", trygtProdukt);
	}
	const felter = resultat.data;

	// Identitet: innlogget kreves. Eierskapet håndheves av RPC-ens eksplisitte
	// eier-sjekk (0004:94) + RLS — avviste forsøk persisterer INGEN artefakter.
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.redirect(new URL("/login", request.url), 303);
	}

	const svar = await pakkSignerHendelseA(supabase, {
		produktId: felter.produktId,
		// Restparti = ukurant: klasse 2 er låst, aldri brukerstyrt herfra (§4.3).
		kvalitetsklasse: "2_ukurant",
		mengde: felter.mengde,
		prisGrunnlag: felter.pris,
		holdbarhet: felter.holdbarhet,
		tempSone: felter.tempSone,
	});
	if (!svar.ok) {
		return tilbake(request, svar.feilkode, felter.produktId);
	}

	const url = new URL("/portal/varer", request.url);
	url.searchParams.set("publisert", svar.kvittering.partiId);
	return NextResponse.redirect(url, 303);
}

/** PRG-redirect tilbake til /portal/varer med feilkode (+ produktvalg bevart). */
function tilbake(request: NextRequest, feilkode: string, produktId: string) {
	const url = new URL("/portal/varer", request.url);
	if (produktId) url.searchParams.set("produkt", produktId);
	url.searchParams.set("feil", feilkode);
	return NextResponse.redirect(url, 303);
}
