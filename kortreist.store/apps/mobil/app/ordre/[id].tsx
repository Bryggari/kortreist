// /ordre/[id] — MOB-T13 (spec/07 §P3.1): dedikert ordreside med paritet mot
// web /ordre/[id] (WEB-T13): ordrebekreftelse + status + QR ved henting +
// varig-medium-kobling (WEB-T43). Viser DB-ORDRENS FAKTISKE TILSTAND under
// kjøperens RLS (ordre_select_forbruker/ordrelinje_select_forbruker/
// betaling_select_forbruker, 0005) — RLS gjør andres/ukjente ordrer
// usynlige → samme ærlige «fant ikke»-tilstand (ingen lekkasje).
//
//   * Tilstandsmaskinen (kanon §3 Ordre / funksjonsspec §4.4) ordrett fra
//     skjemaet (0001: ordre.status-CHECK) med webs kundespråk: opprettet→
//     reservert→betalt→plukket→levert→bekreftet; kansellert/refundert som
//     ærlige særtilstander. KUN VISNING — tilstand endres aldri her.
//   * Per-linje `selger_av_rekord` (vilkår pkt. 2/3, § 8 d): «Selges av
//     <produsent>» eller «Selges av Kortreist» på hver varelinje — samme
//     språk som bekreftelsen på varig medium.
//   * ALLE beløp fra core: ordreTotaler/ordreLinjeBelopOre over DB-radenes
//     kolonner (§P2: appen er et vindu, ikke en kalkulator). T39-paritet:
//     `avrunding_til_stiftelse` > 0 vises som EGEN linje (aldri bakt inn).
//   * QR ved henting (funksjonsspec §3.2/§4.6, kanon §5): deterministisk
//     fra partiets sporings_id via core `qr` (qrMatriseFraSporingsId —
//     samme payload som web qrSvg). Parti ute av katalog-RLS løses via den
//     OFFENTLIGE sporingsposten (qr_ref = sporings_id, Hendelse A i 0004).
//   * Varig medium (angrl. § 18): appen UTLØSER core-rot
//     sendOrdrebekreftelse (samme felles motor som webs /api/vipps/retur og
//     POST /api/ordre/bekreftelse — promotert i denne ordren) og VISER
//     utboks-radens faktiske mottaker/tidspunkt. Appen bygger ALDRI
//     meldingen selv; idempotensen eies av epost_utboks-unik-vakten (0029).
//   * Produktnavn via mine_ordrelinje_produkter-RPC (0029) — katalog-RLS
//     kan skjule utsolgte partier, men kjøperen skal se navnet på sin vare.
//   * §P5: `kortreist://ordre/<id>` er alt deklarert i MOB-T11-linkingen
//     (fil-treet ER navnerommet — dupliseres ikke); utlogget bruker får
//     handoff-målet husket og føres tilbake hit etter innlogging.

import { sendOrdrebekreftelse } from "@kortreist/core/epost/send-ordrebekreftelse";
import { klokkeslett, kronerDesimal, mengde } from "@kortreist/core/format";
import {
	type OrdreTotaler,
	ordreLinjeBelopOre,
	ordreTotaler,
} from "@kortreist/core/ordre";
import type { KortreistKlient } from "@kortreist/core/supabase";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { QrKode } from "../../components/ui/QrKode";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { settHandoffMaal } from "../../lib/linking";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ------------------------------------------------------------------
// Tilstandsmaskinen — ordrett webs T13-kundespråk (paritet §P3.1)
// ------------------------------------------------------------------

export const STADIER = [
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

export const SAERTILSTAND: Record<string, { tittel: string; tekst: string }> = {
	kansellert: {
		tittel: "Kansellert",
		tekst: "Ordren er kansellert — ingenting hentes eller leveres.",
	},
	refundert: {
		tittel: "Refundert",
		tekst: "Betalingen er refundert til betalingsmåten du brukte.",
	},
};

// ------------------------------------------------------------------
// Datavei (eksportert — verify-MOB-T13 kjører NØYAKTIG denne koden)
// ------------------------------------------------------------------

/** Én varelinje fra ordrelinje-raden + ærlig berikelse (webs T13-mønster). */
export type OrdreVare = {
	linjeId: string;
	partiId: string | null;
	/** Fra mine_ordrelinje_produkter (0029) — null kun for historiske hull. */
	produktNavn: string | null;
	enhet: string | null;
	mengde: number;
	enhetspris: number;
	/** Heltall øre fra core ordreLinjeBelopOre — aldri regnet i skjermen. */
	linjeBelopOre: number;
	mvaProsent: number;
	/** ordrelinje.selger_av_rekord — selger per linje (vilkår pkt. 2/3). */
	selgerAvRekord: string;
	/** Produsentnavn (produsent_katalog 0023) eller «Kortreist». */
	selgerNavn: string;
	sporingsId: string | null;
};

export type OrdreVisning = {
	id: string;
	status: string;
	opprettet: string;
	leveringsvalg: "henting" | "levering" | null;
	hentepunkt: string | null;
	adresse: string | null;
	/** Heltall øre fra core ordreTotaler over ordre-radens DB-kolonner. */
	totaler: OrdreTotaler;
	betaling: { metode: string; status: string } | null;
	varer: OrdreVare[];
};

/**
 * Les ordrens faktiske tilstand under kjøperens RLS — samme lesemønster som
 * web /ordre/[id] (T13) + mine_ordrelinje_produkter (0029, T43-veien).
 * null = finnes ikke ELLER ikke din (RLS — samme svar, ingen lekkasje).
 */
export async function hentOrdreVisning(
	klient: KortreistKlient,
	ordreId: string,
): Promise<OrdreVisning | null> {
	const [ordreRes, linjeRes, betalingRes, produktRes] = await Promise.all([
		klient
			.from("ordre")
			.select(
				"id, status, belop_brutto, leveringsgebyr, avrunding_til_stiftelse, kurv_id, opprettet",
			)
			.eq("id", ordreId)
			.maybeSingle(),
		klient
			.from("ordrelinje")
			.select(
				"id, parti_id, produsent_id, linjetype, mengde, enhetspris, mva_sats, selger_av_rekord",
			)
			.eq("ordre_id", ordreId)
			.order("opprettet", { ascending: true }),
		klient
			.from("betaling")
			.select("metode, status")
			.eq("ordre_id", ordreId)
			.maybeSingle(),
		klient.rpc("mine_ordrelinje_produkter", { p_ordre_id: ordreId }),
	]);

	const ordre = ordreRes.error ? null : ordreRes.data;
	if (!ordre) return null;

	const linjer = linjeRes.error ? [] : (linjeRes.data ?? []);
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

	// Berikelse: kurv-raden + sporings_id (parti under katalog-RLS, offentlig
	// sporingspost.qr_ref som fallback — kanon §5) + produsentnavn.
	const [kurvRes, partiRes, sporRes, produsentRes] = await Promise.all([
		ordre.kurv_id
			? klient
					.from("kurv")
					.select("leveringsvalg, hentepunkt, adresse")
					.eq("id", ordre.kurv_id)
					.maybeSingle()
			: Promise.resolve(null),
		partiIder.length > 0
			? klient.from("parti").select("id, sporings_id").in("id", partiIder)
			: Promise.resolve(null),
		partiIder.length > 0
			? klient
					.from("sporingspost")
					.select("parti_id, qr_ref")
					.in("parti_id", partiIder)
					.not("qr_ref", "is", null)
			: Promise.resolve(null),
		produsentIder.length > 0
			? klient
					.from("produsent_katalog")
					.select("id, navn")
					.in("id", produsentIder)
			: Promise.resolve(null),
	]);

	const kurv = kurvRes && !kurvRes.error ? kurvRes.data : null;
	const leveringsvalg =
		kurv?.leveringsvalg === "henting" || kurv?.leveringsvalg === "levering"
			? kurv.leveringsvalg
			: null;

	// Offentlig fallback først; parti-raden er autoritativ når den er synlig.
	const sporingsIdPerParti = new Map<string, string>();
	for (const s of sporRes && !sporRes.error ? (sporRes.data ?? []) : []) {
		if (s.qr_ref) sporingsIdPerParti.set(s.parti_id, s.qr_ref);
	}
	for (const p of partiRes && !partiRes.error ? (partiRes.data ?? []) : []) {
		sporingsIdPerParti.set(p.id, p.sporings_id);
	}
	const produktPerLinje = new Map(
		(produktRes.error ? [] : (produktRes.data ?? [])).map((p) => [
			p.ordrelinje_id,
			p,
		]),
	);
	const produsentNavnPerId = new Map(
		(produsentRes && !produsentRes.error ? (produsentRes.data ?? []) : [])
			.filter((p): p is { id: string; navn: string } => Boolean(p.id && p.navn))
			.map((p) => [p.id, p.navn]),
	);

	const varer: OrdreVare[] = vareLinjer.map((l) => {
		const produkt = produktPerLinje.get(l.id);
		const selgerAvRekord = l.selger_av_rekord ?? "produsent";
		const selgerNavn =
			selgerAvRekord === "kortreist"
				? "Kortreist"
				: ((l.produsent_id
						? produsentNavnPerId.get(l.produsent_id)
						: undefined) ?? "bonden");
		return {
			linjeId: l.id,
			partiId: l.parti_id,
			produktNavn: produkt?.produkt_navn ?? null,
			enhet: produkt?.enhet ?? null,
			mengde: Number(l.mengde),
			enhetspris: Number(l.enhetspris),
			linjeBelopOre: ordreLinjeBelopOre(l.mengde, l.enhetspris),
			mvaProsent: Math.round(Number(l.mva_sats) * 100),
			selgerAvRekord,
			selgerNavn,
			sporingsId: l.parti_id
				? (sporingsIdPerParti.get(l.parti_id) ?? null)
				: null,
		};
	});

	return {
		id: ordre.id,
		status: ordre.status,
		opprettet: ordre.opprettet,
		leveringsvalg,
		hentepunkt: kurv?.hentepunkt ?? null,
		adresse: kurv?.adresse ?? null,
		totaler: ordreTotaler(ordre),
		betaling: betalingRes.error ? null : (betalingRes.data ?? null),
		varer,
	};
}

// ------------------------------------------------------------------
// Varig medium (angrl. § 18) — appen utløser FELLES core-vei og leser
// utboks-radens faktiske innhold; den bygger aldri meldingen selv.
// ------------------------------------------------------------------

export type VarigMediumVisning =
	| {
			slag: "sendt" | "allerede_sendt";
			/** Fra epost_utboks-raden (0029, eier-select) — basens fakta. */
			mottaker: string | null;
			tidspunkt: string | null;
			/** epost_utboks.adapter_status — 'simulert_lagret' betyr at
			 *  transporten er simulert (WEB-T43-adapteret): meldingen er
			 *  arkivert komplett i basen, IKKE sendt av en e-postleverandør.
			 *  Visningen skiller ærlig på dette (aldri «sendt» når simulert). */
			adapterStatus: string | null;
	  }
	| { slag: "ikke_klar" }
	| { slag: "feil" };

type UtboksRad = {
	mottaker: string;
	opprettet: string;
	adapter_status: string;
};

/**
 * Les kjøperens egen utboks-rad for ordren (eier-select, 0029).
 * Lesefeil (nett/RLS) gir null — da FALLER kostnadsvakten I utlosVarigMedium
 * tilbake på den harde veien (motoren kjøres; DB-unik-vakten forhindrer
 * uansett duplikat). Fail-safe: en feilet lesing kan aldri gi to meldinger,
 * bare ett unødvendig — idempotent — motorkall.
 */
async function lesUtboksRad(
	klient: KortreistKlient,
	ordreId: string,
): Promise<UtboksRad | null> {
	const rad = await klient
		.from("epost_utboks")
		.select("mottaker, opprettet, adapter_status")
		.eq("ordre_id", ordreId)
		.eq("type", "ordrebekreftelse")
		.maybeSingle();
	return rad.error ? null : (rad.data ?? null);
}

/**
 * Utløs (idempotent) bekreftelsen på varig medium via core-rot
 * sendOrdrebekreftelse — SAMME motor som webs /api/vipps/retur og
 * POST /api/ordre/bekreftelse.
 *
 * KOSTNADSVAKT: utboks-raden leses FØRST (eier-select, 0029) — finnes
 * bekreftelsen alt, vises basens rad uten å re-kjøre hele motoren (bygging/
 * adapterkall) ved hver skjermfokus. Vakten er kun en optimalisering:
 * den HARDE idempotensen eies fortsatt av DB-unik-vakten (ordre_id, type)
 * i 0029 — et kappløp forbi lesingen ender uansett i 23505 →
 * «allerede_sendt», aldri to meldinger.
 */
export async function utlosVarigMedium(
	klient: KortreistKlient,
	ordreId: string,
): Promise<VarigMediumVisning> {
	const eksisterende = await lesUtboksRad(klient, ordreId);
	if (eksisterende) {
		return {
			slag: "allerede_sendt",
			mottaker: eksisterende.mottaker,
			tidspunkt: eksisterende.opprettet,
			adapterStatus: eksisterende.adapter_status,
		};
	}
	const utfall = await sendOrdrebekreftelse(klient, ordreId);
	if (utfall.status === "sendt" || utfall.status === "allerede_sendt") {
		const utboks = await lesUtboksRad(klient, ordreId);
		return {
			slag: utfall.status,
			mottaker:
				utboks?.mottaker ??
				(utfall.status === "sendt" ? utfall.mottaker : null),
			tidspunkt: utboks?.opprettet ?? null,
			adapterStatus: utboks?.adapter_status ?? null,
		};
	}
	if (utfall.status === "ikke_betalt") return { slag: "ikke_klar" };
	return { slag: "feil" };
}

// ------------------------------------------------------------------
// Presentasjon (hook-frie, eksporterte — verify rendrer NØYAKTIG disse)
// ------------------------------------------------------------------

/** Status-merkelapp med webs tonelogikk (advarsel/verifisert/nøytral). */
export function StatusMerke({ status }: { status: string }) {
	const saer = SAERTILSTAND[status];
	const aktiv = STADIER.findIndex((s) => s.status === status);
	const tittel = saer?.tittel ?? STADIER[aktiv]?.tittel ?? status;
	const variant = saer ? "advarsel" : aktiv >= 2 ? "verifisert" : "noytral";
	return <Merkelapp tekst={tittel} variant={variant} />;
}

/** Tilstandsmaskinen som vertikal stige: alle stadier, nådde markert. */
export function StatusStige({
	status,
	leveringsvalg,
}: {
	status: string;
	leveringsvalg: "henting" | "levering" | null;
}) {
	const saer = SAERTILSTAND[status] ?? null;
	const aktiv = STADIER.findIndex((s) => s.status === status);
	return (
		<View>
			{saer ? (
				<View style={styles.saerBoks} accessibilityRole="text">
					<Text style={styles.saerTittel}>{saer.tittel}</Text>
					<Text style={styles.saerTekst}>{saer.tekst}</Text>
				</View>
			) : null}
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
					<View
						key={s.status}
						style={[
							styles.stegRad,
							erAktiv ? styles.stegRadAktiv : null,
							naadd && !erAktiv ? styles.stegRadNaadd : null,
						]}
						accessibilityRole="text"
						accessibilityLabel={`Steg ${i + 1} av ${STADIER.length}: ${s.tittel}${erAktiv ? " (nåværende)" : ""}`}
					>
						<View
							style={[styles.stegTall, naadd ? styles.stegTallNaadd : null]}
						>
							<Text
								style={naadd ? styles.stegTallTekstNaadd : styles.stegTallTekst}
							>
								{i + 1}
							</Text>
						</View>
						<View style={styles.stegTekster}>
							<Text style={naadd ? styles.stegTittelNaadd : styles.stegTittel}>
								{s.tittel}
							</Text>
							{tekst ? <Text style={styles.stegTekst}>{tekst}</Text> : null}
						</View>
					</View>
				);
			})}
		</View>
	);
}

/** Én varelinje: mengde × navn, selger-av-rekord, pris/mva, core-beløp. */
export function VareRad({
	vare,
	onSpor,
}: {
	vare: OrdreVare;
	onSpor?: (sporingsId: string) => void;
}) {
	return (
		<View style={styles.vareRad}>
			<View style={styles.vareTekster}>
				<Text style={styles.vareNavn}>
					{vare.enhet
						? `${mengde(vare.mengde, vare.enhet)} `
						: `${vare.mengde} × `}
					{vare.produktNavn ?? "Vare"}
				</Text>
				<Text style={styles.vareDetalj}>{`Selges av ${vare.selgerNavn}`}</Text>
				<Text style={styles.vareDetalj}>
					{`à ${kronerDesimal(vare.enhetspris)} · inkl. ${vare.mvaProsent} % mva`}
				</Text>
			</View>
			<View style={styles.vareHoyre}>
				<Text style={styles.vareBelop}>
					{kronerDesimal(vare.linjeBelopOre / 100)}
				</Text>
				{vare.sporingsId ? (
					<Pressable
						onPress={() => onSpor?.(vare.sporingsId as string)}
						accessibilityRole="link"
						accessibilityLabel={`Spor ${vare.produktNavn ?? "varen"}`}
						style={styles.sporLenke}
					>
						<Text style={styles.sporLenkeTekst}>Spor →</Text>
					</Pressable>
				) : null}
			</View>
		</View>
	);
}

/** Betalingsoversikten — core-totalene; T39: avrunding som EGEN linje. */
export function BetalingsOversikt({
	totaler,
	betaling,
}: {
	totaler: OrdreTotaler;
	betaling: { metode: string; status: string } | null;
}) {
	return (
		<View>
			<View style={styles.sumRad}>
				<Text style={styles.sumEtikett}>Varer</Text>
				<Text style={styles.sumVerdi}>
					{kronerDesimal(totaler.varerOre / 100)}
				</Text>
			</View>
			{totaler.gebyrOre > 0 ? (
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Levering</Text>
					<Text style={styles.sumVerdi}>
						{kronerDesimal(totaler.gebyrOre / 100)}
					</Text>
				</View>
			) : null}
			{/* T39 (mfl. § 11 (4) / vilkår § 10): den AKTIVT valgte frivillige
			    avrundingen som EGEN linje — finnes ikke uten opt-in (= 0). */}
			{totaler.avrundOre > 0 ? (
				<View style={styles.sumRad} testID="avrunding-linje">
					<Text style={styles.sumEtikett}>
						Frivillig avrunding — uavkortet til stiftelsen
					</Text>
					<Text style={styles.sumVerdi}>
						{kronerDesimal(totaler.avrundOre / 100)}
					</Text>
				</View>
			) : null}
			<View style={styles.totalRad}>
				<Text style={styles.totalEtikett}>Totalt</Text>
				<Text style={styles.totalVerdi}>
					{kronerDesimal(totaler.bruttoOre / 100)}
				</Text>
			</View>
			{betaling ? (
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Betalingsmåte</Text>
					<Text style={styles.sumVerdi}>
						{`${betaling.metode === "vipps" ? "Vipps" : betaling.metode} · ${betaling.status}`}
					</Text>
				</View>
			) : null}
		</View>
	);
}

/** Varig medium-status — basens faktiske utboks-rad, aldri appens påstand. */
export function VarigMediumKort({ visning }: { visning: VarigMediumVisning }) {
	if (visning.slag === "ikke_klar") {
		return (
			<Text style={styles.varigTekst}>
				Ordrebekreftelsen sendes på e-post (varig medium) når betalingen er
				registrert.
			</Text>
		);
	}
	if (visning.slag === "feil") {
		return (
			<Text style={styles.varigFeil}>
				Kunne ikke sende ordrebekreftelsen nå — vi prøver igjen neste gang du
				åpner ordren.
			</Text>
		);
	}
	// Ærlig skille (epost_utboks.adapter_status): 'simulert_lagret' = WEB-T43-
	// adapteret er simulert til ekte EU/EØS-leverandør er valgt — meldingen er
	// arkivert KOMPLETT og uendret i basen (varig medium-innholdet finnes),
	// men ingen e-post er transportert. Skriv aldri «sendt» da.
	const simulert = visning.adapterStatus === "simulert_lagret";
	const handling = simulert
		? "er klargjort og arkivert komplett for e-postutsending (utsendingen er simulert til e-postleverandør kobles til)"
		: "er sendt på e-post — varig medium";
	return (
		<Text style={styles.varigTekst}>
			{`Ordrebekreftelsen (angrerettloven § 18) ${handling}${
				visning.mottaker ? ` — til ${visning.mottaker}` : ""
			}${visning.tidspunkt ? `, ${klokkeslett(visning.tidspunkt)}` : ""}. Den inneholder alle opplysningene om kjøpet og skal tas vare på.`}
		</Text>
	);
}

/** QR ved henting — core-matrisen per parti, samme payload som web-QR-en. */
export function HenteQrSeksjon({
	varer,
	onAapneSporing,
}: {
	varer: OrdreVare[];
	onAapneSporing?: (sporingsId: string) => void;
}) {
	const medSporing = varer.filter(
		(v): v is OrdreVare & { sporingsId: string } => v.sporingsId !== null,
	);
	if (medSporing.length === 0) return null;
	return (
		<View>
			<Text style={styles.seksjonsTittel}>QR ved henting</Text>
			<Text style={styles.seksjonsIngress}>
				Vis QR-koden for hvert parti når du henter. Koden er generert
				deterministisk fra partiets sporings-ID og løses til sporingssiden med
				opphav og kjølekjede.
			</Text>
			{medSporing.map((v) => (
				<Kort key={v.linjeId} style={styles.qrKort}>
					<Text style={styles.qrVareNavn}>{v.produktNavn ?? "Vare"}</Text>
					<QrKode sporingsId={v.sporingsId} />
					<Text style={styles.qrId}>{v.sporingsId}</Text>
					<Pressable
						onPress={() => onAapneSporing?.(v.sporingsId)}
						accessibilityRole="link"
						accessibilityLabel={`Åpne sporingen for ${v.produktNavn ?? "varen"}`}
						style={styles.sporLenke}
					>
						<Text style={styles.sporLenkeTekst}>Åpne sporingen →</Text>
					</Pressable>
				</Kort>
			))}
		</View>
	);
}

// ------------------------------------------------------------------
// Skjermen
// ------------------------------------------------------------------

export default function OrdreSide() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const ordreId = typeof id === "string" ? id : "";

	const [visning, setVisning] = useState<OrdreVisning | null>(null);
	const [varig, setVarig] = useState<VarigMediumVisning | null>(null);
	const [laster, setLaster] = useState(true);
	const [finnesIkke, setFinnesIkke] = useState(false);

	const last = useCallback(async () => {
		setLaster(true);
		setFinnesIkke(false);
		if (!UUID_REGEX.test(ordreId)) {
			setFinnesIkke(true);
			setLaster(false);
			return;
		}
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			// §P5: handoff-inngang (kortreist://ordre/<id>, deklarert i MOB-T11)
			// — utlogget bruker autentiseres og føres tilbake HIT.
			settHandoffMaal(`/ordre/${ordreId}`);
			router.replace("/login");
			return;
		}
		try {
			const data = await hentOrdreVisning(supabase, ordreId);
			if (!data) {
				setFinnesIkke(true);
				return;
			}
			setVisning(data);
			// Varig medium: utløs den FELLES idempotente veien (sikkerhetsnett —
			// mobil-checkout sender ikke selv) og vis basens faktiske rad.
			setVarig(await utlosVarigMedium(supabase, ordreId));
		} catch {
			setFinnesIkke(true);
		} finally {
			setLaster(false);
		}
	}, [ordreId]);

	useFocusEffect(
		useCallback(() => {
			void last();
		}, [last]),
	);

	function aapneSporing(sporingsId: string) {
		router.push(`/sporing/${sporingsId}`);
	}

	if (laster) {
		return (
			<SkjermSkall scroll={false} tilbakeTil="/min-side/ordrer">
				<View style={styles.midt}>
					<Text style={styles.statusTekst}>Laster ordren...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (finnesIkke || !visning) {
		return (
			<SkjermSkall scroll={false} tilbakeTil="/min-side/ordrer">
				<View style={styles.midt}>
					<Text style={styles.statusTekst}>
						Fant ikke ordren — den finnes ikke eller tilhører en annen konto.
					</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Til mine ordrer"
							onPress={() => router.replace("/min-side/ordrer")}
							fullbredde
						/>
					</View>
				</View>
			</SkjermSkall>
		);
	}

	const saer = SAERTILSTAND[visning.status] ?? null;
	const visQr = visning.leveringsvalg === "henting" && !saer;

	return (
		<SkjermSkall tilbakeTil="/min-side/ordrer" tilbakeEtikett="Mine ordrer">
			<View style={styles.topp}>
				<View style={styles.toppTekster}>
					<Text style={styles.ordreId}>{visning.id}</Text>
					<Text style={styles.tittel}>Din ordre</Text>
					<Text style={styles.ingress}>
						{`Bestilt ${klokkeslett(visning.opprettet)}`}
					</Text>
				</View>
				<StatusMerke status={visning.status} />
			</View>

			<Kort style={styles.seksjonKort}>
				<StatusStige
					status={visning.status}
					leveringsvalg={visning.leveringsvalg}
				/>
			</Kort>

			<Kort style={styles.seksjonKort}>
				<Text style={styles.kortTittel}>
					{visning.leveringsvalg === "levering" ? "Levering" : "Henting"}
				</Text>
				<Text style={styles.kortTekst}>
					{visning.leveringsvalg === "levering"
						? (visning.adresse ?? "Leveringsadresse mangler på kurven.")
						: (visning.hentepunkt ?? "Hentested mangler på kurven.")}
				</Text>
				{visQr ? (
					<Text style={styles.kortDetalj}>
						Vis QR-koden lenger ned når du henter — den løses til sporingssiden
						for hvert parti.
					</Text>
				) : null}
			</Kort>

			<Kort style={styles.seksjonKort}>
				<Text style={styles.kortTittel}>Betaling</Text>
				<BetalingsOversikt
					totaler={visning.totaler}
					betaling={visning.betaling}
				/>
			</Kort>

			<Text style={styles.seksjonsTittel}>Varer i ordren</Text>
			<Kort style={styles.seksjonKort} padding={0}>
				{visning.varer.map((v, i) => (
					<View key={v.linjeId} style={i > 0 ? styles.vareSkille : null}>
						<VareRad vare={v} onSpor={aapneSporing} />
					</View>
				))}
				{visning.varer.length === 0 ? (
					<Text style={styles.tomTekst}>Ordren har ingen varelinjer.</Text>
				) : null}
			</Kort>

			<Kort style={styles.seksjonKort}>
				<Text style={styles.kortTittel}>Bekreftelse på varig medium</Text>
				{varig ? (
					<VarigMediumKort visning={varig} />
				) : (
					<Text style={styles.varigTekst}>Sjekker bekreftelsen…</Text>
				)}
			</Kort>

			{visQr ? (
				<HenteQrSeksjon varer={visning.varer} onAapneSporing={aapneSporing} />
			) : null}
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	midt: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: 24,
	},
	statusTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		textAlign: "center",
	},
	knapprad: {
		marginTop: 24,
		alignSelf: "stretch",
	},
	topp: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		gap: 12,
		marginBottom: 16,
	},
	toppTekster: {
		flex: 1,
	},
	ordreId: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 2,
	},
	ingress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 2,
	},
	seksjonKort: {
		marginBottom: 16,
	},
	saerBoks: {
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.warning,
		backgroundColor: theme.color.surface,
		padding: 12,
		marginBottom: 12,
	},
	saerTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	saerTekst: {
		marginTop: 2,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	stegRad: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: 12,
		borderRadius: theme.radius.md,
		padding: 8,
	},
	stegRadAktiv: {
		backgroundColor: theme.color.subtle,
		borderWidth: 1,
		borderColor: theme.color.primary,
	},
	stegRadNaadd: {
		backgroundColor: theme.color.subtle,
	},
	stegTall: {
		width: 24,
		height: 24,
		borderRadius: theme.radius.pill,
		backgroundColor: theme.color.subtle,
		alignItems: "center",
		justifyContent: "center",
	},
	stegTallNaadd: {
		backgroundColor: theme.color.primary,
	},
	stegTallTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textTertiary,
	},
	stegTallTekstNaadd: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
	},
	stegTekster: {
		flex: 1,
	},
	stegTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textTertiary,
	},
	stegTittelNaadd: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	stegTekst: {
		marginTop: 1,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	kortTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	kortTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	kortDetalj: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	sumRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: 12,
		paddingVertical: 4,
	},
	sumEtikett: {
		flexShrink: 1,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	sumVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	totalRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "baseline",
		gap: 12,
		marginTop: 4,
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
		paddingTop: 8,
	},
	totalEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalVerdi: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	seksjonsIngress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 12,
	},
	vareRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		gap: 12,
		padding: 16,
	},
	vareSkille: {
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
	},
	vareTekster: {
		flex: 1,
	},
	vareNavn: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	vareDetalj: {
		marginTop: 2,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	vareHoyre: {
		alignItems: "flex-end",
	},
	vareBelop: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	sporLenke: {
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
	},
	sporLenkeTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.primary,
	},
	tomTekst: {
		padding: 16,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	varigTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	varigFeil: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	qrKort: {
		marginBottom: 12,
		alignItems: "center",
	},
	qrVareNavn: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
		marginBottom: 12,
	},
	qrId: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
});
