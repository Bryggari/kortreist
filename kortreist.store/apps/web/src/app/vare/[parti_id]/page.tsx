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
	ANGRERETT_ETIKETT,
	ANGRERETT_FORKLARING,
	allergenVisning,
	angrerettStatus,
	erRaaDrikkemelk,
	validerMerkeFelter,
} from "@kortreist/core/validering";
import { hentAnmeldelser, hentBeriketParti } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Anmeldelser } from "@/components/Anmeldelser";
import { HjerteToggle } from "@/components/HjerteToggle";
import { JsonLd } from "@/components/JsonLd";
import { KrBilde } from "@/components/KrBilde";
import { LeggIKurv } from "@/components/LeggIKurv";
import { Merkelapp } from "@/components/Merkelapp";
import { Merking } from "@/components/Merking";
import { ProvenyBadge } from "@/components/ProvenyBadge";
import { VippsExpress } from "@/components/VippsExpress";
import {
	avviksTekst,
	KATEGORI_ETIKETT,
	KLASSE_ETIKETT,
	kanoniskKlasse,
	kjopbarMengde,
	klasseEtikett,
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
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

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
	const fullBeskrivelse = b.parti.hentested
		? `${beskrivelse} Hentes ${b.parti.hentested}.`
		: beskrivelse;
	// WEB-T09: komplett Open Graph — sidenivå-openGraph ERSTATTER rot-layoutens
	// i sin helhet (Next-metadata arver ikke felt-for-felt), så url/siteName/
	// locale settes her. og:image kun når produktet faktisk har bilde (ærlig
	// fallback — aldri plassholderbilde).
	return {
		title: `${b.produkt.navn} fra ${b.produsent.navn}`,
		description: fullBeskrivelse,
		alternates: { canonical: `https://kortreist.store/vare/${b.parti.id}` },
		openGraph: {
			type: "website",
			locale: "nb_NO",
			siteName: "Kortreist",
			url: `https://kortreist.store/vare/${b.parti.id}`,
			title: `${b.produkt.navn} fra ${b.produsent.navn}`,
			description: fullBeskrivelse,
			...(b.produkt.bilde_url ? { images: [b.produkt.bilde_url] } : {}),
		},
	};
}

export default async function VareSide({
	params,
	searchParams,
}: {
	params: Promise<{ parti_id: string }>;
	searchParams: Promise<{ anmeldelse?: string }>;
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
	// WEB-T40 (juridisk funn #19): allergener skal foreligge FØR kjøpet
	// avsluttes — også for ikke-ferdigpakket mat (matinformasjonsforskriften
	// jf. forordning (EU) 1169/2011 art. 14 nr. 1 a jf. nr. 2 og art. 44
	// nr. 1 a). Ærlig §5-tilstand fra core: inneholder / ingen bekreftet /
	// ikke oppgitt — aldri skjult, aldri implisitt allergenfri.
	const allergener = allergenVisning(produkt.allergener);
	// WEB-T35 (juridisk funn #12): angrerett-status per vare FØR kjøp —
	// angrl. § 8 (1) k krever at § 22-unntaket opplyses før avtaleinngåelse.
	// Avledet i core (kategori-default §22b/§§20–21 + jsonb-override, samme
	// avledning som logges på ordrelinjen av DB-RPC-en ved betaling).
	const angrerett = angrerettStatus(produkt.kategori, produkt.angrerett);
	// WEB-T38 (juridisk funn #17): det konkrete opplyste avviket per vare
	// (fkjl. § 15 (2): «spesielt opplyst om at en bestemt egenskap ved tingen
	// ville avvike») — parti.rescue_story, ellers klassebeskrivelsen, avledet
	// i core. null = ordinær klasse A (ingen avviksblokk, uendret flyt).
	const avvik = avviksTekst(b.parti);
	const sted = [produsent.sted, produsent.region].filter(Boolean).join(", ");
	// WEB-T42 (angrl. § 9 a (1) b + vilkår §2): «Selges av …» per vare, FØR
	// kjøp. «(næringsdrivende)» påstås KUN på grunnlag av lagret egenerklæring
	// (0028-flagget via produsent_katalog) — produsenter uten erklæring (seed/
	// mobil-opprettet) vises uten status-påstand, aldri falskt. Selger av
	// rekord 'kortreist' (0001, §7) = Kortreist selv er selger — tilbyderen av
	// markedsplassen er per definisjon næringsdrivende (vilkår §2).
	const selgesAv =
		b.parti.selger_av_rekord === "kortreist"
			? "Kortreist (næringsdrivende)"
			: `${produsent.navn}${produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;

	// WEB-T33: anmeldelser (§4.8 / §18.4-G3). LESE går via core mot tabellen
	// (anmeldelse_select_offentlig, 0019) — anon-lesbar, lave ratinger vises
	// ærlig. Varens anmeldelser = parti-spesifikke + produkt-brede.
	// SKRIVE-flaten vises KUN for innlogget bruker med betalt ordrelinje på
	// varen: vi utleder retten server-side via er_verifisert_kjoper (0019),
	// samme funksjon RLS bruker — UI lover aldri en skrive-flate RLS ville
	// avvist (ingen falsk affordance, ingen mørke mønstre).
	const { anmeldelse: anmeldelseKvittering } = await searchParams;
	const supabaseSesjon = lagSupabaseServerKlient(await cookies());
	const {
		data: { user: anmelder },
	} = await supabaseSesjon.auth.getUser();
	const [anmeldelser, kanSkrive] = await Promise.all([
		hentAnmeldelser({ partiId: b.parti.id, produktId: produkt.id }),
		(async () => {
			if (!anmelder) return false;
			const brukerRes = await supabaseSesjon.from("bruker").select("id");
			const brukerId = (brukerRes.data ?? [])[0]?.id;
			if (!brukerId) return false;
			const { data: erKjoper } = await supabaseSesjon.rpc(
				"er_verifisert_kjoper",
				{
					p_bruker_id: brukerId,
					p_parti_id: b.parti.id,
					p_produkt_id: produkt.id,
				},
			);
			return erKjoper === true;
		})(),
	]);
	const kvittering =
		anmeldelseKvittering === "ok" ||
		anmeldelseKvittering === "ugyldig" ||
		anmeldelseKvittering === "avvist" ||
		anmeldelseKvittering === "uinnlogget" ||
		anmeldelseKvittering === "feil"
			? anmeldelseKvittering
			: null;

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
					{/* Favoritt-produkt (WEB-T22) ved tittelen — optimistisk toggle. */}
					<div className="mt-1 flex items-start justify-between gap-3">
						<h1 className="serif text-3xl text-ink md:text-4xl">
							{produkt.navn}
						</h1>
						<HjerteToggle
							type="produkt"
							malId={produkt.id}
							navn={produkt.navn}
							className="shrink-0"
						/>
					</div>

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

						{/* Allergener FØR kjøpshandlingen (WEB-T40/funn #19 — art. 14
						    nr. 1 a jf. nr. 2: «før kjøpet avsluttes»; veileder: lesbar
						    uten å spørre betjeningen). Ren SSR-tekst (curl-lesbar),
						    samme visuelle form som kjøpspanelets øvrige dl-rader. */}
						<div
							className="mt-4 rounded-md border border-border bg-subtle p-3 text-sm"
							data-allergener={allergener.tilstand}
						>
							<span className="font-medium text-ink">Allergener: </span>
							<span className="text-ink-2">{allergener.tekst}</span>
						</div>

						{/* Angrerett-merket FØR kjøpshandlingen (WEB-T35/funn #12 —
						    angrl. § 8 (1) k: § 22-unntak skal opplyses FØR avtale-
						    inngåelse; vilkår §5: «Hver vare er merket før du
						    kjøper»). Ren SSR-tekst (curl-lesbar), samme form som
						    allergen-blokken over — tydelig merke, ikke tooltip. */}
						<div
							className="mt-3 rounded-md border border-border bg-subtle p-3 text-sm"
							data-angrerett={angrerett}
						>
							<span className="font-medium text-ink">
								{ANGRERETT_ETIKETT[angrerett]}
							</span>
							<span className="text-ink-2">
								{" "}
								— {ANGRERETT_FORKLARING[angrerett]}
							</span>
						</div>

						{/* Opplyst avvik FØR kjøpshandlingen (WEB-T38/funn #17 —
						    fkjl. § 15 (2): kjøperen skal være «spesielt opplyst» om
						    den bestemte egenskapen som avviker, og aksepterer den
						    «uttrykkelig og særskilt» PER VARE i kassen — aldri via
						    generelle vilkår). Ren SSR-tekst (curl-lesbar), samme
						    form som allergen-/angrerett-blokkene over. */}
						{avvik && (
							<div
								className="mt-3 rounded-md border border-border bg-klasse2-bg p-3 text-sm"
								data-avvik={kanoniskKlasse(b.parti.kvalitetsklasse) ?? ""}
							>
								<span className="font-medium text-ink">
									{klasseEtikett(b.parti.kvalitetsklasse)} — opplyst avvik:{" "}
								</span>
								<span className="text-ink-2">{avvik}</span>
								<span className="mt-1 block text-ink-3">
									Du bekrefter akkurat dette avviket i kassen før betaling —
									avviket er aldri gjemt i generelle vilkår.
								</span>
							</div>
						)}

						<div className="mt-4 space-y-2">
							<VippsExpress partiId={b.parti.id} utsolgt={utsolgt} />
							<LeggIKurv partiId={b.parti.id} utsolgt={utsolgt} full />
						</div>

						<dl className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
							{/* §9a(1)b-opplysningen — alltid med, som ÉN tekstnode
							    (curl-/LLM-lesbar SSR, jf. PartiKort-konvensjonen). */}
							<div className="flex justify-between gap-4">
								<dt className="text-ink-3">Selges av</dt>
								<dd className="text-right text-ink-2">{selgesAv}</dd>
							</div>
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
					{/* Favoritt-produsent (WEB-T22) — følg produsenten. */}
					<div className="flex items-start justify-between gap-3">
						<h2 className="serif text-xl text-ink">Fra {produsent.navn}</h2>
						<HjerteToggle
							type="produsent"
							malId={produsent.id}
							navn={produsent.navn}
							className="shrink-0"
						/>
					</div>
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

			{/* Anmeldelser (WEB-T33, §4.8) — lese for alle, skrive kun for
			    verifiserte kjøpere (RLS-gaten utledet server-side). */}
			<Anmeldelser
				partiId={b.parti.id}
				sammendrag={anmeldelser}
				kanSkrive={kanSkrive}
				erInnlogget={Boolean(anmelder)}
				kvittering={kvittering}
			/>
		</div>
	);
}
