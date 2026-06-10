"use client";

// /portal/onboarding — orgnr→Brreg fyller navn/adresse, Mattilsynet-bekreftelse +
// kategorier, REKO-kobling (valgfritt) (§3.4/§4.7). Demo med simulert Brreg-oppslag.

import Link from "next/link";
import { useState } from "react";
import { Knapp } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { KATEGORI_ETIKETT, type Kategori } from "@/lib/domene";

const KATEGORIER = Object.keys(KATEGORI_ETIKETT) as Kategori[];

// Simulert Brreg-respons (i prod: lib/brreg.ts mot data.brreg.no).
const DEMO_BRREG: Record<string, { navn: string; adresse: string }> = {
	"912345678": {
		navn: "Stiklestad Gård",
		adresse: "Stiklestadvegen 12, 7656 Verdal",
	},
	"913456789": {
		navn: "Fjordglø Sjømat AS",
		adresse: "Fillan kai 3, 7240 Hitra",
	},
};

export default function Onboarding() {
	const [orgnr, setOrgnr] = useState("");
	const [oppslag, setOppslag] = useState<{
		navn: string;
		adresse: string;
	} | null>(null);
	const [feil, setFeil] = useState("");
	const [valgte, setValgte] = useState<Set<Kategori>>(new Set());
	const [mattilsynet, setMattilsynet] = useState(false);
	const [ferdig, setFerdig] = useState(false);

	function slaOpp() {
		const rent = orgnr.replace(/\s/g, "");
		if (!/^\d{9}$/.test(rent)) {
			setFeil("Organisasjonsnummer må være 9 siffer.");
			setOppslag(null);
			return;
		}
		setFeil("");
		const treff = DEMO_BRREG[rent] ?? {
			navn: "Ny produsent (demo)",
			adresse: "Henter fra Brønnøysundregistrene…",
		};
		setOppslag(treff);
	}

	function veksle(k: Kategori) {
		setValgte((prev) => {
			const ny = new Set(prev);
			if (ny.has(k)) ny.delete(k);
			else ny.add(k);
			return ny;
		});
	}

	const kanFullfore = oppslag && mattilsynet && valgte.size > 0;

	if (ferdig) {
		return (
			<div className="kr-container max-w-xl py-16 text-center">
				<div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success/15">
					<svg
						viewBox="0 0 24 24"
						className="h-8 w-8 text-success"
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
				<h1 className="serif mt-4 text-3xl text-ink">
					Velkommen, {oppslag?.navn}!
				</h1>
				<p className="mt-2 text-ink-2">
					Profilen din er opprettet. Du kan nå registrere ditt første parti.
				</p>
				<div className="mt-6 flex justify-center gap-3">
					<Link
						href="/portal/parti/ny"
						className="inline-flex min-h-[44px] items-center rounded-md bg-primary px-5 font-medium text-on-primary hover:bg-primary-pressed"
					>
						Registrer parti
					</Link>
					<Link
						href="/portal"
						className="inline-flex min-h-[44px] items-center rounded-md border border-border-strong px-5 text-ink hover:bg-subtle"
					>
						Til portalen
					</Link>
				</div>
			</div>
		);
	}

	const felt =
		"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary";

	return (
		<div className="kr-container max-w-2xl py-10">
			<Link href="/for-bonder" className="text-sm text-primary hover:underline">
				← Tilbake
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Bli produsent</h1>
			<p className="mt-1 text-ink-2">
				Vi henter det vi kan fra offentlige registre — du fyller minst mulig
				selv.
			</p>

			<div className="mt-8 space-y-6">
				{/* Orgnr */}
				<section className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">1. Organisasjonsnummer</h2>
					<div className="mt-3 flex gap-2">
						<input
							value={orgnr}
							onChange={(e) => setOrgnr(e.target.value)}
							inputMode="numeric"
							placeholder="9 siffer"
							aria-label="Organisasjonsnummer"
							aria-invalid={!!feil}
							className={felt}
						/>
						<Knapp onClick={slaOpp}>Slå opp</Knapp>
					</div>
					{feil && <p className="mt-2 text-sm text-error">{feil}</p>}
					{oppslag && (
						<div className="mt-3 rounded-md border border-border bg-subtle/40 p-4 text-sm">
							<p className="font-medium text-ink">{oppslag.navn}</p>
							<p className="text-ink-2">{oppslag.adresse}</p>
							<Merkelapp tone="verifisert" className="mt-2">
								Hentet fra Brønnøysund
							</Merkelapp>
						</div>
					)}
					<p className="mt-2 text-xs text-ink-3">
						Tips: prøv 912345678 for demo-oppslag.
					</p>
				</section>

				{/* Mattilsynet + kategorier */}
				<section className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">2. Hva selger du?</h2>
					<div className="mt-3 flex flex-wrap gap-2">
						{KATEGORIER.map((k) => (
							<button
								key={k}
								type="button"
								onClick={() => veksle(k)}
								aria-pressed={valgte.has(k)}
								className={`min-h-9 rounded-full border px-3.5 py-1.5 text-sm ${
									valgte.has(k)
										? "border-primary bg-primary text-on-primary"
										: "border-border-strong bg-surface text-ink-2 hover:bg-subtle"
								}`}
							>
								{KATEGORI_ETIKETT[k]}
							</button>
						))}
					</div>
					<label className="mt-4 flex items-start gap-3">
						<input
							type="checkbox"
							checked={mattilsynet}
							onChange={(e) => setMattilsynet(e.target.checked)}
							className="mt-0.5 h-5 w-5 accent-[var(--color-primary)]"
						/>
						<span className="text-sm text-ink-2">
							Jeg bekrefter at virksomheten er registrert hos Mattilsynet for
							salg av næringsmidler.
						</span>
					</label>
				</section>

				<div className="flex justify-end">
					<Knapp disabled={!kanFullfore} onClick={() => setFerdig(true)}>
						Fullfør registrering
					</Knapp>
				</div>
			</div>
		</div>
	);
}
