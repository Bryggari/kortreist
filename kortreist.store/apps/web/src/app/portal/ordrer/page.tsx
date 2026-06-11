// /portal/ordrer — WEB-T17: egne ordrelinjer (funcspec §3.4; kanon §3
// Ordrelinje / §14-R3: produsent ser KUN egne linjer i en delt (mikset)
// ordre — forbrukeren ser hele sin ordre). KUN visning (scope-lås T17).
//
// All lesing gjenbruker dashboard-read-modellen fra T14 (portal/vakt.ts):
// ordrelinje_select_produsent (0002) er autoritativ — webs eierskaps-filter
// er presisjon/forsvar i dybden, aldri en utvidelse av tilgang (byggespec
// §10). «Din andel» summerer kun egne linjer — aldri hele ordrens beløp.
//
// Vakt: server-side rolle-vakt i page (T14-mønsteret — layouts re-rendres
// ikke ved klientnavigasjon).

import type { Metadata } from "next";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { klokkeslett, kronerDesimal, mengde } from "@/lib/format";
import { IngenTilgang } from "../IngenTilgang";
import {
	hentPortalDashboard,
	hentPortalIdentitet,
	type PortalOrdre,
} from "../vakt";

export const metadata: Metadata = {
	title: "Dine ordrer",
	robots: { index: false },
};

/** ordre_status_check (0001) → visningsnavn (samme som dashbordet). */
const ORDRE_STATUS_ETIKETT: Record<string, string> = {
	opprettet: "Opprettet",
	reservert: "Reservert",
	betalt: "Betalt",
	plukket: "Plukkes",
	levert: "Levert",
	bekreftet: "Bekreftet",
	kansellert: "Kansellert",
	refundert: "Refundert",
};

function ordreTone(
	status: PortalOrdre["status"],
): "verifisert" | "noytral" | "advarsel" {
	if (status === "betalt" || status === "bekreftet") return "verifisert";
	if (status === "kansellert" || status === "refundert") return "advarsel";
	return "noytral";
}

export default async function OrdrerSide() {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent) {
		return <IngenTilgang epost={identitet.epost} />;
	}
	const { produsenter, ordrer } = await hentPortalDashboard(identitet);

	if (produsenter.length === 0) {
		return <ManglerProfil />;
	}

	return (
		<div className="kr-container py-10">
			{/* touchTargetMin 44 (design-kanon §3): min-h-11 på alle lenker */}
			<Link
				href="/portal"
				className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
			>
				← Tilbake til portalen
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Dine ordrer</h1>
			<p className="mt-1 text-ink-2">
				Ordrer med varer fra {produsenter.map((p) => p.navn).join(" · ")}. I en
				mikset ordre ser du kun dine egne linjer — aldri andre produsenters.
			</p>

			<section className="mt-8">
				{ordrer.length === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen ordrer på dine varer ennå.
					</p>
				) : (
					<ul className="space-y-4">
						{ordrer.map((ordre) => (
							<li
								key={ordre.id}
								className="rounded-lg border border-border bg-surface p-5"
							>
								<div className="flex flex-wrap items-center justify-between gap-3">
									<div>
										<p className="font-mono text-xs text-ink-3">{ordre.id}</p>
										<p className="mt-1 text-sm text-ink-2">
											{klokkeslett(ordre.opprettet)}
										</p>
									</div>
									<Merkelapp tone={ordreTone(ordre.status)}>
										{ORDRE_STATUS_ETIKETT[ordre.status] ?? ordre.status}
									</Merkelapp>
								</div>
								<ul className="mt-4 divide-y divide-border border-t border-border">
									{ordre.linjer.map((linje) => (
										<li
											key={linje.id}
											className="flex flex-wrap items-center justify-between gap-3 py-3"
										>
											<div>
												<p className="font-medium text-ink">
													{mengde(linje.mengde, linje.enhet)} ×{" "}
													{linje.produktNavn}
												</p>
												<div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
													{linje.sporingsId && (
														<Link
															href={`/sporing/${linje.sporingsId}`}
															className="inline-flex min-h-11 items-center font-mono text-primary hover:underline"
														>
															{linje.sporingsId}
														</Link>
													)}
													{linje.selgerAvRekord === "kortreist" && (
														<Merkelapp tone="noytral">
															Kortreist-salg (spread)
														</Merkelapp>
													)}
													{linje.refundertMengde > 0 && (
														<Merkelapp tone="advarsel">
															Refundert{" "}
															{mengde(linje.refundertMengde, linje.enhet)}
														</Merkelapp>
													)}
												</div>
											</div>
											<p className="text-ink-2">
												{kronerDesimal(linje.linjesum)}{" "}
												<span className="text-xs text-ink-3">eks. mva</span>
											</p>
										</li>
									))}
								</ul>
								<p className="mt-3 text-right text-sm text-ink-2">
									Din andel:{" "}
									<strong className="font-medium text-ink">
										{kronerDesimal(ordre.minAndel)}
									</strong>{" "}
									<span className="text-ink-3">eks. mva</span>
								</p>
							</li>
						))}
					</ul>
				)}
			</section>

			<p className="mt-6 flex flex-wrap items-center gap-1 text-sm text-ink-3">
				Oppgjør og salgsbilag for betalte ordrer finner du under{" "}
				<Link
					href="/portal/oppgjor"
					className="inline-flex min-h-11 items-center text-primary hover:underline"
				>
					oppgjør
				</Link>
				.
			</p>
		</div>
	);
}

function ManglerProfil() {
	return (
		<div className="kr-container max-w-xl py-16 text-center">
			<h1 className="serif text-3xl text-ink">Mangler produsentprofil</h1>
			<p className="mt-3 text-ink-2">
				Kontoen har produsentrolle, men ingen produsentprofil. Fullfør
				onboardingen først, så finner du ordrene dine her.
			</p>
			<div className="mt-6 flex justify-center">
				<KnappLenke href="/portal/onboarding">Til onboarding</KnappLenke>
			</div>
		</div>
	);
}
