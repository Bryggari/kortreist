// POST /api/anmeldelse — WEB-T33: skriv anmeldelse (server-only).
// Innlogget kjøper med betalt ordrelinje på varen kan poste rating + tekst.
// RLS (anmeldelse_insert_verifisert_kjoper, 0019) håndhever HVEM som får
// skrive; verifisert_kjoper utledes ALLTID av DB-triggeren (aldri klient-satt).
// bruker_id slås opp fra sesjonen (auth.getUser → public.bruker), aldri fra
// klient-input. Input valideres med zod (etablert bibliotek på ekstern
// grenseflate, strict). CSRF-vern via Origin-sjekk (sammeOpphav, T04-mønster).
// KUN anon-nøkkel + brukerens JWT via cookie-sesjonen — ingen service-role.
//
// Skriving går gjennom @kortreist/core/anmeldelse/skriv (delt regnemodell;
// ingen kanal-logikk i core). Støtter vanlig form-post (uten JavaScript:
// PRG-redirect 303 tilbake til varesiden med ?anmeldelse=ok|ugyldig|avvist|
// feil) og JSON (fetch).

import { postAnmeldelse } from "@kortreist/core/anmeldelse/skriv";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../auth/opphav";

// rating 1–5 (speiler DB CHECK); tekst valgfri (≤ 2000); parti_id påkrevd
// (varesiden sender alltid parti-id). Strict: uventede felt avvises — klienten
// kan IKKE smugle verifisert_kjoper/bruker_id inn (de ignoreres uansett, men
// strict gir en ærlig 400 i stedet for taus dropping).
const AnmeldelseSkjema = z.strictObject({
	parti_id: z.uuid(),
	rating: z.coerce.number().int().min(1).max(5),
	tekst: z.string().max(2000).optional(),
});

// Konkrete handlingsråd til klienten (JSON-flaten) — aldri rå feilkoder.
// Form-flaten (uten JS) får tilsvarende kvitteringer via ?anmeldelse=… som
// Anmeldelser-komponenten oversetter til samme tekster.
const FEILMELDING = {
	opphav: "Forespørselen ble avvist. Last siden på nytt og prøv igjen.",
	ugyldig: "Velg en vurdering fra 1 til 5 stjerner.",
	uinnlogget: "Logg inn og prøv igjen.",
	ingen_profil: "Logg inn og prøv igjen.",
	avvist: "Du må ha en betalt ordre på varen for å kunne anmelde den.",
	feil: "Noe gikk galt. Prøv igjen senere.",
} as const;

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: FEILMELDING.opphav }, { status: 403 });
	}

	const erJson = (request.headers.get("content-type") ?? "").includes(
		"application/json",
	);

	// PRG-mål for form-post: tilbake til varesiden med kvitterings-flagg.
	const tilbake = (partiId: string | null, utfall: string) =>
		NextResponse.redirect(
			new URL(
				partiId
					? `/vare/${partiId}?anmeldelse=${utfall}#anmeldelser`
					: `/butikk?anmeldelse=${utfall}`,
				request.url,
			),
			303,
		);

	// ---------- les + valider input ----------
	let kandidat: { parti_id: unknown; rating: unknown; tekst?: unknown };
	try {
		if (erJson) {
			const body = (await request.json()) as Record<string, unknown>;
			kandidat = {
				parti_id: body.parti_id,
				rating: body.rating,
				tekst: body.tekst,
			};
		} else {
			const skjema = await request.formData();
			kandidat = {
				parti_id: skjema.get("parti_id"),
				rating: skjema.get("rating"),
				tekst: skjema.get("tekst") ?? undefined,
			};
		}
	} catch {
		return erJson
			? NextResponse.json({ feil: FEILMELDING.feil }, { status: 400 })
			: tilbake(null, "feil");
	}

	const partiIdRå =
		typeof kandidat.parti_id === "string" ? kandidat.parti_id : null;
	const resultat = AnmeldelseSkjema.safeParse(kandidat);
	if (!resultat.success) {
		return erJson
			? NextResponse.json({ feil: FEILMELDING.ugyldig }, { status: 400 })
			: tilbake(partiIdRå, "ugyldig");
	}
	const { parti_id, rating, tekst } = resultat.data;

	// ---------- sesjon: kun innlogget kan skrive ----------
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		// Form-flaten (uten JS): egen kvittering «uinnlogget» → riktig
		// handlingsråd «Logg inn og prøv igjen» (ikke verifisert-kjøper-avvisning).
		return erJson
			? NextResponse.json({ feil: FEILMELDING.uinnlogget }, { status: 401 })
			: tilbake(parti_id, "uinnlogget");
	}

	// bruker_id fra sesjonen (bruker_select_self, 0002) — aldri klient-input.
	const brukerRes = await supabase.from("bruker").select("id");
	const brukerId = (brukerRes.data ?? [])[0]?.id as string | undefined;
	if (brukerRes.error || !brukerId) {
		return erJson
			? NextResponse.json({ feil: FEILMELDING.ingen_profil }, { status: 403 })
			: tilbake(parti_id, "avvist");
	}

	// ---------- skriv via core (RLS håndhever verifisert-kjøper-gaten) ----------
	const skriv = await postAnmeldelse(supabase, {
		brukerId,
		rating,
		tekst,
		partiId: parti_id,
	});

	if (!skriv.ok) {
		const status =
			skriv.grunn === "avvist" ? 403 : skriv.grunn === "feil" ? 500 : 400;
		const utfall = skriv.grunn === "ugyldig_rating" ? "ugyldig" : skriv.grunn;
		// Konkret handlingsråd per utfall (aldri rå kode mot klient).
		const feilTekst =
			skriv.grunn === "avvist"
				? FEILMELDING.avvist
				: skriv.grunn === "feil"
					? FEILMELDING.feil
					: FEILMELDING.ugyldig;
		return erJson
			? NextResponse.json({ feil: feilTekst }, { status })
			: tilbake(parti_id, utfall === "manglende_vare" ? "ugyldig" : utfall);
	}

	return erJson
		? NextResponse.json({ ok: true, anmeldelse: skriv.anmeldelse })
		: tilbake(parti_id, "ok");
}
