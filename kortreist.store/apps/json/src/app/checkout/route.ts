// POST /checkout — opprett ACP-checkout-sesjon (WEB-T49, spec/06 §M6).
// Sesjonen er en TYNN FASADE over brukerens kurv-rad (sesjons_id ==
// kurv_id, spec/07 §P10.3 [LÅST]): linjene settes med SET-semantikk via
// eksisterende RPC, varene reserveres (§14-R2), og hele tilstanden
// rekomputeres fra basen. KREVER N2+ (§M7b: all stateful handling går
// gjennom den autentiserte, menneske-autoriserte døren — ingen anonyme
// skriv) og Idempotency-Key (§M6).

import { berikMinKurv } from "@kortreist/core/kurv";
import { z } from "zod";
import {
	byggSesjonsTilstand,
	hentAapenKurv,
	hentKurvRad,
	oppdaterLevering,
	reserverSesjonslinjer,
	settLinjer,
} from "@/lib/checkout";
import { lesIdempotencyKey, medIdempotens } from "@/lib/idempotens";
import { feilMedRemediation, jsonSvar, serverFeil } from "@/lib/svar";
import { auditLogg, klientForFullmakt, krevNivaa } from "@/lib/tilgang";

export const dynamic = "force-dynamic";

const OpprettSkjema = z.object({
	linjer: z
		.array(
			z.object({
				parti_id: z.uuid(),
				mengde: z.number().positive().finite(),
			}),
		)
		.min(1)
		.max(100),
	leveringsvalg: z.enum(["henting", "levering"]).optional(),
	hentested: z.string().trim().max(200).optional(),
	hente_slot: z.string().trim().max(40).optional(),
	adresse: z.string().trim().max(200).optional(),
});

export async function POST(request: Request) {
	const tilgang = krevNivaa(request, "N2");
	if (!tilgang.ok) return tilgang.svar;
	const { fullmakt } = tilgang;

	const idemNokkel = lesIdempotencyKey(request);
	if (!idemNokkel) {
		return feilMedRemediation(
			400,
			"idempotency_key_mangler",
			"Skrivende kall krever Idempotency-Key-header (8–128 tegn).",
			"Generer en unik nøkkel per intensjon (f.eks. en uuid) og send den som «Idempotency-Key: <verdi>». Gjenta kallet med SAMME nøkkel ved usikkerhet — du får samme resultat, aldri dobbel effekt.",
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return feilMedRemediation(
			400,
			"ugyldig_json",
			"Forespørselskroppen er ikke gyldig JSON.",
			'Send JSON: {"linjer":[{"parti_id":"<uuid>","mengde":1}]}.',
		);
	}
	const parsed = OpprettSkjema.safeParse(body);
	if (!parsed.success) {
		return feilMedRemediation(
			400,
			"ugyldig_input",
			"Forespørselen har ikke gyldig form.",
			'Send {"linjer":[{"parti_id":"<uuid fra /katalog eller /resolve>","mengde":<tall over 0>}],"leveringsvalg"?:"henting"|"levering","hentested"?,"hente_slot"?,"adresse"?}.',
			{
				valideringsfeil: parsed.error.issues.map(
					(i) => `${i.path.join(".")}: ${i.message}`,
				),
			},
		);
	}
	const input = parsed.data;
	const ider = input.linjer.map((l) => l.parti_id);
	if (new Set(ider).size !== ider.length) {
		return feilMedRemediation(
			400,
			"duplikat_linje",
			"Samme parti_id forekommer flere ganger.",
			"Slå sammen til én linje per parti_id med samlet mengde.",
		);
	}

	const klientRes = await klientForFullmakt(fullmakt);
	if (!klientRes.ok) return klientRes.svar;
	const sb = klientRes.klient;

	return medIdempotens(fullmakt.kid, idemNokkel, async () => {
		try {
			// SET-semantikk over brukerens åpne kurv (delt med app/web — §P5:
			// det finnes ingen egen «agent-kurv»).
			const eksisterende = await hentAapenKurv(sb);
			const satt = await settLinjer(sb, eksisterende, input.linjer);
			if (!satt.ok) {
				auditLogg(fullmakt, "checkout_opprett", "avvist", {
					feilet: satt.feilet,
				});
				return feilMedRemediation(
					409,
					"linjer_ikke_satt",
					"Noen linjer kunne ikke settes i kurven.",
					"Kontroller parti_id-ene mot /katalog og prøv igjen med gyldige linjer.",
					{ feilet: satt.feilet },
				);
			}

			// Reservasjon (klar til kjøp, §14-R2) — taper rapporteres ærlig.
			const resv = await reserverSesjonslinjer(sb, satt.kurvId, input.linjer);
			if (resv.utsolgte.length > 0 || resv.feilet.length > 0) {
				auditLogg(fullmakt, "checkout_opprett", "reservasjon_avvist", {
					sesjons_id: satt.kurvId,
					...resv,
				});
				return feilMedRemediation(
					409,
					"reservasjon_avvist",
					"Noen varer kunne ikke reserveres i ønsket mengde.",
					"Hent sesjonstilstanden (GET /checkout/{sesjons_id}) og reduser mengden til maks_mengde, eller fjern linjen (mengde 0) med POST /checkout/{sesjons_id}.",
					{
						sesjons_id: satt.kurvId,
						utsolgte: resv.utsolgte,
						feilet: resv.feilet,
					},
				);
			}

			// Valgfritt leverings-/hentevalg allerede ved opprettelse.
			const rad = await hentKurvRad(sb, satt.kurvId);
			if (!rad) throw new Error("Sesjonen forsvant under opprettelse");
			if (
				input.leveringsvalg !== undefined ||
				input.hentested !== undefined ||
				input.hente_slot !== undefined ||
				input.adresse !== undefined
			) {
				const visning = await berikMinKurv(sb, {
					kurvId: rad.id,
					linjer: rad.linjer,
				});
				const lev = await oppdaterLevering(sb, rad, input, visning);
				if (!lev.ok) {
					return feilMedRemediation(
						400,
						lev.feil,
						lev.melding,
						lev.remediation,
						{ sesjons_id: rad.id, ...lev.detaljer },
					);
				}
			}

			const tilstand = await byggSesjonsTilstand(
				sb,
				(await hentKurvRad(sb, satt.kurvId)) ?? rad,
			);
			auditLogg(fullmakt, "checkout_opprett", "ok", {
				sesjons_id: tilstand.sesjons_id,
				antall_linjer: tilstand.linjer.length,
			});
			return jsonSvar(tilstand, 201);
		} catch (e) {
			auditLogg(fullmakt, "checkout_opprett", "serverfeil");
			return serverFeil(e);
		}
	});
}
