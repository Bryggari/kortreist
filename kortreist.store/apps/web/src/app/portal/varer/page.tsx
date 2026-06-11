// /portal/varer — WEB-T17: egne produkter/partier + «legg ut restparti raskt»
// (funcspec §3.4; kanon §3 Parti: klasse 2 ukurant → rabattspor/matsvinn-
// motor). KUN visning + restparti-publisering (scope-lås T17) — selve
// publiseringen POST-er til ./varer/restparti som gjenbruker den atomiske
// pakk→signer-veien fra T16 (ingen ny pakk/signer-logikk).
//
// Ren SSR-flyt uten klient-JS (T15/T16-konvensjonen): PRG med ?feil=<kode> →
// inline-melding og ?publisert=<parti_id> → bekreftelse som leser Hendelse
// A-artefaktene TILBAKE fra databasen under eier-RLS (@/lib/parti) — det som
// vises er det som faktisk ble persistert.
//
// Vakt: server-side rolle-vakt i page (T14-mønsteret — layouts re-rendres
// ikke ved klientnavigasjon). All lesing skjer med cookie-bundet anon-klient
// og eksplisitt eierskaps-scope (forsvar i dybden, jf. portal/vakt.ts:
// katalog-RLS gjør pakkede partier offentlige, så egne-data-spørringer
// scoper alltid på egen produsent-id).

import type { Metadata } from "next";
import Link from "next/link";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import {
	KATEGORI_ETIKETT,
	type Kategori,
	KLASSE_ETIKETT,
	type Kvalitetsklasse,
	kjopbarMengde,
	type PartiRad,
	type ProduktRad,
	prisInklMva,
	type Tables,
} from "@/lib/domene";
import { dato, enhetspris, mengde } from "@/lib/format";
import { type HendelseAArtefakter, hentHendelseAArtefakter } from "@/lib/parti";
import { IngenTilgang } from "../IngenTilgang";
import { hentPortalIdentitet } from "../vakt";

export const metadata: Metadata = {
	title: "Dine varer",
	robots: { index: false },
};

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FELT =
	"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink focus-visible:outline-2 focus-visible:outline-primary";

/** Feilkoder fra ./varer/restparti (PRG) → norsk inline-melding. */
const FEILMELDING: Record<string, string> = {
	produkt: "Velg et gyldig produkt fra listen.",
	verdier: "Kontroller mengde, pris og holdbarhetsdato, og prøv igjen.",
	eier: "Du eier ikke dette produktet. Velg et produkt fra listen din, eller logg ut og inn igjen.",
	qr: "Sporings-URL-en fra serveren stemte ikke med forventet format. Ikke skriv ut QR-koden — kontakt støtte.",
	rpc: "Lagringen feilet. Prøv igjen, eller kontakt støtte hvis feilen vedvarer.",
};

/** parti_status_check (0001) → visningsnavn. */
const PARTI_STATUS_ETIKETT: Record<string, string> = {
	pakket: "Pakket",
	i_transport: "I transport",
	levert: "Levert",
	utsolgt: "Utsolgt",
	kassert: "Kassert",
};

function partiTone(status: string): "verifisert" | "noytral" | "advarsel" {
	if (status === "pakket") return "verifisert";
	if (status === "kassert") return "advarsel";
	return "noytral";
}

const TEMP_SONER: { verdi: "ambient" | "kjøl" | "frys"; etikett: string }[] = [
	{ verdi: "kjøl", etikett: "Kjøl" },
	{ verdi: "ambient", etikett: "Ambient" },
	{ verdi: "frys", etikett: "Frys" },
];

type ProduktValg = Pick<
	ProduktRad,
	"id" | "navn" | "kategori" | "enhet" | "produsent_id"
>;

/** Rad-fasong for parti-selecten med nestet produkt (repo-mønster: kast fra
 *  PostgREST-svaret, jf. portal/vakt.ts). */
type PartiMedProdukt = PartiRad & {
	produkt: Pick<Tables<"produkt">, "id" | "navn" | "enhet" | "produsent_id">;
};

export default async function VarerSide({
	searchParams,
}: {
	searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent || !identitet.brukerId) {
		return <IngenTilgang epost={identitet.epost} />;
	}
	const sp = await searchParams;

	// Egne produsentprofiler (produsent_select_eier, 0002/0023).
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
	const produsentIds = produsenter.map((p) => p.id);

	const [produktRes, partiRes] = await Promise.all([
		identitet.supabase
			.from("produkt")
			.select("id, navn, kategori, enhet, produsent_id")
			.in("produsent_id", produsentIds)
			.order("navn", { ascending: true }),
		// ALLE egne partier (ikke bare aktive som på dashbordet) — drift-bildet.
		identitet.supabase
			.from("parti")
			.select("*, produkt!inner(id, navn, enhet, produsent_id)")
			.in("produkt.produsent_id", produsentIds),
	]);
	if (produktRes.error) {
		throw new Error(`Kunne ikke lese produkter: ${produktRes.error.message}`);
	}
	if (partiRes.error) {
		throw new Error(`Kunne ikke lese partier: ${partiRes.error.message}`);
	}
	const produkter = (produktRes.data ?? []) as ProduktValg[];
	const partier = ((partiRes.data ?? []) as PartiMedProdukt[]).sort(
		(a, b) =>
			a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
			a.status.localeCompare(b.status) ||
			a.id.localeCompare(b.id),
	);

	// Bekreftelse etter publisering: les artefaktene tilbake under eier-RLS.
	const publisertParam = typeof sp.publisert === "string" ? sp.publisert : "";
	let publisert: HendelseAArtefakter | null = null;
	let publisertIkkeFunnet = false;
	if (UUID_REGEX.test(publisertParam)) {
		publisert = await hentHendelseAArtefakter(
			identitet.supabase,
			publisertParam,
		);
		publisertIkkeFunnet = publisert === null;
	}

	const feilkode = typeof sp.feil === "string" ? sp.feil : "";
	const feilmelding = FEILMELDING[feilkode] ?? "";
	const produktParam = typeof sp.produkt === "string" ? sp.produkt : "";
	const valgtProduktId = produkter.some((p) => p.id === produktParam)
		? produktParam
		: (produkter[0]?.id ?? "");

	return (
		<div className="kr-container py-10">
			{/* touchTargetMin 44 (design-kanon §3): min-h-11 på alle lenker */}
			<Link
				href="/portal"
				className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
			>
				← Tilbake til portalen
			</Link>
			<div className="mt-2 flex flex-wrap items-start justify-between gap-4">
				<div>
					<h1 className="serif text-3xl text-ink">Dine varer</h1>
					<p className="mt-1 text-ink-2">
						{produsenter.map((p) => p.navn).join(" · ")} — produkter og partier.
					</p>
				</div>
				<KnappLenke href="/portal/parti/ny" variant="secondary">
					+ Registrer nytt parti
				</KnappLenke>
			</div>

			{feilmelding && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-border bg-subtle/40 p-3 text-sm text-error"
				>
					{feilmelding}
				</p>
			)}
			{publisert && <PublisertBekreftelse artefakter={publisert} />}
			{publisertIkkeFunnet && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-border bg-subtle/40 p-3 text-sm text-error"
				>
					Fant ikke det publiserte partiet — det kan tilhøre en annen konto.
					Sjekk at du er innlogget med riktig konto ({identitet.epost}), se
					etter partiet i varelisten under, eller kontakt støtte hvis det ikke
					dukker opp.
				</p>
			)}

			{/* «Legg ut restparti raskt» (funcspec §3.4) — klasse 2 er låst i ruta */}
			<section className="mt-8 rounded-lg border border-border bg-surface p-6">
				<div className="flex flex-wrap items-center gap-2">
					<h2 className="serif text-2xl text-ink">Legg ut restparti raskt</h2>
					<Merkelapp tone="klasse2">{KLASSE_ETIKETT["2_ukurant"]}</Merkelapp>
				</div>
				<p className="mt-2 text-sm text-ink-2">
					Ukurant vare — avvik i form, størrelse eller overskudd — legges ut som
					klasse 2 i rabattsporet. Partiet pakkes og signeres i samme atomiske
					operasjon som ellers: sporing, merking, HACCP-loggpost og bilag-mal
					opprettes sammen, eller ingenting.
				</p>
				{produkter.length > 0 ? (
					<form
						method="post"
						action="/portal/varer/restparti"
						className="mt-4 space-y-4"
					>
						<div>
							<label
								htmlFor="restparti-produkt"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Produkt
							</label>
							<select
								id="restparti-produkt"
								name="produkt_id"
								defaultValue={valgtProduktId}
								required
								className={FELT}
							>
								{produkter.map((p) => (
									<option key={p.id} value={p.id}>
										{p.navn} ({p.enhet} ·{" "}
										{KATEGORI_ETIKETT[p.kategori as Kategori] ?? p.kategori})
									</option>
								))}
							</select>
						</div>
						<div className="grid gap-4 sm:grid-cols-3">
							<div>
								<label
									htmlFor="restparti-mengde"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Mengde tilgjengelig
								</label>
								<input
									id="restparti-mengde"
									name="mengde"
									type="number"
									inputMode="decimal"
									step="0.001"
									min="0.001"
									required
									placeholder="F.eks. 8.5"
									className={FELT}
								/>
							</div>
							<div>
								<label
									htmlFor="restparti-pris"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Pris per enhet (NOK, eks. mva)
								</label>
								<input
									id="restparti-pris"
									name="pris"
									type="number"
									inputMode="decimal"
									step="0.01"
									min="0.01"
									required
									placeholder="F.eks. 29.00"
									className={FELT}
								/>
							</div>
							<div>
								<label
									htmlFor="restparti-holdbarhet"
									className="mb-1 block text-sm font-medium text-ink"
								>
									Holdbar til
								</label>
								<input
									id="restparti-holdbarhet"
									name="holdbarhet"
									type="date"
									required
									className={FELT}
								/>
							</div>
						</div>
						<fieldset>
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
						<div className="flex justify-end">
							<Knapp type="submit">Legg ut restparti</Knapp>
						</div>
					</form>
				) : (
					<div className="mt-4 rounded-md border border-border bg-subtle/40 p-4 text-sm text-ink-2">
						<p>
							Du har ingen produkter ennå — uten produkt kan ingenting legges
							ut.
						</p>
						<Link
							href="/portal/parti/ny"
							className="inline-flex min-h-11 items-center text-primary hover:underline"
						>
							Opprett ditt første produkt i registrer parti-flyten
						</Link>
					</div>
				)}
			</section>

			{/* Egne produkter og partier */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Produkter og partier</h2>
				{produkter.length === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen produkter registrert ennå.
					</p>
				) : (
					<>
						<p className="mb-4 text-sm text-ink-3">
							{produkter.length}{" "}
							{produkter.length === 1 ? "produkt" : "produkter"} ·{" "}
							{partier.length} {partier.length === 1 ? "parti" : "partier"}
						</p>
						{partier.length === 0 ? (
							<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
								Ingen partier ennå. Legg ut et restparti over, eller registrer
								et nytt parti.
							</p>
						) : (
							<div className="overflow-x-auto rounded-lg border border-border bg-surface">
								<table className="w-full text-left text-sm">
									<thead className="border-b border-border bg-subtle/50 text-ink-2">
										<tr>
											<th className="px-4 py-3 font-medium">Produkt</th>
											<th className="px-4 py-3 font-medium">Klasse</th>
											<th className="px-4 py-3 font-medium">Status</th>
											<th className="px-4 py-3 font-medium">Kjøpbart</th>
											<th className="px-4 py-3 font-medium">
												Pris (inkl. mva)
											</th>
											<th className="px-4 py-3 font-medium">Holdbar til</th>
											<th className="px-4 py-3 font-medium">Spor</th>
										</tr>
									</thead>
									<tbody className="divide-y divide-border">
										{partier.map((p) => (
											<tr key={p.id}>
												<td className="px-4 py-3 font-medium text-ink">
													{p.produkt.navn}
												</td>
												<td className="px-4 py-3">
													<Merkelapp
														tone={
															p.kvalitetsklasse === "2_ukurant"
																? "klasse2"
																: "noytral"
														}
													>
														{KLASSE_ETIKETT[
															p.kvalitetsklasse as Kvalitetsklasse
														] ?? p.kvalitetsklasse}
													</Merkelapp>
												</td>
												<td className="px-4 py-3">
													<Merkelapp tone={partiTone(p.status)}>
														{PARTI_STATUS_ETIKETT[p.status] ?? p.status}
													</Merkelapp>
												</td>
												<td className="px-4 py-3 text-ink-2">
													{mengde(kjopbarMengde(p), p.produkt.enhet)}
													{p.mengde_reservert > 0 && (
														<span className="text-ink-3">
															{" "}
															({mengde(p.mengde_reservert, p.produkt.enhet)}{" "}
															reservert)
														</span>
													)}
												</td>
												<td className="px-4 py-3 text-ink-2">
													{p.pris_grunnlag === null
														? "—"
														: enhetspris(
																prisInklMva(p.pris_grunnlag),
																p.produkt.enhet,
															)}
												</td>
												<td className="px-4 py-3 text-ink-2">
													{p.holdbarhet ? dato(p.holdbarhet) : "—"}
												</td>
												<td className="px-4 py-3">
													{/* touchTargetMin 44 (design-kanon §3) */}
													<Link
														href={`/sporing/${p.sporings_id}`}
														className="inline-flex min-h-11 items-center font-mono text-xs text-primary hover:underline"
													>
														{p.sporings_id}
													</Link>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</>
				)}
			</section>
		</div>
	);
}

// ------------------------------------------------------------------
// Bekreftelse — artefaktene lest tilbake fra databasen under eier-RLS
// ------------------------------------------------------------------

function PublisertBekreftelse({
	artefakter,
}: {
	artefakter: HendelseAArtefakter;
}) {
	const { parti } = artefakter;
	return (
		<section className="mt-4 rounded-md border border-border bg-surface p-4">
			<div className="flex flex-wrap items-center gap-2">
				<span className="grid h-8 w-8 place-items-center rounded-full bg-success/15">
					<svg
						viewBox="0 0 24 24"
						className="h-4 w-4 text-success"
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
				<h2 className="serif text-xl text-ink">Restparti publisert</h2>
				<Merkelapp tone="klasse2">
					{KLASSE_ETIKETT[parti.kvalitetsklasse as Kvalitetsklasse] ??
						parti.kvalitetsklasse}
				</Merkelapp>
			</div>
			<p className="mt-2 text-sm text-ink-2">
				{mengde(parti.mengdeTilgjengelig, parti.enhet)} {parti.produktNavn} er
				pakket, signert og live i katalogen. Alle artefaktene (parti, sporing,
				merking, HACCP og bilag-mal) ble lagret atomisk og er lest tilbake fra
				databasen.
			</p>
			<dl className="mt-3 space-y-1 text-sm">
				<div className="flex items-center justify-between gap-3">
					<dt className="text-ink-3">Sporings-ID</dt>
					<dd>
						{/* touchTargetMin 44 (design-kanon §3) */}
						<Link
							href={`/sporing/${parti.sporingsId}`}
							className="inline-flex min-h-11 items-center font-mono text-primary hover:underline"
						>
							{parti.sporingsId}
						</Link>
					</dd>
				</div>
				<div className="flex justify-between gap-3">
					<dt className="text-ink-3">Holdbar til</dt>
					<dd className="text-ink">
						{parti.holdbarhet ? dato(parti.holdbarhet) : "—"}
					</dd>
				</div>
			</dl>
			<p className="mt-2 text-sm">
				<Link
					href={`/portal/parti/ny?kvittering=${parti.id}`}
					className="inline-flex min-h-11 items-center text-primary hover:underline"
				>
					Se full kvittering med alle fem artefaktene
				</Link>
			</p>
		</section>
	);
}

function ManglerProfil() {
	return (
		<div className="kr-container max-w-xl py-16 text-center">
			<h1 className="serif text-3xl text-ink">Mangler produsentprofil</h1>
			<p className="mt-3 text-ink-2">
				Kontoen har produsentrolle, men ingen produsentprofil. Fullfør
				onboardingen først, så finner du varene dine her.
			</p>
			<div className="mt-6 flex justify-center">
				<KnappLenke href="/portal/onboarding">Til onboarding</KnappLenke>
			</div>
		</div>
	);
}
