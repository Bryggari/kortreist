"use client";

// /portal/parti/ny — registrer parti + pakk→signer (kjerneflyt §6.2/§4.7).
// Hendelse A (atomisk): parti + sporingspost + merking + HACCP-logg + bilag-mal —
// alt eller rollback. Demo genererer artefaktene klient-side; i prod = Supabase RPC.

import Link from "next/link";
import { useState } from "react";
import { Knapp } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import type { Produkt } from "@/lib/domene";
import {
	type Enhet,
	KATEGORI_ETIKETT,
	type Kategori,
	MVA_VARE,
} from "@/lib/domene";
import { kroner } from "@/lib/format";
import { lovpaalagtMerking } from "@/lib/merking";

type Skjema = {
	navn: string;
	kategori: Kategori;
	enhet: Enhet;
	klasse: "1_kurant" | "2_ukurant";
	mengde: string;
	pris: string;
	holdbarhet: string;
	kjolSone: "ambient" | "kjøl" | "frys";
	opprinnelsesland: string;
};

type Artefakter = {
	sporingsId: string;
	merking: { etikett: string; verdi: string }[];
	haccp: { sone: string; tid: string };
	bilag: { mvaSats: number; eksMva: number; mva: number; inklMva: number };
};

const KATEGORIER = Object.keys(KATEGORI_ETIKETT) as Kategori[];

function lagSporingsId(kategori: Kategori): string {
	const pre = kategori.slice(0, 3).toUpperCase();
	const t = Date.now().toString(36).toUpperCase().slice(-5);
	const r = Math.floor(Math.random() * 1296)
		.toString(36)
		.toUpperCase()
		.padStart(2, "0");
	return `KR-${pre}-${t}-${r}`;
}

export default function NyttParti() {
	const [steg, setSteg] = useState(1);
	const [f, setF] = useState<Skjema>({
		navn: "",
		kategori: "gronnsaker",
		enhet: "kg",
		klasse: "1_kurant",
		mengde: "",
		pris: "",
		holdbarhet: "",
		kjolSone: "kjøl",
		opprinnelsesland: "Norge",
	});
	const [artefakter, setArtefakter] = useState<Artefakter | null>(null);

	function oppdater<K extends keyof Skjema>(k: K, v: Skjema[K]) {
		setF((p) => ({ ...p, [k]: v }));
	}

	const steg1Gyldig = f.navn.trim().length >= 2;
	const steg2Gyldig =
		Number(f.mengde) > 0 && Number(f.pris) > 0 && f.holdbarhet;

	function signer() {
		// Hendelse A — atomisk: alle artefakter lages sammen eller ikke i det hele tatt.
		const eksMva = Number(f.pris) * Number(f.mengde);
		const inkl = Math.round(eksMva * (1 + MVA_VARE));
		const pseudoProdukt: Produkt = {
			id: "ny",
			produsent_id: "prod-stikle",
			navn: f.navn,
			kategori: f.kategori,
			enhet: f.enhet,
			beskrivelse: "",
			opphavshistorie: "",
			bilde_url: "",
			allergener: [],
			opprinnelsesland: f.opprinnelsesland,
			geografisk_opphav: f.opprinnelsesland,
		};
		setArtefakter({
			sporingsId: lagSporingsId(f.kategori),
			merking: lovpaalagtMerking(pseudoProdukt),
			haccp: { sone: f.kjolSone, tid: new Date().toISOString() },
			bilag: {
				mvaSats: MVA_VARE,
				eksMva: Math.round(eksMva),
				mva: Math.round(inkl - eksMva),
				inklMva: inkl,
			},
		});
		setSteg(4);
	}

	const felt =
		"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary";
	const label = "mb-1 block text-sm font-medium text-ink";

	return (
		<div className="kr-container max-w-2xl py-10">
			<Link href="/portal" className="text-sm text-primary hover:underline">
				← Tilbake til portalen
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Registrer parti</h1>
			<p className="mt-1 text-ink-2">
				Pakk → signer. Sporing, merking, HACCP og bilag-mal lages i samme grep.
			</p>

			{/* Stegindikator */}
			<ol className="mt-6 flex gap-2">
				{["Produkt", "Mengde & pris", "Pakk", "Signert"].map((t, i) => (
					<li
						key={t}
						className={`flex-1 rounded-md border p-2 text-center text-xs ${
							steg >= i + 1
								? "border-primary bg-primary/5 text-ink"
								: "border-border bg-surface text-ink-3"
						}`}
					>
						{i + 1}. {t}
					</li>
				))}
			</ol>

			<div className="mt-6 rounded-lg border border-border bg-surface p-6">
				{steg === 1 && (
					<div className="space-y-4">
						<div>
							<label htmlFor="navn" className={label}>
								Produktnavn
							</label>
							<input
								id="navn"
								value={f.navn}
								onChange={(e) => oppdater("navn", e.target.value)}
								placeholder="F.eks. Mandelpotet"
								className={felt}
							/>
						</div>
						<div className="grid gap-4 sm:grid-cols-2">
							<div>
								<label htmlFor="kategori" className={label}>
									Kategori
								</label>
								<select
									id="kategori"
									value={f.kategori}
									onChange={(e) =>
										oppdater("kategori", e.target.value as Kategori)
									}
									className={felt}
								>
									{KATEGORIER.map((k) => (
										<option key={k} value={k}>
											{KATEGORI_ETIKETT[k]}
										</option>
									))}
								</select>
							</div>
							<div>
								<label htmlFor="enhet" className={label}>
									Enhet
								</label>
								<select
									id="enhet"
									value={f.enhet}
									onChange={(e) => oppdater("enhet", e.target.value as Enhet)}
									className={felt}
								>
									<option value="kg">kg</option>
									<option value="stk">stk</option>
									<option value="l">liter</option>
								</select>
							</div>
						</div>
						<div>
							<label htmlFor="opphav" className={label}>
								Opprinnelse / geografisk opphav
							</label>
							<input
								id="opphav"
								value={f.opprinnelsesland}
								onChange={(e) => oppdater("opprinnelsesland", e.target.value)}
								className={felt}
							/>
						</div>
						<div className="flex justify-end">
							<Knapp disabled={!steg1Gyldig} onClick={() => setSteg(2)}>
								Neste
							</Knapp>
						</div>
					</div>
				)}

				{steg === 2 && (
					<div className="space-y-4">
						<div>
							<label className={label}>Kvalitetsklasse</label>
							<div className="grid grid-cols-2 gap-3">
								{(["1_kurant", "2_ukurant"] as const).map((kl) => (
									<button
										key={kl}
										type="button"
										onClick={() => oppdater("klasse", kl)}
										aria-pressed={f.klasse === kl}
										className={`min-h-[44px] rounded-md border p-3 text-sm ${
											f.klasse === kl
												? "border-primary bg-primary/5 ring-1 ring-primary"
												: "border-border-strong bg-surface hover:bg-subtle"
										}`}
									>
										{kl === "1_kurant"
											? "Klasse 1 (kurant)"
											: "Klasse 2 (ukurant)"}
									</button>
								))}
							</div>
						</div>
						<div className="grid gap-4 sm:grid-cols-2">
							<div>
								<label htmlFor="mengde" className={label}>
									Mengde ({f.enhet})
								</label>
								<input
									id="mengde"
									type="number"
									min="0"
									value={f.mengde}
									onChange={(e) => oppdater("mengde", e.target.value)}
									className={felt}
								/>
							</div>
							<div>
								<label htmlFor="pris" className={label}>
									Pris per {f.enhet} (eks. mva)
								</label>
								<input
									id="pris"
									type="number"
									min="0"
									value={f.pris}
									onChange={(e) => oppdater("pris", e.target.value)}
									className={felt}
								/>
							</div>
						</div>
						<div>
							<label htmlFor="holdbar" className={label}>
								Holdbar til
							</label>
							<input
								id="holdbar"
								type="date"
								value={f.holdbarhet}
								onChange={(e) => oppdater("holdbarhet", e.target.value)}
								className={felt}
							/>
						</div>
						<div className="flex justify-between">
							<Knapp variant="secondary" onClick={() => setSteg(1)}>
								Tilbake
							</Knapp>
							<Knapp disabled={!steg2Gyldig} onClick={() => setSteg(3)}>
								Neste
							</Knapp>
						</div>
					</div>
				)}

				{steg === 3 && (
					<div className="space-y-4">
						<div>
							<label className={label}>Kjøl-sone ved pakking (HACCP)</label>
							<div className="grid grid-cols-3 gap-3">
								{(["ambient", "kjøl", "frys"] as const).map((s) => (
									<button
										key={s}
										type="button"
										onClick={() => oppdater("kjolSone", s)}
										aria-pressed={f.kjolSone === s}
										className={`min-h-[44px] rounded-md border p-3 text-sm capitalize ${
											f.kjolSone === s
												? "border-primary bg-primary/5 ring-1 ring-primary"
												: "border-border-strong bg-surface hover:bg-subtle"
										}`}
									>
										{s === "ambient" ? "Rom" : s}
									</button>
								))}
							</div>
						</div>
						<div className="rounded-md border border-border bg-subtle/40 p-4 text-sm text-ink-2">
							Når du signerer, opprettes parti, sporings-ID, lovpålagt merking,
							HACCP-loggpost og bilag-mal i én atomisk operasjon. Feiler ett
							ledd, rulles alt tilbake.
						</div>
						<div className="flex justify-between">
							<Knapp variant="secondary" onClick={() => setSteg(2)}>
								Tilbake
							</Knapp>
							<Knapp onClick={signer}>Signer og publiser</Knapp>
						</div>
					</div>
				)}

				{steg === 4 && artefakter && (
					<div className="space-y-5">
						<div className="flex items-center gap-2">
							<span className="grid h-9 w-9 place-items-center rounded-full bg-success/15">
								<svg
									viewBox="0 0 24 24"
									className="h-5 w-5 text-success"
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
							</span>
							<h2 className="serif text-xl text-ink">
								Parti signert — Hendelse A fullført
							</h2>
						</div>

						<div className="rounded-md border border-border p-4">
							<p className="text-sm text-ink-3">Sporings-ID (generert)</p>
							<p className="font-mono text-ink">{artefakter.sporingsId}</p>
							<p className="mt-1 text-xs text-ink-3">
								QR og offentlig sporingsside aktiveres når partiet skrives til
								backend.
							</p>
						</div>

						<div className="rounded-md border border-border p-4">
							<p className="mb-2 text-sm font-medium text-ink">
								Lovpålagt merking
							</p>
							<dl className="space-y-1 text-sm">
								{artefakter.merking.map((m) => (
									<div key={m.etikett} className="flex justify-between gap-3">
										<dt className="text-ink-3">{m.etikett}</dt>
										<dd className="text-ink">{m.verdi}</dd>
									</div>
								))}
							</dl>
						</div>

						<div className="grid gap-4 sm:grid-cols-2">
							<div className="rounded-md border border-border p-4 text-sm">
								<p className="mb-1 font-medium text-ink">HACCP-loggpost</p>
								<p className="text-ink-2 capitalize">
									Sone: {artefakter.haccp.sone}
								</p>
								<p className="text-ink-3">
									{artefakter.haccp.tid.slice(0, 16).replace("T", " ")}
								</p>
							</div>
							<div className="rounded-md border border-border p-4 text-sm">
								<p className="mb-1 font-medium text-ink">Bilag-mal</p>
								<p className="text-ink-2">
									Eks. mva: {kroner(artefakter.bilag.eksMva)}
								</p>
								<p className="text-ink-2">
									Mva ({Math.round(artefakter.bilag.mvaSats * 100)} %):{" "}
									{kroner(artefakter.bilag.mva)}
								</p>
								<p className="font-medium text-ink">
									Inkl. mva: {kroner(artefakter.bilag.inklMva)}
								</p>
							</div>
						</div>

						<div className="flex flex-wrap gap-2">
							<Merkelapp tone="verifisert">Parti opprettet</Merkelapp>
							<Merkelapp tone="verifisert">Sporing aktiv</Merkelapp>
							<Merkelapp tone="verifisert">Merking håndhevet</Merkelapp>
							<Merkelapp tone="verifisert">Bilag-mal lagret</Merkelapp>
						</div>

						<div className="flex gap-3">
							<Knapp
								onClick={() => {
									setArtefakter(null);
									setSteg(1);
									setF((p) => ({
										...p,
										navn: "",
										mengde: "",
										pris: "",
										holdbarhet: "",
									}));
								}}
							>
								Nytt parti
							</Knapp>
							<Link
								href="/portal"
								className="inline-flex min-h-[44px] items-center rounded-md border border-border-strong px-5 text-ink hover:bg-subtle"
							>
								Til portalen
							</Link>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
