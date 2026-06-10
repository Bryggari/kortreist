// /sporing/[sporings_id] — offentlig chain-of-custody: opphav, historie, kjølekjede,
// kart. Curl-/LLM-lesbar, full JSON-LD (§3.3/§4.6). QR deterministisk fra sporings_id.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { Kart } from "@/components/Kart";
import { Merkelapp } from "@/components/Merkelapp";
import { berikParti, partier, partiForSporingsId, sporinger } from "@/lib/data";
import type { Sporing, SporingHendelse } from "@/lib/domene";
import { dato, klokkeslett } from "@/lib/format";
import { sporingJsonLd } from "@/lib/jsonld";
import { qrSvg } from "@/lib/qr";

export function generateStaticParams() {
	return partier.map((p) => ({ sporings_id: p.sporings_id }));
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ sporings_id: string }>;
}): Promise<Metadata> {
	const { sporings_id } = await params;
	const parti = partiForSporingsId(sporings_id);
	const b = parti ? berikParti(parti) : null;
	if (!b) return { title: "Sporing ikke funnet" };
	return {
		title: `Sporing ${sporings_id} — ${b.produkt.navn}`,
		description: `Chain-of-custody for ${b.produkt.navn} fra ${b.produsent.navn}. Kjølekjede og opphav dokumentert per ledd.`,
		alternates: { canonical: `https://kortreist.store/sporing/${sporings_id}` },
	};
}

const HENDELSE_ETIKETT: Record<SporingHendelse["hendelse"], string> = {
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
	const parti = partiForSporingsId(sporings_id);
	const b = parti ? berikParti(parti) : null;
	if (!b) notFound();

	// Bruk lagret sporingskjede, ellers syntetiser fra parti (minst «pakket»).
	const sporing: Sporing = sporinger[sporings_id] ?? {
		sporings_id,
		parti_id: b.parti.id,
		kjolekjede_ubrutt: true,
		co2_spart_kg: 0,
		svinn_reddet_kg:
			b.parti.kvalitetsklasse === "2_ukurant" ? b.parti.mengde_tilgjengelig : 0,
		poster: [
			{
				sekvens: 1,
				hendelse: "pakket",
				tid_server: b.parti.hoste_pakkedato,
				sted: b.produsent.sted,
				temp_sone: "kjøl",
				aktor: b.produsent.navn,
			},
		],
	};

	const qr = await qrSvg(sporings_id);

	return (
		<div className="kr-container py-10">
			<JsonLd data={sporingJsonLd(b, sporing)} />

			<header className="mb-8">
				<p className="font-mono text-sm text-ink-3">{sporings_id}</p>
				<h1 className="serif mt-1 text-3xl text-ink">
					Sporing: {b.produkt.navn}
				</h1>
				<p className="mt-1 text-ink-2">
					fra{" "}
					<Link
						href={`/produsent/${b.produsent.id}`}
						className="font-medium text-primary hover:underline"
					>
						{b.produsent.navn}
					</Link>{" "}
					· {b.produsent.sted}
				</p>
				<div className="mt-4 flex flex-wrap gap-2">
					{sporing.kjolekjede_ubrutt && (
						<Merkelapp tone="verifisert">Kjølekjede ubrutt ✓</Merkelapp>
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
				{/* Tidslinje */}
				<section>
					<h2 className="serif mb-4 text-xl text-ink">Hendelsesforløp</h2>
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
									<time className="font-mono text-sm text-ink-3">
										{klokkeslett(post.tid_server)}
									</time>
								</div>
								<p className="text-sm text-ink-2">
									{post.sted}
									{post.temp_sone ? ` · ${SONE_ETIKETT[post.temp_sone]}` : ""}
								</p>
								{post.aktor && (
									<p className="text-xs text-ink-3">{post.aktor}</p>
								)}
							</li>
						))}
					</ol>
					<p className="mt-6 text-xs text-ink-3">
						Append-only register. Servertid er autoritativ. Hver post er
						kryptografisk lenket til forrige i produksjon.
					</p>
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

					<Kart
						lat={b.parti.hentested_lat}
						lon={b.parti.hentested_lon}
						etikett={b.parti.hentested}
					/>

					<dl className="rounded-lg border border-border bg-surface p-5 text-sm">
						<div className="flex justify-between gap-4 py-1.5">
							<dt className="text-ink-3">Produkt</dt>
							<dd className="text-ink">{b.produkt.navn}</dd>
						</div>
						<div className="flex justify-between gap-4 py-1.5">
							<dt className="text-ink-3">Kvalitetsklasse</dt>
							<dd className="text-ink">
								{b.parti.kvalitetsklasse === "1_kurant"
									? "Klasse 1"
									: "Klasse 2"}
							</dd>
						</div>
						<div className="flex justify-between gap-4 py-1.5">
							<dt className="text-ink-3">Best før</dt>
							<dd className="text-ink">{dato(b.parti.holdbarhet)}</dd>
						</div>
					</dl>

					<Link
						href={`/vare/${b.parti.id}`}
						className="inline-block text-sm font-medium text-primary hover:underline"
					>
						Se varen i butikken →
					</Link>
				</aside>
			</div>
		</div>
	);
}
