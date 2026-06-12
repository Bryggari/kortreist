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

import type { OrdreLinjeUtkast, OrdreUtkast } from "@kortreist/core/domene";
import { ANGRERETT_ETIKETT } from "@kortreist/core/validering";
import Link from "next/link";
import type { ReactNode } from "react";
import { useId, useMemo, useState } from "react";
import { Bestillingsoppsummering } from "@/components/Bestillingsoppsummering";
import { Kart } from "@/components/Kart";
import { Knapp } from "@/components/Knapp";
import {
	type CheckoutLinje,
	hentestederFra,
	terskelKravFor,
	utkastFraCheckoutLinjer,
} from "@/kurv/kurvBeregning";
import { klasseEtikett } from "@/lib/domene";
import { kroner } from "@/lib/format";
import {
	type CheckoutFeltFeil,
	type HenteSlot,
	type OrdreUtkastRespons,
	validerCheckoutInput,
} from "@/lib/ordre";

/** WEB-T35 (angrl. § 8 (1) k jf. N1): angrerett-status PER LINJE i kassen —
 *  samme core-etikett som produktsiden. null (tjenestelinje) merkes aldri. */
function AngrerettMerke({
	status,
}: {
	status: "unntatt_ferskvare" | "angrerett_14_dager" | null;
}) {
	if (!status) return null;
	return (
		<span className="block text-xs text-ink-2" data-angrerett={status}>
			{ANGRERETT_ETIKETT[status]}
		</span>
	);
}

/** WEB-T39 (mfl. § 11 (4) / funn #18): opt-in-kontrollen for frivillig
 *  øreavrunding til stiftelsen. Hook-fri og eksportert slik at verify-WEB-T39
 *  kan rendre NØYAKTIG denne kontrollen fra TS-kilden (renderToStaticMarkup)
 *  med init-tilstanden (false) og bevise at utgangs-markupen er UTEN
 *  checked-attributt — markup-fasiten er komponenten selv. Kontrollert
 *  checkbox: `valgt` eies av CheckoutSkjema (init false — se rundOpp-staten),
 *  aldri defaultChecked. ≥44px touch-rad. Teksten speiler vilkår § 10:
 *  frivillig, uavkortet til stiftelsen, egen linje på kvitteringen,
 *  tilbakeføring ved feilvalg. */
export function RundOppValg({
	valgt,
	onEndre,
}: {
	valgt: boolean;
	onEndre?: (valgt: boolean) => void;
}) {
	return (
		<label
			data-rund-opp-rad
			className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border border-border bg-surface px-4 py-2 text-left text-sm text-ink"
		>
			<input
				type="checkbox"
				checked={valgt}
				onChange={(e) => onEndre?.(e.target.checked)}
				data-rund-opp
				className="h-5 w-5 shrink-0 accent-primary"
			/>
			<span>
				Rund opp til nærmeste hele krone — differansen går uavkortet til
				stiftelsen.
				<span className="block text-xs text-ink-3">
					Frivillig og aldri forhåndsvalgt. Vises som egen linje på
					kvitteringen, og er ikke inntekt for Kortreist. Valgt ved en feil? Vi
					tilbakefører beløpet (vilkår §&nbsp;10).
				</span>
			</span>
		</label>
	);
}

/** WEB-T36 (angrl. § 16): §16-seksjonen i betal-steget — nøkkelopplysningene
 *  (§ 8 (1) a/e: vare, samlet pris inkl. mva, leveringskostnad — pluss T35-
 *  angrerett, T38-avvik og selger-av-rekord per linje) i fremhevet form
 *  UMIDDELBART før bestillingsknappen, og knappen merket med betalingsplikt
 *  (§ 16 (2): «bestilling med forpliktelse til å betale» eller tilsvarende —
 *  ellers er forbrukeren ikke bundet, § 16 (3)).
 *
 *  Eksportert og hook-fri slik at verify-WEB-T36 kan rendre NØYAKTIG denne
 *  seksjonen fra TS-kilden (renderToStaticMarkup) med et ekte ordreutkast —
 *  markup-fasiten er komponenten selv, aldri en replika i verify. */
export function BestillingsSeksjon({
	utkast,
	leveringsvalg,
	leveringssted,
	avvikPerParti,
	avrundingOre = 0,
	betaler,
	betalFeil,
	onBestill,
}: {
	utkast: OrdreUtkast;
	leveringsvalg: "henting" | "levering";
	leveringssted: string;
	/** WEB-T38: akseptert avvik per parti_id — vises i opplysningsblokken. */
	avvikPerParti: ReadonlyMap<string, string>;
	/** WEB-T39 (mfl. § 11 (4)): valgt frivillig avrunding i heltall øre —
	 *  vises som EGEN linje i opplysningsblokken og legges på totalen, slik
	 *  at §16-totalen er nøyaktig det som betales. 0 = ikke valgt (ingen
	 *  linje, markup identisk med før — T36-fasiten består). */
	avrundingOre?: number;
	betaler: boolean;
	betalFeil: string | null;
	onBestill?: () => void;
}) {
	const lagLinjeMerker = (l: OrdreLinjeUtkast): ReactNode => (
		<>
			{/* WEB-T35: statusen som logges på ordrelinjen ved betaling —
			    kjøperen ser den i §16-blokken FØR bestillingsknappen. */}
			<AngrerettMerke status={l.angrerett} />
			{/* WEB-T38: det aksepterte avviket vises også her — det er
			    nøyaktig denne teksten som logges på ordrelinjen
			    (fkjl. § 15 (2)). */}
			{avvikPerParti.has(l.parti_id) && (
				<span
					className="block text-xs text-ink-2"
					data-avvik-akseptert={l.parti_id}
				>
					Opplyst avvik akseptert: {avvikPerParti.get(l.parti_id)}
				</span>
			)}
		</>
	);
	return (
		<Bestillingsoppsummering
			utkast={utkast}
			leveringsvalg={leveringsvalg}
			leveringssted={leveringssted}
			linjeMerker={lagLinjeMerker}
			avrundingOre={avrundingOre}
		>
			{/* § 16 (2): knappen er merket lett leselig med betalingsplikten —
			    nærmeste søsken ETTER opplysningsblokken, ingen seksjoner imellom. */}
			<Knapp
				type="button"
				full
				disabled={betaler}
				onClick={onBestill}
				data-bestillingsknapp
				className="mt-5 min-h-[48px]"
			>
				{betaler ? "Sender deg til Vipps …" : "Bestill med betalingsplikt"}
			</Knapp>
			{betalFeil && (
				<p
					role="alert"
					className="mt-3 rounded-md border border-error bg-surface p-3 text-sm text-error"
				>
					{betalFeil}
				</p>
			)}
			<p className="mt-3 text-center text-xs text-ink-3">
				Betalingen gjennomføres med Vipps når du bestiller.
			</p>
		</Bestillingsoppsummering>
	);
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
	// WEB-T38 (fkjl. § 15 (2)): uttrykkelig per-vare-aksept av opplyst avvik.
	// ALDRI forhåndsavkrysset — kjøperen krysser selv av for hver avvikslinje
	// («uttrykkelig og særskilt»), og «Til betaling» er blokkert uten.
	const [aksepterte, setAksepterte] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const [avvikFeil, setAvvikFeil] = useState<string | null>(null);
	// WEB-T37 (ehandelsloven § 11 (1) d / (3), vilkår § 6): eksplisitt
	// bekreftelse av uvanlig store mengder («Du bestiller 50 kg gulrot —
	// bekreft»). ALDRI forhåndsavkrysset — kjøperen krysser selv av per
	// utløst linje (og for totalen), ellers er «Til betaling» blokkert.
	// Under terskel rendres ingenting og flyten er uendret.
	const [terskelBekreftede, setTerskelBekreftede] = useState<
		ReadonlySet<string>
	>(() => new Set());
	const [terskelTotalBekreftet, setTerskelTotalBekreftet] = useState(false);
	const [terskelFeil, setTerskelFeil] = useState<string | null>(null);
	// Betalingssteget (T12/T39): frivillig rund-opp → stiftelsen (§14-R6).
	// WEB-T39 (mfl. § 11 fjerde ledd, LOV-2009-01-09-2 / juridisk funn #18):
	// «Før en avtale blir inngått, skal den næringsdrivende innhente
	// forbrukerens uttrykkelige samtykke til enhver betaling utover vederlaget
	// for hovedytelsen.» Valget er derfor ALLTID av som standard (init false,
	// aldri checked i utgangs-markup) — kun et aktivt klikk slår det på.
	// Forhåndsvalgt avrunding ville vært en «standardløsning som forbrukeren
	// må velge bort» (samme ledd) og gi rett til tilbakeføring. Samsvarer med
	// vilkår § 10 («aldri forhåndsutfylt») og personvern § 6.
	const [rundOpp, setRundOpp] = useState(false);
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

	// Avvikslinjene (T38): linjer med server-avledet opplyst avvik (B/E).
	// Klasse A-linjer har avvik=null og får ingen aksept-kontroll.
	const avviksLinjer = useMemo(
		() => linjer.filter((l) => typeof l.avvik === "string"),
		[linjer],
	);
	const avvikPerParti = useMemo(
		() =>
			new Map(
				avviksLinjer.map((l) => [l.parti_id, l.avvik as string] as const),
			),
		[avviksLinjer],
	);

	// Terskel-kravene (T37): core-regelen på DB-kurvens linjer + varesummen
	// fra core-kontrakten — samme regel som serveren håndhever (409). Tomt
	// krav (under terskel) rendrer ingen kontroller.
	const terskelKrav = useMemo(
		() => terskelKravFor(linjer, utkast.sum_varer_inkl_mva),
		[linjer, utkast.sum_varer_inkl_mva],
	);
	const terskelPerParti = useMemo(
		() =>
			new Map(terskelKrav.linjer.map((t) => [t.parti_id, t.tekst] as const)),
		[terskelKrav],
	);

	function vekslAksept(partiId: string, akseptert: boolean) {
		setAvvikFeil(null);
		setAksepterte((forrige) => {
			const neste = new Set(forrige);
			if (akseptert) neste.add(partiId);
			else neste.delete(partiId);
			return neste;
		});
	}

	function vekslTerskel(partiId: string, bekreftet: boolean) {
		setTerskelFeil(null);
		setTerskelBekreftede((forrige) => {
			const neste = new Set(forrige);
			if (bekreftet) neste.add(partiId);
			else neste.delete(partiId);
			return neste;
		});
	}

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
		// T38: hver avvikslinje må være uttrykkelig akseptert FØR utkastet —
		// blokkér og pek på første umarkerte kontroll (serveren håndhever det
		// samme i beginOrder, dette er bare den nære feilmeldingen).
		const manglerAksept = avviksLinjer.filter(
			(l) => !aksepterte.has(l.parti_id),
		);
		if (manglerAksept.length > 0) {
			setAvvikFeil(
				"Bekreft det opplyste avviket for hver merket vare før du går videre.",
			);
			requestAnimationFrame(() => {
				document
					.querySelector<HTMLElement>("input[data-avvik-aksept]:not(:checked)")
					?.focus();
			});
			return;
		}
		// T37: hver utløst terskel-linje (og ev. totalen) må være eksplisitt
		// bekreftet FØR utkastet — blokkér og flytt fokus til første umarkerte
		// kontroll (serveren håndhever det samme i beginOrder med 409).
		const manglerTerskel = terskelKrav.linjer.filter(
			(t) => !terskelBekreftede.has(t.parti_id),
		);
		const manglerTerskelTotal =
			terskelKrav.total !== null && !terskelTotalBekreftet;
		if (manglerTerskel.length > 0 || manglerTerskelTotal) {
			setTerskelFeil("Bekreft de uvanlig store mengdene før du går videre.");
			requestAnimationFrame(() => {
				document
					.querySelector<HTMLElement>(
						"input[data-terskel-bekreft]:not(:checked), input[data-terskel-total]:not(:checked)",
					)
					?.focus();
			});
			return;
		}
		const kandidat = {
			navn: form.navn,
			epost: form.epost,
			telefon: form.telefon,
			leveringsvalg,
			aksepterte_avvik: avviksLinjer.map((l) => l.parti_id),
			// T37: kun de utløste linjene/total-flagget sendes — under terskel
			// finnes ingen felter og forespørselen er identisk med før.
			...(terskelKrav.linjer.length > 0
				? {
						terskel_bekreftede_linjer: terskelKrav.linjer.map(
							(t) => t.parti_id,
						),
					}
				: {}),
			...(terskelKrav.total !== null ? { terskel_total_bekreftet: true } : {}),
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
				// WEB-T36 (§ 16 (1) «umiddelbart før … i fremhevet form»): bruker
				// klikket nederst i skjemaet — uten scroll-reset lander betal-
				// steget med §16-blokken delvis utenfor viewporten. Instant
				// scroll (ingen smooth-motion — reduced-motion-trygt), etter at
				// React har malt steget (rAF — samme mønster som fokuserForsteFeil).
				requestAnimationFrame(() => {
					window.scrollTo(0, 0);
				});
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
					// T38: de server-bekreftede aksepterte avvikene følger
					// betalingsstarten — persisteres på kurv-raden og logges på
					// ordrelinjen av DB-RPC-en (fkjl. § 15 (2)-beviset).
					aksepterte_avvik: klart.aksepterte_avvik,
					// T37: den server-bekreftede terskel-tilstanden følger
					// betalingsstarten — persisteres på kurv-raden og logges på
					// ordren/ordrelinjene av DB-RPC-en (ehl. § 11 d-beviset).
					// Under terskel sendes ingenting (flyten er uendret).
					...(klart.terskel_bekreftelse.linjer.length > 0
						? {
								terskel_bekreftede_linjer: klart.terskel_bekreftelse.linjer,
							}
						: {}),
					...(klart.terskel_bekreftelse.total
						? { terskel_total_bekreftet: true }
						: {}),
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
		// § 8 (1) e/g-opplysningen i §16-blokken: hentested + slot, eller
		// leveringsadresse — samme DB-ekko som serveren bekreftet i utkastet.
		const leveringssted =
			klart.leveringsvalg === "henting"
				? `${klart.hentested}${klart.hente_slot ? ` — ${klart.hente_slot.etikett}` : ""}`
				: (klart.adresse ?? "");
		// WEB-T39: VISNINGS-avrunding i heltall øre (ceil til hele kroner av
		// utkast-totalen) — samme formel som serveren regner autoritativt fra
		// DB-radene i /api/vipps/start. Kun når kjøperen aktivt har valgt det.
		const totalOre = Math.round(klart.utkast.total_inkl_mva * 100);
		const avrundingOre = rundOpp ? (100 - (totalOre % 100)) % 100 : 0;
		return (
			<section aria-label="Ordreutkast klart" className="mt-8">
				<h2 className="serif text-2xl text-ink">Kontrollér og bestill</h2>
				<p className="mt-2 text-ink-2">
					Ordreutkastet er klart. Nøkkelopplysningene står samlet rett over
					bestillingsknappen — dette er nøyaktig det du forplikter deg til å
					betale.
				</p>
				<dl className="mt-4 space-y-1 text-sm text-ink-2">
					<div className="flex gap-2">
						<dt className="font-medium text-ink">Kontakt:</dt>
						<dd>
							{klart.kontakt.navn} · {klart.kontakt.epost} ·{" "}
							{klart.kontakt.telefon}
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

				{/* Frivillig avrunding → stiftelse (§14-R6). WEB-T39 (mfl. § 11 (4)):
				    aktivt opt-in — aldri forhåndsvalgt (init false, kontrollert av
				    rundOpp-staten). Kontrollen står FØR §16-blokken (T36-strukturen
				    består: ingenting mellom opplysningsblokk og knapp). */}
				<RundOppValg valgt={rundOpp} onEndre={setRundOpp} />

				{/* WEB-T36 (§ 16): nøkkelopplysningene i fremhevet form UMIDDELBART
				    før bestillingsknappen — ingen andre blokker imellom. */}
				<BestillingsSeksjon
					utkast={klart.utkast}
					leveringsvalg={klart.leveringsvalg}
					leveringssted={leveringssted}
					avvikPerParti={avvikPerParti}
					avrundingOre={avrundingOre}
					betaler={betaler}
					betalFeil={betalFeil}
					onBestill={betal}
				/>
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
						.map((l) => {
							const avvik = avvikPerParti.get(l.parti_id);
							const linje = linjer.find((k) => k.parti_id === l.parti_id);
							return (
								<li key={l.parti_id} className="text-sm">
									<div className="flex justify-between gap-3">
										<span className="text-ink-2">
											{l.mengde} × {l.produkt_navn}
											<span className="block text-xs text-ink-3">
												{l.produsent_navn}
											</span>
											{/* WEB-T35 (angrl. § 8 (1) k): per-linje-merke FØR
											    betalingssteget — vilkår §5: merket før du kjøper. */}
											<AngrerettMerke status={l.angrerett} />
										</span>
										<span className="text-ink">
											{kroner(l.linjebelop_inkl_mva)}
										</span>
									</div>
									{/* WEB-T38 (fkjl. § 15 (2) / funn #17): det konkrete
									    opplyste avviket PER VARE + uttrykkelig aksept-
									    kontroll. ALDRI forhåndsavkrysset, ≥44px touch-rad,
									    label knyttet til kontrollen. Klasse A-linjer
									    (avvik=null) rendrer ingenting her. */}
									{typeof avvik === "string" && (
										<div
											className="mt-2 rounded-md border border-border bg-klasse2-bg p-3"
											data-avvik-linje={l.parti_id}
										>
											<p className="text-xs text-ink-2">
												<span className="font-medium text-ink">
													{linje?.kvalitetsklasse
														? `${klasseEtikett(linje.kvalitetsklasse)} — opplyst avvik: `
														: "Opplyst avvik: "}
												</span>
												{avvik}
											</p>
											<label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink">
												<input
													type="checkbox"
													checked={aksepterte.has(l.parti_id)}
													onChange={(e) =>
														vekslAksept(l.parti_id, e.target.checked)
													}
													data-avvik-aksept={l.parti_id}
													className="h-5 w-5 shrink-0 accent-primary"
												/>
												<span>
													Jeg aksepterer dette opplyste avviket for{" "}
													{l.produkt_navn}.
												</span>
											</label>
										</div>
									)}
									{/* WEB-T37 (ehl. § 11 (1) d / (3), vilkår § 6): uvanlig
									    stor mengde PER VARE krever eksplisitt bekreftelse med
									    faktisk mengde + varenavn («Du bestiller 50 kg gulrot —
									    bekreft»). Core-teksten (uvanligMengdeTekst) er nøyaktig
									    det som logges på ordren. ALDRI forhåndsavkrysset,
									    ≥44px touch-rad. Under terskel rendres ingenting. */}
									{terskelPerParti.has(l.parti_id) && (
										<div
											className="mt-2 rounded-md border border-warning bg-warning/10 p-3"
											data-terskel-linje={l.parti_id}
										>
											<p className="text-xs font-medium text-ink">
												Uvanlig stor mengde — krever bekreftelse
											</p>
											<label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink">
												<input
													type="checkbox"
													checked={terskelBekreftede.has(l.parti_id)}
													onChange={(e) =>
														vekslTerskel(l.parti_id, e.target.checked)
													}
													data-terskel-bekreft={l.parti_id}
													className="h-5 w-5 shrink-0 accent-primary"
												/>
												<span>{terskelPerParti.get(l.parti_id)}</span>
											</label>
										</div>
									)}
								</li>
							);
						})}
				</ul>
				{avvikFeil && (
					<p
						role="alert"
						className="mt-3 rounded-md border border-error bg-surface p-3 text-sm text-error"
					>
						{avvikFeil}
					</p>
				)}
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
				{/* WEB-T37: varesum over total-terskelen krever egen eksplisitt
				    bekreftelse (core uvanligTotalTekst — samme tall som logges).
				    ALDRI forhåndsavkrysset, ≥44px. Under terskel: ingenting. */}
				{terskelKrav.total !== null && (
					<div
						className="mt-3 rounded-md border border-warning bg-warning/10 p-3"
						data-terskel-total-blokk
					>
						<p className="text-xs font-medium text-ink">
							Uvanlig stor bestilling — krever bekreftelse
						</p>
						<label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink">
							<input
								type="checkbox"
								checked={terskelTotalBekreftet}
								onChange={(e) => {
									setTerskelFeil(null);
									setTerskelTotalBekreftet(e.target.checked);
								}}
								data-terskel-total
								className="h-5 w-5 shrink-0 accent-primary"
							/>
							<span>{terskelKrav.total.tekst}</span>
						</label>
					</div>
				)}
				{terskelFeil && (
					<p
						role="alert"
						className="mt-3 rounded-md border border-error bg-surface p-3 text-sm text-error"
					>
						{terskelFeil}
					</p>
				)}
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
