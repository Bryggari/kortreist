// merking.ts — lovpålagt merking per kategori (§4.2/§5, byggespec T06).
// Rendres fra Produkt.juridisk_status-felter; håndheves ved opprettelse, vises ved salg.

import type { Produkt } from "./domene";

export type MerkeFelt = { etikett: string; verdi: string; advarsel?: boolean };

export function lovpaalagtMerking(p: Produkt): MerkeFelt[] {
	const felt: MerkeFelt[] = [];

	switch (p.kategori) {
		case "fisk":
			felt.push({ etikett: "Art", verdi: p.navn });
			felt.push({
				etikett: "Opprinnelse",
				verdi: p.villfanget ? "Villfanget" : "Oppdrettet",
			});
			if (p.fangstomrade)
				felt.push({ etikett: "Fangstområde", verdi: p.fangstomrade });
			if (p.fangstdato)
				felt.push({ etikett: "Fangst-/slaktedato", verdi: p.fangstdato });
			break;

		case "honning":
			if (p.geografisk_opphav)
				felt.push({ etikett: "Geografisk opphav", verdi: p.geografisk_opphav });
			felt.push({
				etikett: "Advarsel",
				verdi: "Ikke til barn under 12 måneder",
				advarsel: true,
			});
			break;

		case "egg":
			if (p.opprinnelsesland)
				felt.push({ etikett: "Opprinnelsesland", verdi: p.opprinnelsesland });
			if (p.vektklasse)
				felt.push({ etikett: "Kvalitets-/vektklasse", verdi: p.vektklasse });
			break;

		case "grønt":
		case "bær":
			felt.push({
				etikett: "Opprinnelsesland",
				verdi: p.opprinnelsesland ?? "Norge",
			});
			break;

		default:
			if (p.opprinnelsesland)
				felt.push({ etikett: "Opprinnelsesland", verdi: p.opprinnelsesland });
			break;
	}

	// Alle kategorier: allergener alltid (§4.2).
	felt.push({
		etikett: "Allergener",
		verdi: p.allergener.length ? p.allergener.join(", ") : "Ingen kjente",
	});

	return felt;
}
