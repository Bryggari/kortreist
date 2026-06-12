// /ordre/[id] — WEB-T13: ordrebekreftelse + status. Bygget om fra
// localStorage-prototypen til SERVER COMPONENT som viser DB-ORDRENS FAKTISKE
// TILSTAND under kjøperens RLS (ordre_select_forbruker /
// ordrelinje_select_forbruker / betaling_select_forbruker, 0005 — §14-R3:
// forbruker ser HELE sin ordre; produsent ser kun egne linjer).
//
// Tilstandsmaskinen (kanon §3 Ordre / funksjonsspec §4.4):
// opprettet→reservert→betalt→plukket→levert→bekreftet, med kansellert/
// refundert som ærlige særtilstander utenfor det lineære løpet. KUN VISNING —
// tilstand endres av sjåfør-app/backoffice, aldri her (scope-lås T13).
//
// QR ved henting (funksjonsspec §3.2/§4.6): deterministisk fra partiets
// sporings_id via lib/qr.ts — samme payload som T08-sporingssiden
// (https://kortreist.store/sporing/<id>), ingen ekstern tjeneste. Når et
// parti er ute av katalog-RLS (utsolgt/levert) løses sporings_id via den
// OFFENTLIGE sporingsposten (qr_ref = sporings_id, satt av Hendelse A i
// 0004) — QR-en på emballasjen virker etter kjøp (kanon §5).
//
// Ferskhets-/kjøl-narrativ (funksjonsspec §3.1/§3.2, kanon §5/§6.2): pakket-/
// best før-datoer leses fra parti-radene når katalog-RLS tillater — aldri
// estimerte datoer. Uinnlogget → ærlig logg-inn-tilstand; feil bruker/ukjent
// id → 404 via notFound() (RLS gjør andres ordrer usynlige — ingen lekkasje).

import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { dato, klokkeslett, kronerDesimal, mengde } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Din ordre",
	robots: { index: false },
};

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tilstandsmaskinen ordrett fra skjemaet (0001: ordre.status-CHECK) i
// kanon-rekkefølgen (§3 Ordre). Kundespråk per funksjonsspec §3.2.
const STADIER = [
	{ status: "opprettet", tittel: "Opprettet", tekst: "Ordren er registrert." },
	{
		status: "reservert",
		tittel: "Reservert",
		tekst: "Varene er holdt av til deg.",
	},
	{ status: "betalt", tittel: "Betalt", tekst: "Vipps-betaling bekreftet." },
	{
		status: "plukket",
		tittel: "Plukket",
		tekst: "Bonden har pakket varene i kjøl.",
	},
	{ status: "levert", tittel: "Klar / på vei", tekst: "" },
	{
		status: "bekreftet",
		tittel: "Bekreftet",
		tekst: "Mottatt — takk for handelen.",
	},
] as const;

const SAERTILSTAND: Record<string, { tittel: string; tekst: string }> = {
	kansellert: {
		tittel: "Kansellert",
		tekst: "Ordren er kansellert — ingenting hentes eller leveres.",
	},
	refundert: {
		tittel: "Refundert",
		tekst: "Betalingen er refundert til betalingsmåten du brukte.",
	},
};

/** Én vare-linje fra ordrelinje-raden + ærlig berikelse (se filhodet). */
type VareVisning = {
	linjeId: string;
	mengdeTall: number;
	enhetsprisTall: number;
	linjeBelop: number;
	mvaProsent: number;
	produktNavn: string | null;
	enhet: string | null;
	produsentNavn: string | null;
	sporingsId: string | null;
	hostePakkedato: string | null;
	holdbarhet: string | null;
};

function UinnloggetVisning() {
	return (
		<div className="kr-container py-16 text-center">
			<h1 className="serif text-3xl text-ink">Din ordre</h1>
			<p className="mx-auto mt-3 max-w-md text-ink-2">
				Logg inn for å se ordren — den følger kontoen som gjennomførte kjøpet.
			</p>
			<div className="mt-6 flex justify-center gap-3">
				<KnappLenke href="/login">Logg inn</KnappLenke>
				<KnappLenke href="/butikk" variant="secondary">
					Til butikken
				</KnappLenke>
			</div>
		</div>
	);
}

export default async function OrdreSide({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	if (!UUID_REGEX.test(id)) notFound();

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) return <UinnloggetVisning />;

	// ---------- DB-ordrens faktiske tilstand (egne rader under RLS) ----------
	const [ordreRes, linjeRes, betalingRes] = await Promise.all([
		supabase
			.from("ordre")
			.select(
				"id, status, belop_brutto, leveringsgebyr, avrunding_til_stiftelse, kurv_id, opprettet",
			)
			.eq("id", id)
			.maybeSingle(),
		supabase
			.from("ordrelinje")
			.select(
				"id, parti_id, produsent_id, linjetype, mengde, enhetspris, mva_sats",
			)
			.eq("ordre_id", id)
			.order("opprettet", { ascending: true }),
		supabase
			.from("betaling")
			.select("belop, metode, status")
			.eq("ordre_id", id)
			.maybeSingle(),
	]);

	const ordre = ordreRes.error ? null : ordreRes.data;
	// RLS gjør andres ordrer usynlige — samme 404 for «finnes ikke» og
	// «ikke din» (ingen lekkasje av at ordren eksisterer).
	if (!ordre) notFound();

	const linjer = linjeRes.error ? [] : (linjeRes.data ?? []);
	const betaling = betalingRes.error ? null : betalingRes.data;
	const vareLinjer = linjer.filter((l) => l.linjetype === "vare");
	const partiIder = vareLinjer
		.map((l) => l.parti_id)
		.filter((p): p is string => p !== null);
	const produsentIder = [
		...new Set(
			vareLinjer
				.map((l) => l.produsent_id)
				.filter((p): p is string => p !== null),
		),
	];

	// ---------- berikelse: kurv-raden + parti (katalog-RLS) + offentlige
	// fallback-kilder (sporingspost.qr_ref, produsent_katalog) ----------
	const [kurvRes, partiRes, sporRes, produsentRes] = await Promise.all([
		ordre.kurv_id
			? supabase
					.from("kurv")
					.select("leveringsvalg, hentepunkt, adresse")
					.eq("id", ordre.kurv_id)
					.maybeSingle()
			: Promise.resolve(null),
		partiIder.length > 0
			? supabase
					.from("parti")
					.select(
						"id, sporings_id, hoste_pakkedato, holdbarhet, produkt(navn, enhet)",
					)
					.in("id", partiIder)
			: Promise.resolve(null),
		partiIder.length > 0
			? supabase
					.from("sporingspost")
					.select("parti_id, qr_ref")
					.in("parti_id", partiIder)
					.not("qr_ref", "is", null)
			: Promise.resolve(null),
		produsentIder.length > 0
			? supabase
					.from("produsent_katalog")
					.select("id, navn")
					.in("id", produsentIder)
			: Promise.resolve(null),
	]);

	const kurv = kurvRes && !kurvRes.error ? kurvRes.data : null;
	const leveringsvalg = kurv?.leveringsvalg ?? null;
	const hentepunkt = kurv?.hentepunkt ?? null;
	const adresse = kurv?.adresse ?? null;

	const partiPerId = new Map(
		(partiRes && !partiRes.error ? (partiRes.data ?? []) : []).map((p) => [
			p.id,
			p,
		]),
	);
	// Offentlig fallback (kanon §5): qr_ref på sporingsposten == sporings_id —
	// parti-raden over er autoritativ når katalog-RLS tillater lesing.
	const sporingsIdPerParti = new Map<string, string>();
	for (const s of sporRes && !sporRes.error ? (sporRes.data ?? []) : []) {
		if (s.qr_ref) sporingsIdPerParti.set(s.parti_id, s.qr_ref);
	}
	for (const [partiId, p] of partiPerId) {
		sporingsIdPerParti.set(partiId, p.sporings_id);
	}
	const produsentNavnPerId = new Map(
		(produsentRes && !produsentRes.error ? (produsentRes.data ?? []) : [])
			.filter((p): p is { id: string; navn: string } => p.id !== null)
			.map((p) => [p.id, p.navn ?? ""]),
	);

	const varer: VareVisning[] = vareLinjer.map((l) => {
		const parti = l.parti_id ? partiPerId.get(l.parti_id) : undefined;
		const mengdeTall = Number(l.mengde);
		const enhetsprisTall = Number(l.enhetspris);
		return {
			linjeId: l.id,
			mengdeTall,
			enhetsprisTall,
			linjeBelop: Math.round(mengdeTall * enhetsprisTall * 100) / 100,
			mvaProsent: Math.round(Number(l.mva_sats) * 100),
			produktNavn: parti?.produkt?.navn ?? null,
			enhet: parti?.produkt?.enhet ?? null,
			produsentNavn: l.produsent_id
				? (produsentNavnPerId.get(l.produsent_id) ?? null)
				: null,
			sporingsId: l.parti_id
				? (sporingsIdPerParti.get(l.parti_id) ?? null)
				: null,
			hostePakkedato: parti?.hoste_pakkedato ?? null,
			holdbarhet: parti?.holdbarhet ?? null,
		};
	});

	// ---------- tilstand ----------
	const saer = SAERTILSTAND[ordre.status] ?? null;
	const aktiv = STADIER.findIndex((s) => s.status === ordre.status);
	const statusEtikett = saer?.tittel ?? STADIER[aktiv]?.tittel ?? ordre.status;

	// Beløpene er DB-kolonner (0007 skrev dem) — varesummen er differansen av
	// de samme kolonnene, regnet i heltall øre (aldri estimert).
	const bruttoOre = Math.round(Number(ordre.belop_brutto) * 100);
	const gebyrOre = Math.round(Number(ordre.leveringsgebyr) * 100);
	const avrundOre = Math.round(Number(ordre.avrunding_til_stiftelse) * 100);
	const varerOre = bruttoOre - gebyrOre - avrundOre;

	// ---------- QR ved henting (funksjonsspec §3.2): deterministisk fra
	// sporings_id, samme payload som T08-sporingssiden ----------
	// qrSvg KASTER på en sporings_id som ikke er kanonisk (kr-<32 hex>) — en
	// slik id kan komme fra den offentlige fallback-kilden (sporingspost.qr_ref)
	// eller en historisk/test-rad. Det skal ALDRI velte hele ordresiden (500):
	// en linje med ugyldig id utelates fra QR-seksjonen, resten av ordren vises.
	const visQr = leveringsvalg === "henting" && !saer;
	const qrKort = visQr
		? (
				await Promise.all(
					varer
						.filter(
							(v): v is VareVisning & { sporingsId: string } =>
								v.sporingsId !== null,
						)
						.map(async (v) => {
							try {
								return { vare: v, svg: await qrSvg(v.sporingsId) };
							} catch {
								// Ugyldig/ukanonisk sporings_id — ingen QR for denne linjen,
								// men ordren rendres (varelinjen vises uansett under).
								return null;
							}
						}),
				)
			).filter(
				(k): k is { vare: VareVisning & { sporingsId: string }; svg: string } =>
					k !== null,
			)
		: [];

	return (
		<div className="kr-container max-w-3xl py-10">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<p className="font-mono text-sm text-ink-3">{ordre.id}</p>
					<h1 className="serif mt-1 text-3xl text-ink">Din ordre</h1>
					<p className="mt-1 text-ink-2">
						Bestilt {klokkeslett(ordre.opprettet)}
					</p>
				</div>
				<Merkelapp
					tone={saer ? "advarsel" : aktiv >= 2 ? "verifisert" : "noytral"}
				>
					{statusEtikett}
				</Merkelapp>
			</div>

			{saer && (
				<div
					role="status"
					className="mt-6 rounded-md border border-warning bg-warning/10 p-4 text-ink"
				>
					<p className="font-medium">{saer.tittel}</p>
					<p className="mt-1 text-sm text-ink-2">{saer.tekst}</p>
				</div>
			)}

			{/* Tilstandsmaskinen (kanon §3 Ordre): alle stadier, nåværende markert */}
			<ol className="mt-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
				{STADIER.map((s, i) => {
					const naadd = !saer && aktiv >= 0 && i <= aktiv;
					const erAktiv = !saer && i === aktiv;
					const tekst =
						s.status === "levert"
							? leveringsvalg === "levering"
								? "Levert til døren."
								: "Klar på hentepunktet."
							: s.tekst;
					return (
						<li
							key={s.status}
							aria-current={erAktiv ? "step" : undefined}
							className={`rounded-lg border p-3 ${
								erAktiv
									? "border-primary bg-primary/5"
									: naadd
										? "border-primary/40 bg-primary/5"
										: "border-border bg-surface"
							}`}
						>
							<div className="flex items-center gap-2">
								<span
									className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
										naadd
											? "bg-primary text-on-primary"
											: "bg-subtle text-ink-3"
									}`}
								>
									{i + 1}
								</span>
								<span
									className={`text-sm font-medium ${naadd ? "text-ink" : "text-ink-3"}`}
								>
									{s.tittel}
								</span>
							</div>
							<p className="mt-2 text-xs text-ink-3">{tekst}</p>
						</li>
					);
				})}
			</ol>

			{/* Hente-/leveringsinfo (kurv-raden) + betaling (ordre-/betaling-raden) */}
			<div className="mt-8 grid gap-6 md:grid-cols-2">
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">
						{leveringsvalg === "levering" ? "Levering" : "Henting"}
					</h2>
					<p className="mt-2 text-ink-2">
						{leveringsvalg === "levering"
							? (adresse ?? "Leveringsadresse mangler på kurven.")
							: (hentepunkt ?? "Hentested mangler på kurven.")}
					</p>
					{visQr && qrKort.length > 0 && (
						<p className="mt-3 text-sm text-ink-3">
							Vis QR-koden lenger ned når du henter — den løses til
							sporingssiden for hvert parti.
						</p>
					)}
				</div>

				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-lg text-ink">Betaling</h2>
					<dl className="mt-3 space-y-1.5 text-sm">
						<div className="flex justify-between">
							<dt className="text-ink-3">Varer</dt>
							<dd className="text-ink">{kronerDesimal(varerOre / 100)}</dd>
						</div>
						{gebyrOre > 0 && (
							<div className="flex justify-between">
								<dt className="text-ink-3">Levering</dt>
								<dd className="text-ink">{kronerDesimal(gebyrOre / 100)}</dd>
							</div>
						)}
						{/* WEB-T39 (mfl. § 11 (4) / §14-R6 / vilkår § 10): den AKTIVT
						    valgte frivillige avrundingen som EGEN linje på ordren —
						    aldri bakt inn i varesum/total-linjen. Uten opt-in er
						    avrunding_til_stiftelse 0 og linjen finnes ikke. */}
						{avrundOre > 0 && (
							<div data-avrunding-linje className="flex justify-between">
								<dt className="text-ink-3">
									Frivillig avrunding — uavkortet til stiftelsen
								</dt>
								<dd className="text-ink">{kronerDesimal(avrundOre / 100)}</dd>
							</div>
						)}
						<div className="flex justify-between border-t border-border pt-2">
							<dt className="font-medium text-ink">Totalt</dt>
							<dd className="serif text-lg text-ink">
								{kronerDesimal(bruttoOre / 100)}
							</dd>
						</div>
						{betaling && (
							<div className="flex justify-between">
								<dt className="text-ink-3">Betalingsmåte</dt>
								<dd className="text-ink">
									{betaling.metode === "vipps" ? "Vipps" : betaling.metode} ·{" "}
									{betaling.status}
								</dd>
							</div>
						)}
					</dl>
				</div>
			</div>

			{/* Ferskhets-/kjøl-narrativ (funksjonsspec §3.1/§3.2, kanon §5/§6.2) */}
			<section className="mt-8 rounded-lg border border-border bg-surface p-6">
				<h2 className="serif text-lg text-ink">Ferskhet og kjøling</h2>
				<p className="mt-2 text-sm text-ink-2">
					Varene pakkes i kjøl-sone hos bonden og står kjølt i emballasjen hele
					veien — bilen er plukklageret, ikke et mellomlager. Kjølekjeden
					dokumenteres ledd for ledd på sporingssiden til hvert parti.
				</p>
				{varer.some((v) => v.hostePakkedato || v.holdbarhet) && (
					<dl className="mt-4 divide-y divide-border text-sm">
						{varer
							.filter((v) => v.hostePakkedato || v.holdbarhet)
							.map((v) => (
								<div
									key={v.linjeId}
									className="flex flex-wrap items-baseline justify-between gap-2 py-2"
								>
									<dt className="font-medium text-ink">
										{v.produktNavn ?? "Vare"}
									</dt>
									<dd className="text-ink-2">
										{v.hostePakkedato ? `Pakket ${dato(v.hostePakkedato)}` : ""}
										{v.hostePakkedato && v.holdbarhet ? " · " : ""}
										{v.holdbarhet ? `Best før ${dato(v.holdbarhet)}` : ""}
									</dd>
								</div>
							))}
					</dl>
				)}
			</section>

			{/* Varelinjer — ordrelinje-radene (RLS: kjøper ser hele sin ordre) */}
			<section className="mt-8">
				<h2 className="serif mb-3 text-lg text-ink">Varer i ordren</h2>
				<ul className="divide-y divide-border rounded-lg border border-border bg-surface">
					{varer.map((v) => (
						<li
							key={v.linjeId}
							className="flex items-center justify-between gap-3 p-4"
						>
							<div>
								<p className="font-medium text-ink">
									{v.enhet
										? mengde(v.mengdeTall, v.enhet)
										: `${v.mengdeTall} ×`}{" "}
									{v.produktNavn ?? "Vare"}
								</p>
								{v.produsentNavn && (
									<p className="text-sm text-ink-3">{v.produsentNavn}</p>
								)}
								<p className="text-sm text-ink-3">
									à {kronerDesimal(v.enhetsprisTall)} · inkl. {v.mvaProsent} %
									mva
								</p>
							</div>
							<div className="text-right">
								<p className="text-ink">{kronerDesimal(v.linjeBelop)}</p>
								{v.sporingsId && (
									<Link
										href={`/sporing/${v.sporingsId}`}
										className="text-sm font-medium text-primary hover:underline"
									>
										Spor →
									</Link>
								)}
							</div>
						</li>
					))}
					{varer.length === 0 && (
						<li className="p-4 text-sm text-ink-3">
							Ordren har ingen varelinjer.
						</li>
					)}
				</ul>
			</section>

			{/* QR ved henting — deterministisk fra sporings_id (lib/qr.ts, §4.6) */}
			{visQr && qrKort.length > 0 && (
				<section className="mt-8">
					<h2 className="serif mb-3 text-lg text-ink">QR ved henting</h2>
					<p className="mb-4 text-sm text-ink-2">
						Vis QR-koden for hvert parti når du henter. Koden er generert
						deterministisk fra partiets sporings-ID og løses til sporingssiden
						med opphav og kjølekjede.
					</p>
					<ul className="grid gap-4 sm:grid-cols-2">
						{qrKort.map(({ vare, svg }) => (
							<li
								key={vare.linjeId}
								className="rounded-lg border border-border bg-surface p-6 text-center"
							>
								<p className="font-medium text-ink">
									{vare.produktNavn ?? "Vare"}
								</p>
								<div
									className="mx-auto mt-3 h-40 w-40 [&>svg]:h-full [&>svg]:w-full"
									dangerouslySetInnerHTML={{ __html: svg }}
								/>
								<p className="mt-2 font-mono text-xs text-ink-3">
									{vare.sporingsId}
								</p>
								<Link
									href={`/sporing/${vare.sporingsId}`}
									className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
								>
									Åpne sporingen →
								</Link>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}
