"use client";

// /ordre/[id] — status (bekreftet → plukkes → klar/på vei), QR ved henting,
// ferskhets-/kjøl-narrativ (§3.2/§4.4). Tilstandsmaskin vist. Klient-side (localStorage).

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import {
	hentOrdre,
	type LagretOrdre,
	type OrdreStatus,
} from "@/kurv/ordreLager";
import { klokkeslett, kroner } from "@/lib/format";

const STEG: { nokkel: OrdreStatus; tittel: string; tekst: string }[] = [
	{ nokkel: "betalt", tittel: "Betalt", tekst: "Vipps-betaling bekreftet." },
	{
		nokkel: "plukket",
		tittel: "Plukkes",
		tekst: "Bonden pakker varene dine i kjøl.",
	},
	{
		nokkel: "levert",
		tittel: "Klar / på vei",
		tekst: "Klar for henting på REKO-punktet.",
	},
	{
		nokkel: "bekreftet",
		tittel: "Bekreftet",
		tekst: "Mottatt — takk for handelen.",
	},
];

function stegIndeks(status: OrdreStatus): number {
	const i = STEG.findIndex((s) => s.nokkel === status);
	// opprettet/reservert teller som «før betalt»
	return i >= 0 ? i : status === "betalt" ? 0 : 0;
}

export default function OrdreSide({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = use(params);
	const [ordre, setOrdre] = useState<LagretOrdre | null>(null);
	const [klar, setKlar] = useState(false);

	useEffect(() => {
		// Ordre ligger i localStorage — leses først etter mount.
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setOrdre(hentOrdre(id));
		setKlar(true);
	}, [id]);

	if (!klar) {
		return (
			<div className="kr-container py-16">
				<p className="text-ink-3">Laster ordre…</p>
			</div>
		);
	}

	if (!ordre) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Fant ikke ordren</h1>
				<p className="mt-3 text-ink-2">
					Denne ordren finnes ikke i nettleseren din.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	const aktiv = stegIndeks(ordre.status);

	return (
		<div className="kr-container max-w-3xl py-10">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<p className="font-mono text-sm text-ink-3">{ordre.id}</p>
					<h1 className="serif mt-1 text-3xl text-ink">Din ordre</h1>
					<p className="mt-1 text-ink-2">
						Bestilt {klokkeslett(ordre.opprettet)}
					</p>
				</div>
				<Merkelapp tone="verifisert">
					{STEG[aktiv]?.tittel ?? "Betalt"}
				</Merkelapp>
			</div>

			{/* Statusmaskin */}
			<ol className="mt-8 grid gap-4 sm:grid-cols-4">
				{STEG.map((s, i) => {
					const naadd = i <= aktiv;
					return (
						<li
							key={s.nokkel}
							className={`rounded-lg border p-4 ${
								naadd
									? "border-primary bg-primary/5"
									: "border-border bg-surface"
							}`}
						>
							<div className="flex items-center gap-2">
								<span
									className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${
										naadd
											? "bg-primary text-on-primary"
											: "bg-subtle text-ink-3"
									}`}
								>
									{i + 1}
								</span>
								<span
									className={`text-sm font-medium ${naadd ? "text-ink" : "text-ink-3"}`}
								>
									{s.tittel}
								</span>
							</div>
							<p className="mt-2 text-xs text-ink-3">{s.tekst}</p>
						</li>
					);
				})}
			</ol>

			{/* Henteinfo */}
			<div className="mt-8 grid gap-6 md:grid-cols-2">
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">
						{ordre.leveringsvalg === "henting" ? "Henting" : "Levering"}
					</h2>
					<p className="mt-2 text-ink-2">
						{ordre.leveringsvalg === "henting"
							? ordre.hentepunkt
							: ordre.adresse}
					</p>
					<p className="mt-3 text-sm text-ink-3">
						Varene holdes kjølt i emballasjen frem til henting. Vis ordre-ID
						eller QR på sporingssidene ved henting.
					</p>
				</div>

				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">Betaling</h2>
					<dl className="mt-3 space-y-1.5 text-sm">
						<div className="flex justify-between">
							<dt className="text-ink-3">Varer</dt>
							<dd className="text-ink">
								{kroner(ordre.utkast.sum_varer_inkl_mva)}
							</dd>
						</div>
						{ordre.utkast.leveringsgebyr_inkl_mva > 0 && (
							<div className="flex justify-between">
								<dt className="text-ink-3">Levering</dt>
								<dd className="text-ink">
									{kroner(ordre.utkast.leveringsgebyr_inkl_mva)}
								</dd>
							</div>
						)}
						{ordre.utkast.avrunding_til_stiftelse > 0 && (
							<div className="flex justify-between">
								<dt className="text-ink-3">Til stiftelsen</dt>
								<dd className="text-ink">
									{kroner(ordre.utkast.avrunding_til_stiftelse)}
								</dd>
							</div>
						)}
						<div className="flex justify-between border-t border-border pt-2">
							<dt className="font-medium text-ink">Totalt</dt>
							<dd className="serif text-lg text-ink">
								{kroner(ordre.utkast.total_inkl_mva)}
							</dd>
						</div>
					</dl>
				</div>
			</div>

			{/* Varelinjer med sporing */}
			<section className="mt-8">
				<h2 className="serif mb-3 text-lg text-ink">Varer i ordren</h2>
				<ul className="divide-y divide-border rounded-lg border border-border bg-surface">
					{ordre.linjer.map((l) => (
						<li
							key={l.parti_id}
							className="flex items-center justify-between gap-3 p-4"
						>
							<div>
								<p className="font-medium text-ink">
									{l.mengde} × {l.produkt_navn}
								</p>
								<p className="text-sm text-ink-3">{l.produsent_navn}</p>
							</div>
							<Link
								href={`/sporing/${l.sporings_id}`}
								className="text-sm font-medium text-primary hover:underline"
							>
								Spor →
							</Link>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
