// LokaleBonder — WEB-T30: produsent-kort for «Lokale bønder i {felt}» på
// forsiden (funcspec §3.0 geografi-først; byggespec §10 nedslagsfelt-
// invariant). Ren server-komponent uten klient-JS: hvert kort er én lenke
// til /produsent/[id] (produsent-mini-siten, §3.2). Avstand kjøper→produsent
// kommer ferdig beregnet fra call-site (core avstandKm over feltsenteret,
// T25/T27-mønsteret) — vises kun når den kan beregnes ærlig, aldri gjettet.
// Ingen karusell (design-kanon §5): statisk grid. Hele kortet er klikkflate
// (≥44px touch-target, kanon §7).

import Link from "next/link";
import type { Produsent } from "@/lib/domene";

// Avstand i km med ÉN desimal, nb-NO — samme format som PartiKort (T27),
// konsekvent på tvers av kort-typene.
const KM_FORMAT = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});

export type LokalBonde = {
	produsent: Produsent;
	/** Avstand kjøper (feltsenter) → produsent i km; null = vises ikke. */
	avstandKm: number | null;
};

export function LokaleBonder({ bonder }: { bonder: LokalBonde[] }) {
	if (bonder.length === 0) {
		return (
			<p className="rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center text-ink-2">
				Ingen produsenter er registrert i feltet ennå.
			</p>
		);
	}
	return (
		<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
			{bonder.map(({ produsent, avstandKm }) => {
				// Én sammenhengende tekstnode per linje (template literal) —
				// SSR-HTML uten React-kommentarskiller, lesbar for curl/LLM.
				const stedOgRegion = [produsent.sted, produsent.region]
					.filter(Boolean)
					.join(", ");
				const stedslinje =
					avstandKm != null
						? `${stedOgRegion} · ${KM_FORMAT.format(avstandKm)} km fra deg`
						: stedOgRegion;
				return (
					<article
						key={produsent.id}
						className="group rounded-lg border border-border bg-surface shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-md)]"
					>
						<Link
							href={`/produsent/${produsent.id}`}
							className="flex h-full min-h-[44px] flex-col p-5"
						>
							<h3 className="serif text-xl leading-tight text-ink group-hover:text-primary">
								{produsent.navn}
							</h3>
							{stedslinje && (
								<p className="mt-1 text-sm text-ink-2">{stedslinje}</p>
							)}
							{produsent.kort_historie && (
								<p className="mt-3 text-sm text-ink-3">
									{produsent.kort_historie}
								</p>
							)}
							<p className="mt-auto pt-4 text-sm font-medium text-primary">
								Se gården og varene →
							</p>
						</Link>
					</article>
				);
			})}
		</div>
	);
}
