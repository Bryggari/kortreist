// /vare/[parti_id] — produktside SSR (WEB-T06, funksjonsspec §4.2 / §3.2).
// Data: KUN via @kortreist/core/web/db mot Supabase (kanon §18.5 — mocken er
// pensjonert her). Foto-først; pris inkl. 15 % mva + normalisert enhetspris
// (kr/kg|kr/L|kr/stk); rabatt mot parti.ordinaer_pris utledet i core; lovpålagt
// merking per kategori lest fra produkt.juridisk_status (jsonb) via §5-
// aksessorene i core; Vipps Express above the fold (§4.4); Product + Offer +
// Verifikasjonsmetadata JSON-LD fra verifikasjonsmetadata-tabellen (0014, §17).
// Anmeldelses-flaten er T33 — ingen vurderings-/anmeldelsesdata her.
// RLS: anon ser kun pakkede partier med ledig mengde (0006) → ellers 404.

import {
	erRaaDrikkemelk,
	validerMerkeFelter,
} from "@kortreist/core/validering";
import { hentBeriketParti } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd";
import { KrBilde } from "@/components/KrBilde";
import { LeggIKurv } from "@/components/LeggIKurv";
import { Merkelapp } from "@/components/Merkelapp";
import { Merking } from "@/components/Merking";
import { ProvenyBadge } from "@/components/ProvenyBadge";
import { VippsExpress } from "@/components/VippsExpress";
import {
	KATEGORI_ETIKETT,
	KLASSE_ETIKETT,
	kjopbarMengde,
	ordningEtikett,
	prisInklMva,
	rabattProsent,
	VERIFIKASJON_STATUS_ETIKETT,
} from "@/lib/domene";
import {
	dato,
	enhetspris,
	mengde as fmtMengde,
	jamforpris,
} from "@/lib/format";
import { productJsonLd } from "@/lib/jsonld";
import { lovpaalagtMerking } from "@/lib/merking";

// Én DB-lesning per request, delt mellom generateMetadata og siden.
const lastParti = cache(hentBeriketParti);

export async function generateMetadata({
	params,
}: {
	params: Promise<{ parti_id: string }>;
}): Promise<Metadata> {
	const { parti_id } = await params;
	const b = await lastParti(parti_id);
	if (!b) return { title: "Vare ikke funnet" };
	const pris = prisInklMva(b.parti.pris_grunnlag);
	const beskrivelse =
		`${b.produkt.opphavshistorie || b.produkt.beskrivelse} ${enhetspris(pris, b.produkt.enhet)} inkl. mva.`.trim();
	return {
		title: `${b.produkt.navn} fra ${b.produsent.navn}`,
		description: b.parti.hentested
			? `${beskrivelse} Hentes ${b.parti.hentested}.`
			: beskrivelse,
		alternates: { canonical: `https://kortreist.store/vare/${b.parti.id}` },
		openGraph: {
			title: `${b.produkt.navn} fra ${b.produsent.navn}`,
			description: b.produkt.beskrivelse || b.produkt.opphavshistorie,
			type: "website",
		},
	};
}

export default async function VareSide({
	params,
}: {
	params: Promise<{ parti_id: string }>;
}) {
	const { parti_id } = await params;
	const b = await lastParti(parti_id);
	if (!b) notFound();

	const { produkt, produsent } = b;

	// Juridisk hook ved visning (kanon §3/§8.3): forbudt vare selges aldri —
	// samme core-validering som håndhever varematrise §5 ved opprettelse.
	// Produkt-read-modellen har jsonb-feltene flatet ut → felter-form.
	if (erRaaDrikkemelk(produkt)) notFound();
	const validering = validerMerkeFelter(produkt.kategori, produkt, produkt);

	const kjopbar = kjopbarMengde(b.parti);
	const utsolgt = kjopbar <= 0 || b.parti.status === "utsolgt";
	const rabatt = rabattProsent(b.parti);
	const pris = prisInklMva(b.parti.pris_grunnlag);
	const merking = lovpaalagtMerking(produkt);
	const sted = [produsent.sted, produsent.region].filter(Boolean).join(", ");

	return (
		<div className="kr-container py-8">
			<JsonLd data={productJsonLd(b)} />

			<nav className="mb-5 text-sm text-ink-3" aria-label="Sti">
				<Link href="/butikk" className="hover:text-primary">
					Butikk
				</Link>{" "}
				/{" "}
				<Link
					href={`/butikk?kategori=${produkt.kategori}`}
					className="hover:text-primary"
				>
					{KATEGORI_ETIKETT[produkt.kategori]}
				</Link>{" "}
				/ <span className="text-ink-2">{produkt.navn}</span>
			</nav>

			<div className="grid gap-10 lg:grid-cols-2">
				{/* Foto-først (design-kanon, §4.2b) */}
				<div>
					<KrBilde
						bildeUrl={produkt.bilde_url}
						kategori={produkt.kategori}
						navn={produkt.navn}
						priority
						sizes="(max-width: 1024px) 100vw, 540px"
						rounded="rounded-lg"
						className="aspect-[4/3] w-full border border-border"
					/>
					<div className="mt-3 flex flex-wrap gap-2">
						<Merkelapp tone="noytral">
							{KLASSE_ETIKETT[b.parti.kvalitetsklasse]}
						</Merkelapp>
						{rabatt !== null && (
							<Merkelapp tone="rabatt">−{rabatt} % rabatt</Merkelapp>
						)}
					</div>
				</div>

				{/* Kjøpspanel — totalpris + Vipps Express above the fold (§4.4) */}
				<div>
					<Link
						href={`/produsent/${produsent.id}`}
						className="text-sm font-medium text-primary hover:underline"
					>
						{produsent.navn}
						{sted ? ` · ${sted}` : ""}
					</Link>
					<h1 className="serif mt-1 text-3xl text-ink md:text-4xl">
						{produkt.navn}
					</h1>

					<div className="mt-3 flex flex-wrap items-center gap-3">
						<ProvenyBadge andel={b.parti.proveny_andel} />
					</div>

					{(produkt.opphavshistorie || produkt.beskrivelse) && (
						<p className="mt-5 max-w-prose text-ink-2">
							{produkt.opphavshistorie || produkt.beskrivelse}
						</p>
					)}

					<div className="mt-6 rounded-lg border border-border bg-surface p-5 shadow-[var(--shadow-sm)]">
						<div className="flex items-end gap-3">
							<span className="serif text-3xl text-ink">
								{enhetspris(pris, produkt.enhet)}
							</span>
							{rabatt !== null && b.parti.ordinaer_pris && (
								<span className="pb-1 text-ink-3 line-through">
									{enhetspris(
										prisInklMva(b.parti.ordinaer_pris),
										produkt.enhet,
									)}
								</span>
							)}
						</div>
						<p className="mt-1 text-sm text-ink-3">
							{`Enhetspris ${jamforpris(pris, produkt.enhet)} · inkl. 15 % mva.`}{" "}
							{utsolgt
								? "Utsolgt."
								: `${fmtMengde(kjopbar, produkt.enhet)} igjen.`}
						</p>

						<div className="mt-4 space-y-2">
							<VippsExpress partiId={b.parti.id} utsolgt={utsolgt} />
							<LeggIKurv partiId={b.parti.id} utsolgt={utsolgt} full />
						</div>

						<dl className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
							{b.parti.hentested && (
								<div className="flex justify-between gap-4">
									<dt className="text-ink-3">Hentested</dt>
									<dd className="text-right text-ink-2">{b.parti.hentested}</dd>
								</div>
							)}
							{b.parti.hoste_pakkedato && (
								<div className="flex justify-between gap-4">
									<dt className="text-ink-3">Pakket</dt>
									<dd className="text-ink-2">
										{dato(b.parti.hoste_pakkedato)}
									</dd>
								</div>
							)}
							{b.parti.holdbarhet && (
								<div className="flex justify-between gap-4">
									<dt className="text-ink-3">Best før</dt>
									<dd className="text-ink-2">{dato(b.parti.holdbarhet)}</dd>
								</div>
							)}
							<div className="flex justify-between gap-4">
								<dt className="text-ink-3">Sporings-ID</dt>
								<dd>
									<Link
										href={`/sporing/${b.parti.sporings_id}`}
										className="font-mono text-primary hover:underline"
									>
										{b.parti.sporings_id}
									</Link>
								</dd>
							</div>
						</dl>
					</div>
				</div>
			</div>

			{/* Lovpålagt merking (§4.2/§5) — fra juridisk_status jsonb via core */}
			<section className="mt-12 grid gap-8 lg:grid-cols-2">
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">Merking og opphav</h2>
					<Merking felter={merking} />
					{produkt.produksjonsmetode && (
						<dl className="border-t border-border">
							<div className="flex justify-between gap-4 py-2.5">
								<dt className="text-ink-3">Produksjonsmetode</dt>
								<dd className="text-right text-ink">
									{produkt.produksjonsmetode}
								</dd>
							</div>
						</dl>
					)}
					{!validering.ok && validering.grunn === "manglende_merkefelt" && (
						<p className="mt-3 text-sm text-ink-3">
							Merking under komplettering hos produsenten:{" "}
							{validering.mangler.join(", ")}.
						</p>
					)}
				</div>

				{/* Proveny-historie + verifikasjoner (0014) */}
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">Fra {produsent.navn}</h2>
					{produsent.historie && (
						<p className="mt-3 text-ink-2">{produsent.historie}</p>
					)}
					{produsent.verifikasjoner.length > 0 && (
						<dl className="mt-4 divide-y divide-border text-sm">
							{produsent.verifikasjoner.map((v) => (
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
											{v.verifisert_dato ? ` · ${dato(v.verifisert_dato)}` : ""}
										</Merkelapp>
									</dd>
								</div>
							))}
						</dl>
					)}
					<Link
						href={`/produsent/${produsent.id}`}
						className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
					>
						Se produsentprofil →
					</Link>
				</div>
			</section>
		</div>
	);
}
