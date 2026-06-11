// /min-side/ordrer — WEB-T21: ordrehistorikk + «kjøp igjen» (byggespec
// §5-W5/T21). Server Component som viser KUN egne ordrer under kjøperens RLS
// (ordre_select_forbruker / ordrelinje_select_forbruker, 0005 — kanon §3
// Ordrelinje/§14-R3: forbruker ser hele sin ordre; andres er usynlige).
//
//   * KUN B2C (scope-lås T21): .eq("type", "b2c") — B2B-avtaler/CSA er
//     eksplisitt utenfor.
//   * Status-merkelapp bruker T13-sidens kundespråk for tilstandsmaskinen
//     (kanon §3 Ordre: opprettet→reservert→betalt→plukket→levert→bekreftet,
//     med kansellert/refundert som særtilstander).
//   * Beløp/dato/varetelling er DB-kolonner (0007 skrev dem) — aldri estimert.
//   * Klikk på ordren → /ordre/[id] (T13-detaljsiden med stepper/QR).
//   * «Kjøp igjen» er et vanlig HTML-skjema (fungerer uten JS) → POST
//     ./kjop-igjen → legg_i_kurv-RPC (0013) per fortsatt tilgjengelig
//     varelinje → 303 hit med resultat i query (PRG, T22-mønsteret):
//     lagt=N (linjer i kurven) / utsolgt=M (hoppet over, merket i varselet).
//   * Uinnlogget → ærlig innloggingstilstand.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { klokkeslett, kronerDesimal } from "@/lib/format";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Mine ordrer",
	robots: { index: false },
};

// Tilstandsmaskinen ordrett fra skjemaet (0001: ordre.status-CHECK) med
// T13-sidens kundespråk — samme etikett her som på detaljsiden.
const STATUS_ETIKETT: Record<
	string,
	{ tittel: string; tone: "noytral" | "verifisert" | "advarsel" }
> = {
	opprettet: { tittel: "Opprettet", tone: "noytral" },
	reservert: { tittel: "Reservert", tone: "noytral" },
	betalt: { tittel: "Betalt", tone: "verifisert" },
	plukket: { tittel: "Plukket", tone: "verifisert" },
	levert: { tittel: "Klar / på vei", tone: "verifisert" },
	bekreftet: { tittel: "Bekreftet", tone: "verifisert" },
	kansellert: { tittel: "Kansellert", tone: "advarsel" },
	refundert: { tittel: "Refundert", tone: "advarsel" },
};

const FEILMELDINGER: Record<string, string> = {
	ukjent: "Fant ikke ordren — den finnes ikke eller tilhører en annen konto.",
	tom: "Ordren har ingen varelinjer å legge i kurven.",
	kurv: "Noe gikk galt da varene skulle legges i kurven. Prøv igjen.",
};

function førsteVerdi(v: string | string[] | undefined): string | undefined {
	return Array.isArray(v) ? v[0] : v;
}

export default async function MineOrdrerSide({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();

	// ---------- uinnlogget: ærlig innloggingstilstand ----------
	if (!user) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Mine ordrer</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Logg inn for å se ordrehistorikken — den følger kontoen som
					gjennomførte kjøpene.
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

	// ---------- egne ordrer under RLS (kun B2C, nyeste først) ----------
	const ordreRes = await supabase
		.from("ordre")
		.select("id, status, belop_brutto, opprettet")
		.eq("type", "b2c")
		.order("opprettet", { ascending: false });
	if (ordreRes.error) {
		throw new Error(`Kunne ikke lese ordrene: ${ordreRes.error.message}`);
	}
	const ordrer = ordreRes.data ?? [];

	// Varetelling per ordre fra ordrelinje-radene (RLS: kun egne ordrers linjer).
	const vareAntall = new Map<string, number>();
	if (ordrer.length > 0) {
		const linjeRes = await supabase
			.from("ordrelinje")
			.select("ordre_id, linjetype")
			.in(
				"ordre_id",
				ordrer.map((o) => o.id),
			)
			.eq("linjetype", "vare");
		for (const l of linjeRes.error ? [] : (linjeRes.data ?? [])) {
			vareAntall.set(l.ordre_id, (vareAntall.get(l.ordre_id) ?? 0) + 1);
		}
	}

	// ---------- PRG-resultat fra kjøp-igjen (query-params) ----------
	const lagt = Number(førsteVerdi(params.lagt)) || 0;
	const utsolgt = Number(førsteVerdi(params.utsolgt)) || 0;
	const resultatOrdre = førsteVerdi(params.ordre);
	const feilkode = førsteVerdi(params.feil);

	return (
		<div className="kr-container max-w-3xl py-10">
			<nav aria-label="Brødsmuler" className="text-sm text-ink-3">
				<Link href="/min-side" className="hover:text-primary">
					Min side
				</Link>{" "}
				/ Ordrer
			</nav>
			<h1 className="serif mt-1 text-3xl text-ink">Mine ordrer</h1>
			<p className="mt-2 max-w-prose text-ink-2">
				Ordrehistorikken din — klikk på en ordre for status, kvittering og QR
				ved henting, eller legg de samme varene i kurven igjen.
			</p>

			{(lagt > 0 || utsolgt > 0) && (
				<p
					role="status"
					className="mt-4 rounded-md border border-border bg-subtle px-4 py-3 text-sm text-ink"
				>
					{lagt > 0
						? `${lagt} ${lagt === 1 ? "vare" : "varer"} lagt i kurven`
						: "Ingen varer ble lagt i kurven"}
					{resultatOrdre ? ` fra ordre ${resultatOrdre.slice(0, 8)}…` : ""}.
					{utsolgt > 0 &&
						` ${utsolgt} ${utsolgt === 1 ? "vare er utsolgt" : "varer er utsolgte"} og ble hoppet over.`}
				</p>
			)}
			{feilkode && FEILMELDINGER[feilkode] && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-error px-4 py-3 text-sm text-error"
				>
					{FEILMELDINGER[feilkode]}
					{feilkode === "kurv" && lagt > 0
						? ` (${lagt} ${lagt === 1 ? "vare rakk" : "varer rakk"} inn i kurven.)`
						: ""}
				</p>
			)}

			{ordrer.length === 0 ? (
				<section className="mt-8 rounded-lg border border-border bg-surface p-8 text-center">
					<h2 className="serif text-xl text-ink">Ingen ordrer ennå</h2>
					<p className="mx-auto mt-2 max-w-prose text-ink-2">
						Når du handler, samles ordrene dine her med status og kvittering.
					</p>
					<KnappLenke href="/butikk" className="mt-6">
						Gå til butikken
					</KnappLenke>
				</section>
			) : (
				<ul className="mt-8 divide-y divide-border rounded-lg border border-border bg-surface">
					{ordrer.map((o) => {
						const etikett = STATUS_ETIKETT[o.status] ?? {
							tittel: o.status,
							tone: "noytral" as const,
						};
						const antall = vareAntall.get(o.id);
						return (
							<li
								key={o.id}
								className="flex flex-wrap items-center justify-between gap-3 p-4"
							>
								<Link
									href={`/ordre/${o.id}`}
									className="group min-h-11 min-w-0 flex-1 basis-56 rounded-md"
								>
									<div className="flex flex-wrap items-center gap-2">
										<span className="font-medium text-ink group-hover:text-primary">
											Bestilt {klokkeslett(o.opprettet)}
										</span>
										<Merkelapp tone={etikett.tone}>{etikett.tittel}</Merkelapp>
									</div>
									<p className="mt-1 text-sm text-ink-3">
										<span className="font-mono">{o.id.slice(0, 8)}…</span>
										{antall !== undefined &&
											` · ${antall} ${antall === 1 ? "vare" : "varer"}`}
										{" · "}
										<span className="text-ink-2">
											{kronerDesimal(Number(o.belop_brutto))}
										</span>
									</p>
								</Link>
								<form method="post" action="/min-side/ordrer/kjop-igjen">
									<input type="hidden" name="ordre" value={o.id} />
									<Knapp type="submit" variant="secondary">
										Kjøp igjen
									</Knapp>
								</form>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
