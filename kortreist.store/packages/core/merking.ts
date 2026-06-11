// merking.ts (core-rot) — lovpålagt merking per kategori (§4.2/§5, byggespec T06).
// Promotert fra core/web/merking.ts (MOB-T01, spec/07 §P1b/§P6: kjerne-i-rot).
// Leses fra produkt.juridisk_status (jsonb) via de typede §5-aksessorene i
// ./validering — SAMME skjema som håndheves ved opprettelse (kanon §18.3:
// håndheves ved opprettelse, vises ved salg). Ingen typede merkekolonner,
// ingen mock: felt som mangler i jsonb vises ikke (ærlig fallback).

import type { Produkt } from "./domene";
import {
	allergenVisning,
	eggMerking,
	fiskMerking,
	honningMerking,
	opprinnelseMerking,
} from "./validering";

export type MerkeFelt = { etikett: string; verdi: string; advarsel?: boolean };

export function lovpaalagtMerking(
	p: Pick<
		Produkt,
		| "navn"
		| "kategori"
		| "allergener"
		| "art"
		| "villfanget"
		| "fangstomrade"
		| "fangstdato"
		| "opprinnelsesland"
		| "geografisk_opphav"
		| "vektklasse"
	>,
): MerkeFelt[] {
	const felt: MerkeFelt[] = [];
	// Aksessorene leser jsonb-felter; Produkt-read-modellen har dem flatet ut
	// (domene.ts: `...juridiskStatus(rad)`), så vi pakker dem tilbake som
	// juridisk_status-objekt — én lesevei, ett skjema.
	const js = { juridisk_status: p };

	switch (p.kategori) {
		case "fisk_sjomat": {
			const fisk = fiskMerking(js);
			if (fisk) {
				felt.push({ etikett: "Art", verdi: fisk.art });
				felt.push({
					etikett: "Produksjonsform",
					verdi: fisk.villfanget ? "Villfanget" : "Oppdrettet",
				});
				felt.push({ etikett: "Fangstområde", verdi: fisk.fangstomrade });
				felt.push({ etikett: "Fangst-/slaktedato", verdi: fisk.fangstdato });
				if (fisk.vektklasse)
					felt.push({ etikett: "Vektklasse", verdi: fisk.vektklasse });
			}
			break;
		}

		case "honning": {
			const honning = honningMerking(js);
			if (honning) {
				felt.push({
					etikett: "Geografisk opphav",
					verdi: honning.geografisk_opphav,
				});
			}
			// Advarselen er statisk lovtekst (§4.2) — alltid på for honning.
			felt.push({
				etikett: "Advarsel",
				verdi: "Ikke til barn under 12 måneder",
				advarsel: true,
			});
			break;
		}

		case "egg": {
			const egg = eggMerking(js);
			if (egg) {
				felt.push({
					etikett: "Kvalitets-/vektklasse",
					verdi: egg.vektklasse,
				});
				if (egg.opprinnelsesland)
					felt.push({
						etikett: "Opprinnelsesland",
						verdi: egg.opprinnelsesland,
					});
			}
			break;
		}

		case "gronnsaker":
		case "frukt_baer": {
			const opprinnelse = opprinnelseMerking(js);
			if (opprinnelse)
				felt.push({
					etikett: "Opprinnelsesland",
					verdi: opprinnelse.opprinnelsesland,
				});
			break;
		}

		default: {
			const opprinnelse = opprinnelseMerking(js);
			if (opprinnelse)
				felt.push({
					etikett: "Opprinnelsesland",
					verdi: opprinnelse.opprinnelsesland,
				});
			break;
		}
	}

	// Alle kategorier: allergener alltid (§4.2). Typet kolonne (0009).
	// WEB-T40 (funn #19, matinfo. art. 9 nr. 1 c / art. 21): ærlig tre-
	// tilstandstekst fra core — tom kolonne er «ikke oppgitt», ALDRI det
	// gamle implisitt-allergenfrie «Ingen kjente».
	felt.push({
		etikett: "Allergener",
		verdi: allergenVisning(p.allergener).tekst,
	});

	return felt;
}
