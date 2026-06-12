// /checkout/{sesjons_id} — sesjonstilstand og -oppdatering (WEB-T49,
// spec/06 §M6: «opprett sesjon → oppdater (levering/henting, mengde) →
// hent tilstand»). Tilstanden REKOMPUTERES alltid fra brukerens kurv-rad
// + core-kontrakten — aldri lagrede totaler (spec/07 §P10.3). RLS skjuler
// fremmede kurver: en annen brukers sesjons_id gir 404, aldri
// eksistenslekkasje (§M7).
//
//   GET  — hent tilstand (N1+: nøkkel kreves fordi tilstanden er
//          brukerens egne data; ren lesing er innenfor N1).
//   POST — oppdater mengder (SET; 0 = fjern) og/eller leverings-/
//          hentevalg (N2+; Idempotency-Key påkrevd).

import { berikMinKurv } from "@kortreist/core/kurv";
import { z } from "zod";
import {
	byggSesjonsTilstand,
	hentKurvRad,
	oppdaterLevering,
	reserverSesjonslinjer,
	settLinjer,
} from "@/lib/checkout";
import { lesIdempotencyKey, medIdempotens } from "@/lib/idempotens";
import { feilMedRemediation, jsonSvar, serverFeil } from "@/lib/svar";
import { auditLogg, klientForFullmakt, krevNivaa } from "@/lib/tilgang";

export const dynamic = "force-dynamic";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ukjentSesjon(sesjonsId: string): Response {
	return feilMedRemediation(
		404,
		"ukjent_sesjon",
		`Ingen checkout-sesjon «${sesjonsId}» for denne nøkkelens bruker.`,
		"Opprett en sesjon med POST /checkout, og bruk sesjons_id fra svaret. En nøkkel når kun sin egen brukers sesjoner.",
	);
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ sesjons_id: string }> },
) {
	const { sesjons_id } = await params;
	const tilgang = krevNivaa(request, "N1");
	if (!tilgang.ok) return tilgang.svar;

	if (!UUID_REGEX.test(sesjons_id)) return ukjentSesjon(sesjons_id);

	const klientRes = await klientForFullmakt(tilgang.fullmakt);
	if (!klientRes.ok) return klientRes.svar;

	try {
		const rad = await hentKurvRad(klientRes.klient, sesjons_id);
		if (!rad) return ukjentSesjon(sesjons_id);
		const tilstand = await byggSesjonsTilstand(klientRes.klient, rad);
		return jsonSvar(tilstand);
	} catch (e) {
		return serverFeil(e);
	}
}

const OppdaterSkjema = z
	.object({
		linjer: z
			.array(
				z.object({
					parti_id: z.uuid(),
					mengde: z.number().min(0).finite(),
				}),
			)
			.max(100)
			.optional(),
		leveringsvalg: z.enum(["henting", "levering"]).optional(),
		hentested: z.string().trim().max(200).optional(),
		hente_slot: z.string().trim().max(40).optional(),
		adresse: z.string().trim().max(200).optional(),
	})
	.refine(
		(d) =>
			d.linjer !== undefined ||
			d.leveringsvalg !== undefined ||
			d.hentested !== undefined ||
			d.hente_slot !== undefined ||
			d.adresse !== undefined,
		{ message: "Oppdateringen er tom." },
	);

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ sesjons_id: string }> },
) {
	const { sesjons_id } = await params;
	const tilgang = krevNivaa(request, "N2");
	if (!tilgang.ok) return tilgang.svar;
	const { fullmakt } = tilgang;

	const idemNokkel = lesIdempotencyKey(request);
	if (!idemNokkel) {
		return feilMedRemediation(
			400,
			"idempotency_key_mangler",
			"Skrivende kall krever Idempotency-Key-header (8–128 tegn).",
			"Generer en unik nøkkel per intensjon og send den som «Idempotency-Key: <verdi>».",
		);
	}

	if (!UUID_REGEX.test(sesjons_id)) return ukjentSesjon(sesjons_id);

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return feilMedRemediation(
			400,
			"ugyldig_json",
			"Forespørselskroppen er ikke gyldig JSON.",
			'Send JSON, f.eks. {"linjer":[{"parti_id":"<uuid>","mengde":2}]} eller {"leveringsvalg":"levering","adresse":"Gate 1, 3256 Larvik"}.',
		);
	}
	const parsed = OppdaterSkjema.safeParse(body);
	if (!parsed.success) {
		return feilMedRemediation(
			400,
			"ugyldig_input",
			"Oppdateringen har ikke gyldig form.",
			'Send minst ett av: linjer (SET-mengde per parti_id; 0 fjerner), leveringsvalg ("henting"|"levering"), hentested (fra hentesteder i tilstanden), hente_slot (fra hente_slots), adresse.',
			{
				valideringsfeil: parsed.error.issues.map(
					(i) => `${i.path.join(".")}: ${i.message}`,
				),
			},
		);
	}
	const input = parsed.data;

	const klientRes = await klientForFullmakt(fullmakt);
	if (!klientRes.ok) return klientRes.svar;
	const sb = klientRes.klient;

	return medIdempotens(fullmakt.kid, idemNokkel, async () => {
		try {
			const rad = await hentKurvRad(sb, sesjons_id);
			if (!rad) return ukjentSesjon(sesjons_id);
			if (rad.status === "bestilt") {
				const tilstand = await byggSesjonsTilstand(sb, rad);
				return feilMedRemediation(
					409,
					"allerede_fullfort",
					"Sesjonen er fullført og kan ikke endres.",
					"Ordren er bindende. Opprett en ny sesjon med POST /checkout for et nytt kjøp.",
					{ sesjons_id, ordre_id: tilstand.ordre_id },
				);
			}

			if (input.linjer && input.linjer.length > 0) {
				const ider = input.linjer.map((l) => l.parti_id);
				if (new Set(ider).size !== ider.length) {
					return feilMedRemediation(
						400,
						"duplikat_linje",
						"Samme parti_id forekommer flere ganger.",
						"Slå sammen til én linje per parti_id.",
					);
				}
				const satt = await settLinjer(sb, rad, input.linjer);
				if (!satt.ok) {
					return feilMedRemediation(
						409,
						"linjer_ikke_satt",
						"Noen linjer kunne ikke settes.",
						"Kontroller parti_id-ene mot /katalog og prøv igjen.",
						{ feilet: satt.feilet },
					);
				}
				const resv = await reserverSesjonslinjer(
					sb,
					sesjons_id,
					input.linjer.filter((l) => l.mengde > 0),
				);
				if (resv.utsolgte.length > 0 || resv.feilet.length > 0) {
					auditLogg(fullmakt, "checkout_oppdater", "reservasjon_avvist", {
						sesjons_id,
						...resv,
					});
					return feilMedRemediation(
						409,
						"reservasjon_avvist",
						"Noen varer kunne ikke reserveres i ønsket mengde.",
						"Hent tilstanden (GET /checkout/{sesjons_id}) og reduser mengden til maks_mengde, eller fjern linjen (mengde 0).",
						{ sesjons_id, utsolgte: resv.utsolgte, feilet: resv.feilet },
					);
				}
			}

			// Leverings-/hentevalg etter at linjene er på plass (hentesteder
			// utledes av faktiske linjer).
			const etterLinjer = await hentKurvRad(sb, sesjons_id);
			if (!etterLinjer) return ukjentSesjon(sesjons_id);
			if (
				input.leveringsvalg !== undefined ||
				input.hentested !== undefined ||
				input.hente_slot !== undefined ||
				input.adresse !== undefined
			) {
				const visning = await berikMinKurv(sb, {
					kurvId: etterLinjer.id,
					linjer: etterLinjer.linjer,
				});
				const lev = await oppdaterLevering(sb, etterLinjer, input, visning);
				if (!lev.ok) {
					return feilMedRemediation(
						400,
						lev.feil,
						lev.melding,
						lev.remediation,
						{ sesjons_id, ...lev.detaljer },
					);
				}
			}

			const tilSlutt = await hentKurvRad(sb, sesjons_id);
			if (!tilSlutt) return ukjentSesjon(sesjons_id);
			const tilstand = await byggSesjonsTilstand(sb, tilSlutt);
			auditLogg(fullmakt, "checkout_oppdater", "ok", {
				sesjons_id,
				antall_linjer: tilstand.linjer.length,
			});
			return jsonSvar(tilstand);
		} catch (e) {
			auditLogg(fullmakt, "checkout_oppdater", "serverfeil", { sesjons_id });
			return serverFeil(e);
		}
	});
}
