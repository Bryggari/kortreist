// kurvBeregning — felles bro fra kurv-linjer (parti_id + mengde) til ordreutkast.
// Brukes av /kurv og /checkout. Holder beregningen ett sted (R-W4: ingen drift).

import type { BeriketParti } from "@/lib/data";
import { berikParti, partiForId } from "@/lib/data";
import {
	byggOrdreUtkast,
	type KurvLinje,
	kjopbarMengde,
	type OrdreUtkast,
} from "@/lib/domene";

export type KurvRad = {
	b: BeriketParti;
	mengde: number;
	tilgjengelig: number;
};

export function bygdeRader(linjer: KurvLinje[]): KurvRad[] {
	return linjer
		.map((l) => {
			const parti = partiForId(l.parti_id);
			const b = parti ? berikParti(parti) : null;
			if (!b) return null;
			return {
				b,
				mengde: l.mengde,
				tilgjengelig: kjopbarMengde(b.parti),
			};
		})
		.filter((x): x is KurvRad => x !== null);
}

export function utkastFraRader(
	rader: KurvRad[],
	leveringsvalg: "henting" | "levering",
): OrdreUtkast {
	return byggOrdreUtkast(
		rader.map((r) => ({
			parti: r.b.parti,
			produkt: r.b.produkt,
			produsent: r.b.produsent,
			mengde: r.mengde,
		})),
		leveringsvalg,
	);
}
