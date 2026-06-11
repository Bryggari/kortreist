"use client";

// CheckoutSkjema — WEB-T11: klientdelen av kassen (§8.1/§4.4). Enkolonne,
// 5–6 synlige felt (hardt tak 8), inline-validering med zod-skjemaet fra
// lib/ordre (samme regler som serveren) og feil ved feltet (role="alert",
// aria-invalid — mønsteret fra T10/T22). Totalpris (vare + ev. levering +
// mva) vises FØR betalingssteget og regnes med samme core-kontrakt som
// serveren (utkastFraCheckoutLinjer → byggOrdreUtkast, R-W4: ingen drift).
//
// Gjest-flyt default: ingen konto-/passordfelt, ingen Vipps Login-tvang —
// e-post foreslås fra sesjonen (opinionated default), alt kan endres fritt.
//
// «Til betaling» kjører beginOrder (POST /api/ordre) og stopper med
// ordreutkastet klart: per linje selger av rekord + mva-sats (15 % vare /
// 25 % tjeneste) + linjebeløp vises. Vipps-redirect er WEB-T12 — ingen
// betaling utløses her, og det sies tydelig.

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { Kart } from "@/components/Kart";
import { Knapp } from "@/components/Knapp";
import {
	type CheckoutLinje,
	hentestederFra,
	utkastFraCheckoutLinjer,
} from "@/kurv/kurvBeregning";
import { kroner } from "@/lib/format";
import {
	type CheckoutFeltFeil,
	type HenteSlot,
	type OrdreUtkastRespons,
	validerCheckoutInput,
} from "@/lib/ordre";

const SELGER_ETIKETT: Record<string, string> = {
	produsent: "Selger: bonden",
	kortreist: "Selger: Kortreist",
};

function mvaProsent(sats: number): string {
	return `${Math.round(sats * 100)} % mva`;
}

export function CheckoutSkjema({
	linjer,
	slots,
	epostForslag,
	reservertTil,
	vippsSimulert,
}: {
	linjer: CheckoutLinje[];
	slots: HenteSlot[];
	epostForslag: string;
	reservertTil: string | null;
	/** Adapter-styrt (vippsModus i core): true til ekte Vipps registreres i
	 *  factoryen — da forsvinner simulerings-flagget uten UI-endring. */
	vippsSimulert: boolean;
}) {
	const hentesteder = useMemo(() => hentestederFra(linjer), [linjer]);

	const [leveringsvalg, setLeveringsvalg] = useState<"henting" | "levering">(
		"henting",
	);
	const [form, setForm] = useState({
		navn: "",
		epost: epostForslag,
		telefon: "",
		adresse: "",
		hentested: hentesteder[0]?.navn ?? "",
		hente_slot: slots[0]?.id ?? "",
	});
	const [feil, setFeil] = useState<CheckoutFeltFeil>({});
	const [serverFeil, setServerFeil] = useState<string | null>(null);
	const [sender, setSender] = useState(false);
	const [klart, setKlart] = useState<OrdreUtkastRespons | null>(null);
	// Betalingssteget (T12): frivillig rund-opp → stiftelsen (§14-R6; samme
	// forvalg som DB-RPC-ens p_avrund_oppover-default), og kall til
	// /api/vipps/start som regner beløpet fra DB-radene server-side.
	const [rundOpp, setRundOpp] = useState(true);
	const [betaler, setBetaler] = useState(false);
	const [betalFeil, setBetalFeil] = useState<string | null>(null);
	const skjemaId = useId();

	// Samme core-kontrakt som serveren (§7) — totalpris FØR betalingssteget.
	const utkast = useMemo(
		() => utkastFraCheckoutLinjer(linjer, leveringsvalg),
		[linjer, leveringsvalg],
	);
	const leveringsgebyr = useMemo(
		() => utkastFraCheckoutLinjer(linjer, "levering").leveringsgebyr_inkl_mva,
		[linjer],
	);
	const valgtHentested = hentesteder.find((h) => h.navn === form.hentested);

	/** Flytt fokus til første felt med feil ETTER at React har malt
	 *  aria-invalid inn i DOM (setState er asynkron — derfor rAF). */
	function fokuserForsteFeil() {
		requestAnimationFrame(() => {
			document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
		});
	}

	function oppdater(felt: keyof typeof form, verdi: string) {
		setForm((f) => ({ ...f, [felt]: verdi }));
		if (feil[felt as keyof CheckoutFeltFeil]) {
			setFeil((e) => ({ ...e, [felt]: undefined }));
		}
	}

	async function send(e: React.FormEvent) {
		e.preventDefault();
		setServerFeil(null);
		const kandidat = {
			navn: form.navn,
			epost: form.epost,
			telefon: form.telefon,
			leveringsvalg,
			...(leveringsvalg === "henting"
				? { hentested: form.hentested, hente_slot: form.hente_slot }
				: { adresse: form.adresse }),
		};
		const validering = validerCheckoutInput(kandidat);
		if (!validering.ok) {
			setFeil(validering.felter);
			fokuserForsteFeil();
			return;
		}
		setSender(true);
		try {
			const res = await fetch("/api/ordre", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(kandidat),
			});
			const data: unknown = await res.json().catch(() => null);
			if (res.ok && data && typeof data === "object") {
				setKlart(data as OrdreUtkastRespons);
				return;
			}
			const obj = (data ?? {}) as {
				feil?: string;
				felter?: CheckoutFeltFeil;
			};
			if (obj.felter) {
				setFeil(obj.felter);
				fokuserForsteFeil();
			}
			setServerFeil(obj.feil ?? "Noe gikk galt. Prøv igjen.");
		} catch {
			setServerFeil("Fikk ikke kontakt med tjeneren. Prøv igjen.");
		} finally {
			setSender(false);
		}
	}

	/** Start Vipps-betalingen: serveren regner beløpet fra DB-radene og
	 *  svarer med adressen brukeren skal sendes til (adapterets svar). */
	async function betal() {
		if (!klart || betaler) return;
		setBetalFeil(null);
		setBetaler(true);
		try {
			const res = await fetch("/api/vipps/start", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					kurv_id: klart.kurv_id,
					leveringsvalg: klart.leveringsvalg,
					rund_opp: rundOpp,
					...(klart.leveringsvalg === "henting"
						? {
								hentested: klart.hentested ?? undefined,
								hente_slot: klart.hente_slot?.id,
							}
						: { adresse: klart.adresse ?? undefined }),
				}),
			});
			const data: unknown = await res.json().catch(() => null);
			const obj = (data ?? {}) as { videre_url?: string; feil?: string };
			if (res.ok && typeof obj.videre_url === "string") {
				// Redirect-steget i dokumentert Vipps-flyt — knappen forblir
				// deaktivert mens navigasjonen pågår (ikke dobbeltklikk).
				window.location.assign(obj.videre_url);
				return;
			}
			setBetalFeil(
				obj.feil ?? "Kunne ikke starte betalingen. Prøv igjen om litt.",
			);
		} catch {
			setBetalFeil("Fikk ikke kontakt med tjeneren. Prøv igjen.");
		}
		setBetaler(false);
	}

	const feltKlasse = (harFeil: boolean) =>
		`min-h-11 w-full rounded-md border bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary ${
			harFeil ? "border-error" : "border-border-strong"
		}`;

	// ---------- «Til betaling»-steget: ordreutkastet er klart (T12 = Vipps) ----------
	if (klart) {
		return (
			<section aria-label="Ordreutkast klart" className="mt-8">
				<h2 className="serif text-2xl text-ink">Ordreutkastet er klart</h2>
				<p className="mt-2 text-ink-2">
					Kontrollér linjene under — dette er nøyaktig det som sendes til
					betaling.
				</p>
				<ul className="mt-5 space-y-3 rounded-lg border border-border bg-surface p-5">
					{klart.utkast.linjer.map((l) => (
						<li
							key={`${l.parti_id}-${l.linjetype}`}
							className="flex items-start justify-between gap-3 border-b border-border pb-3 text-sm last:border-b-0 last:pb-0"
						>
							<span>
								<span className="font-medium text-ink">
									{l.linjetype === "vare" ? `${l.mengde} × ` : ""}
									{l.produkt_navn}
								</span>
								<span className="block text-xs text-ink-3">
									{SELGER_ETIKETT[l.selger_av_rekord] ??
										`Selger: ${l.selger_av_rekord}`}{" "}
									({l.produsent_navn}) · {mvaProsent(l.mva_sats)}
								</span>
							</span>
							<span className="text-ink">{kroner(l.linjebelop_inkl_mva)}</span>
						</li>
					))}
					<li className="flex justify-between pt-1">
						<span className="font-semibold text-ink">Totalt inkl. mva</span>
						<span className="serif text-xl text-ink">
							{kroner(klart.utkast.total_inkl_mva)}
						</span>
					</li>
				</ul>
				<dl className="mt-4 space-y-1 text-sm text-ink-2">
					<div className="flex gap-2">
						<dt className="font-medium text-ink">Kontakt:</dt>
						<dd>
							{klart.kontakt.navn} · {klart.kontakt.epost} ·{" "}
							{klart.kontakt.telefon}
						</dd>
					</div>
					<div className="flex gap-2">
						<dt className="font-medium text-ink">
							{klart.leveringsvalg === "henting" ? "Hentes:" : "Leveres til:"}
						</dt>
						<dd>
							{klart.leveringsvalg === "henting"
								? `${klart.hentested}${klart.hente_slot ? ` — ${klart.hente_slot.etikett}` : ""}`
								: klart.adresse}
						</dd>
					</div>
				</dl>
				{/* Betalingssteget (T12). Flagget er adapter-styrt: det vises kun
				    når core-factoryen kjører simulert modus — bytte til ekte
				    Vipps fjerner det uten UI-endring (FORSLAG D). */}
				{vippsSimulert && (
					<p
						role="status"
						className="mt-5 rounded-md border border-warning bg-warning/10 p-4 text-sm text-ink"
					>
						<strong className="font-semibold">
							Vipps simulert til selskapsregistrering
						</strong>{" "}
						— betalingen gjennomføres i sin helhet, men ingen ekte penger
						trekkes.
						{reservertTil
							? ` Varene er reservert til deg til kl. ${reservertTil}.`
							: ""}
					</p>
				)}

				{/* Frivillig avrunding → stiftelse (§14-R6). ≥44px touch-rad. */}
				<label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border border-border bg-surface px-4 py-2 text-left text-sm text-ink">
					<input
						type="checkbox"
						checked={rundOpp}
						onChange={(e) => setRundOpp(e.target.checked)}
						className="h-5 w-5 accent-primary"
					/>
					<span>
						Rund opp til nærmeste hele krone — differansen går uavkortet til
						stiftelsen.
					</span>
				</label>

				{betalFeil && (
					<p
						role="alert"
						className="mt-4 rounded-md border border-error bg-surface p-3 text-sm text-error"
					>
						{betalFeil}
					</p>
				)}

				<div className="mt-5">
					<Knapp
						type="button"
						full
						disabled={betaler}
						onClick={betal}
						className="min-h-[48px]"
					>
						{betaler ? "Sender deg til Vipps …" : "Betal med Vipps"}
					</Knapp>
				</div>
				<div className="mt-4">
					<Link href="/kurv" className="text-sm text-primary hover:underline">
						← Tilbake til kurven
					</Link>
				</div>
			</section>
		);
	}

	// ---------- enkolonne: oppsummering (totalpris tidlig) + skjema ----------
	return (
		<div className="mt-8 space-y-8">
			{/* Din ordre — totalpris inkl. mva FØR feltene og betalingssteget */}
			<section
				aria-label="Din ordre"
				className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]"
			>
				<h2 className="serif text-xl text-ink">Din ordre</h2>
				<ul className="mt-4 space-y-3">
					{utkast.linjer
						.filter((l) => l.linjetype === "vare")
						.map((l) => (
							<li
								key={l.parti_id}
								className="flex justify-between gap-3 text-sm"
							>
								<span className="text-ink-2">
									{l.mengde} × {l.produkt_navn}
									<span className="block text-xs text-ink-3">
										{l.produsent_navn}
									</span>
								</span>
								<span className="text-ink">
									{kroner(l.linjebelop_inkl_mva)}
								</span>
							</li>
						))}
				</ul>
				<dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
					<div className="flex justify-between">
						<dt className="text-ink-2">Varer</dt>
						<dd className="text-ink">{kroner(utkast.sum_varer_inkl_mva)}</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-ink-2">
							{leveringsvalg === "levering" ? "Hjemlevering" : "Henting"}
						</dt>
						<dd
							className={
								leveringsvalg === "levering" ? "text-ink" : "text-success"
							}
						>
							{leveringsvalg === "levering"
								? kroner(utkast.leveringsgebyr_inkl_mva)
								: "Gratis"}
						</dd>
					</div>
					<div className="flex justify-between text-ink-3">
						<dt>Herav mva</dt>
						<dd>{kroner(utkast.mva_total)}</dd>
					</div>
					<div className="mt-2 flex justify-between border-t border-border pt-3">
						<dt className="font-semibold text-ink">Totalt inkl. mva</dt>
						<dd className="serif text-xl text-ink">
							{kroner(utkast.total_inkl_mva)}
						</dd>
					</div>
				</dl>
				<p className="mt-2 text-xs text-ink-3">
					Alle priser inkl. mva — ingen skjulte kostnader før betaling.
				</p>
			</section>

			{/* Skjema — enkolonne, 5–6 felt, inline-validering */}
			<form onSubmit={send} noValidate className="space-y-6">
				<fieldset className="space-y-4">
					<legend className="serif text-lg text-ink">Kontakt</legend>
					<p className="text-sm text-ink-3">
						Ingen konto trengs — opplysningene brukes bare til denne ordren.
					</p>

					<div>
						<label
							htmlFor={`${skjemaId}-navn`}
							className="mb-1 block text-sm font-medium text-ink"
						>
							Navn
						</label>
						<input
							id={`${skjemaId}-navn`}
							name="navn"
							value={form.navn}
							onChange={(e) => oppdater("navn", e.target.value)}
							autoComplete="name"
							aria-invalid={!!feil.navn}
							aria-describedby={feil.navn ? `${skjemaId}-navn-feil` : undefined}
							className={feltKlasse(!!feil.navn)}
						/>
						{feil.navn && (
							<p
								id={`${skjemaId}-navn-feil`}
								role="alert"
								className="mt-1 text-sm text-error"
							>
								{feil.navn}
							</p>
						)}
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<label
								htmlFor={`${skjemaId}-epost`}
								className="mb-1 block text-sm font-medium text-ink"
							>
								E-post
							</label>
							<input
								id={`${skjemaId}-epost`}
								name="epost"
								type="email"
								value={form.epost}
								onChange={(e) => oppdater("epost", e.target.value)}
								autoComplete="email"
								aria-invalid={!!feil.epost}
								aria-describedby={
									feil.epost ? `${skjemaId}-epost-feil` : undefined
								}
								className={feltKlasse(!!feil.epost)}
							/>
							{feil.epost && (
								<p
									id={`${skjemaId}-epost-feil`}
									role="alert"
									className="mt-1 text-sm text-error"
								>
									{feil.epost}
								</p>
							)}
						</div>
						<div>
							<label
								htmlFor={`${skjemaId}-telefon`}
								className="mb-1 block text-sm font-medium text-ink"
							>
								Mobil
							</label>
							<input
								id={`${skjemaId}-telefon`}
								name="telefon"
								type="tel"
								value={form.telefon}
								onChange={(e) => oppdater("telefon", e.target.value)}
								autoComplete="tel"
								placeholder="8 siffer"
								aria-invalid={!!feil.telefon}
								aria-describedby={
									feil.telefon ? `${skjemaId}-telefon-feil` : undefined
								}
								className={feltKlasse(!!feil.telefon)}
							/>
							{feil.telefon && (
								<p
									id={`${skjemaId}-telefon-feil`}
									role="alert"
									className="mt-1 text-sm text-error"
								>
									{feil.telefon}
								</p>
							)}
						</div>
					</div>
				</fieldset>

				<fieldset className="space-y-4">
					<legend className="serif text-lg text-ink">
						Henting eller levering
					</legend>
					<div className="grid grid-cols-2 gap-3">
						<button
							type="button"
							onClick={() => setLeveringsvalg("henting")}
							aria-pressed={leveringsvalg === "henting"}
							className={`min-h-[60px] rounded-md border p-3 text-left text-sm ${
								leveringsvalg === "henting"
									? "border-primary bg-primary/5 ring-1 ring-primary"
									: "border-border-strong bg-surface hover:bg-subtle"
							}`}
						>
							<span className="block font-medium text-ink">Henting</span>
							<span className="text-ink-3">Gratis · hos bonden</span>
						</button>
						<button
							type="button"
							onClick={() => setLeveringsvalg("levering")}
							aria-pressed={leveringsvalg === "levering"}
							className={`min-h-[60px] rounded-md border p-3 text-left text-sm ${
								leveringsvalg === "levering"
									? "border-primary bg-primary/5 ring-1 ring-primary"
									: "border-border-strong bg-surface hover:bg-subtle"
							}`}
						>
							<span className="block font-medium text-ink">Hjemlevering</span>
							<span className="text-ink-3">
								{kroner(leveringsgebyr)} · innen sonen
							</span>
						</button>
					</div>

					{leveringsvalg === "henting" ? (
						<>
							<div>
								<label
									htmlFor={`${skjemaId}-hentested`}
									className="mb-1 block text-sm font-medium text-ink"
								>
									Hentested
								</label>
								<select
									id={`${skjemaId}-hentested`}
									name="hentested"
									value={form.hentested}
									onChange={(e) => oppdater("hentested", e.target.value)}
									aria-invalid={!!feil.hentested}
									aria-describedby={
										feil.hentested ? `${skjemaId}-hentested-feil` : undefined
									}
									className={feltKlasse(!!feil.hentested)}
								>
									{hentesteder.map((h) => (
										<option key={h.navn} value={h.navn}>
											{h.navn}
										</option>
									))}
								</select>
								{feil.hentested && (
									<p
										id={`${skjemaId}-hentested-feil`}
										role="alert"
										className="mt-1 text-sm text-error"
									>
										{feil.hentested}
									</p>
								)}
							</div>

							<div>
								<label
									htmlFor={`${skjemaId}-slot`}
									className="mb-1 block text-sm font-medium text-ink"
								>
									Hentetid
								</label>
								<select
									id={`${skjemaId}-slot`}
									name="hente_slot"
									value={form.hente_slot}
									onChange={(e) => oppdater("hente_slot", e.target.value)}
									aria-invalid={!!feil.hente_slot}
									aria-describedby={
										feil.hente_slot ? `${skjemaId}-slot-feil` : undefined
									}
									className={feltKlasse(!!feil.hente_slot)}
								>
									{slots.map((s) => (
										<option key={s.id} value={s.id}>
											{s.etikett}
										</option>
									))}
								</select>
								{feil.hente_slot && (
									<p
										id={`${skjemaId}-slot-feil`}
										role="alert"
										className="mt-1 text-sm text-error"
									>
										{feil.hente_slot}
									</p>
								)}
							</div>

							{/* Kart-pin kun når posisjonen faktisk er avledet fra
							    lokasjon_geo — aldri en gjettet posisjon (T07-regelen). */}
							{valgtHentested &&
								(valgtHentested.lat !== 0 || valgtHentested.lon !== 0) && (
									<Kart
										lat={valgtHentested.lat}
										lon={valgtHentested.lon}
										etikett={valgtHentested.navn}
									/>
								)}
						</>
					) : (
						<div>
							<label
								htmlFor={`${skjemaId}-adresse`}
								className="mb-1 block text-sm font-medium text-ink"
							>
								Leveringsadresse
							</label>
							<input
								id={`${skjemaId}-adresse`}
								name="adresse"
								value={form.adresse}
								onChange={(e) => oppdater("adresse", e.target.value)}
								autoComplete="street-address"
								placeholder="Gateadresse, postnr og sted"
								aria-invalid={!!feil.adresse}
								aria-describedby={
									feil.adresse ? `${skjemaId}-adresse-feil` : undefined
								}
								className={feltKlasse(!!feil.adresse)}
							/>
							{feil.adresse && (
								<p
									id={`${skjemaId}-adresse-feil`}
									role="alert"
									className="mt-1 text-sm text-error"
								>
									{feil.adresse}
								</p>
							)}
						</div>
					)}
				</fieldset>

				{serverFeil && (
					<p
						role="alert"
						className="rounded-md border border-error bg-surface p-3 text-sm text-error"
					>
						{serverFeil}
					</p>
				)}

				<Knapp type="submit" full disabled={sender} className="min-h-[48px]">
					{sender
						? "Lager ordreutkast …"
						: `Til betaling · ${kroner(utkast.total_inkl_mva)}`}
				</Knapp>
				<p className="text-center text-xs text-ink-3">
					Neste steg er betaling med Vipps. Ingen konto eller innlogging hos
					Vipps kreves på forhånd.
				</p>
			</form>
		</div>
	);
}
