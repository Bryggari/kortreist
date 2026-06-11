// /portal/onboarding — WEB-T15: bonde-onboarding (arkitektur §6.1, funcspec
// §3.4/§4.7): 1) orgnr → Brreg-oppslag fyller navn/adresse → 2) bekreft
// Mattilsynet-registrering + kategorier → 3) koble REKO-ring (valgfritt) →
// 4) OBLIGATORISK egenerklæring næringsdrivende (WEB-T42, angrl. § 9 a (1) b,
// juridisk funn #15 — logges med tidsstempel + tekstversjon i 0028) → klar.
// Dokumentasjonen samles én gang (§9); minimum for å publisere et
// parti er tittel + pris (meldes på klar-steget, §4.7).
//
// Ren SSR-flyt uten klient-JS: «Slå opp» er en GET-form mot samme rute
// (?orgnr=N), oppslaget skjer server-side via @kortreist/core/brreg
// (5 s timeout, aldri kast), og «Opprett produsentprofil» POST-er til
// ./opprett (PRG: 303 → ?ferdig=1, feilkode i query → inline-melding).
// Brreg-fallback (scope-lås T15): 404 → «ikke funnet» + manuelt navnefelt —
// navnet GJETTES aldri. Nettverks-/HTTP-feil → feilmelding + samme manuelle
// fallback, så onboarding ikke stopper når Brreg er nede (paritet med
// apps/mobil/app/onboarding). Samtalebasert AI-fangst er Fase 2 (🔵) og er
// IKKE bygget her.
//
// Vakt: innlogget kreves (hentPortalIdentitet redirecter uinnlogget til
// /login), men produsentrolle kreves IKKE — dette er flyten der en innlogget
// bruker BLIR produsent. Eneste DB-lesing er egen bruker-rad (vakten);
// ingen portaldata hentes for ikke-produsenter.

import { slaaOppOrgnr } from "@kortreist/core/brreg";
import type { Metadata } from "next";
import Link from "next/link";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import {
	KATEGORI_ETIKETT,
	KATEGORIER,
	NAERINGSDRIVENDE_ERKLAERING,
} from "@/lib/domene";
import { hentPortalIdentitet } from "../vakt";

export const metadata: Metadata = {
	title: "Bli produsent",
	robots: { index: false },
};

const ORGNR_REGEX = /^\d{9}$/;

/** Feilkoder fra ./opprett (PRG) → norsk inline-melding ved riktig felt. */
const FEILMELDING: Record<string, string> = {
	navn: "Oppgi navn på virksomheten.",
	kategori: "Velg minst én kategori.",
	mattilsynet:
		"Kjøtt og meieri krever at virksomheten er registrert hos Mattilsynet.",
	naeringsdrivende:
		"Du må bekrefte at virksomheten er næringsdrivende for å selge på Kortreist.",
	validering:
		"Skjemaet inneholdt ugyldige verdier. Kontroller feltene og prøv igjen.",
	rolle: "Kunne ikke gi kontoen produsentrolle. Prøv igjen.",
	lagring: "Kunne ikke lagre produsentprofilen. Prøv igjen.",
};

type Oppslag =
	| { type: "ingen" }
	| { type: "format" }
	| {
			type: "funnet";
			orgnr: string;
			navn: string;
			adresseLinje: string;
			sted: string;
	  }
	| { type: "ikke_funnet"; orgnr: string }
	| { type: "nettfeil"; orgnr: string; melding: string };

/**
 * Server-side Brreg-oppslag for ?orgnr=. Formatfeil stoppes lokalt (sparer
 * Brreg, samme regex som core-klienten); core-klientens 'feil'-status er da
 * alltid nett-/HTTP-nivå.
 */
async function slaaOpp(orgnrParam: string): Promise<Oppslag> {
	if (!orgnrParam) return { type: "ingen" };
	const renset = orgnrParam.replace(/\s+/g, "");
	if (!ORGNR_REGEX.test(renset)) return { type: "format" };

	const res = await slaaOppOrgnr(renset);
	if (res.status === "funnet") {
		const poststedLinje = [res.postnr, res.poststed].filter(Boolean).join(" ");
		return {
			type: "funnet",
			orgnr: res.orgnr,
			navn: res.navn,
			adresseLinje: [res.adresse, poststedLinje].filter(Boolean).join(", "),
			sted: res.poststed ?? "",
		};
	}
	if (res.status === "ikke_funnet") {
		return { type: "ikke_funnet", orgnr: renset };
	}
	return { type: "nettfeil", orgnr: renset, melding: res.melding };
}

const FELT =
	"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary";

export default async function OnboardingSide({
	searchParams,
}: {
	searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
	// Innloggings-vakt (redirect /login). erProdusent kreves IKKE her — se
	// filhodet. Cachet, så layout + page deler ett getUser()-kall.
	const identitet = await hentPortalIdentitet();
	const sp = await searchParams;

	const orgnrParam = typeof sp.orgnr === "string" ? sp.orgnr.trim() : "";
	const feilkode = typeof sp.feil === "string" ? sp.feil : "";
	const ferdig = sp.ferdig === "1";

	// Klar-steget (§6.1 steg 4) — kun etter at profilen faktisk finnes.
	if (ferdig && identitet.erProdusent) {
		return <KlarSteg />;
	}

	const oppslag = await slaaOpp(orgnrParam);
	const visSkjema =
		oppslag.type === "funnet" ||
		oppslag.type === "ikke_funnet" ||
		oppslag.type === "nettfeil";
	const feilmelding = FEILMELDING[feilkode] ?? "";
	const feltFeil = [
		"navn",
		"kategori",
		"mattilsynet",
		"naeringsdrivende",
	].includes(feilkode);

	return (
		<div className="kr-container max-w-2xl py-10">
			<Link href="/for-bonder" className="text-sm text-primary hover:underline">
				← Tilbake
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Bli produsent</h1>
			<p className="mt-1 text-ink-2">
				Oppgi organisasjonsnummeret, så henter vi navn og adresse fra
				Brønnøysundregistrene. Dokumentasjonen samles én gang — du trenger ikke
				oppgi den på nytt senere.
			</p>
			{identitet.erProdusent && (
				<p className="mt-2 text-sm text-ink-3">
					Du har allerede en produsentprofil. Skjemaet under registrerer en ny
					virksomhet —{" "}
					<Link href="/portal" className="text-primary hover:underline">
						eller gå til portalen
					</Link>
					.
				</p>
			)}

			{feilmelding && !feltFeil && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-border bg-subtle/40 p-3 text-sm text-error"
				>
					{feilmelding}
				</p>
			)}

			<div className="mt-8 space-y-6">
				{/* Steg 1 — orgnr → Brreg (GET-form mot samme rute) */}
				<section className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">1. Organisasjonsnummer</h2>
					<form
						method="get"
						action="/portal/onboarding"
						className="mt-3 flex gap-2"
					>
						<input
							name="orgnr"
							defaultValue={orgnrParam}
							inputMode="numeric"
							maxLength={11}
							required
							placeholder="9 sifre"
							aria-label="Organisasjonsnummer"
							aria-invalid={oppslag.type === "format"}
							className={FELT}
						/>
						<Knapp type="submit">Slå opp</Knapp>
					</form>

					{oppslag.type === "format" && (
						<p role="alert" className="mt-2 text-sm text-error">
							Organisasjonsnummeret må være 9 sifre.
						</p>
					)}

					{oppslag.type === "funnet" && (
						<div className="mt-3 rounded-md border border-border bg-subtle/40 p-4 text-sm">
							<p className="font-medium text-ink">{oppslag.navn}</p>
							{oppslag.adresseLinje && (
								<p className="text-ink-2">{oppslag.adresseLinje}</p>
							)}
							<Merkelapp tone="verifisert" className="mt-2">
								Hentet fra Brønnøysundregistrene
							</Merkelapp>
						</div>
					)}

					{oppslag.type === "ikke_funnet" && (
						<div className="mt-3 rounded-md border border-border bg-subtle/40 p-4 text-sm">
							<p className="text-ink">
								Organisasjonsnummeret ble ikke funnet i Brønnøysundregistrene.
							</p>
							<p className="mt-1 text-ink-2">
								Kontroller nummeret, eller fyll inn navnet på virksomheten
								manuelt under.
							</p>
						</div>
					)}

					{oppslag.type === "nettfeil" && (
						<div className="mt-3 rounded-md border border-border bg-subtle/40 p-4 text-sm">
							<p role="alert" className="text-error">
								{oppslag.melding}
							</p>
							<p className="mt-1 text-ink-2">
								Du kan prøve igjen, eller fylle inn navnet på virksomheten
								manuelt under.
							</p>
						</div>
					)}
				</section>

				{/* Steg 2 + 3 — Mattilsynet + kategorier, REKO (valgfritt) → opprett */}
				{visSkjema && (
					<form method="post" action="/portal/onboarding/opprett">
						<input type="hidden" name="orgnr" value={oppslag.orgnr} />
						{oppslag.type === "funnet" && (
							<>
								<input type="hidden" name="navn" value={oppslag.navn} />
								<input type="hidden" name="sted" value={oppslag.sted} />
							</>
						)}

						<section className="rounded-lg border border-border bg-surface p-6">
							<h2 className="serif text-lg text-ink">
								2. Mattilsynet og kategorier
							</h2>

							{oppslag.type !== "funnet" && (
								<div className="mt-3">
									<label
										htmlFor="onboarding-navn"
										className="text-sm text-ink-2"
									>
										Navn på virksomheten
									</label>
									<input
										id="onboarding-navn"
										name="navn"
										maxLength={200}
										required
										placeholder="Skriv navn"
										aria-invalid={feilkode === "navn"}
										className={`mt-1 ${FELT}`}
									/>
									{feilkode === "navn" && (
										<p role="alert" className="mt-2 text-sm text-error">
											{FEILMELDING.navn}
										</p>
									)}
								</div>
							)}

							<p className="mt-4 text-sm text-ink-2">Hva selger du?</p>
							<div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
								{KATEGORIER.map((k) => (
									<label
										key={k}
										className="flex min-h-11 items-center gap-3 rounded-md px-2 text-ink hover:bg-subtle"
									>
										<input
											type="checkbox"
											name="kategori"
											value={k}
											className="h-6 w-6 accent-[var(--color-primary)]"
										/>
										<span>{KATEGORI_ETIKETT[k]}</span>
									</label>
								))}
							</div>
							{feilkode === "kategori" && (
								<p role="alert" className="mt-2 text-sm text-error">
									{FEILMELDING.kategori}
								</p>
							)}

							<label className="mt-5 flex items-start gap-3">
								<input
									type="checkbox"
									name="mattilsynet"
									className="mt-0.5 h-6 w-6 accent-[var(--color-primary)]"
								/>
								<span className="text-sm text-ink-2">
									Jeg bekrefter at virksomheten er registrert hos Mattilsynet
									for salg av næringsmidler.
									<span className="mt-1 block text-xs text-ink-3">
										Påkrevd for kjøtt og meieri.
									</span>
								</span>
							</label>
							{feilkode === "mattilsynet" && (
								<p role="alert" className="mt-2 text-sm text-error">
									{FEILMELDING.mattilsynet}
								</p>
							)}
						</section>

						<section className="mt-6 rounded-lg border border-border bg-surface p-6">
							<h2 className="serif text-lg text-ink">
								3. REKO-ring (valgfritt)
							</h2>
							<p className="mt-1 text-sm text-ink-2">
								Er du med i en REKO-ring, kobler vi profilen din til den.
							</p>
							<label
								htmlFor="onboarding-reko"
								className="mt-3 block text-sm text-ink-2"
							>
								Navn på REKO-ringen
							</label>
							<input
								id="onboarding-reko"
								name="reko_ring"
								maxLength={200}
								placeholder="F.eks. REKO Larvik"
								className={`mt-1 ${FELT}`}
							/>
						</section>

						{/* Steg 4 — OBLIGATORISK egenerklæring (WEB-T42, juridisk funn
						    #15). Angrl. § 9 a (1) b: Kortreist skal opplyse kjøperne «om
						    selgeren er næringsdrivende eller ikke, på grunnlag av
						    selgerens erklæring til tilbyderen av den nettbaserte
						    markedsplassen» — erklæringen samles derfor her, logges med
						    tidsstempel + tekstversjon (0028) og håndheves server-side i
						    ./opprett (required-attributtet er kun progressiv forbedring). */}
						<section className="mt-6 rounded-lg border border-border bg-surface p-6">
							<h2 className="serif text-lg text-ink">
								4. Egenerklæring — næringsdrivende (obligatorisk)
							</h2>
							<p className="mt-1 text-sm text-ink-2">
								Etter angrerettloven § 9 a skal Kortreist opplyse kjøperne om
								selgeren er næringsdrivende eller ikke, på grunnlag av selgerens
								erklæring. Varene dine merkes derfor «Selges av [navnet på
								virksomheten] (næringsdrivende)», slik at kjøperen vet at
								forbrukervernet gjelder for kjøpet.
							</p>
							<label className="mt-4 flex min-h-11 items-start gap-3">
								<input
									type="checkbox"
									name="naeringsdrivende"
									required
									aria-invalid={feilkode === "naeringsdrivende"}
									className="mt-0.5 h-6 w-6 accent-[var(--color-primary)]"
								/>
								<span className="text-sm text-ink-2">
									{NAERINGSDRIVENDE_ERKLAERING.tekst}
									<span className="mt-1 block text-xs text-ink-3">
										{`Obligatorisk. Erklæringen logges med tidsstempel (tekstversjon ${NAERINGSDRIVENDE_ERKLAERING.versjon}).`}
									</span>
								</span>
							</label>
							{feilkode === "naeringsdrivende" && (
								<p role="alert" className="mt-2 text-sm text-error">
									{FEILMELDING.naeringsdrivende}
								</p>
							)}
						</section>

						<div className="mt-6 flex justify-end">
							<Knapp type="submit">Opprett produsentprofil</Knapp>
						</div>
					</form>
				)}
			</div>
		</div>
	);
}

/** §6.1 steg 4 — klar: minimum for å publisere er tittel + pris (§4.7). */
function KlarSteg() {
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
			<h1 className="serif mt-4 text-3xl text-ink">Du er klar!</h1>
			<p className="mt-2 text-ink-2">
				Produsentprofilen er opprettet, og dokumentasjonen er samlet — du
				trenger ikke oppgi den igjen.
			</p>
			<p className="mt-1 text-ink-2">
				Minimum for å publisere et parti: tittel og pris.
			</p>
			<div className="mt-6 flex flex-wrap justify-center gap-3">
				<KnappLenke href="/portal/parti/ny">Registrer første parti</KnappLenke>
				<KnappLenke href="/portal" variant="secondary">
					Til portalen
				</KnappLenke>
			</div>
		</div>
	);
}
