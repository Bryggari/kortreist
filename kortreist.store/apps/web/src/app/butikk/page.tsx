// /butikk — katalog SSR (WEB-T05, = M7 start; WEB-T27 felt-avgrensing).
// Funksjonsspec §4.1 + §4.1b/byggespec §10 (nedslagsfelt-invariant): med valgt
// sted (kr_region-cookie, T26) avgrenses katalogen til kjøperens nedslagsfelt
// — produsent-settet kommer fra core produsenterIFelt over FK-ene fra 0016
// (ingen felt-logikk i flaten). Avstand kjøper→hentested (haversine i core,
// §4.1b) vises per kort og er default-sortering; ?sort= gir sted (alfabetisk),
// produsent (gruppert/alfabetisk) og pris — rene lenker, virker uten JS.
// UTEN valgt sted (funcspec §3.0 spør, men tvinger ikke — design-kanon):
// hele katalogen vises som før (T05-oppførselen bevart) med CTA til
// /velg-sted; avstand kan ikke beregnes ærlig og vises ikke.
// Data: KUN via @kortreist/core/web/db mot Supabase (kanon §18.5). Filtre
// (kategori, kvalitetsklasse, sted, ukurant-rabatt) + søk via searchParams.
// Paginering med rel=prev/next — IKKE infinite scroll, ingen karusell
// (design-kanon §5). ItemList JSON-LD beskriver HELE den filtrerte listen
// (§3.2, kanon §17) — med felt valgt er det KUN feltets varer.

import {
	avstandKm,
	type Nedslagsfelt,
	produsenterIFelt,
	senterpunktFor,
} from "@kortreist/core/geo";
import {
	hentBerikedePartier,
	lagWebServerKlient,
} from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import {
	type ButikkSearchParams,
	KatalogFilter,
} from "@/components/KatalogFilter";
import { Paginering } from "@/components/Paginering";
import { PartiKort } from "@/components/PartiKort";
import {
	SORTERINGER,
	type Sortering,
	SorteringsVelger,
} from "@/components/SorteringsVelger";
import {
	KATEGORIER,
	type Kategori,
	KVALITETSKLASSER,
	type Kvalitetsklasse,
	kjopbarMengde,
	rabattProsent,
} from "@/lib/domene";
import { itemListJsonLd } from "@/lib/jsonld";
import { lesRegionValg } from "@/lib/region-cookie";

export const metadata: Metadata = {
	title: "Butikk — kortreist mat fra lokale bønder",
	description:
		"Bla i katalogen: egg, fisk, grønt, bær, honning, meieri og kjøtt fra lokale produsenter. Filtrer på kategori, kvalitetsklasse, nærhet og rabatt.",
	alternates: { canonical: "https://kortreist.store/butikk" },
};

const SIDESTORRELSE = 24;

const kategorier = [...KATEGORIER];

export default async function Butikk({
	searchParams,
}: {
	searchParams: Promise<ButikkSearchParams>;
}) {
	const sp = await searchParams;
	const valgtKategori = KATEGORIER.find((k) => k === sp.kategori);
	const valgtKlasse = KVALITETSKLASSER.find((k) => k === sp.klasse);
	const valgtSted = typeof sp.sted === "string" ? sp.sted : undefined;
	const kunRabatt = sp.rabatt === "1";
	const sok = (typeof sp.sok === "string" ? sp.sok : "").trim().toLowerCase();

	// Kjøperens nedslagsfelt (T26-cookie → 0016-rad). Ukjent/utdatert feltId
	// behandles som «ikke valgt» (ærlig fallback — aldri gjettet felt).
	// Cookie-lesingen gjør ruten request-rendret (dynamisk) — det er poenget:
	// avgrensingen skjer server-side og fungerer uten JS.
	const valg = lesRegionValg(await cookies());
	let felt: Nedslagsfelt | null = null;
	if (valg) {
		const { data } = await lagWebServerKlient()
			.from("nedslagsfelt")
			.select("*")
			.eq("id", valg.feltId)
			.maybeSingle();
		felt = data ?? null;
	}

	const heleKatalogen = await hentBerikedePartier();

	// Felt-avgrensing (§4.1b-invariant): produsent-id-settet fra CORE
	// produsenterIFelt over FK-ene (0016 Del B) som katalog-viewet leverer.
	// Produsenter utenfor feltet (eller uten felt) vises ikke.
	let alle = heleKatalogen;
	if (felt) {
		const produsentRefs = [
			...new Map(
				heleKatalogen.map((b) => [
					b.produsent.id,
					{
						id: b.produsent.id,
						nedslagsfelt_id: b.produsent.nedslagsfelt_id ?? null,
					},
				]),
			).values(),
		];
		const iFelt = new Set(
			produsenterIFelt(felt, produsentRefs).map((p) => p.id),
		);
		alle = heleKatalogen.filter((b) => iFelt.has(b.produsent.id));
	}

	// Avstand kjøper→hentested (§4.1b: haversine fra core). Kjøperposisjon =
	// feltets senterpunkt (0016 form 2); hentested = parti.lokasjon_geo
	// (0017-avledningen hentested_lat/lon), ellers produsentens grovkornede
	// posisjon (0023-viewet), ellers ingen avstand (ærlig — aldri gjettet).
	const senter = felt ? senterpunktFor(felt) : null;
	const avstander = new Map<string, number>();
	if (senter) {
		for (const b of alle) {
			const til =
				b.parti.hentested_lat !== 0 || b.parti.hentested_lon !== 0
					? { lat: b.parti.hentested_lat, lon: b.parti.hentested_lon }
					: b.produsent.lat !== 0 || b.produsent.lon !== 0
						? { lat: b.produsent.lat, lon: b.produsent.lon }
						: null;
			if (til) {
				avstander.set(
					b.parti.id,
					avstandKm(senter.lat, senter.lon, til.lat, til.lon),
				);
			}
		}
	}

	// Hentested for visning/nærhet: parti.hentested når satt (T31-felt),
	// ellers produsentens sted (ærlig fallback — der varen faktisk er).
	const stedFor = (b: (typeof alle)[number]) =>
		b.parti.hentested || b.produsent.sted;

	// Filteropsjoner avledes av katalogen kjøperen ser (med felt: feltets
	// katalog — stabile chips, datadrevet): klasse 1/2 og A/B/E når de finnes.
	const klasser: Kvalitetsklasse[] = KVALITETSKLASSER.filter((k) =>
		alle.some((b) => b.parti.kvalitetsklasse === k),
	);
	const steder = [...new Set(alle.map(stedFor).filter(Boolean))].sort((a, b) =>
		a.localeCompare(b, "nb"),
	);

	let resultat = alle;
	if (valgtKategori)
		resultat = resultat.filter((b) => b.produkt.kategori === valgtKategori);
	if (valgtKlasse)
		resultat = resultat.filter((b) => b.parti.kvalitetsklasse === valgtKlasse);
	if (valgtSted) resultat = resultat.filter((b) => stedFor(b) === valgtSted);
	if (kunRabatt)
		resultat = resultat.filter((b) => rabattProsent(b.parti) !== null);
	if (sok)
		resultat = resultat.filter(
			(b) =>
				b.produkt.navn.toLowerCase().includes(sok) ||
				b.produsent.navn.toLowerCase().includes(sok) ||
				b.produsent.sted.toLowerCase().includes(sok),
		);

	// Sortering (§3.2/§4.1): avstand (default med valgt felt), sted,
	// produsent (gruppert = sammenhengende klynger i alfabetisk rekkefølge),
	// pris. Uten felt finnes ingen kjøperposisjon → avstand kan ikke regnes:
	// dagens T05-orden beholdes (tilgjengelige først, deretter utsolgte);
	// eksplisitt ?sort=sted|produsent|pris virker også uten felt.
	const sortParam = typeof sp.sort === "string" ? sp.sort : undefined;
	let onsketSort: Sortering | undefined =
		SORTERINGER.find((s) => s === sortParam) ??
		(felt ? ("avstand" as const) : undefined);
	if (onsketSort === "avstand" && !senter) onsketSort = undefined;
	const aktivSort = onsketSort;

	// Deterministisk sekundærnøkkel = basisordenen (produktnavn nb, parti-id).
	const tie = (a: (typeof alle)[number], b: (typeof alle)[number]) =>
		a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
		a.parti.id.localeCompare(b.parti.id);

	if (aktivSort) {
		resultat = [...resultat].sort((a, b) => {
			switch (aktivSort) {
				case "avstand":
					return (
						(avstander.get(a.parti.id) ?? Number.POSITIVE_INFINITY) -
							(avstander.get(b.parti.id) ?? Number.POSITIVE_INFINITY) ||
						tie(a, b)
					);
				case "sted":
					return stedFor(a).localeCompare(stedFor(b), "nb") || tie(a, b);
				case "produsent":
					return (
						a.produsent.navn.localeCompare(b.produsent.navn, "nb") || tie(a, b)
					);
				default:
					return a.parti.pris_grunnlag - b.parti.pris_grunnlag || tie(a, b);
			}
		});
	} else {
		// Dagens orden (T05): tilgjengelige først, deretter utsolgte
		// (stabil sort bevarer navn-orden).
		resultat = [...resultat].sort(
			(a, b) =>
				Number(kjopbarMengde(b.parti) > 0) - Number(kjopbarMengde(a.parti) > 0),
		);
	}

	// Paginering (design-kanon §5 — ikke infinite scroll).
	const antallSider = Math.max(1, Math.ceil(resultat.length / SIDESTORRELSE));
	const onsketSide = Number.parseInt(
		typeof sp.side === "string" ? sp.side : "1",
		10,
	);
	const side = Math.min(
		Math.max(Number.isNaN(onsketSide) ? 1 : onsketSide, 1),
		antallSider,
	);
	const fra = (side - 1) * SIDESTORRELSE;
	const synlige = resultat.slice(fra, fra + SIDESTORRELSE);

	return (
		<div className="kr-container py-10">
			<JsonLd data={itemListJsonLd(resultat)} />

			<header className="mb-8">
				<h1 className="serif text-3xl text-ink">Butikk</h1>
				<p className="mt-2 text-ink-2">
					{resultat.length} {resultat.length === 1 ? "vare" : "varer"} fra
					lokale produsenter{felt ? ` i nedslagsfeltet ${felt.navn}` : ""}.
					Mikset kurv på tvers av gårder.
				</p>
			</header>

			{/* Geografi-først (funcspec §3.0): uten valgt sted vises hele
			    katalogen (ingen tvang — design-kanon) med tydelig CTA. */}
			{!felt && (
				<div className="mb-6 rounded-lg border border-border bg-subtle px-4 py-3 text-sm text-ink-2">
					Du ser hele katalogen.{" "}
					<Link
						href="/velg-sted"
						className="font-medium text-primary underline underline-offset-2"
					>
						Velg sted
					</Link>{" "}
					for å se kun varer fra ditt eget nedslagsfelt — med avstand til
					hentested og sortering på nærhet.
				</div>
			)}

			<KatalogFilter
				sp={sp}
				kategorier={kategorier}
				klasser={klasser}
				steder={steder}
				valgtKategori={valgtKategori as Kategori | undefined}
				valgtKlasse={valgtKlasse as Kvalitetsklasse | undefined}
				valgtSted={valgtSted}
				kunRabatt={kunRabatt}
				sok={sok}
			/>

			{felt && aktivSort && <SorteringsVelger sp={sp} valgt={aktivSort} />}

			{resultat.length === 0 ? (
				<div className="rounded-lg border border-dashed border-border-strong bg-surface p-12 text-center">
					<p className="text-ink-2">
						Ingen varer matchet filteret.{" "}
						<Link href="/butikk" className="font-medium text-primary">
							Nullstill
						</Link>
					</p>
				</div>
			) : (
				<>
					{antallSider > 1 && (
						<p className="mb-4 text-sm text-ink-3">
							Viser {fra + 1}–{fra + synlige.length} av {resultat.length}
						</p>
					)}
					<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
						{synlige.map((b) => (
							<PartiKort
								key={b.parti.id}
								b={b}
								avstandKm={avstander.get(b.parti.id) ?? null}
							/>
						))}
					</div>
					<Paginering sp={sp} side={side} antallSider={antallSider} />
				</>
			)}
		</div>
	);
}
