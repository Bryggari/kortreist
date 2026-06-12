// POST /checkout/{sesjons_id}/kanseller — kanseller sesjonen (WEB-T49,
// spec/06 §M6). Tynn fasade-semantikk: sesjonen ER kurven, så kansellering
// tømmer kurvlinjene via EKSISTERENDE RPC fjern_fra_kurv (0010), som også
// frigjør aktive reservasjoner i samme kall. Ingen ordre-effekt — en
// fullført sesjon kan ikke kanselleres (ordren er bindende; angrerett
// håndteres i retur-flyten der den gjelder). N2+ og Idempotency-Key.

import { z } from "zod";
import { byggSesjonsTilstand, hentKurvRad } from "@/lib/checkout";
import { lesIdempotencyKey, medIdempotens } from "@/lib/idempotens";
import { feilMedRemediation, jsonSvar, serverFeil } from "@/lib/svar";
import { auditLogg, klientForFullmakt, krevNivaa } from "@/lib/tilgang";

export const dynamic = "force-dynamic";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Kansellering tar ingen felter — tom body (eller {}) er gyldig.
const KansellerSkjema = z.object({}).passthrough();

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
			"Generer en unik nøkkel og send den som «Idempotency-Key: <verdi>».",
		);
	}

	if (!UUID_REGEX.test(sesjons_id)) {
		return feilMedRemediation(
			404,
			"ukjent_sesjon",
			`Ingen checkout-sesjon «${sesjons_id}» for denne nøkkelens bruker.`,
			"Bruk sesjons_id fra POST /checkout-svaret.",
		);
	}

	const tekst = await request.text();
	if (tekst.trim() !== "") {
		try {
			KansellerSkjema.parse(JSON.parse(tekst));
		} catch {
			return feilMedRemediation(
				400,
				"ugyldig_json",
				"Forespørselskroppen er ikke gyldig JSON.",
				"Send tom body eller {} — kansellering tar ingen felter.",
			);
		}
	}

	const klientRes = await klientForFullmakt(fullmakt);
	if (!klientRes.ok) return klientRes.svar;
	const sb = klientRes.klient;

	return medIdempotens(fullmakt.kid, idemNokkel, async () => {
		try {
			const rad = await hentKurvRad(sb, sesjons_id);
			if (!rad) {
				return feilMedRemediation(
					404,
					"ukjent_sesjon",
					`Ingen checkout-sesjon «${sesjons_id}» for denne nøkkelens bruker.`,
					"Bruk sesjons_id fra POST /checkout-svaret. En nøkkel når kun sin egen brukers sesjoner.",
				);
			}
			if (rad.status === "bestilt") {
				const tilstand = await byggSesjonsTilstand(sb, rad);
				return feilMedRemediation(
					409,
					"allerede_fullfort",
					"Sesjonen er fullført — ordren er bindende og kan ikke kanselleres her.",
					"For varer med angrerett: følg retur-informasjonen i ordrebekreftelsen. Ferskvarer er unntatt angrerett (angrl. § 22 b).",
					{ sesjons_id, ordre_id: tilstand.ordre_id },
				);
			}

			// Tøm linjene — fjern_fra_kurv frigjør aktiv reservasjon per linje.
			const feilet: string[] = [];
			for (const linje of rad.linjer) {
				const res = await sb.rpc("fjern_fra_kurv", {
					p_kurv_id: rad.id,
					p_parti_id: linje.parti_id,
				});
				if (res.error) feilet.push(linje.parti_id);
			}
			// Nullstill checkout-input (eier-RLS): en kansellert sesjon skal
			// ikke lekke hentested/adresse/avviksaksept inn i neste sesjon på
			// samme kurv-rad (stale input ville ellers omgått valideringen).
			const nullstill = await sb
				.from("kurv")
				.update({ hentepunkt: null, adresse: null, avvik_aksept: null })
				.eq("id", rad.id);
			if (nullstill.error) {
				throw new Error(
					`Kunne ikke nullstille sesjonen: ${nullstill.error.message}`,
				);
			}
			if (feilet.length > 0) {
				return feilMedRemediation(
					502,
					"kansellering_ufullstendig",
					"Noen linjer kunne ikke fjernes.",
					"Gjenta kallet med samme Idempotency-Key, eller fjern linjene enkeltvis med POST /checkout/{sesjons_id} (mengde 0).",
					{ sesjons_id, feilet },
				);
			}

			auditLogg(fullmakt, "checkout_kanseller", "ok", { sesjons_id });
			return jsonSvar({
				status: "kansellert",
				sesjons_id,
				linjer: [],
				reservasjoner_frigitt: true,
			});
		} catch (e) {
			auditLogg(fullmakt, "checkout_kanseller", "serverfeil", { sesjons_id });
			return serverFeil(e);
		}
	});
}
