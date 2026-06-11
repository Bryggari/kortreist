// Footer — eksponerte destinasjoner + juridiske lenker (EAA/GDPR-krav, §8).
// WEB-T23: nyhetsbrev-påmelding (delt layout → vises også på presentasjonssidene).

import Link from "next/link";
import { NyhetsbrevSkjema } from "./NyhetsbrevSkjema";

const kolonner = [
	{
		tittel: "Handle",
		lenker: [
			{ href: "/butikk", tekst: "Butikk" },
			{ href: "/kurv", tekst: "Handlekurv" },
			{ href: "/slik-fungerer-det", tekst: "Slik fungerer det" },
		],
	},
	{
		tittel: "For bønder",
		lenker: [
			{ href: "/for-bonder", tekst: "Bli produsent" },
			{ href: "/portal", tekst: "Bondeportal" },
			{ href: "/portal/parti/ny", tekst: "Registrer parti" },
		],
	},
	{
		tittel: "Selskap",
		lenker: [
			{ href: "/om", tekst: "Om Kortreist" },
			{ href: "/baerekraft", tekst: "Bærekraft" },
		],
	},
	{
		tittel: "Juridisk",
		lenker: [
			{ href: "/personvern", tekst: "Personvern" },
			{ href: "/vilkar", tekst: "Vilkår" },
			{ href: "/slik-rangerer-vi", tekst: "Slik rangerer vi varer" },
			{ href: "/tilgjengelighetserklaering", tekst: "Tilgjengelighet" },
		],
	},
];

export function Footer() {
	return (
		<footer className="mt-16 border-t border-border bg-subtle/60">
			<div className="kr-container py-12">
				<div className="mb-10 border-b border-border pb-10">
					<NyhetsbrevSkjema />
				</div>
				<div className="grid grid-cols-2 gap-8 md:grid-cols-4">
					{kolonner.map((kol) => (
						<div key={kol.tittel}>
							<h2 className="mb-3 text-sm font-semibold text-ink">
								{kol.tittel}
							</h2>
							<ul className="space-y-2">
								{kol.lenker.map((l) => (
									<li key={l.href}>
										<Link
											href={l.href}
											className="text-sm text-ink-2 hover:text-primary"
										>
											{l.tekst}
										</Link>
									</li>
								))}
							</ul>
						</div>
					))}
				</div>
				<div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-sm text-ink-3 md:flex-row md:items-center md:justify-between">
					<p>© {2026} Kortreist. Kortreist mat, rett fra bonden.</p>
					<p>Data lagres i EU/EØS. Priser inkl. mva.</p>
				</div>
			</div>
		</footer>
	);
}
