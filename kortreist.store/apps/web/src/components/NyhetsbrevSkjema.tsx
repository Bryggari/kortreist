"use client";

// NyhetsbrevSkjema — WEB-T23: e-post-påmelding med eksplisitt GDPR-samtykke.
// Checkbox er ALDRI forhåndskrysset (GDPR art. 4 nr. 11 / design-kanon:
// ingen mørke mønstre) og samtykketeksten er identisk med det som logges i
// DB (delt konstant SAMTYKKE_TEKST). Lenker til /personvern. Progressiv
// forbedring: vanlig form-post mot /api/nyhetsbrev fungerer uten JavaScript
// (PRG → ?nyhetsbrev=ok|feil, vises via useSearchParams i egen
// Suspense-grense); med JavaScript sendes JSON med inline-status (aria-live).

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { SAMTYKKE_TEKST } from "@/lib/nyhetsbrev";
import { Knapp } from "./Knapp";

const MELDING_OK =
	"Takk! Påmeldingen er registrert. Den må bekreftes (to trinn) før du mottar nyhetsbrev.";
const MELDING_FEIL = "Påmeldingen feilet. Prøv igjen senere.";

type Status =
	| { type: "klar" }
	| { type: "sender" }
	| { type: "ok" }
	| { type: "feil"; melding: string };

/** PRG-fallback (form-post uten JavaScript): utfall fra ?nyhetsbrev=ok|feil. */
function PrgMelding() {
	const utfall = useSearchParams().get("nyhetsbrev");
	if (utfall === "ok") return <span className="text-ink">{MELDING_OK}</span>;
	if (utfall === "feil")
		return <span className="text-ink">{MELDING_FEIL}</span>;
	return null;
}

export function NyhetsbrevSkjema() {
	const [status, setStatus] = useState<Status>({ type: "klar" });

	async function sendInn(hendelse: FormEvent<HTMLFormElement>) {
		hendelse.preventDefault();
		const form = hendelse.currentTarget;
		const data = new FormData(form);
		setStatus({ type: "sender" });
		try {
			const svar = await fetch("/api/nyhetsbrev", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					epost: String(data.get("epost") ?? "").trim(),
					samtykke: data.get("samtykke") === "ja",
				}),
			});
			if (svar.ok) {
				form.reset();
				setStatus({ type: "ok" });
			} else {
				const body = (await svar.json().catch(() => null)) as {
					feil?: string;
				} | null;
				setStatus({ type: "feil", melding: body?.feil ?? MELDING_FEIL });
			}
		} catch {
			setStatus({ type: "feil", melding: MELDING_FEIL });
		}
	}

	return (
		<section aria-labelledby="nyhetsbrev-tittel" className="max-w-xl">
			<h2
				id="nyhetsbrev-tittel"
				className="mb-1 text-sm font-semibold text-ink"
			>
				Nyhetsbrev
			</h2>
			<p className="mb-3 text-sm text-ink-2">
				Sesongvarsler og nye produsenter, rett fra bonden. Helt frivillig — meld
				deg av når som helst.
			</p>
			<form action="/api/nyhetsbrev" method="post" onSubmit={sendInn}>
				<div className="flex flex-col gap-2 sm:flex-row">
					<label htmlFor="nyhetsbrev-epost" className="sr-only">
						E-postadresse
					</label>
					<input
						id="nyhetsbrev-epost"
						name="epost"
						type="email"
						required
						maxLength={254}
						autoComplete="email"
						placeholder="din@epost.no"
						className="min-h-[44px] flex-1 rounded-md border border-border-strong bg-surface px-4 text-sm text-ink focus-visible:outline-2"
					/>
					<Knapp type="submit" disabled={status.type === "sender"}>
						{status.type === "sender" ? "Sender…" : "Meld meg på"}
					</Knapp>
				</div>
				<label
					htmlFor="nyhetsbrev-samtykke"
					className="mt-3 flex items-start gap-2 text-sm text-ink-2"
				>
					{/* Aldri forhåndskrysset (GDPR) — brukeren må aktivt krysse av. */}
					<input
						id="nyhetsbrev-samtykke"
						name="samtykke"
						type="checkbox"
						value="ja"
						required
						className="mt-0.5 size-6 shrink-0 accent-primary"
					/>
					<span>
						{SAMTYKKE_TEKST}{" "}
						<Link href="/personvern" className="underline hover:text-primary">
							Les personvernerklæringen
						</Link>
						.
					</span>
				</label>
				<p aria-live="polite" className="mt-2 min-h-5 text-sm">
					{status.type === "ok" && (
						<span className="text-ink">{MELDING_OK}</span>
					)}
					{status.type === "feil" && (
						<span className="text-ink">{status.melding}</span>
					)}
					{status.type === "klar" && (
						<Suspense fallback={null}>
							<PrgMelding />
						</Suspense>
					)}
				</p>
			</form>
		</section>
	);
}
