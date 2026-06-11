// /sok — fritekst-søk på katalogen (WEB-T20, funksjonsspec §4.1).
// Server-rendret GET-flate (?q=): resultatene står i rå curl-HTML uten
// JS-kjøring. Tekstmatchen kjøres i DB via @kortreist/core/web/sok (ilike på
// produkt-/produsentnavn + kategorimatch) — ALLE treff/tall kommer fra
// databasen, ingenting estimeres. Resultatene vises med SAMME varekort som
// /butikk (PartiKort, T05) og kombineres med de eksisterende katalogfiltrene
// (kategori/klasse/sted/rabatt — samme params og semantikk som /butikk).
// Paginering, ikke infinite scroll (design-kanon §5); tom-tilstand gir
// forslag med ekte vareantall per kategori (informasjonsduft > klikktall).

import { hentBerikedePartier } from "@kortreist/core/web/db";
import { sokKatalog } from "@kortreist/core/web/sok";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import {
	type ButikkSearchParams,
	KatalogFilter,
} from "@/components/KatalogFilter";
import { Paginering } from "@/components/Paginering";
import { PartiKort } from "@/components/PartiKort";
import { Sokefelt } from "@/components/Sokefelt";
import {
	KATEGORI_ETIKETT,
	KATEGORIER,
	type Kategori,
	KVALITETSKLASSER,
	type Kvalitetsklasse,
	kjopbarMengde,
	rabattProsent,
} from "@/lib/domene";
import { itemListJsonLd } from "@/lib/jsonld";

const SIDESTORRELSE = 24; // samme som /butikk

function lesQ(sp: ButikkSearchParams): string {
	return (typeof sp.q === "string" ? sp.q : "").trim();
}

export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<ButikkSearchParams>;
}): Promise<Metadata> {
	const q = lesQ(await searchParams);
	return {
		title: q
			? `Søk: «${q}» — Kortreist`
			: "Søk — kortreist mat fra lokale produsenter",
		description:
			"Søk i katalogen etter vare, produsent eller kategori — egg, fisk, grønt, bær, honning, meieri og kjøtt fra lokale produsenter.",
		alternates: { canonical: "https://kortreist.store/sok" },
		// Interne søkeresultat-sider skal ikke indekseres (crawl-felle);
		// selve søkesiden uten spørring er indekserbar.
		robots: q ? { index: false, follow: true } : undefined,
	};
}

/** Kategorier med kjøpbare varer + EKTE antall fra katalogen (DB-tall). */
function kategoriForslag(
	katalog: Awaited<ReturnType<typeof hentBerikedePartier>>,
): { kategori: Kategori; antall: number }[] {
	const antallPer = new Map<Kategori, number>();
	for (const b of katalog) {
		antallPer.set(
			b.produkt.kategori,
			(antallPer.get(b.produkt.kategori) ?? 0) + 1,
		);
	}
	return KATEGORIER.filter((k) => antallPer.has(k))
		.map((kategori) => ({ kategori, antall: antallPer.get(kategori) ?? 0 }))
		.sort((a, b) => b.antall - a.antall);
}

const forslagChip =
	"inline-flex min-h-11 items-center rounded-full border border-border-strong bg-surface px-4 py-1.5 text-sm text-ink-2 transition-colors hover:bg-subtle";

function Forslag({
	katalog,
}: {
	katalog: Awaited<ReturnType<typeof hentBerikedePartier>>;
}) {
	const forslag = kategoriForslag(katalog);
	return (
		<div className="mt-6">
			<p className="text-sm font-medium text-ink-2">
				Eller bla i en kategori med varer nå:
			</p>
			<div className="mt-3 flex flex-wrap gap-2">
				{forslag.map(({ kategori, antall }) => (
					<Link
						key={kategori}
						href={`/butikk?kategori=${encodeURIComponent(kategori)}`}
						className={forslagChip}
					>
						{`${KATEGORI_ETIKETT[kategori]} (${antall})`}
					</Link>
				))}
			</div>
			<p className="mt-4 text-sm text-ink-3">
				<Link href="/butikk" className="font-medium text-primary">
					{`Se hele katalogen (${katalog.length} varer)`}
				</Link>
			</p>
		</div>
	);
}

export default async function Sok({
	searchParams,
}: {
	searchParams: Promise<ButikkSearchParams>;
}) {
	const sp = await searchParams;
	const q = lesQ(sp);
	const valgtKategori = KATEGORIER.find((k) => k === sp.kategori);
	const valgtKlasse = KVALITETSKLASSER.find((k) => k === sp.klasse);
	const valgtSted = typeof sp.sted === "string" ? sp.sted : undefined;
	const kunRabatt = sp.rabatt === "1";

	// DB-søk (ilike i databasen — core/web/sok). Tom spørring → tom liste.
	const treff = q ? await sokKatalog(q) : [];

	// Forslagene (landingsside uten q / tom-tilstand) bygges av katalogen —
	// ekte antall per kategori. Hentes KUN når de trengs.
	const katalog = !q || treff.length === 0 ? await hentBerikedePartier() : null;

	// Aktive filtre bevares når det søkes på nytt (samme konvensjon som
	// KatalogFilter på /butikk).
	const skjulte: [string, string][] = [];
	if (valgtKategori) skjulte.push(["kategori", valgtKategori]);
	if (valgtKlasse) skjulte.push(["klasse", valgtKlasse]);
	if (valgtSted) skjulte.push(["sted", valgtSted]);
	if (kunRabatt) skjulte.push(["rabatt", "1"]);

	// ---------- Landingsside uten spørring ----------
	if (!q) {
		return (
			<div className="kr-container py-10">
				<header className="mb-6">
					<h1 className="serif text-3xl text-ink">Søk</h1>
					<p className="mt-2 text-ink-2">
						Søk etter vare, produsent eller kategori i katalogen.
					</p>
				</header>
				<Sokefelt skjulte={skjulte} className="max-w-2xl" />
				{katalog && <Forslag katalog={katalog} />}
			</div>
		);
	}

	// ---------- Filtrering av treffsettet (samme semantikk som /butikk) ----------
	const stedFor = (b: (typeof treff)[number]) =>
		b.parti.hentested || b.produsent.sted;

	// Filteropsjoner avledes av TREFFENE — chips som alltid leder til varer.
	const kategorier = KATEGORIER.filter((k) =>
		treff.some((b) => b.produkt.kategori === k),
	);
	const klasser: Kvalitetsklasse[] = KVALITETSKLASSER.filter((k) =>
		treff.some((b) => b.parti.kvalitetsklasse === k),
	);
	const steder = [...new Set(treff.map(stedFor).filter(Boolean))].sort((a, b) =>
		a.localeCompare(b, "nb"),
	);

	let resultat = treff;
	if (valgtKategori)
		resultat = resultat.filter((b) => b.produkt.kategori === valgtKategori);
	if (valgtKlasse)
		resultat = resultat.filter((b) => b.parti.kvalitetsklasse === valgtKlasse);
	if (valgtSted) resultat = resultat.filter((b) => stedFor(b) === valgtSted);
	if (kunRabatt)
		resultat = resultat.filter((b) => rabattProsent(b.parti) !== null);

	// Tilgjengelige først, deretter utsolgte (stabil sort bevarer navn-orden).
	resultat = [...resultat].sort(
		(a, b) =>
			Number(kjopbarMengde(b.parti) > 0) - Number(kjopbarMengde(a.parti) > 0),
	);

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

	const harFiltre = Boolean(
		valgtKategori || valgtKlasse || valgtSted || kunRabatt,
	);

	return (
		<div className="kr-container py-10">
			{resultat.length > 0 && <JsonLd data={itemListJsonLd(resultat)} />}

			<header className="mb-6">
				<h1 className="serif text-3xl text-ink">Søk</h1>
				<p className="mt-2 text-ink-2">
					{harFiltre && resultat.length !== treff.length
						? `${resultat.length} av ${treff.length} treff for «${q}» med aktive filtre`
						: `${resultat.length} treff for «${q}»`}
				</p>
			</header>

			<Sokefelt q={q} skjulte={skjulte} className="mb-6 max-w-2xl" />

			{treff.length === 0 ? (
				// ---------- Tom-tilstand med forslag (ordrekrav) ----------
				<div className="rounded-lg border border-dashed border-border-strong bg-surface p-8">
					<p className="text-ink">{`Ingen treff for «${q}» i katalogen.`}</p>
					<ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">
						<li>Sjekk stavemåten, eller prøv et kortere ord.</li>
						<li>
							Søk på produsent (f.eks. gårdsnavn) eller kategori (f.eks. «egg»
							eller «honning»).
						</li>
					</ul>
					{katalog && <Forslag katalog={katalog} />}
				</div>
			) : (
				<>
					<KatalogFilter
						sp={sp}
						kategorier={kategorier}
						klasser={klasser}
						steder={steder}
						valgtKategori={valgtKategori as Kategori | undefined}
						valgtKlasse={valgtKlasse as Kvalitetsklasse | undefined}
						valgtSted={valgtSted}
						kunRabatt={kunRabatt}
						sok=""
						sti="/sok"
						skjulSok
					/>

					{resultat.length === 0 ? (
						<div className="rounded-lg border border-dashed border-border-strong bg-surface p-12 text-center">
							<p className="text-ink-2">
								{`Ingen av ${treff.length} treff matcher filtrene. `}
								<Link
									href={`/sok?q=${encodeURIComponent(q)}`}
									className="font-medium text-primary"
								>
									Nullstill filtre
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
									<PartiKort key={b.parti.id} b={b} />
								))}
							</div>
							<Paginering
								sp={sp}
								side={side}
								antallSider={antallSider}
								sti="/sok"
							/>
						</>
					)}
				</>
			)}
		</div>
	);
}
