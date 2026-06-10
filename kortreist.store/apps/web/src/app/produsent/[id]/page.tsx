// /produsent/[id] — produsent-mini-site: kart-pin, historie, verifikasjoner, partier.
// Progressiv proveny-avsløring. LocalBusiness JSON-LD (§3.2). SSR.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { Kart } from "@/components/Kart";
import { Merkelapp } from "@/components/Merkelapp";
import { PartiKort } from "@/components/PartiKort";
import type { BeriketParti } from "@/lib/data";
import {
	berikParti,
	partierForProdusent,
	produsenter,
	produsentForId,
	snittVurdering,
} from "@/lib/data";
import { dato } from "@/lib/format";
import { produsentJsonLd } from "@/lib/jsonld";

export function generateStaticParams() {
	return produsenter.map((p) => ({ id: p.id }));
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const p = produsentForId(id);
	if (!p) return { title: "Produsent ikke funnet" };
	return {
		title: `${p.navn} — ${p.sted}`,
		description: p.kort_historie,
		alternates: { canonical: `https://kortreist.store/produsent/${p.id}` },
	};
}

export default async function ProdusentSide({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const produsent = produsentForId(id);
	if (!produsent) notFound();

	const berikede: BeriketParti[] = partierForProdusent(produsent.id)
		.map(berikParti)
		.filter((x): x is BeriketParti => x !== null);

	return (
		<div>
			{berikede[0] && <JsonLd data={produsentJsonLd(berikede[0])} />}

			{/* Hero */}
			<section className="border-b border-border bg-gradient-to-b from-subtle/60 to-canvas">
				<div className="kr-container grid gap-8 py-12 md:grid-cols-[1.2fr_1fr] md:items-center">
					<div>
						<p className="text-sm font-medium text-accent-pressed">
							{produsent.region}
							{produsent.reko_ring ? ` · ${produsent.reko_ring}` : ""}
						</p>
						<h1 className="serif mt-1 text-4xl text-ink">{produsent.navn}</h1>
						<p className="mt-1 text-ink-2">
							{produsent.sted}
							{produsent.grunnlagt ? ` · siden ${produsent.grunnlagt}` : ""}
						</p>
						<p className="mt-5 max-w-prose text-lg text-ink-2">
							{produsent.historie}
						</p>
						<div className="mt-5 flex flex-wrap gap-2">
							{produsent.verifikasjoner.map((v) => (
								<Merkelapp key={v.ordning} tone="verifisert">
									{v.ordning} · {dato(v.verifisert_dato ?? "")}
								</Merkelapp>
							))}
						</div>
					</div>
					<Kart
						lat={produsent.lat}
						lon={produsent.lon}
						etikett={`${produsent.navn}, ${produsent.sted}`}
					/>
				</div>
			</section>

			{/* Partier */}
			<section className="kr-container py-12">
				<h2 className="serif mb-6 text-2xl text-ink">
					Varer fra {produsent.navn}
				</h2>
				{berikede.length === 0 ? (
					<p className="text-ink-2">Ingen aktive partier akkurat nå.</p>
				) : (
					<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
						{berikede.map((b) => (
							<PartiKort
							key={b.parti.id}
							b={b}
							vurdering={snittVurdering(b.produkt.id)}
						/>
						))}
					</div>
				)}
			</section>
		</div>
	);
}
