// /produsent/[id] — produsent-mini-site SSR (WEB-T07, funksjonsspec §3.2/§4.2).
// Data: KUN via @kortreist/core/web/db mot Supabase (kanon §18.5 — mocken er
// pensjonert her). Proveny server-rendret: gårdsnavn + sted + region (utledet
// fra nedslagsfelt via katalog-viewet, T25/T31), evt. grunnlagt-år, kart-pin
// (lat/lon avledet i core fra grovkornet lokasjon_geo, 0023), foto + historie
// med progressiv avsløring (ProvenyHistorie, rapport §14), liste over aktive
// partier (RLS: anon ser kun pakkede med ledig mengde). SEO-URL via core-slug:
// ruta svarer på både ren id og `slug--id`; canonical peker på slug-formen.
// LocalBusiness JSON-LD (§3.2). Anmeldelses-flaten er T33 — ingen vurderinger her.

import { hentProdusentMedPartier } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd";
import { Kart } from "@/components/Kart";
import { Merkelapp } from "@/components/Merkelapp";
import { PartiKort } from "@/components/PartiKort";
import { ProvenyHistorie } from "@/components/ProvenyHistorie";
import { ordningEtikett } from "@/lib/domene";
import { dato } from "@/lib/format";
import { produsentJsonLd } from "@/lib/jsonld";

// SEO-URL (§18.3 core-slug): /produsent/<slug>--<uuid>. Ren uuid (lenker fra
// produktside/katalog) godtas også; slug-delen er ikke-autoritativ pynt.
const UUID_MONSTER =
	/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idFraParam(param: string): string | null {
	let dekodet = param;
	try {
		dekodet = decodeURIComponent(param);
	} catch {
		return null; // misformet URL-escape → 404, ikke 500
	}
	const m = dekodet.match(UUID_MONSTER);
	return m ? m[0].toLowerCase() : null;
}

// Én DB-lesning per request, delt mellom generateMetadata og siden.
const lastProdusent = cache(hentProdusentMedPartier);

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const uuid = idFraParam(id);
	const data = uuid ? await lastProdusent(uuid) : null;
	if (!data) return { title: "Produsent ikke funnet" };
	const { produsent } = data;
	const tittel = [produsent.navn, produsent.sted].filter(Boolean).join(" — ");
	const beskrivelse =
		produsent.kort_historie || `Kortreist mat fra ${produsent.navn}.`;
	const kanonisk = `https://kortreist.store/produsent/${produsent.slug}--${produsent.id}`;
	// WEB-T09: komplett Open Graph — sidenivå-openGraph erstatter rot-layoutens
	// i sin helhet. og:image kun når produsenten faktisk har foto (ærlig fallback).
	return {
		title: tittel,
		description: beskrivelse,
		alternates: { canonical: kanonisk },
		openGraph: {
			type: "website",
			locale: "nb_NO",
			siteName: "Kortreist",
			url: kanonisk,
			title: tittel,
			description: beskrivelse,
			...(produsent.bilde_url ? { images: [produsent.bilde_url] } : {}),
		},
	};
}

export default async function ProdusentSide({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const uuid = idFraParam(id);
	if (!uuid) notFound();
	const data = await lastProdusent(uuid);
	if (!data) notFound();
	const { produsent, partier } = data;

	const harGeo = produsent.lat !== 0 || produsent.lon !== 0;
	const grunnlagtAar = produsent.grunnlagt
		? new Date(produsent.grunnlagt).getFullYear()
		: null;

	return (
		<div>
			<JsonLd data={produsentJsonLd({ produsent })} />

			{/* Hero — proveny nivå 1: navn, sted, region, grunnlagt, verifikasjoner */}
			<section className="border-b border-border bg-gradient-to-b from-subtle/60 to-canvas">
				<div className="kr-container grid gap-8 py-12 md:grid-cols-[1.2fr_1fr] md:items-center">
					<div>
						{produsent.region ? (
							<p className="text-sm font-medium text-accent-pressed">
								{produsent.region}
							</p>
						) : null}
						<h1 className="serif mt-1 text-4xl text-ink">{produsent.navn}</h1>
						<p className="mt-1 text-ink-2">
							{[produsent.sted, grunnlagtAar ? `siden ${grunnlagtAar}` : ""]
								.filter(Boolean)
								.join(" · ")}
						</p>
						{produsent.verifikasjoner.length > 0 && (
							<div className="mt-5 flex flex-wrap gap-2">
								{produsent.verifikasjoner.map((v) => (
									<Merkelapp key={v.ordning} tone="verifisert">
										{ordningEtikett(v.ordning)}
										{v.verifisert_dato ? ` · ${dato(v.verifisert_dato)}` : ""}
									</Merkelapp>
								))}
							</div>
						)}
					</div>
					{/* Kart-pin kun når lat/lon faktisk er avledet fra lokasjon_geo —
					    aldri en gjettet posisjon (FAKTAFORANKRING/ærlig fallback). */}
					{harGeo && (
						<Kart
							lat={produsent.lat}
							lon={produsent.lon}
							etikett={[produsent.navn, produsent.sted]
								.filter(Boolean)
								.join(", ")}
						/>
					)}
				</div>
			</section>

			{/* Proveny nivå 1→2: foto + kort_historie, full historie i <details> */}
			<section className="kr-container py-12">
				<ProvenyHistorie
					navn={produsent.navn}
					bildeUrl={produsent.bilde_url || undefined}
					historie={produsent.historie}
					kortHistorie={produsent.kort_historie}
				/>
			</section>

			{/* Aktive partier */}
			<section className="kr-container pb-12">
				<h2 className="serif mb-6 text-2xl text-ink">
					Varer fra {produsent.navn}
				</h2>
				{partier.length === 0 ? (
					<p className="text-ink-2">Ingen aktive partier akkurat nå.</p>
				) : (
					<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
						{partier.map((b) => (
							<PartiKort key={b.parti.id} b={b} />
						))}
					</div>
				)}
			</section>
		</div>
	);
}
