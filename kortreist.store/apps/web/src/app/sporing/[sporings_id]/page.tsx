// /sporing/[sporings_id] — offentlig chain-of-custody SSR (WEB-T08, kanon §5/
// funksjonsspec §3.3/§4.6): opphav, historie, append-only kjede (pakket→i bil→
// levert/mottatt) med tid/sted, kjølekjede, kart. Curl-/LLM-lesbar uten JS,
// full JSON-LD (§17). QR løses hit og rendres deterministisk fra sporings_id
// (§14-R1 — ingen ekstern tjeneste).
// Data: KUN via @kortreist/core/web/db mot Supabase (kanon §18.5 — mocken er
// pensjonert her). KUN LESING av sporing — poster skrives i app/portal.
// Kjeden er offentlig (RLS 0008) også når partiet er ute av katalogen; da
// vises kjeden uten opphavskort (QR på emballasjen virker etter kjøp, §5).

import { hentSporing } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd";
import { Kart } from "@/components/Kart";
import { Merkelapp } from "@/components/Merkelapp";
import {
	KLASSE_ETIKETT,
	ordningEtikett,
	type SporingHendelseType,
	VERIFIKASJON_STATUS_ETIKETT,
} from "@/lib/domene";
import { dato, klokkeslett } from "@/lib/format";
import { sporingJsonLd } from "@/lib/jsonld";
import { qrSvg } from "@/lib/qr";

// Én DB-lesning per request, delt mellom generateMetadata og siden.
const lastSporing = cache(hentSporing);

export async function generateMetadata({
	params,
}: {
	params: Promise<{ sporings_id: string }>;
}): Promise<Metadata> {
	const { sporings_id } = await params;
	const oppslag = await lastSporing(sporings_id);
	if (!oppslag) return { title: "Sporing ikke funnet" };
	const b = oppslag.beriket;
	const tittel = b
		? `Sporing ${sporings_id} — ${b.produkt.navn}`
		: `Sporing ${sporings_id}`;
	const beskrivelse = b
		? `Chain-of-custody for ${b.produkt.navn} fra ${b.produsent.navn}. Append-only kjede med servertid per ledd.`
		: `Chain-of-custody for sporings-ID ${sporings_id}. Append-only kjede med servertid per ledd.`;
	const kanonisk = `https://kortreist.store/sporing/${sporings_id}`;
	// WEB-T09: komplett Open Graph — sidenivå-openGraph erstatter rot-layoutens
	// i sin helhet, så url/siteName/locale settes her.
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
		},
	};
}

const HENDELSE_ETIKETT: Record<SporingHendelseType, string> = {
	pakket: "Pakket",
	i_bil: "I bil",
	levert: "Levert til hentepunkt",
	mottatt: "Mottatt av kunde",
};

const SONE_ETIKETT: Record<string, string> = {
	ambient: "Romtemperatur",
	kjøl: "Kjøl (0–4 °C)",
	frys: "Frys",
};

export default async function SporingSide({
	params,
}: {
	params: Promise<{ sporings_id: string }>;
}) {
	const { sporings_id } = await params;
	const oppslag = await lastSporing(sporings_id);
	if (!oppslag) notFound();

	const { sporing, beriket: b } = oppslag;
	const qr = await qrSvg(sporings_id);
	const produsentHarGeo = b
		? b.produsent.lat !== 0 || b.produsent.lon !== 0
		: false;

	return (
		<div className="kr-container py-10">
			<JsonLd data={sporingJsonLd(b, sporing)} />

			<header className="mb-8">
				<p className="font-mono text-sm text-ink-3">{sporings_id}</p>
				<h1 className="serif mt-1 text-3xl text-ink">
					{b ? `Sporing: ${b.produkt.navn}` : "Sporing"}
				</h1>
				{b && (
					<p className="mt-1 text-ink-2">
						fra{" "}
						<Link
							href={`/produsent/${b.produsent.id}`}
							className="font-medium text-primary hover:underline"
						>
							{b.produsent.navn}
						</Link>
						{b.produsent.sted ? ` · ${b.produsent.sted}` : ""}
						{b.produsent.region ? `, ${b.produsent.region}` : ""}
					</p>
				)}
				<div className="mt-4 flex flex-wrap gap-2">
					{sporing.kjolekjede_ubrutt && (
						<Merkelapp tone="verifisert">Kjølekjede ubrutt ✓</Merkelapp>
					)}
					{b && (
						<Merkelapp
							tone={b.parti.kvalitetsklasse === "E" ? "rabatt" : "noytral"}
						>
							{KLASSE_ETIKETT[b.parti.kvalitetsklasse]}
						</Merkelapp>
					)}
					{sporing.co2_spart_kg > 0 && (
						<Merkelapp tone="proveny">
							≈ {sporing.co2_spart_kg} kg CO₂ spart
						</Merkelapp>
					)}
					{sporing.svinn_reddet_kg > 0 && (
						<Merkelapp tone="rabatt">
							{sporing.svinn_reddet_kg} kg svinn reddet
						</Merkelapp>
					)}
				</div>
			</header>

			<div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]">
				{/* Append-only kjede, tid_server-sortert (§14-R5/R8) */}
				<section>
					<h2 className="serif mb-4 text-xl text-ink">Hendelsesforløp</h2>
					{sporing.poster.length === 0 ? (
						<p className="text-ink-2">Ingen sporingsposter registrert ennå.</p>
					) : (
						<ol className="relative space-y-6 border-l-2 border-border pl-6">
							{sporing.poster.map((post) => (
								<li key={post.sekvens} className="relative">
									<span className="absolute -left-[31px] top-1 grid h-5 w-5 place-items-center rounded-full border-2 border-primary bg-canvas">
										<span className="h-2 w-2 rounded-full bg-primary" />
									</span>
									<div className="flex flex-wrap items-baseline justify-between gap-2">
										<h3 className="font-medium text-ink">
											{HENDELSE_ETIKETT[post.hendelse]}
										</h3>
										<time
											dateTime={post.tid_server}
											className="font-mono text-sm text-ink-3"
										>
											{klokkeslett(post.tid_server)}
										</time>
									</div>
									<p className="text-sm text-ink-2">
										Ledd {post.sekvens}
										{post.sted ? ` · ${post.sted}` : ""}
										{post.temp_sone ? ` · ${SONE_ETIKETT[post.temp_sone]}` : ""}
									</p>
									{post.aktor && (
										<p className="text-xs text-ink-3">{post.aktor}</p>
									)}
								</li>
							))}
						</ol>
					)}
					<p className="mt-6 text-xs text-ink-3">
						Append-only register. Servertid er autoritativ. Hver post er
						kryptografisk lenket til forrige i produksjon.
					</p>

					{/* Opphav + historie (§5: proveny — gård, navn, historie) */}
					{b && (b.produsent.historie || b.produkt.opphavshistorie) && (
						<div className="mt-10 rounded-lg border border-border bg-surface p-6">
							<h2 className="serif text-xl text-ink">
								Opphav: {b.produsent.navn}
							</h2>
							{b.produkt.opphavshistorie && (
								<p className="mt-3 text-ink-2">{b.produkt.opphavshistorie}</p>
							)}
							{b.produsent.historie && (
								<p className="mt-3 text-ink-2">{b.produsent.historie}</p>
							)}
							{b.produsent.verifikasjoner.length > 0 && (
								<dl className="mt-4 divide-y divide-border text-sm">
									{b.produsent.verifikasjoner.map((v) => (
										<div
											key={`${v.ordning}-${v.ekstern_id}`}
											className="flex items-center justify-between gap-4 py-2"
										>
											<dt className="text-ink-2">
												{ordningEtikett(v.ordning)}
												{v.ekstern_id && (
													<span className="ml-2 font-mono text-xs text-ink-3">
														{v.ekstern_id}
													</span>
												)}
											</dt>
											<dd>
												<Merkelapp
													tone={
														v.status === "verifisert" ? "verifisert" : "noytral"
													}
												>
													{VERIFIKASJON_STATUS_ETIKETT[v.status]}
													{v.verifisert_dato
														? ` · ${dato(v.verifisert_dato)}`
														: ""}
												</Merkelapp>
											</dd>
										</div>
									))}
								</dl>
							)}
						</div>
					)}
				</section>

				{/* QR + kart + fakta */}
				<aside className="space-y-6">
					<div className="rounded-lg border border-border bg-surface p-6 text-center">
						<h2 className="serif text-lg text-ink">QR til denne sporingen</h2>
						<div
							className="mx-auto mt-3 h-44 w-44 [&>svg]:h-full [&>svg]:w-full"
							dangerouslySetInnerHTML={{ __html: qr }}
						/>
						<p className="mt-2 text-xs text-ink-3">
							Deterministisk fra sporings-ID. Skann på emballasjen.
						</p>
					</div>

					{produsentHarGeo && b && (
						<Kart
							lat={b.produsent.lat}
							lon={b.produsent.lon}
							etikett={[b.produsent.navn, b.produsent.sted]
								.filter(Boolean)
								.join(" · ")}
						/>
					)}

					{b && (
						<dl className="rounded-lg border border-border bg-surface p-5 text-sm">
							<div className="flex justify-between gap-4 py-1.5">
								<dt className="text-ink-3">Produkt</dt>
								<dd className="text-right text-ink">{b.produkt.navn}</dd>
							</div>
							<div className="flex justify-between gap-4 py-1.5">
								<dt className="text-ink-3">Kvalitetsklasse</dt>
								<dd className="text-ink">
									{KLASSE_ETIKETT[b.parti.kvalitetsklasse]}
								</dd>
							</div>
							{b.parti.hoste_pakkedato && (
								<div className="flex justify-between gap-4 py-1.5">
									<dt className="text-ink-3">Pakket</dt>
									<dd className="text-ink">{dato(b.parti.hoste_pakkedato)}</dd>
								</div>
							)}
							{b.parti.holdbarhet && (
								<div className="flex justify-between gap-4 py-1.5">
									<dt className="text-ink-3">Best før</dt>
									<dd className="text-ink">{dato(b.parti.holdbarhet)}</dd>
								</div>
							)}
						</dl>
					)}

					{b ? (
						<Link
							href={`/vare/${b.parti.id}`}
							className="inline-block text-sm font-medium text-primary hover:underline"
						>
							Se varen i butikken →
						</Link>
					) : (
						<p className="text-sm text-ink-3">
							Partiet er ikke lenger i katalogen. Sporingskjeden over er det
							varige registeret for denne sporings-ID-en.
						</p>
					)}
				</aside>
			</div>
		</div>
	);
}
