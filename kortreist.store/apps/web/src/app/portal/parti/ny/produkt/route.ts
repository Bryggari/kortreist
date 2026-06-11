// POST /portal/parti/ny/produkt — WEB-T16: «opprett produkt»-steget i
// registrer parti-flyten (§6.2 steg 1, foto-først per funcspec §3.4).
// Vanlig HTML-form-post (uten JavaScript); svar alltid 303 (PRG): suksess →
// ?produkt=<id> (nytt produkt preselektert i signer-skjemaet), feil →
// ?feil=p_<kode>.
//
// Produktbildet er en URL (foto-først-feltet) — opplastingen skjer ved
// produktopprettelse og er IKKE en del av Hendelse A-transaksjonen (§14-R1:
// eksterne sideeffekter holdes utenfor). Insert går via cookie-bundet
// anon-klient: RLS produkt_insert_eier (0002) garanterer at produsent_id
// tilhører innlogget bruker — web tilfører ingen tilgang utover appens.
// Input valideres med zod (regel 16) mot kanoniske verdiregler i
// @kortreist/core/domene (samme lister som DB-constraints, driftsjekket i
// verify-WEB-T32).

import type { TablesInsert } from "@kortreist/core/db.types";
import { ENHETER, KATEGORIER } from "@kortreist/core/domene";
import { ALLERGEN_INGEN, validerAllergener } from "@kortreist/core/validering";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const OpprettProduktSkjema = z.object({
	produsentId: z.string().regex(UUID_REGEX),
	navn: z.string().trim().min(2).max(200),
	kategori: z.enum(KATEGORIER),
	enhet: z.enum(ENHETER),
	// Foto-først: valgfri bilde-URL — kun http(s), aldri andre skjemaer.
	bildeUrl: z.union([
		z.literal(""),
		z
			.string()
			.trim()
			.max(500)
			.regex(/^https?:\/\/\S+$/),
	]),
	beskrivelse: z.string().trim().max(2000),
	// WEB-T40 (funn #19, matinfo. art. 9 nr. 1 c jf. art. 44 nr. 1 a; §4.2
	// «håndheves ved opprettelse»): produsenten MÅ ta eksplisitt stilling.
	allergenStatus: z.enum(["inneholder", ALLERGEN_INGEN]),
	allergener: z.string().trim().max(500),
});

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake(request, "p_validering");
	}

	const resultat = OpprettProduktSkjema.safeParse({
		produsentId: String(skjema.get("produsent_id") ?? ""),
		navn: String(skjema.get("navn") ?? ""),
		kategori: String(skjema.get("kategori") ?? ""),
		enhet: String(skjema.get("enhet") ?? ""),
		bildeUrl: String(skjema.get("bilde_url") ?? "").trim(),
		beskrivelse: String(skjema.get("beskrivelse") ?? ""),
		allergenStatus: String(skjema.get("allergen_status") ?? ""),
		allergener: String(skjema.get("allergener") ?? ""),
	});
	if (!resultat.success) {
		const navnFeil = resultat.error.issues.some((i) => i.path[0] === "navn");
		if (navnFeil) return tilbake(request, "p_navn");
		// Manglende/ugyldig allergen-stilling får egen feilkode (funn #19).
		const allergenFeil = resultat.error.issues.some(
			(i) => i.path[0] === "allergenStatus" || i.path[0] === "allergener",
		);
		return tilbake(request, allergenFeil ? "p_allergener" : "p_validering");
	}
	const felter = resultat.data;

	// WEB-T40: bygg allergen-listen fra eksplisitt stilling og håndhev med
	// SAMME core-regel som mobil/visning bygger på (kanon §18.2: validering
	// felles i core). «ingen» lagres som sentinel — aldri tom array.
	const allergenListe =
		felter.allergenStatus === ALLERGEN_INGEN
			? [ALLERGEN_INGEN]
			: felter.allergener
					.split(",")
					.map((a) => a.trim())
					.filter((a) => a.length > 0);
	const allergenResultat = validerAllergener(allergenListe);
	if (!allergenResultat.ok) {
		return tilbake(request, "p_allergener");
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.redirect(new URL("/login", request.url), 303);
	}

	// Typet insert (kanon §18.4-G4). RLS produkt_insert_eier er autoritativ:
	// fremmed produsent_id → insert avvises, ingen rad opprettes.
	const felterInsert: TablesInsert<"produkt"> = {
		produsent_id: felter.produsentId,
		navn: felter.navn,
		kategori: felter.kategori,
		enhet: felter.enhet,
		bilde_url: felter.bildeUrl || null,
		beskrivelse: felter.beskrivelse || null,
		allergener: allergenListe,
	};
	const insert = await supabase
		.from("produkt")
		.insert(felterInsert)
		.select("id")
		.single();
	if (insert.error || !insert.data) {
		return tilbake(request, "p_lagring");
	}

	const url = new URL("/portal/parti/ny", request.url);
	url.searchParams.set("produkt", insert.data.id);
	return NextResponse.redirect(url, 303);
}

/** PRG-redirect tilbake til skjemaet med feilkode. */
function tilbake(request: NextRequest, feilkode: string) {
	const url = new URL("/portal/parti/ny", request.url);
	url.searchParams.set("feil", feilkode);
	return NextResponse.redirect(url, 303);
}
