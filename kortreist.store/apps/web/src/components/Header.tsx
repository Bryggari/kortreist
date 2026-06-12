"use client";

// Header — topp-navigasjon med eksponerte destinasjoner (ikke skjult hamburger
// uten etikett, design-kanon §3). Kurv-teller fra KurvContext.
// WEB-T26: region-badge «Din region: …» på alle sider (funcspec §3.0 —
// geografi fremtredende, ikke skjult filter). Valget leses SERVER-SIDE i
// rot-layouten (cookie) og sendes inn som prop, så badgen står i SSR-HTML-en
// uten JS. Uten valg vises «Velg sted»-oppfordringen — det er by-spørringen
// før handel (ingen tvang, design-kanon): lenken går til /velg-sted.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useKurv } from "@/kurv/KurvContext";
import type { RegionValg } from "@/lib/region-cookie";

const lenker = [
	{ href: "/butikk", tekst: "Butikk" },
	{ href: "/slik-fungerer-det", tekst: "Slik fungerer det" },
	{ href: "/for-bonder", tekst: "For bønder" },
	{ href: "/om", tekst: "Om" },
];

export function Header({
	regionValg = null,
}: {
	/** Server-lest stedsvalg fra region-cookien (layout) — null = ikke valgt. */
	regionValg?: RegionValg | null;
}) {
	const { antall, klar } = useKurv();
	const sti = usePathname();

	return (
		<header className="sticky top-0 z-40 border-b border-border bg-canvas/90 backdrop-blur">
			<div className="kr-container flex h-16 items-center justify-between gap-4">
				<Link href="/" className="flex items-center gap-2 font-semibold">
					<span className="grid h-8 w-8 place-items-center rounded-md bg-primary text-on-primary">
						<svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
							<path
								d="M12 3c4 2 6 6 6 10-3 0-5-1-6-3-1 2-3 3-6 3 0-4 2-8 6-10z"
								fill="currentColor"
							/>
						</svg>
					</span>
					<span className="serif text-lg">Kortreist</span>
				</Link>

				<nav
					aria-label="Hovedmeny"
					className="hidden items-center gap-1 md:flex"
				>
					{lenker.map((l) => {
						const aktiv = sti === l.href || sti.startsWith(l.href + "/");
						return (
							<Link
								key={l.href}
								href={l.href}
								aria-current={aktiv ? "page" : undefined}
								className={`rounded-md px-3 py-2 text-sm transition-colors hover:bg-subtle ${
									aktiv ? "font-medium text-primary" : "text-ink-2"
								}`}
							>
								{l.tekst}
							</Link>
						);
					})}
				</nav>

				<div className="flex items-center gap-2">
					{/* Region-badge (WEB-T26): synlig på alle bredder, klikkbar → bytt
					    felt på /velg-sted. Én sammenhengende tekstnode («Din region: X»)
					    så SSR-HTML-en er curl-lesbar uten JS. Target ≥ 44px (min-h-11). */}
					<Link
						href="/velg-sted"
						aria-current={sti === "/velg-sted" ? "page" : undefined}
						aria-label={
							regionValg
								? `Din region: ${regionValg.navn} — bytt sted`
								: "Velg sted for å se varer nær deg"
						}
						className="flex min-h-11 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-sm text-ink-2 hover:bg-subtle"
					>
						<svg
							viewBox="0 0 24 24"
							className="h-4 w-4 shrink-0"
							aria-hidden="true"
						>
							<path
								d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10z"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
								strokeLinejoin="round"
							/>
							<circle
								cx="12"
								cy="11"
								r="2.2"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
							/>
						</svg>
						<span className="max-w-32 truncate sm:max-w-48">
							{regionValg ? `Din region: ${regionValg.navn}` : "Velg sted"}
						</span>
					</Link>
					<Link
						href="/portal"
						className="hidden rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-subtle sm:block"
					>
						Bondeportal
					</Link>
					{/* Fritekst-søk (WEB-T20) — eksponert destinasjon, alle bredder. */}
					<Link
						href="/sok"
						aria-label="Søk i katalogen"
						className="grid h-11 min-w-11 place-items-center rounded-md border border-border-strong bg-surface px-3 hover:bg-subtle"
					>
						<svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
							<circle
								cx="11"
								cy="11"
								r="7"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
							/>
							<path
								d="M16.2 16.2 21 21"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
								strokeLinecap="round"
							/>
						</svg>
					</Link>
					<Link
						href="/kurv"
						className="relative grid h-11 min-w-11 place-items-center rounded-md border border-border-strong bg-surface px-3 hover:bg-subtle"
						aria-label={`Handlekurv${klar && antall ? `, ${antall} varer` : ""}`}
					>
						<svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
							<path
								d="M6 6h15l-1.5 9h-12L6 6zm0 0L5 3H2m6 18a1 1 0 100-2 1 1 0 000 2zm10 0a1 1 0 100-2 1 1 0 000 2z"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
						{klar && antall > 0 && (
							<span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent-pressed px-1 text-xs font-semibold text-on-primary">
								{antall}
							</span>
						)}
					</Link>
				</div>
			</div>
		</header>
	);
}
