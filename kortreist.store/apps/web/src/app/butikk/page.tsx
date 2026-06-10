// /butikk — katalog SSR (WEB-T05, = M7 start). Funksjonsspec §4.1.
// Data: KUN via @kortreist/core/web/db mot Supabase (kanon §18.5 — mocken i
// lib/data er pensjonert som datakilde her). Samme katalog som appen: RLS
// viser pakkede partier med produkt/produsent offentlig.
// Filtre (kategori, kvalitetsklasse, nærhet/sted, ukurant-rabatt mot
// `ordinaer_pris`) + søk — via searchParams, server-rendret, virker uten JS.
// Paginering med rel=prev/next — IKKE infinite scroll, ingen karusell
// (design-kanon §5). ItemList JSON-LD beskriver HELE den filtrerte listen
// (§3.2, kanon §17 agent-lesbarhet) — numberOfItems == DB-katalogen.

import { hentBerikedePartier } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import {
	type ButikkSearchParams,
	KatalogFilter,
} from "@/components/KatalogFilter";
import { Paginering } from "@/components/Paginering";
import { PartiKort } from "@/components/PartiKort";
import {
	KATEGORIER,
	type Kategori,
	KVALITETSKLASSER,
	type Kvalitetsklasse,
	kjopbarMengde,
	rabattProsent,
} from "@/lib/domene";
import { itemListJsonLd } from "@/lib/jsonld";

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

	const alle = await hentBerikedePartier();

	// Hentested for visning/nærhet: parti.hentested når satt (T31-felt),
	// ellers produsentens sted (ærlig fallback — der varen faktisk er).
	const stedFor = (b: (typeof alle)[number]) =>
		b.parti.hentested || b.produsent.sted;

	// Filteropsjoner avledes av HELE katalogen (stabile chips, datadrevet):
	// klasse 1/2 og A/B/E vises når de finnes i data.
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

	// Tilgjengelige først, deretter utsolgte (stabil sort bevarer navn-orden).
	resultat = resultat.sort(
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

	return (
		<div className="kr-container py-10">
			<JsonLd data={itemListJsonLd(resultat)} />

			<header className="mb-8">
				<h1 className="serif text-3xl text-ink">Butikk</h1>
				<p className="mt-2 text-ink-2">
					{resultat.length} {resultat.length === 1 ? "vare" : "varer"} fra
					lokale produsenter. Mikset kurv på tvers av gårder.
				</p>
			</header>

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
							<PartiKort key={b.parti.id} b={b} />
						))}
					</div>
					<Paginering sp={sp} side={side} antallSider={antallSider} />
				</>
			)}
		</div>
	);
}
