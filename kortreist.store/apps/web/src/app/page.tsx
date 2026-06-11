// Forside (/) — posisjon (matsvinn → ressurs), proveny-løfte, geografi-først
// (funcspec §3.0/§3.1; byggespec §10 nedslagsfelt-invariant). WEB-T30:
//   - Med valgt sted (kr_region-cookie, T26) løftes geografien: «Lokale
//     bønder i {felt}» med produsent-kort fra feltet (LokaleBonder) +
//     utvalgte partier KUN fra feltets produsenter (§4.1b-invarianten,
//     samme core-regel som /butikk T27).
//   - Uten valgt sted: tydelig «Velg din by»-CTA (→ /velg-sted, T26-flyten);
//     utvalget kommer fra hele anon-katalogen (ingen tvang — design-kanon,
//     samme fallback som /butikk).
// Data: KUN @kortreist/core/web/db mot Supabase (kanon §18.5 — mocken i
// core/web/data er pensjonert HER; sitemap/llms.txt ryddes av WEB-T09).
// Felt-avgrensing og avstand via core-geo (T25) — ingen geo-logikk i flaten.
// Organization JSON-LD (§3.1). Ingen karusell (funcspec §4.1 / design-kanon
// §5): statiske grids med «se alt» → /butikk. SSR — alt leselig uten JS.

import {
	avstandKm,
	type Nedslagsfelt,
	produsenterIFelt,
	senterpunktFor,
} from "@kortreist/core/geo";
import {
	hentBerikedePartier,
	lagWebServerKlient,
	type ProdusentKatalogRad,
	tilProdusent,
} from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { KnappLenke } from "@/components/Knapp";
import { type LokalBonde, LokaleBonder } from "@/components/LokaleBonder";
import { Merkelapp } from "@/components/Merkelapp";
import { PartiKort } from "@/components/PartiKort";
import { kjopbarMengde, type Produsent } from "@/lib/domene";
import { organizationJsonLd } from "@/lib/jsonld";
import { lesRegionValg } from "@/lib/region-cookie";

// WEB-T09 (SEO/OG, funksjonsspec §5 / kanon §17): forsiden har egen metadata —
// absolutt tittel (uten «%s · Kortreist»-malen), canonical «/» og komplett
// Open Graph (sidenivå-openGraph erstatter rot-layoutens i sin helhet).
export const metadata: Metadata = {
	title: { absolute: "Kortreist — kortreist mat, rett fra bonden" },
	description:
		"Kortreist gjør overskuddsmat til ressurs: kjøp kortreist mat på tvers av lokale bønder, med synlig proveny og verifisert opphav. Matsvinn blir måltid.",
	alternates: { canonical: "https://kortreist.store/" },
	openGraph: {
		type: "website",
		locale: "nb_NO",
		siteName: "Kortreist",
		url: "https://kortreist.store/",
		title: "Kortreist — kortreist mat, rett fra bonden",
		description:
			"Kjøp kortreist mat på tvers av lokale bønder, med synlig proveny og verifisert opphav.",
	},
};

export default async function Forside() {
	// Katalogen trengs i begge tilstander — start lesingen FØR cookie/felt
	// (parallelt med felt-oppslaget, ingen vannfall).
	const katalogLast = hentBerikedePartier();

	// Kjøperens nedslagsfelt (T26-cookie → 0016-rad). Ukjent/utdatert feltId
	// behandles som «ikke valgt» (ærlig fallback — aldri gjettet felt).
	// Cookie-lesingen gjør forsiden request-rendret (dynamisk) — det er
	// poenget: avgrensingen skjer server-side og fungerer uten JS.
	const valg = lesRegionValg(await cookies());
	let felt: Nedslagsfelt | null = null;
	let feltProdusenter: Produsent[] = [];
	if (valg) {
		const sb = lagWebServerKlient();
		const [feltRes, produsentRes] = await Promise.all([
			sb.from("nedslagsfelt").select("*").eq("id", valg.feltId).maybeSingle(),
			sb.from("produsent_katalog").select("*").order("navn"),
		]);
		felt = feltRes.data ?? null;
		if (felt) {
			// Bonde-settet = CORE produsenterIFelt over FK-ene fra 0016 (Del B)
			// på katalog-viewet (0023 — kun ikke-personlige felt). Også
			// produsenter uten aktive partier hører hjemme i seksjonen.
			const alle = ((produsentRes.data ?? []) as ProdusentKatalogRad[])
				.map(tilProdusent)
				.filter((p): p is Produsent => p !== null);
			// Samme ref-form som /butikk (T27): core-funksjonen får FK-parene,
			// read-modellen filtreres på id-settet den returnerer.
			const iFeltIder = new Set(
				produsenterIFelt(
					felt,
					alle.map((p) => ({
						id: p.id,
						nedslagsfelt_id: p.nedslagsfelt_id ?? null,
					})),
				).map((r) => r.id),
			);
			feltProdusenter = alle.filter((p) => iFeltIder.has(p.id));
		}
	}

	const heleKatalogen = await katalogLast;

	// Felt-avgrensing av utvalget (§4.1b-invariant, samme regel som /butikk):
	// med valgt felt vises KUN feltets produsenters varer.
	const iFelt = new Set(feltProdusenter.map((p) => p.id));
	const katalog = felt
		? heleKatalogen.filter((b) => iFelt.has(b.produsent.id))
		: heleKatalogen;

	// Avstand kjøper→punkt (§4.1b: haversine i core). Kjøperposisjon =
	// feltets senterpunkt (0016 form 2); null = kan ikke beregnes ærlig
	// (ingen felt valgt eller ukjent geo) — vises da ikke (aldri gjettet).
	const senter = felt ? senterpunktFor(felt) : null;
	const avstandTil = (lat: number, lon: number) =>
		senter && (lat !== 0 || lon !== 0)
			? avstandKm(senter.lat, senter.lon, lat, lon)
			: null;
	// T27-regelen for partier: hentestedets koordinat (0017-avledningen) når
	// satt, ellers produsentens grovkornede posisjon (0023-viewet).
	const partiAvstand = (b: (typeof heleKatalogen)[number]) =>
		avstandTil(b.parti.hentested_lat, b.parti.hentested_lon) ??
		avstandTil(b.produsent.lat, b.produsent.lon);

	// Utvalgte partier — fra DB (deterministisk basisorden fra db-laget:
	// produktnavn nb, parti-id): 2 i hero + inntil 6 i grid, uten duplikater.
	const utvalgte = katalog
		.filter((b) => kjopbarMengde(b.parti) > 0)
		.slice(0, 8);
	const heroPartier = utvalgte.slice(0, 2);
	const gridPartier = utvalgte.slice(2);

	// Produsent-kort for feltet, med avstand fra feltsenteret når geo finnes.
	const bonder: LokalBonde[] = feltProdusenter.map((p) => ({
		produsent: p,
		avstandKm: avstandTil(p.lat, p.lon),
	}));

	// Ærlige hero-tall fra SAMME datasett som vises (ingen hardkodede tall):
	// maks proveny-andel i katalogen kjøperen ser, og antall produsenter
	// (feltets når felt er valgt, ellers hele anon-katalogens).
	const antallProdusenter = felt
		? feltProdusenter.length
		: new Set(heleKatalogen.map((b) => b.produsent.id)).size;
	const maksProveny =
		katalog.length > 0
			? Math.round(Math.max(...katalog.map((b) => b.parti.proveny_andel)) * 100)
			: null;

	return (
		<>
			<JsonLd data={organizationJsonLd()} />

			{/* Hero — posisjon (matsvinn → ressurs) + proveny-løfte (§3.1). */}
			<section className="border-b border-border bg-gradient-to-b from-subtle/70 to-canvas">
				<div className="kr-container grid gap-10 py-16 md:grid-cols-2 md:items-center md:py-24">
					<div className="kr-enter">
						<Merkelapp tone="proveny" className="mb-5">
							Overskuddsmat → ressurs
						</Merkelapp>
						<h1 className="serif text-4xl leading-[1.1] text-ink md:text-5xl">
							Kortreist mat, rett fra bonden — med synlig proveny.
						</h1>
						<p className="mt-5 max-w-prose text-lg text-ink-2">
							Vi kobler deg direkte til lokale bønder og fiskere i ditt eget
							nedslagsfelt. Mikset kurv på tvers av gårder, verifisert opphav,
							og en stor andel av prisen rett i bondens lomme. Matsvinn blir
							måltid.
						</p>
						<div className="mt-8 flex flex-wrap gap-3">
							{felt ? (
								<>
									<KnappLenke href="/butikk" variant="primary">
										Til butikken
									</KnappLenke>
									<KnappLenke href="/slik-fungerer-det" variant="secondary">
										Slik fungerer det
									</KnappLenke>
								</>
							) : (
								<>
									{/* Geografi-først (§3.0): uten valgt sted er stedsvalget
									    primærhandlingen — butikken er fortsatt åpen (ingen
									    tvang, design-kanon). */}
									<KnappLenke href="/velg-sted" variant="primary">
										Velg din by
									</KnappLenke>
									<KnappLenke href="/butikk" variant="secondary">
										Til butikken
									</KnappLenke>
								</>
							)}
						</div>
						<dl className="mt-10 grid grid-cols-3 gap-4 border-t border-border pt-6">
							{maksProveny !== null && (
								<div>
									<dt className="text-sm text-ink-3">Til bonden</dt>
									<dd className="serif text-2xl text-primary">{`opptil ${maksProveny} %`}</dd>
								</div>
							)}
							<div>
								<dt className="text-sm text-ink-3">Produsenter</dt>
								<dd className="serif text-2xl text-primary">
									{`${antallProdusenter} ${antallProdusenter === 1 ? "gård" : "gårder"}`}
								</dd>
							</div>
							<div>
								<dt className="text-sm text-ink-3">Sporbart</dt>
								<dd className="serif text-2xl text-primary">krok→kjøkken</dd>
							</div>
						</dl>
					</div>

					<div className="grid grid-cols-2 gap-4">
						{heroPartier.map((b) => (
							<PartiKort key={b.parti.id} b={b} avstandKm={partiAvstand(b)} />
						))}
					</div>
				</div>
			</section>

			{/* Geografi-seksjon (§3.0 — fremtredende, ikke skjult filter):
			    felt valgt → lokale bønder i feltet; ellers «Velg din by»-CTA.
			    Statisk grid — ALDRI karusell (design-kanon §5). */}
			{felt ? (
				<section className="border-b border-border bg-surface">
					<div className="kr-container py-16">
						<div className="mb-6 flex flex-wrap items-end justify-between gap-3">
							<div>
								<h2 className="serif text-2xl text-ink">
									{`Lokale bønder i ${felt.navn}`}
								</h2>
								<p className="mt-1 text-ink-2">
									{`Produsentene i ditt nedslagsfelt — alt du handler er kortreist. `}
									<Link
										href="/velg-sted"
										className="font-medium text-primary underline underline-offset-2"
									>
										Bytt sted
									</Link>
								</p>
							</div>
							<Link href="/butikk" className="text-sm font-medium text-primary">
								Se alle varene i butikken →
							</Link>
						</div>
						<LokaleBonder bonder={bonder} />
					</div>
				</section>
			) : (
				<section className="border-b border-border bg-subtle/60">
					<div className="kr-container flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between">
						<div>
							<h2 className="serif text-3xl text-ink">Hvor er du?</h2>
							<p className="mt-2 max-w-prose text-ink-2">
								Kortreist viser mat fra bønder i ditt eget nedslagsfelt. Velg
								by, kommune eller postnummer, så ser du varene — og avstanden —
								som gjelder akkurat deg.
							</p>
						</div>
						<KnappLenke href="/velg-sted" variant="primary">
							Velg din by
						</KnappLenke>
					</div>
				</section>
			)}

			{/* Verdiløfte (proveny-løftet, §3.1). */}
			<section className="kr-container py-16">
				<div className="grid gap-8 md:grid-cols-3">
					{[
						{
							tittel: "Proveny du kan se",
							tekst:
								"Hvert produkt viser hvor stor andel som går til bonden. Ingen skjulte mellomledd — vi tar vekk gjettingen.",
						},
						{
							tittel: "Verifisert opphav",
							tekst:
								"Orgnr, registrering og sertifisering vises med kilde per produsent. Du kan slå opp selv, ikke bare tro.",
						},
						{
							tittel: "Mikset kurv",
							tekst:
								"Handle fra flere bønder i samme kurv og hent på ett sted. Vi løser REKO-logistikken for deg.",
						},
					].map((kort) => (
						<div
							key={kort.tittel}
							className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]"
						>
							<h2 className="serif text-xl text-ink">{kort.tittel}</h2>
							<p className="mt-2 text-ink-2">{kort.tekst}</p>
						</div>
					))}
				</div>
			</section>

			{/* Utvalgte partier — DB-utvalg, «se alle» → /butikk (aldri karusell). */}
			<section className="kr-container pb-16">
				<div className="mb-6 flex items-end justify-between">
					<h2 className="serif text-2xl text-ink">
						{felt ? `Ferskt i ${felt.navn} akkurat nå` : "Ferskt akkurat nå"}
					</h2>
					<Link href="/butikk" className="text-sm font-medium text-primary">
						Se alt i butikken →
					</Link>
				</div>
				{gridPartier.length === 0 ? (
					<p className="rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center text-ink-2">
						Ingen varer er ute akkurat nå.{" "}
						<Link href="/butikk" className="font-medium text-primary">
							Se butikken
						</Link>
					</p>
				) : (
					<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
						{gridPartier.map((b) => (
							<PartiKort key={b.parti.id} b={b} avstandKm={partiAvstand(b)} />
						))}
					</div>
				)}
			</section>

			{/* For bønder CTA */}
			<section className="border-t border-border bg-primary text-on-primary">
				<div className="kr-container flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between">
					<div>
						<h2 className="serif text-3xl">Er du bonde eller fisker?</h2>
						<p className="mt-2 max-w-prose text-on-primary/85">
							Legg ut overskudd og restparti på minutter. Gratis å være med,
							compliance på kjøpet, oppgjør samlet ett sted.
						</p>
					</div>
					<KnappLenke href="/for-bonder" variant="accent">
						Bli produsent
					</KnappLenke>
				</div>
			</section>
		</>
	);
}
