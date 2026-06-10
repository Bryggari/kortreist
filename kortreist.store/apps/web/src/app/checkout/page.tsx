"use client";

// /checkout — 7–8 felt, inline-validering, enkolonne, gjest-flyt default, totalpris
// (inkl. levering + 15 % mva) tidlig (§4.4). Vipps web-flyt: beginOrder → redirect.
// Frivillig avrunding → stiftelse (§7/§14-R6). Reservasjon/rad-lås server-side i prod.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KnappLenke } from "@/components/Knapp";
import { useKurv } from "@/kurv/KurvContext";
import { bygdeRader, utkastFraRader } from "@/kurv/kurvBeregning";
import { type LagretOrdre, lagreOrdre, nyOrdreId } from "@/kurv/ordreLager";
import { prisInklMva } from "@/lib/domene";
import { kroner } from "@/lib/format";

const HENTEPUNKT = [
	"REKO Innherred — Verdal stasjon",
	"REKO Follo — Ås torg",
	"REKO Hitra–Frøya — Fillan kai",
	"REKO Hadeland — Gran sentrum",
	"REKO Gudbrandsdalen — Vågå",
	"REKO Voss — Vangen",
];

type Feil = Partial<Record<"navn" | "epost" | "telefon" | "adresse", string>>;

function valider(
	f: { navn: string; epost: string; telefon: string; adresse: string },
	levering: boolean,
): Feil {
	const feil: Feil = {};
	if (f.navn.trim().length < 2) feil.navn = "Skriv inn fullt navn.";
	if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.epost))
		feil.epost = "Skriv inn en gyldig e-postadresse.";
	if (!/^(\+47)?[\s]?\d{8}$/.test(f.telefon.replace(/\s/g, "")))
		feil.telefon = "Skriv inn et norsk mobilnummer (8 siffer).";
	if (levering && f.adresse.trim().length < 5)
		feil.adresse = "Skriv inn leveringsadresse.";
	return feil;
}

export default function Checkout() {
	const router = useRouter();
	const { linjer, tom, klar } = useKurv();
	const [levering, setLevering] = useState(false);
	const [rundOpp, setRundOpp] = useState(true);
	const [hentepunkt, setHentepunkt] = useState(HENTEPUNKT[0]);
	const [form, setForm] = useState({
		navn: "",
		epost: "",
		telefon: "",
		adresse: "",
	});
	const [feil, setFeil] = useState<Feil>({});
	const [sender, setSender] = useState(false);

	const rader = bygdeRader(linjer);
	const utkast = utkastFraRader(rader, levering ? "levering" : "henting");
	const avrunding = rundOpp ? 2 : 0;
	const total = utkast.total_inkl_mva + avrunding;

	if (klar && rader.length === 0 && !sender) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Tom kurv</h1>
				<p className="mt-3 text-ink-2">Legg til varer før du går til kassen.</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	function oppdater(felt: keyof typeof form, verdi: string) {
		setForm((f) => ({ ...f, [felt]: verdi }));
		if (feil[felt]) setFeil((e) => ({ ...e, [felt]: undefined }));
	}

	function send(e: React.FormEvent) {
		e.preventDefault();
		const v = valider(form, levering);
		setFeil(v);
		if (Object.values(v).some(Boolean)) {
			const forste = document.querySelector<HTMLElement>(
				"[aria-invalid='true']",
			);
			forste?.focus();
			return;
		}
		setSender(true);

		const id = nyOrdreId();
		const ordre: LagretOrdre = {
			id,
			opprettet: new Date().toISOString(),
			status: "reservert",
			kunde: { navn: form.navn, epost: form.epost, telefon: form.telefon },
			leveringsvalg: levering ? "levering" : "henting",
			hentepunkt: levering ? undefined : hentepunkt,
			adresse: levering ? form.adresse : undefined,
			rund_opp: rundOpp,
			linjer: rader.map((r) => ({
				parti_id: r.b.parti.id,
				sporings_id: r.b.parti.sporings_id,
				produkt_navn: r.b.produkt.navn,
				produsent_navn: r.b.produsent.navn,
				mengde: r.mengde,
				enhet: r.b.produkt.enhet,
			})),
			utkast: {
				...utkast,
				avrunding_til_stiftelse: avrunding,
				total_inkl_mva: total,
			},
		};
		lagreOrdre(ordre);
		tom();
		// Vipps web-flyt: beginOrder → redirect til Vipps (her: simulert retur-landing).
		router.push(`/checkout/retur?ordre=${id}`);
	}

	const feltKlasse = (harFeil: boolean) =>
		`min-h-11 w-full rounded-md border bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary ${
			harFeil ? "border-error" : "border-border-strong"
		}`;

	return (
		<div className="kr-container py-10">
			<Link href="/kurv" className="text-sm text-primary hover:underline">
				← Tilbake til kurv
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Til kassen</h1>

			<div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
				{/* Skjema — enkolonne */}
				<form onSubmit={send} noValidate className="max-w-xl space-y-5">
					<fieldset className="space-y-4">
						<legend className="serif text-lg text-ink">Kontakt</legend>

						<div>
							<label
								htmlFor="navn"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Navn
							</label>
							<input
								id="navn"
								value={form.navn}
								onChange={(e) => oppdater("navn", e.target.value)}
								autoComplete="name"
								aria-invalid={!!feil.navn}
								aria-describedby={feil.navn ? "navn-feil" : undefined}
								className={feltKlasse(!!feil.navn)}
							/>
							{feil.navn && (
								<p id="navn-feil" className="mt-1 text-sm text-error">
									{feil.navn}
								</p>
							)}
						</div>

						<div className="grid gap-4 sm:grid-cols-2">
							<div>
								<label
									htmlFor="epost"
									className="mb-1 block text-sm font-medium text-ink"
								>
									E-post
								</label>
								<input
									id="epost"
									type="email"
									value={form.epost}
									onChange={(e) => oppdater("epost", e.target.value)}
									autoComplete="email"
									aria-invalid={!!feil.epost}
									aria-describedby={feil.epost ? "epost-feil" : undefined}
									className={feltKlasse(!!feil.epost)}
								/>
								{feil.epost && (
									<p id="epost-feil" className="mt-1 text-sm text-error">
										{feil.epost}
									</p>
								)}
							</div>
							<div>
								<label
									htmlFor="telefon"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Mobil
								</label>
								<input
									id="telefon"
									type="tel"
									value={form.telefon}
									onChange={(e) => oppdater("telefon", e.target.value)}
									autoComplete="tel"
									placeholder="8 siffer"
									aria-invalid={!!feil.telefon}
									aria-describedby={feil.telefon ? "telefon-feil" : undefined}
									className={feltKlasse(!!feil.telefon)}
								/>
								{feil.telefon && (
									<p id="telefon-feil" className="mt-1 text-sm text-error">
										{feil.telefon}
									</p>
								)}
							</div>
						</div>
					</fieldset>

					<fieldset className="space-y-4">
						<legend className="serif text-lg text-ink">Levering</legend>
						<div className="grid grid-cols-2 gap-3">
							<button
								type="button"
								onClick={() => setLevering(false)}
								aria-pressed={!levering}
								className={`min-h-[60px] rounded-md border p-3 text-left text-sm ${
									!levering
										? "border-primary bg-primary/5 ring-1 ring-primary"
										: "border-border-strong bg-surface hover:bg-subtle"
								}`}
							>
								<span className="block font-medium text-ink">Henting</span>
								<span className="text-ink-3">Gratis · REKO-punkt</span>
							</button>
							<button
								type="button"
								onClick={() => setLevering(true)}
								aria-pressed={levering}
								className={`min-h-[60px] rounded-md border p-3 text-left text-sm ${
									levering
										? "border-primary bg-primary/5 ring-1 ring-primary"
										: "border-border-strong bg-surface hover:bg-subtle"
								}`}
							>
								<span className="block font-medium text-ink">Hjemlevering</span>
								<span className="text-ink-3">99 kr · innen sonen</span>
							</button>
						</div>

						{!levering ? (
							<div>
								<label
									htmlFor="hentepunkt"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Hentepunkt
								</label>
								<select
									id="hentepunkt"
									value={hentepunkt}
									onChange={(e) => setHentepunkt(e.target.value)}
									className="min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary"
								>
									{HENTEPUNKT.map((h) => (
										<option key={h}>{h}</option>
									))}
								</select>
							</div>
						) : (
							<div>
								<label
									htmlFor="adresse"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Leveringsadresse
								</label>
								<input
									id="adresse"
									value={form.adresse}
									onChange={(e) => oppdater("adresse", e.target.value)}
									autoComplete="street-address"
									placeholder="Gateadresse, postnr og sted"
									aria-invalid={!!feil.adresse}
									aria-describedby={feil.adresse ? "adresse-feil" : undefined}
									className={feltKlasse(!!feil.adresse)}
								/>
								{feil.adresse && (
									<p id="adresse-feil" className="mt-1 text-sm text-error">
										{feil.adresse}
									</p>
								)}
							</div>
						)}
					</fieldset>

					<label className="flex items-start gap-3 rounded-md border border-border bg-surface p-4">
						<input
							type="checkbox"
							checked={rundOpp}
							onChange={(e) => setRundOpp(e.target.checked)}
							className="mt-0.5 h-5 w-5 accent-[var(--color-primary)]"
						/>
						<span className="text-sm text-ink-2">
							Rund opp {kroner(avrunding || 2)} til{" "}
							<span className="font-medium text-ink">Matsvinn-stiftelsen</span>{" "}
							— frivillig, holdes adskilt fra betaling til bonden.
						</span>
					</label>

					<button
						type="submit"
						disabled={sender}
						style={{ backgroundColor: "var(--ekstern-vipps)" }}
						className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md font-semibold text-white transition-transform active:scale-[0.99] disabled:opacity-70"
					>
						{sender ? "Sender til Vipps…" : `Betal ${kroner(total)} med Vipps`}
					</button>
					<p className="text-center text-xs text-ink-3">
						Ingen konto nødvendig. Du sendes til Vipps for å fullføre
						betalingen.
					</p>
				</form>

				{/* Oppsummering */}
				<aside className="lg:sticky lg:top-20 lg:self-start">
					<div className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]">
						<h2 className="serif text-xl text-ink">Din ordre</h2>
						<ul className="mt-4 space-y-3">
							{rader.map((r) => (
								<li
									key={r.b.parti.id}
									className="flex justify-between gap-3 text-sm"
								>
									<span className="text-ink-2">
										{r.mengde} × {r.b.produkt.navn}
										<span className="block text-xs text-ink-3">
											{r.b.produsent.navn}
										</span>
									</span>
									<span className="text-ink">
										{kroner(prisInklMva(r.b.parti.pris_grunnlag) * r.mengde)}
									</span>
								</li>
							))}
						</ul>
						<dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
							<div className="flex justify-between">
								<dt className="text-ink-2">Varer</dt>
								<dd className="text-ink">
									{kroner(utkast.sum_varer_inkl_mva)}
								</dd>
							</div>
							<div className="flex justify-between">
								<dt className="text-ink-2">
									{levering ? "Levering" : "Henting"}
								</dt>
								<dd className={levering ? "text-ink" : "text-success"}>
									{levering ? kroner(utkast.leveringsgebyr_inkl_mva) : "Gratis"}
								</dd>
							</div>
							{rundOpp && (
								<div className="flex justify-between">
									<dt className="text-ink-2">Avrunding → stiftelse</dt>
									<dd className="text-ink">{kroner(avrunding)}</dd>
								</div>
							)}
							<div className="flex justify-between text-ink-3">
								<dt>Herav mva</dt>
								<dd>{kroner(utkast.mva_total)}</dd>
							</div>
							<div className="mt-2 flex justify-between border-t border-border pt-3">
								<dt className="font-semibold text-ink">Totalt inkl. mva</dt>
								<dd className="serif text-xl text-ink">{kroner(total)}</dd>
							</div>
						</dl>
					</div>
				</aside>
			</div>
		</div>
	);
}
