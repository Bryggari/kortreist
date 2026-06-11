// /portal — WEB-T14: bondeportal-dashboard fra DB (kanon §3.4 i funcspec):
// aktive partier, ordrer på egne varer (KUN egne linjer i miksede ordrer,
// §14-R3) og oppgjørs-sammendrag. Erstatter standalone-mocken (demo-innlogget
// Stiklestad) — all lesing skjer nå via cookie-sesjonen fra T04 under samme
// RLS som appen. Rolle-vakten kjøres BÅDE her og i layout (vakt.ts, cachet).
// Scope-lås T14: kun gating + dashboard-lesing — onboarding er T15,
// pakk→signer er T16.

import type { Metadata } from "next";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import {
	KLASSE_ETIKETT,
	type Kvalitetsklasse,
	prisInklMva,
} from "@/lib/domene";
import {
	enhetspris,
	klokkeslett,
	kroner,
	kronerDesimal,
	mengde,
} from "@/lib/format";
import { IngenTilgang } from "./IngenTilgang";
import {
	hentPortalDashboard,
	hentPortalIdentitet,
	type PortalOrdre,
} from "./vakt";

export const metadata: Metadata = {
	title: "Bondeportal",
	robots: { index: false },
};

const PARTI_STATUS_ETIKETT: Record<string, string> = {
	pakket: "Pakket",
	i_transport: "I transport",
};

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

export default async function Portal() {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent) {
		return <IngenTilgang epost={identitet.epost} />;
	}
	const { produsenter, aktivePartier, ordrer, oppgjor } =
		await hentPortalDashboard(identitet);

	if (produsenter.length === 0) {
		return (
			<div className="kr-container py-16">
				<div className="mx-auto max-w-md text-center">
					<p className="text-sm text-ink-3">Bondeportal</p>
					<h1 className="serif mt-1 text-3xl text-ink">
						Velkommen til Kortreist
					</h1>
					<p className="mt-3 text-ink-2">
						Kontoen din har produsentrolle, men ingen produsentprofil ennå.
						Registrer gården for å legge ut partier.
					</p>
					<div className="mt-6">
						<KnappLenke href="/portal/onboarding">Registrer gården</KnappLenke>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="kr-container py-10">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<p className="text-sm text-ink-3">
						Bondeportal · innlogget som {identitet.epost}
					</p>
					<h1 className="serif text-3xl text-ink">
						{produsenter.map((p) => p.navn).join(" · ")}
					</h1>
					{produsenter[0].sted && (
						<p className="mt-1 text-ink-2">{produsenter[0].sted}</p>
					)}
				</div>
				<KnappLenke href="/portal/parti/ny">+ Registrer nytt parti</KnappLenke>
			</div>

			{/* Nøkkeltall */}
			<dl className="mt-8 grid gap-4 sm:grid-cols-3">
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Aktive partier</dt>
					<dd className="serif text-3xl text-ink">{aktivePartier.length}</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Ordrer på dine varer</dt>
					<dd className="serif text-3xl text-ink">{ordrer.length}</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Netto til utbetaling</dt>
					<dd className="serif text-3xl text-primary">
						{kroner(Math.round(oppgjor.netto))}
					</dd>
				</div>
			</dl>

			{/* Aktive partier */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Aktive partier</h2>
				{aktivePartier.length === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen aktive partier ennå. Registrer et parti for å komme i gang.
					</p>
				) : (
					<div className="overflow-x-auto rounded-lg border border-border bg-surface">
						<table className="w-full text-left text-sm">
							<thead className="border-b border-border bg-subtle/50 text-ink-2">
								<tr>
									<th className="px-4 py-3 font-medium">Produkt</th>
									<th className="px-4 py-3 font-medium">Klasse</th>
									<th className="px-4 py-3 font-medium">Kjøpbart</th>
									<th className="px-4 py-3 font-medium">Pris (inkl. mva)</th>
									<th className="px-4 py-3 font-medium">Status</th>
									<th className="px-4 py-3 font-medium">Spor</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border">
								{aktivePartier.map((p) => (
									<tr key={p.id}>
										<td className="px-4 py-3 font-medium text-ink">
											{p.produktNavn}
										</td>
										<td className="px-4 py-3 text-ink-2">
											{KLASSE_ETIKETT[p.kvalitetsklasse as Kvalitetsklasse] ??
												p.kvalitetsklasse}
										</td>
										<td className="px-4 py-3 text-ink-2">
											{mengde(p.kjopbar, p.enhet)}
											{p.mengdeReservert > 0 && (
												<span className="text-ink-3">
													{" "}
													({mengde(p.mengdeReservert, p.enhet)} reservert)
												</span>
											)}
										</td>
										<td className="px-4 py-3 text-ink-2">
											{enhetspris(prisInklMva(p.prisGrunnlag), p.enhet)}
										</td>
										<td className="px-4 py-3">
											<Merkelapp
												tone={p.status === "pakket" ? "verifisert" : "noytral"}
											>
												{PARTI_STATUS_ETIKETT[p.status] ?? p.status}
											</Merkelapp>
										</td>
										<td className="px-4 py-3">
											{/* touchTargetMin 44 (design-kanon §3): min-h-11 treffflate */}
											<Link
												href={`/sporing/${p.sporingsId}`}
												className="inline-flex min-h-11 items-center font-mono text-xs text-primary hover:underline"
											>
												{p.sporingsId}
											</Link>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>

			{/* Ordrer på egne varer — kun egne linjer i miksede ordrer (§14-R3) */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Ordrer på dine varer</h2>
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

			{/* Oppgjørs-sammendrag */}
			<section className="mt-10 grid gap-6 md:grid-cols-2">
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">Oppgjør</h2>
					<dl className="mt-4 space-y-2 text-sm">
						<div className="flex justify-between">
							<dt className="text-ink-3">
								Brutto solgt (eks. mva, {oppgjor.antallLinjer}{" "}
								{oppgjor.antallLinjer === 1 ? "linje" : "linjer"})
							</dt>
							<dd className="text-ink">{kronerDesimal(oppgjor.brutto)}</dd>
						</div>
						<div className="flex justify-between">
							<dt className="text-ink-3">Provisjon og spread</dt>
							<dd className="text-ink">−{kronerDesimal(oppgjor.fradrag)}</dd>
						</div>
						<div className="flex justify-between border-t border-border pt-2">
							<dt className="font-medium text-ink">Netto til deg</dt>
							<dd className="serif text-lg text-primary">
								{kronerDesimal(oppgjor.netto)}
							</dd>
						</div>
					</dl>
					<p className="mt-3 text-xs text-ink-3">
						Omfatter betalte ordrer. Delrefusjon reverserer provisjon
						proporsjonalt per linje.
					</p>
				</div>
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">Salgsbilag og MVA</h2>
					<p className="mt-2 text-sm text-ink-2">
						{oppgjor.antallSalgsbilag === 0
							? "Ingen endelige salgsbilag ennå."
							: oppgjor.antallSalgsbilag === 1
								? "1 endelig salgsbilag."
								: `${oppgjor.antallSalgsbilag} endelige salgsbilag.`}{" "}
						Bilag genereres per selger-av-rekord når ordren er betalt. Hver
						ordrelinje bærer egen mva-sats (varer 15 %, tjenester 25 %) — du ser
						nøyaktig hva som er ditt.
					</p>
				</div>
			</section>
		</div>
	);
}
