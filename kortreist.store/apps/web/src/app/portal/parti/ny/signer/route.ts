// POST /portal/parti/ny/signer — WEB-T16: signer-steget i Hendelse A (§4
// RETTET v2/§6.2). Vanlig HTML-form-post (fungerer uten JavaScript); svaret
// er alltid 303 (PRG): suksess → ?kvittering=<parti_id> (kvitteringen leser
// de 5 artefaktene tilbake under eier-RLS), feil → ?feil=<kode>.
//
// AL pakk/signer-logikk bor i den eksisterende atomiske RPC-en
// pakk_signer_hendelse_a_v2 (0011 → 0004, én PL/pgSQL-transaksjon — alt
// eller full rollback, §14-R1). Denne ruta validerer kun input (zod,
// regel 16) og kaller RPC-en via @/lib/parti med den cookie-bundne
// anon-klienten: RPC-ens eier-sjekk + RLS avgjør tilgang — web tilfører
// ingen tilgang utover appens (byggespec §10). Ingen eksterne sideeffekter:
// QR avledes deterministisk av sporings_id (§14-R1).

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { pakkSignerHendelseA } from "@/lib/parti";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const SignerSkjema = z.object({
	produktId: z.string().regex(UUID_REGEX),
	kvalitetsklasse: z.enum(["1_kurant", "2_ukurant"]),
	mengde: z.number().positive().finite(),
	pris: z.number().positive().finite(),
	holdbarhet: z
		.string()
		.regex(DATO_REGEX)
		.refine((s) => !Number.isNaN(Date.parse(s)), "ugyldig dato"),
	tempSone: z.enum(["ambient", "kjøl", "frys"]),
	signatur: z.string().trim().max(200),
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
	const resultat = SignerSkjema.safeParse({
		produktId: produktIdRå,
		kvalitetsklasse: String(skjema.get("kvalitetsklasse") ?? ""),
		mengde: tall(skjema.get("mengde")),
		pris: tall(skjema.get("pris")),
		holdbarhet: String(skjema.get("holdbarhet") ?? ""),
		tempSone: String(skjema.get("temp_sone") ?? ""),
		signatur: String(skjema.get("signatur") ?? ""),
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
		kvalitetsklasse: felter.kvalitetsklasse,
		mengde: felter.mengde,
		prisGrunnlag: felter.pris,
		holdbarhet: felter.holdbarhet,
		tempSone: felter.tempSone,
		signatur: felter.signatur || undefined,
	});
	if (!svar.ok) {
		return tilbake(request, svar.feilkode, felter.produktId);
	}

	const url = new URL("/portal/parti/ny", request.url);
	url.searchParams.set("kvittering", svar.kvittering.partiId);
	return NextResponse.redirect(url, 303);
}

/** PRG-redirect tilbake til skjemaet med feilkode (+ produktvalget bevart). */
function tilbake(request: NextRequest, feilkode: string, produktId: string) {
	const url = new URL("/portal/parti/ny", request.url);
	if (produktId) url.searchParams.set("produkt", produktId);
	url.searchParams.set("feil", feilkode);
	return NextResponse.redirect(url, 303);
}
