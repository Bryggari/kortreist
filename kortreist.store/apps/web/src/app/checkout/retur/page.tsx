"use client";

// /checkout/retur — Vipps-redirect-landing → ordrebekreftelse (§3.2/§4.4).
// Idempotent: dobbel-redirect gir samme ordre (§R-W3). Setter status betalt.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { KnappLenke } from "@/components/Knapp";
import { hentOrdre, type LagretOrdre, settStatus } from "@/kurv/ordreLager";
import { kroner } from "@/lib/format";

function ReturInnhold() {
	const sp = useSearchParams();
	const id = sp.get("ordre") ?? "";
	const [ordre, setOrdre] = useState<LagretOrdre | null>(null);
	const [klar, setKlar] = useState(false);

	useEffect(() => {
		// Simulert Vipps-bekreftelse: marker betalt (idempotent). localStorage leses
		// først etter mount, derfor setState i effekt.
		settStatus(id, "betalt");
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setOrdre(hentOrdre(id));
		setKlar(true);
	}, [id]);

	if (!klar) {
		return (
			<div className="kr-container py-20 text-center">
				<p className="text-ink-3">Bekrefter betaling hos Vipps…</p>
			</div>
		);
	}

	if (!ordre) {
		return (
			<div className="kr-container py-20 text-center">
				<h1 className="serif text-3xl text-ink">Fant ikke ordren</h1>
				<p className="mt-3 text-ink-2">
					Ordren kan ha utløpt i denne nettleseren.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	return (
		<div className="kr-container max-w-2xl py-16 text-center">
			<div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success/15">
				<svg
					viewBox="0 0 24 24"
					className="h-9 w-9 text-success"
					aria-hidden="true"
				>
					<path
						d="M5 13l4 4L19 7"
						fill="none"
						stroke="currentColor"
						strokeWidth="2.4"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
			</div>
			<h1 className="serif mt-5 text-3xl text-ink">
				Takk! Betalingen er bekreftet
			</h1>
			<p className="mt-2 text-ink-2">
				Ordre <span className="font-mono text-ink">{ordre.id}</span> er betalt.
				Kvittering er sendt til {ordre.kunde.epost}.
			</p>

			<div className="mt-8 rounded-lg border border-border bg-surface p-6 text-left">
				<div className="flex justify-between border-b border-border pb-3">
					<span className="text-ink-2">Totalt betalt</span>
					<span className="serif text-xl text-ink">
						{kroner(ordre.utkast.total_inkl_mva)}
					</span>
				</div>
				<p className="mt-3 text-sm text-ink-2">
					{ordre.leveringsvalg === "henting"
						? `Hentes: ${ordre.hentepunkt}`
						: `Leveres til: ${ordre.adresse}`}
				</p>
				<p className="mt-1 text-sm text-ink-3">
					{ordre.linjer.length} {ordre.linjer.length === 1 ? "vare" : "varer"} ·{" "}
					{ordre.rund_opp
						? `inkl. ${kroner(ordre.utkast.avrunding_til_stiftelse)} til stiftelsen`
						: "ingen avrunding"}
				</p>
			</div>

			<div className="mt-6 flex flex-col items-center gap-3">
				<KnappLenke href={`/ordre/${ordre.id}`} full>
					Følg ordren
				</KnappLenke>
				<Link href="/butikk" className="text-sm text-primary hover:underline">
					Fortsett å handle
				</Link>
			</div>
		</div>
	);
}

export default function ReturSide() {
	return (
		<Suspense
			fallback={
				<div className="kr-container py-20 text-center text-ink-3">Laster…</div>
			}
		>
			<ReturInnhold />
		</Suspense>
	);
}
