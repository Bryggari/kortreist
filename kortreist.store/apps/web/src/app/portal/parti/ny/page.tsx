// /portal/parti/ny — WEB-T16: registrer parti + pakk→signer (kjerneflyt
// arkitektur §6.2, funcspec §3.4/§4.7). Erstatter standalone-mocken
// (NyttPartiDemo) med ekte flyt mot den EKSISTERENDE atomiske RPC-en
// pakk_signer_hendelse_a_v2 (0011 → 0004): Hendelse A oppretter parti +
// sporingspost + merking + HACCP-loggpost + salgsbilag-mal i én transaksjon
// — alt eller full rollback (§4 RETTET v2, §14-R1).
//
// Ren SSR-flyt uten klient-JS (T15-konvensjonen): signer-skjemaet POST-er
// til ./signer og «nytt produkt» (foto-først, §3.4) til ./produkt — begge
// PRG (303; feilkode i query → inline-melding). Suksess → ?kvittering=
// <parti_id>: kvitteringen leser de 5 artefaktene TILBAKE fra databasen
// under eier-RLS (@/lib/parti) — det som vises er det som faktisk ble
// persistert, aldri klient-genererte verdier. QR-URL avledes deterministisk
// av sporings_id (§14-R1, @kortreist/core/qr).
//
// Vakt: server-side rolle-vakt i page (ikke bare layout — Next rendrer
// page-segmentet parallelt; jf. WEB-T14). Datalesing skjer med cookie-bundet
// anon-klient og eksplisitt eierskaps-scope (samme forsvar i dybden som
// portal/vakt.ts: katalog-RLS gjør pakkede partier offentlige, så egne-data-
// spørringer scoper alltid på egen produsent-id).

import { ALLERGENER_VEDLEGG_II } from "@kortreist/core/validering";
import type { Metadata } from "next";
import Link from "next/link";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import {
	ENHETER,
	KATEGORI_ETIKETT,
	KATEGORIER,
	type Kategori,
	KLASSE_ETIKETT,
	type Kvalitetsklasse,
} from "@/lib/domene";
import { kronerDesimal } from "@/lib/format";
import { type HendelseAArtefakter, hentHendelseAArtefakter } from "@/lib/parti";
import { IngenTilgang } from "../../IngenTilgang";
import { hentPortalIdentitet } from "../../vakt";

export const metadata: Metadata = {
	title: "Registrer parti",
	robots: { index: false },
};

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FELT =
	"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary";

/** Feilkoder fra ./signer og ./produkt (PRG) → norsk inline-melding. */
const FEILMELDING: Record<string, string> = {
	produkt: "Velg et gyldig produkt fra listen.",
	verdier: "Kontroller mengde, pris og holdbarhetsdato, og prøv igjen.",
	eier: "Du eier ikke dette produktet. Velg et produkt fra listen din, eller logg ut og inn igjen.",
	qr: "Sporings-URL-en fra serveren stemte ikke med forventet format. Ikke skriv ut QR-koden — kontakt støtte.",
	rpc: "Lagringen feilet. Prøv igjen, eller kontakt støtte hvis feilen vedvarer.",
	p_navn: "Oppgi produktnavn (minst 2 tegn).",
	p_validering:
		"Produktskjemaet inneholdt ugyldige verdier. Kontroller feltene og prøv igjen.",
	p_lagring: "Kunne ikke lagre produktet. Prøv igjen.",
	p_allergener:
		"Ta stilling til allergener: oppgi hvilke varen inneholder, eller bekreft at den ikke inneholder merkepliktige allergener (matinformasjonsforskriften).",
};

const KLASSE_VALG: { verdi: "1_kurant" | "2_ukurant"; hjelp: string }[] = [
	{ verdi: "1_kurant", hjelp: "Førsteklasses vare." },
	{ verdi: "2_ukurant", hjelp: "Avvik i form eller størrelse — rabattspor." },
];

const TEMP_SONER: { verdi: "ambient" | "kjøl" | "frys"; etikett: string }[] = [
	{ verdi: "ambient", etikett: "Ambient" },
	{ verdi: "kjøl", etikett: "Kjøl" },
	{ verdi: "frys", etikett: "Frys" },
];

type ProduktValg = {
	id: string;
	navn: string;
	kategori: string;
	enhet: string;
};

export default async function NyttPartiSide({
	searchParams,
}: {
	searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent || !identitet.brukerId) {
		return <IngenTilgang epost={identitet.epost} />;
	}
	const sp = await searchParams;

	// Kvittering etter signering: les de 5 artefaktene tilbake under eier-RLS.
	const kvitteringParam =
		typeof sp.kvittering === "string" ? sp.kvittering : "";
	if (UUID_REGEX.test(kvitteringParam)) {
		const artefakter = await hentHendelseAArtefakter(
			identitet.supabase,
			kvitteringParam,
		);
		if (artefakter) return <Kvittering artefakter={artefakter} />;
		return <KvitteringIkkeFunnet />;
	}

	// Egne produsentprofiler + produkter (eksplisitt eierskaps-scope).
	const produsentRes = await identitet.supabase
		.from("produsent")
		.select("id, navn")
		.eq("bruker_id", identitet.brukerId)
		.order("navn", { ascending: true });
	if (produsentRes.error) {
		throw new Error(
			`Kunne ikke lese produsentprofil: ${produsentRes.error.message}`,
		);
	}
	const produsenter = produsentRes.data ?? [];
	if (produsenter.length === 0) {
		return <ManglerProfil />;
	}

	const produktRes = await identitet.supabase
		.from("produkt")
		.select("id, navn, kategori, enhet")
		.in(
			"produsent_id",
			produsenter.map((p) => p.id),
		)
		.order("navn", { ascending: true });
	if (produktRes.error) {
		throw new Error(`Kunne ikke lese produkter: ${produktRes.error.message}`);
	}
	const produkter = (produktRes.data ?? []) as ProduktValg[];

	const feilkode = typeof sp.feil === "string" ? sp.feil : "";
	const feilmelding = FEILMELDING[feilkode] ?? "";
	const produktParam = typeof sp.produkt === "string" ? sp.produkt : "";
	const valgtProduktId = produkter.some((p) => p.id === produktParam)
		? produktParam
		: (produkter[0]?.id ?? "");

	return (
		<div className="kr-container max-w-2xl py-10">
			<Link href="/portal" className="text-sm text-primary hover:underline">
				← Tilbake til portalen
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Registrer parti</h1>
			<p className="mt-1 text-ink-2">
				Pakk → signer (Hendelse A): parti, sporing, merking, HACCP-loggpost og
				bilag-mal opprettes i én atomisk operasjon.
			</p>

			{feilmelding && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-border bg-subtle/40 p-3 text-sm text-error"
				>
					{feilmelding}
				</p>
			)}

			{produkter.length > 0 ? (
				<form
					method="post"
					action="/portal/parti/ny/signer"
					className="mt-8 space-y-6"
				>
					{/* Steg 1 — velg produkt */}
					<section className="rounded-lg border border-border bg-surface p-6">
						<h2 className="serif text-lg text-ink">1. Velg produkt</h2>
						<div className="mt-3 space-y-1">
							{produkter.map((p) => (
								<label
									key={p.id}
									className="flex min-h-11 items-center gap-3 rounded-md px-2 text-ink hover:bg-subtle"
								>
									<input
										type="radio"
										name="produkt_id"
										value={p.id}
										defaultChecked={p.id === valgtProduktId}
										required
										className="h-6 w-6 accent-[var(--color-primary)]"
									/>
									<span>
										{p.navn}{" "}
										<span className="text-ink-3">
											({p.enhet} ·{" "}
											{KATEGORI_ETIKETT[p.kategori as Kategori] ?? p.kategori})
										</span>
									</span>
								</label>
							))}
						</div>
						<p className="mt-3 text-sm text-ink-3">
							Mangler varen? Opprett nytt produkt nederst på siden.
						</p>
					</section>

					{/* Steg 2 — klasse, mengde, holdbarhet, pris */}
					<section className="rounded-lg border border-border bg-surface p-6">
						<h2 className="serif text-lg text-ink">
							2. Klasse, mengde og pris
						</h2>
						<fieldset className="mt-3">
							<legend className="mb-1 block text-sm font-medium text-ink">
								Kvalitetsklasse
							</legend>
							<div className="grid gap-2 sm:grid-cols-2">
								{KLASSE_VALG.map((k) => (
									<label
										key={k.verdi}
										className="flex min-h-11 items-center gap-3 rounded-md border border-border-strong bg-surface px-3 text-ink hover:bg-subtle"
									>
										<input
											type="radio"
											name="kvalitetsklasse"
											value={k.verdi}
											defaultChecked={k.verdi === "1_kurant"}
											className="h-6 w-6 accent-[var(--color-primary)]"
										/>
										<span>
											{KLASSE_ETIKETT[k.verdi]}
											<span className="block text-xs text-ink-3">
												{k.hjelp}
											</span>
										</span>
									</label>
								))}
							</div>
						</fieldset>
						<div className="mt-4 grid gap-4 sm:grid-cols-2">
							<div>
								<label
									htmlFor="parti-mengde"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Mengde tilgjengelig
								</label>
								<input
									id="parti-mengde"
									name="mengde"
									type="number"
									inputMode="decimal"
									step="0.001"
									min="0.001"
									required
									placeholder="F.eks. 12.5"
									className={FELT}
								/>
							</div>
							<div>
								<label
									htmlFor="parti-pris"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Pris per enhet (NOK, eks. mva)
								</label>
								<input
									id="parti-pris"
									name="pris"
									type="number"
									inputMode="decimal"
									step="0.01"
									min="0.01"
									required
									placeholder="F.eks. 79.00"
									className={FELT}
								/>
							</div>
						</div>
						<div className="mt-4">
							<label
								htmlFor="parti-holdbarhet"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Holdbar til
							</label>
							<input
								id="parti-holdbarhet"
								name="holdbarhet"
								type="date"
								required
								className={FELT}
							/>
						</div>
					</section>

					{/* Steg 3 — pakk (kjøl-sone) + signatur */}
					<section className="rounded-lg border border-border bg-surface p-6">
						<h2 className="serif text-lg text-ink">3. Pakk — kjøl-sone</h2>
						<fieldset className="mt-3">
							<legend className="mb-1 block text-sm font-medium text-ink">
								Temperatursone ved pakking (HACCP)
							</legend>
							<div className="grid grid-cols-3 gap-2">
								{TEMP_SONER.map((t) => (
									<label
										key={t.verdi}
										className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-ink hover:bg-subtle"
									>
										<input
											type="radio"
											name="temp_sone"
											value={t.verdi}
											defaultChecked={t.verdi === "kjøl"}
											className="h-5 w-5 accent-[var(--color-primary)]"
										/>
										<span>{t.etikett}</span>
									</label>
								))}
							</div>
						</fieldset>
						<div className="mt-4">
							<label
								htmlFor="parti-signatur"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Signatur (valgfritt)
							</label>
							<input
								id="parti-signatur"
								name="signatur"
								maxLength={200}
								placeholder="Navn eller initialer"
								className={FELT}
							/>
						</div>
					</section>

					<div className="rounded-md border border-border bg-subtle/40 p-4 text-sm text-ink-2">
						Når du signerer, opprettes parti, sporings-ID, lovpålagt merking,
						HACCP-loggpost og bilag-mal i én atomisk operasjon. Feiler ett ledd,
						rulles alt tilbake.
					</div>
					<div className="flex justify-end">
						<Knapp type="submit">Signer og publiser</Knapp>
					</div>
				</form>
			) : (
				<p className="mt-8 rounded-md border border-border bg-subtle/40 p-4 text-sm text-ink-2">
					Du har ingen produkter ennå. Opprett ditt første produkt under, så kan
					du pakke og signere partiet etterpå.
				</p>
			)}

			{/* Opprett nytt produkt — foto-først (egen form, ikke del av signer) */}
			<section className="mt-6 rounded-lg border border-border bg-surface p-6">
				<h2 className="serif text-lg text-ink">
					{produkter.length > 0
						? "Eller opprett nytt produkt"
						: "Opprett ditt første produkt"}
				</h2>
				<form
					method="post"
					action="/portal/parti/ny/produkt"
					className="mt-3 space-y-4"
				>
					{produsenter.length === 1 ? (
						<input
							type="hidden"
							name="produsent_id"
							value={produsenter[0].id}
						/>
					) : (
						<div>
							<label
								htmlFor="produkt-produsent"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Produsentprofil
							</label>
							<select
								id="produkt-produsent"
								name="produsent_id"
								className={FELT}
							>
								{produsenter.map((p) => (
									<option key={p.id} value={p.id}>
										{p.navn}
									</option>
								))}
							</select>
						</div>
					)}

					{/* Foto-først (funcspec §3.4): bilde før tekstfeltene. */}
					<div>
						<label
							htmlFor="produkt-bilde"
							className="mb-1 block text-sm font-medium text-ink"
						>
							Foto av varen (bilde-URL, valgfritt)
						</label>
						<input
							id="produkt-bilde"
							name="bilde_url"
							type="url"
							maxLength={500}
							placeholder="https://…"
							className={FELT}
						/>
						<p className="mt-1 text-xs text-ink-3">
							Foto-først: et ekte produktbilde erstatter illustrasjonsfotoet i
							butikken. Uten bilde vises kategorimerket illustrasjon.
						</p>
					</div>

					<div>
						<label
							htmlFor="produkt-navn"
							className="mb-1 block text-sm font-medium text-ink"
						>
							Produktnavn
						</label>
						<input
							id="produkt-navn"
							name="navn"
							minLength={2}
							maxLength={200}
							required
							placeholder="F.eks. Mandelpotet"
							aria-invalid={feilkode === "p_navn"}
							className={FELT}
						/>
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<label
								htmlFor="produkt-kategori"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Kategori
							</label>
							<select id="produkt-kategori" name="kategori" className={FELT}>
								{KATEGORIER.map((k) => (
									<option key={k} value={k}>
										{KATEGORI_ETIKETT[k]}
									</option>
								))}
							</select>
						</div>
						<div>
							<label
								htmlFor="produkt-enhet"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Enhet
							</label>
							<select id="produkt-enhet" name="enhet" className={FELT}>
								{ENHETER.map((e) => (
									<option key={e} value={e}>
										{e}
									</option>
								))}
							</select>
						</div>
					</div>

					<div>
						<label
							htmlFor="produkt-beskrivelse"
							className="mb-1 block text-sm font-medium text-ink"
						>
							Beskrivelse (valgfritt)
						</label>
						<textarea
							id="produkt-beskrivelse"
							name="beskrivelse"
							maxLength={2000}
							rows={3}
							placeholder="Kort beskrivelse av produktet"
							className={`${FELT} min-h-24 py-3`}
						/>
					</div>

					{/* Allergener (WEB-T40/funn #19 — matinformasjonsforskriften
					    art. 9 nr. 1 c jf. art. 44 nr. 1 a; funcspec §4.2 «håndheves
					    ved opprettelse»): eksplisitt stilling er OBLIGATORISK —
					    liste eller bekreftet fravær. Tom stilling avvises i ruta
					    med core-validerAllergener (feilkode p_allergener). */}
					<fieldset aria-invalid={feilkode === "p_allergener"}>
						<legend className="mb-1 block text-sm font-medium text-ink">
							Allergener <span className="text-ink-3">(obligatorisk)</span>
						</legend>
						<div className="space-y-2">
							<label className="flex min-h-6 items-center gap-2 text-sm text-ink">
								<input
									type="radio"
									name="allergen_status"
									value="inneholder"
									required
									className="h-6 w-6 accent-[var(--color-primary)]"
								/>
								Inneholder merkepliktige allergener (oppgi under)
							</label>
							<input
								id="produkt-allergener"
								name="allergener"
								maxLength={500}
								placeholder="F.eks. egg, melk, gluten"
								aria-label="Allergener varen inneholder (kommaseparert)"
								className={FELT}
							/>
							<label className="flex min-h-6 items-center gap-2 text-sm text-ink">
								<input
									type="radio"
									name="allergen_status"
									value="ingen"
									required
									className="h-6 w-6 accent-[var(--color-primary)]"
								/>
								Ingen merkepliktige allergener (bekreftes)
							</label>
						</div>
						<p className="mt-1 text-xs text-ink-3">
							De 14 merkepliktige (vedlegg II):{" "}
							{ALLERGENER_VEDLEGG_II.join(", ")}. Opplysningen vises på
							varesiden før kjøp.
						</p>
					</fieldset>

					<div className="flex justify-end">
						<Knapp type="submit" variant="secondary">
							Lagre produkt
						</Knapp>
					</div>
				</form>
			</section>
		</div>
	);
}

// ------------------------------------------------------------------
// Kvittering — de 5 artefaktene fra Hendelse A, lest tilbake fra databasen
// ------------------------------------------------------------------

function Kvittering({ artefakter }: { artefakter: HendelseAArtefakter }) {
	const { parti, sporingspost, merking, haccp, bilagMal, qrUrl } = artefakter;
	return (
		<div className="kr-container max-w-2xl py-10">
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
				<h1 className="serif text-2xl text-ink">
					Parti signert — Hendelse A fullført
				</h1>
			</div>
			<p className="mt-2 text-ink-2">
				Alle fem artefaktene ble lagret i én atomisk databasetransaksjon, og
				vises her slik de faktisk ble persistert.
			</p>

			<div className="mt-6 rounded-md border border-border bg-surface p-4">
				<p className="text-sm text-ink-3">Sporings-ID</p>
				<p className="font-mono text-ink">{parti.sporingsId}</p>
				<p className="mt-2 text-sm text-ink-3">QR-URL (deterministisk)</p>
				<p className="font-mono text-sm text-ink">{qrUrl}</p>
				<p className="mt-2 text-xs text-ink-3">
					QR-koden avledes av sporings-ID-en alene — samme parti gir alltid
					samme kode.{" "}
					<Link
						href={`/sporing/${parti.sporingsId}`}
						className="text-primary hover:underline"
					>
						Se sporingssiden
					</Link>
				</p>
			</div>

			<div className="mt-4 space-y-4">
				<ArtefaktKort
					nr={1}
					tittel="Parti"
					id={parti.id}
					rader={[
						["Produkt", `${parti.produktNavn} (${parti.enhet})`],
						[
							"Kvalitetsklasse",
							KLASSE_ETIKETT[parti.kvalitetsklasse as Kvalitetsklasse] ??
								parti.kvalitetsklasse,
						],
						["Mengde", `${parti.mengdeTilgjengelig} ${parti.enhet}`],
						[
							"Pris (eks. mva)",
							parti.prisGrunnlag === null
								? "—"
								: `${kronerDesimal(parti.prisGrunnlag)} per ${parti.enhet}`,
						],
						["Holdbar til", parti.holdbarhet ?? "—"],
						["Status", parti.status],
					]}
				/>
				<ArtefaktKort
					nr={2}
					tittel="Sporingspost"
					id={sporingspost.id}
					rader={[
						["Hendelse", sporingspost.hendelse],
						["Sekvens", String(sporingspost.sekvens)],
						["Tid (server)", visTid(sporingspost.tidServer)],
						["QR-referanse", sporingspost.qrRef ?? "—"],
					]}
				/>
				<ArtefaktKort
					nr={3}
					tittel="Merking"
					rader={[
						["Varenavn", merking.navn ?? "—"],
						["Ansvarlig produsent", merking.produsent ?? "—"],
						...(merking.opphav
							? ([["Opphav (kjøtt, §5)", merking.opphav]] as [string, string][])
							: []),
					]}
				/>
				<ArtefaktKort
					nr={4}
					tittel="HACCP-loggpost"
					id={haccp.id}
					rader={[
						["Temperatursone", haccp.tempSone],
						["Tidsstempel", visTid(haccp.tidsstempel)],
						["Signatur", haccp.signatur ?? "—"],
					]}
				/>
				<ArtefaktKort
					nr={5}
					tittel="Salgsbilag-mal"
					id={bilagMal.id}
					rader={[
						["Utsteder", bilagMal.utsteder],
						[
							"Mva-sats (vare)",
							bilagMal.mvaSats === null
								? "—"
								: `${Math.round(bilagMal.mvaSats * 100)} %`,
						],
						["Generert", visTid(bilagMal.generert)],
						[
							"Type",
							"Mal — endelig bilag genereres ved ordre-betalt (Hendelse B)",
						],
					]}
				/>
			</div>

			<div className="mt-5 flex flex-wrap gap-2">
				<Merkelapp tone="verifisert">Parti opprettet</Merkelapp>
				<Merkelapp tone="verifisert">Sporing aktiv</Merkelapp>
				<Merkelapp tone="verifisert">Merking håndhevet</Merkelapp>
				<Merkelapp tone="verifisert">HACCP logget</Merkelapp>
				<Merkelapp tone="verifisert">Bilag-mal lagret</Merkelapp>
			</div>

			<div className="mt-6 flex flex-wrap gap-3">
				<KnappLenke href="/portal/parti/ny">Nytt parti</KnappLenke>
				<KnappLenke href="/portal" variant="secondary">
					Til portalen
				</KnappLenke>
			</div>
		</div>
	);
}

function ArtefaktKort({
	nr,
	tittel,
	id,
	rader,
}: {
	nr: number;
	tittel: string;
	id?: string;
	rader: [string, string][];
}) {
	return (
		<section className="rounded-md border border-border bg-surface p-4">
			<h2 className="text-sm font-medium text-ink">{`${nr}. ${tittel}`}</h2>
			<dl className="mt-2 space-y-1 text-sm">
				{rader.map(([etikett, verdi]) => (
					<div key={etikett} className="flex justify-between gap-3">
						<dt className="text-ink-3">{etikett}</dt>
						<dd className="text-right text-ink">{verdi}</dd>
					</div>
				))}
				{id && (
					<div className="flex justify-between gap-3">
						<dt className="text-ink-3">ID</dt>
						<dd className="text-right font-mono text-xs text-ink-2">{id}</dd>
					</div>
				)}
			</dl>
		</section>
	);
}

/** Deterministisk tidsvisning av ISO-streng (ingen lokal tidssone-gjetting). */
function visTid(iso: string): string {
	return iso.slice(0, 16).replace("T", " ");
}

function KvitteringIkkeFunnet() {
	return (
		<div className="kr-container max-w-xl py-16 text-center">
			<h1 className="serif text-3xl text-ink">Fant ikke kvitteringen</h1>
			<p className="mt-3 text-ink-2">
				Partiet finnes ikke, eller tilhører ikke kontoen din. Kvitteringen viser
				kun artefakter du eier.
			</p>
			<div className="mt-6 flex flex-wrap justify-center gap-3">
				<KnappLenke href="/portal/parti/ny">Registrer parti</KnappLenke>
				<KnappLenke href="/portal" variant="secondary">
					Til portalen
				</KnappLenke>
			</div>
		</div>
	);
}

function ManglerProfil() {
	return (
		<div className="kr-container max-w-xl py-16 text-center">
			<h1 className="serif text-3xl text-ink">Mangler produsentprofil</h1>
			<p className="mt-3 text-ink-2">
				Kontoen har produsentrolle, men ingen produsentprofil. Fullfør
				onboardingen først, så kan du registrere partier.
			</p>
			<div className="mt-6 flex justify-center">
				<KnappLenke href="/portal/onboarding">Til onboarding</KnappLenke>
			</div>
		</div>
	);
}
