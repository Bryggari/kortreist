// /checkout/retur — WEB-T12: ordrebekreftelsen etter Vipps-redirecten
// (§3.2/§4.4). Bygget om fra localStorage-prototypen til SERVER COMPONENT som
// viser DB-ORDRENS FAKTISKE TILSTAND: ordre-, betaling- og kurv-radene leses
// under brukerens RLS (ordre_select_forbruker/betaling_select_forbruker) —
// aldri klient-lagrede estimater. Selve fullføringen (RPC-en) skjedde i
// /api/vipps/retur; denne siden bare LESER og er dermed trygt gjenlastbar.
//
// Ærlige feiltilstander med konkret handlingsråd (Del 8): avbrutt betaling,
// ukjent referanse, manglende sesjon, beløpsavvik — alle med vei videre.

import { vippsModus } from "@kortreist/core/vipps";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { KnappLenke } from "@/components/Knapp";
import { kronerDesimal } from "@/lib/format";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Ordrebekreftelse",
	robots: { index: false },
};

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Feilkodene /api/vipps/retur kan lande med — tekst + konkret råd. */
const FEIL_TEKST: Record<
	string,
	{ tittel: string; tekst: string; til: string; knapp: string }
> = {
	avbrutt: {
		tittel: "Betalingen ble ikke fullført",
		tekst:
			"Betalingen ble avbrutt eller utløp hos Vipps — ingen penger er trukket. Gå tilbake til kassen for å prøve igjen.",
		til: "/checkout",
		knapp: "Tilbake til kassen",
	},
	ukjent: {
		tittel: "Fant ingen betaling å bekrefte",
		tekst:
			"Vi fant ikke betalingsreferansen. Hvis du nettopp betalte, gå til kurven og prøv igjen — ingen ordre er opprettet uten gyldig betaling.",
		til: "/kurv",
		knapp: "Til handlekurven",
	},
	sesjon: {
		tittel: "Du må være logget inn",
		tekst:
			"Bekreftelsen tilhører kontoen som startet betalingen. Logg inn med samme konto for å fullføre og se kvitteringen.",
		til: "/login",
		knapp: "Logg inn",
	},
	belop: {
		tittel: "Beløpskontrollen slo ut",
		tekst:
			"Det autoriserte beløpet stemte ikke med ordren i databasen. Ingenting er levert. Kontakt oss, eller gå til kurven og prøv på nytt.",
		til: "/kurv",
		knapp: "Til handlekurven",
	},
	teknisk: {
		tittel: "Noe gikk galt hos oss",
		tekst:
			"Betalingen kan være gjennomført uten at ordren ble registrert. Prøv å laste siden på nytt — hvis det ikke hjelper, kontakt oss før du betaler igjen.",
		til: "/kurv",
		knapp: "Til handlekurven",
	},
};

function FeilTilstand({ kode }: { kode: string }) {
	const feil = FEIL_TEKST[kode] ?? FEIL_TEKST.teknisk;
	return (
		<div className="kr-container max-w-2xl py-16 text-center">
			{/* Form + tekst, ikke bare farge: ✕-symbol i sirkel (Del 8). */}
			<div className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 border-error/40 bg-error/10">
				<svg
					viewBox="0 0 24 24"
					className="h-8 w-8 text-error"
					aria-hidden="true"
				>
					<path
						d="M7 7l10 10M17 7L7 17"
						fill="none"
						stroke="currentColor"
						strokeWidth="2.4"
						strokeLinecap="round"
					/>
				</svg>
			</div>
			<h1 className="serif mt-5 text-3xl text-ink">{feil.tittel}</h1>
			<p className="mx-auto mt-3 max-w-md text-ink-2">{feil.tekst}</p>
			<div className="mt-6">
				<KnappLenke href={feil.til}>{feil.knapp}</KnappLenke>
			</div>
		</div>
	);
}

export default async function ReturSide({
	searchParams,
}: {
	searchParams: Promise<{ ordre?: string; feil?: string }>;
}) {
	const sp = await searchParams;

	if (sp.feil) {
		return <FeilTilstand kode={sp.feil} />;
	}

	const ordreId = sp.ordre ?? "";
	if (!UUID_REGEX.test(ordreId)) {
		return <FeilTilstand kode="ukjent" />;
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return <FeilTilstand kode="sesjon" />;
	}

	// ---------- DB-ordrens faktiske tilstand (egne rader under RLS) ----------
	const [ordreRes, betalingRes, linjeRes] = await Promise.all([
		supabase
			.from("ordre")
			.select(
				"id, status, belop_brutto, avrunding_til_stiftelse, leveringsgebyr, kurv_id, opprettet",
			)
			.eq("id", ordreId)
			.maybeSingle(),
		supabase
			.from("betaling")
			.select("belop, avrunding_til_stiftelse, leveringsgebyr, metode, status")
			.eq("ordre_id", ordreId)
			.maybeSingle(),
		supabase.from("ordrelinje").select("id, linjetype").eq("ordre_id", ordreId),
	]);

	const ordre = ordreRes.error ? null : ordreRes.data;
	if (!ordre) {
		return (
			<div className="kr-container max-w-2xl py-16 text-center">
				<h1 className="serif text-3xl text-ink">Fant ikke ordren</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Ordren finnes ikke på denne kontoen. Logg inn med kontoen som
					gjennomførte kjøpet, eller gå til butikken.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	const betaling = betalingRes.error ? null : betalingRes.data;
	const antallVarer = (linjeRes.error ? [] : (linjeRes.data ?? [])).filter(
		(l) => l.linjetype === "vare",
	).length;

	// Hente-/leveringsinfo fra kurv-raden (persistert i /api/vipps/start).
	let hentepunkt: string | null = null;
	let adresse: string | null = null;
	let leveringsvalg: string | null = null;
	if (ordre.kurv_id) {
		const kurvRes = await supabase
			.from("kurv")
			.select("leveringsvalg, hentepunkt, adresse")
			.eq("id", ordre.kurv_id)
			.maybeSingle();
		if (!kurvRes.error && kurvRes.data) {
			leveringsvalg = kurvRes.data.leveringsvalg;
			hentepunkt = kurvRes.data.hentepunkt;
			adresse = kurvRes.data.adresse;
		}
	}

	const betalt = ordre.status === "betalt";
	const avrunding = Number(
		betaling?.avrunding_til_stiftelse ?? ordre.avrunding_til_stiftelse ?? 0,
	);
	const simulert = vippsModus() === "simulert";

	return (
		<div className="kr-container max-w-2xl py-16 text-center">
			{/* Form + tekst, ikke bare farge: hake i sirkel (Del 8). */}
			<div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success/15">
				<svg
					viewBox="0 0 24 24"
					className="h-9 w-9 text-success"
					aria-hidden="true"
				>
					<path
						d="M5 13l4 4L19 7"
						fill="none"
						stroke="currentColor"
						strokeWidth="2.4"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
			</div>
			<h1 className="serif mt-5 text-3xl text-ink">
				{betalt ? "Takk! Betalingen er bekreftet" : "Ordren er registrert"}
			</h1>
			<p className="mt-2 text-ink-2">
				Ordre <span className="font-mono text-sm text-ink">{ordre.id}</span>
			</p>

			{simulert && (
				<p
					role="status"
					className="mx-auto mt-4 max-w-md rounded-md border border-warning bg-warning/10 p-3 text-sm text-ink"
				>
					Vipps simulert til selskapsregistrering — ingen ekte penger er
					trukket.
				</p>
			)}

			<div className="mt-8 rounded-lg border border-border bg-surface p-6 text-left">
				<div className="flex items-center justify-between border-b border-border pb-3">
					<span className="text-ink-2">Status</span>
					<span className="rounded-full border border-success/40 bg-success/10 px-3 py-1 text-sm font-medium text-ink">
						{ordre.status}
					</span>
				</div>
				<dl className="mt-3 space-y-2 text-sm">
					<div className="flex justify-between">
						<dt className="text-ink-2">Totalt betalt</dt>
						<dd className="serif text-xl text-ink">
							{kronerDesimal(Number(betaling?.belop ?? ordre.belop_brutto))}
						</dd>
					</div>
					<div className="flex justify-between">
						<dt className="text-ink-2">Betalingsmåte</dt>
						<dd className="text-ink">
							Vipps{simulert ? " (simulert)" : ""}
							{betaling ? ` · ${betaling.status}` : ""}
						</dd>
					</div>
					{/* WEB-T39 (mfl. § 11 (4) / vilkår § 10): aktivt valgt frivillig
					    avrunding som EGEN linje på kvitteringen — uten opt-in er
					    DB-kolonnen 0 og linjen finnes ikke. */}
					{avrunding > 0 && (
						<div data-avrunding-linje className="flex justify-between">
							<dt className="text-ink-2">
								Frivillig avrunding — uavkortet til stiftelsen
							</dt>
							<dd className="text-ink">{kronerDesimal(avrunding)}</dd>
						</div>
					)}
					{Number(ordre.leveringsgebyr) > 0 && (
						<div className="flex justify-between">
							<dt className="text-ink-2">Hjemlevering</dt>
							<dd className="text-ink">
								{kronerDesimal(Number(ordre.leveringsgebyr))}
							</dd>
						</div>
					)}
				</dl>
				<p className="mt-3 border-t border-border pt-3 text-sm text-ink-2">
					{antallVarer} {antallVarer === 1 ? "vare" : "varer"}
					{leveringsvalg === "levering" && adresse
						? ` · leveres til: ${adresse}`
						: hentepunkt
							? ` · hentes: ${hentepunkt}`
							: ""}
				</p>
				{avrunding > 0 && (
					<p className="mt-2 text-xs text-ink-3">
						Avrundingen går uavkortet til stiftelsen og holdes regnskapsmessig
						adskilt fra Kortreist.
					</p>
				)}
			</div>

			<div className="mt-6 flex flex-col items-center gap-3">
				{/* Ordrestatus-siden (WEB-T13): tilstand, QR ved henting, sporing. */}
				<KnappLenke href={`/ordre/${ordre.id}`} full>
					Følg ordren
				</KnappLenke>
				<KnappLenke href="/butikk" variant="secondary" full>
					Fortsett å handle
				</KnappLenke>
			</div>
		</div>
	);
}
