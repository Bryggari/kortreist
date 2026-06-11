// Paginering — server-rendret sidenavigasjon for katalogen (WEB-T05).
// Design-kanon §5: paginering/«last mer» i kjøpsflyt — IKKE infinite scroll.
// Rene lenker med rel=prev/next: fungerer uten JS, curl-/crawler-lesbar.

import Link from "next/link";
import { type ButikkSearchParams, butikkLenke } from "./KatalogFilter";

const lenkeKlasse =
	"inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border px-3 text-sm transition-colors";
const aktivKlasse = "border-primary bg-primary font-medium text-on-primary";
const passivKlasse =
	"border-border-strong bg-surface text-ink-2 hover:bg-subtle";

/** Sidetall som vises: 1, …, vindu rundt gjeldende, …, siste. */
function synligeSider(side: number, antall: number): (number | "…")[] {
	if (antall <= 7) return Array.from({ length: antall }, (_, i) => i + 1);
	const sett = new Set<number>([1, antall]);
	for (let s = side - 1; s <= side + 1; s++) {
		if (s >= 1 && s <= antall) sett.add(s);
	}
	const sortert = [...sett].sort((a, b) => a - b);
	const ut: (number | "…")[] = [];
	let forrige = 0;
	for (const s of sortert) {
		if (forrige && s - forrige > 1) ut.push("…");
		ut.push(s);
		forrige = s;
	}
	return ut;
}

export function Paginering({
	sp,
	side,
	antallSider,
	sti = "/butikk",
}: {
	sp: ButikkSearchParams;
	side: number;
	antallSider: number;
	/** Basissti for sidelenkene — /sok (WEB-T20) gjenbruker pagineringen. */
	sti?: string;
}) {
	if (antallSider <= 1) return null;

	const tilSide = (s: number) =>
		butikkLenke(sp, { side: s === 1 ? undefined : String(s) }, sti);

	return (
		<nav aria-label="Sider" className="mt-10 flex flex-wrap items-center gap-2">
			{side > 1 ? (
				<Link
					rel="prev"
					href={tilSide(side - 1)}
					className={`${lenkeKlasse} ${passivKlasse}`}
				>
					← Forrige
				</Link>
			) : null}

			{synligeSider(side, antallSider).map((s, i) =>
				s === "…" ? (
					<span
						key={`hopp-${i}`}
						className="px-1 text-ink-3"
						aria-hidden="true"
					>
						…
					</span>
				) : (
					<Link
						key={s}
						href={tilSide(s)}
						aria-current={s === side ? "page" : undefined}
						aria-label={`Side ${s}`}
						className={`${lenkeKlasse} ${s === side ? aktivKlasse : passivKlasse}`}
					>
						{s}
					</Link>
				),
			)}

			{side < antallSider ? (
				<Link
					rel="next"
					href={tilSide(side + 1)}
					className={`${lenkeKlasse} ${passivKlasse}`}
				>
					Neste →
				</Link>
			) : null}
		</nav>
	);
}
