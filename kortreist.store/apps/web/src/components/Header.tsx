"use client";

// Header — topp-navigasjon med eksponerte destinasjoner (ikke skjult hamburger
// uten etikett, design-kanon §3). Kurv-teller fra KurvContext.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useKurv } from "@/kurv/KurvContext";

const lenker = [
	{ href: "/butikk", tekst: "Butikk" },
	{ href: "/slik-fungerer-det", tekst: "Slik fungerer det" },
	{ href: "/for-bonder", tekst: "For bønder" },
	{ href: "/om", tekst: "Om" },
];

export function Header() {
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
					<Link
						href="/portal"
						className="hidden rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-subtle sm:block"
					>
						Bondeportal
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
							<span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-on-primary">
								{antall}
							</span>
						)}
					</Link>
				</div>
			</div>
		</header>
	);
}
