// SorteringsVelger — sortering for felt-avgrenset katalog (WEB-T27,
// funksjonsspec §3.2/§4.1: «sortering (avstand/sted, produsent, pris)»).
// Rene lenker (GET) — server-rendret, fungerer uten JS, samme chip-språk som
// KatalogFilter (T05). Avstand er default når nedslagsfelt er valgt (§4.1b:
// avstand kjøper→hentested via haversine i core) — default-chipen lenker
// derfor UTEN sort-param. Tokens via Tailwind-utilities fra theme.ts (T03);
// min-h-11 = 44px touch-target (design-kanon §7).

import Link from "next/link";
import { type ButikkSearchParams, butikkLenke } from "./KatalogFilter";

/** Gyldige sort-verdier i ?sort= — valideres mot denne listen i page. */
export const SORTERINGER = ["avstand", "sted", "produsent", "pris"] as const;
export type Sortering = (typeof SORTERINGER)[number];

const ETIKETT: Record<Sortering, string> = {
	avstand: "Avstand",
	sted: "Sted",
	produsent: "Produsent",
	pris: "Pris",
};

// Samme chip-klasser som KatalogFilter (T05) — ett visuelt språk for valg.
const chip =
	"inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm transition-colors";
const chipPa = "border-primary bg-primary text-on-primary";
const chipAv = "border-border-strong bg-surface text-ink-2 hover:bg-subtle";

export function SorteringsVelger({
	sp,
	valgt,
	sti = "/butikk",
}: {
	sp: ButikkSearchParams;
	/** Aktiv sortering (page sender default «avstand» når felt er valgt). */
	valgt: Sortering;
	/** Basissti for lenkene — samme mønster som KatalogFilter/Paginering. */
	sti?: string;
}) {
	return (
		<div className="mb-8 flex flex-wrap items-center gap-2">
			<span className="w-full text-xs font-medium uppercase tracking-wide text-ink-3 sm:w-auto sm:min-w-24">
				Sortering
			</span>
			{SORTERINGER.map((s) => (
				<Link
					key={s}
					// Default (avstand) = ingen sort-param: kanonisk URL uten støy.
					href={butikkLenke(sp, { sort: s === "avstand" ? undefined : s }, sti)}
					aria-current={valgt === s ? "true" : undefined}
					className={`${chip} ${valgt === s ? chipPa : chipAv}`}
				>
					{ETIKETT[s]}
				</Link>
			))}
		</div>
	);
}
