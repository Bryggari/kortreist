// /min-side/ordrer — MOB-T12: ordrehistorikk + «kjøp igjen», native paritet
// med web /min-side/ordrer (WEB-T21, spec/07 §P3.1). Viser KUN egne ordrer
// under kjøperens RLS (ordre_select_forbruker/ordrelinje_select_forbruker,
// 0005 — kanon §3 Ordrelinje/§14-R3: forbruker ser hele sin ordre; andres er
// usynlige).
//
//   * KUN B2C (T21-scopet): .eq("type", "b2c") — B2B-avtaler/CSA er utenfor.
//   * Status-merkelapp bruker samme kundespråk som web for tilstandsmaskinen
//     (kanon §3 Ordre: opprettet→reservert→betalt→plukket→levert→bekreftet,
//     med kansellert/refundert som særtilstander) → Merkelapp-toner.
//   * Beløp/dato/varetelling er DB-kolonner (0007 skrev dem) — aldri estimert;
//     formatering via core (kronerDesimal/klokkeslett, §P2).
//   * «Kjøp igjen» kaller core-rot kjopIgjen (@kortreist/core/kjop-igjen —
//     SAMME funksjon som webs route-handler): varelinjer under egen RLS →
//     katalog-tilgjengelighet → legg_i_kurv-RPC (0013) per linje. Skjermen
//     reimplementerer ALDRI kurv-skriving (byggespec §10/F4). Resultatet
//     vises ærlig (lagt/utsolgt) med synlig vei til den delte kurven.
//   * Ordre-DETALJSIDE (stepper/QR) er MOB-T13 — ingen /ordre-rute her.
//   * Uinnlogget → /login (ærlig tilstand, som øvrige min-side-skjermer).

import { klokkeslett, kronerDesimal } from "@kortreist/core/format";
import { type KjopIgjenUtfall, kjopIgjen } from "@kortreist/core/kjop-igjen";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

/** Én ordre-rad fra basen (DB-kolonner — aldri estimert). */
export type OrdreOppsummering = {
	id: string;
	status: string;
	belop_brutto: number;
	opprettet: string;
	/** Antall varelinjer (linjetype='vare') — fra ordrelinje under RLS. */
	antallVarer: number | null;
};

// Tilstandsmaskinen ordrett fra skjemaet (0001: ordre.status-CHECK) med
// webs kundespråk (T21/T13) — samme etikett her som på web.
const STATUS_ETIKETT: Record<
	string,
	{ tittel: string; variant: "noytral" | "verifisert" | "advarsel" }
> = {
	opprettet: { tittel: "Opprettet", variant: "noytral" },
	reservert: { tittel: "Reservert", variant: "noytral" },
	betalt: { tittel: "Betalt", variant: "verifisert" },
	plukket: { tittel: "Plukket", variant: "verifisert" },
	levert: { tittel: "Klar / på vei", variant: "verifisert" },
	bekreftet: { tittel: "Bekreftet", variant: "verifisert" },
	kansellert: { tittel: "Kansellert", variant: "advarsel" },
	refundert: { tittel: "Refundert", variant: "advarsel" },
};

// Samme feilspråk som webs ordreliste (T21).
const FEILMELDINGER: Record<string, string> = {
	ukjent: "Fant ikke ordren — den finnes ikke eller tilhører en annen konto.",
	tom: "Ordren har ingen varelinjer å legge i kurven.",
	kurv: "Noe gikk galt da varene skulle legges i kurven. Prøv igjen.",
};

/** Resultattekst for kjøp-igjen — ordrett samme språk som web (T21). */
export function kjopIgjenMelding(utfall: KjopIgjenUtfall): string {
	if (!utfall.ok) {
		const grunn = FEILMELDINGER[utfall.feil] ?? FEILMELDINGER.kurv;
		return utfall.feil === "kurv" && utfall.lagt > 0
			? `${grunn} (${utfall.lagt} ${utfall.lagt === 1 ? "vare rakk" : "varer rakk"} inn i kurven.)`
			: grunn;
	}
	const lagt =
		utfall.lagt > 0
			? `${utfall.lagt} ${utfall.lagt === 1 ? "vare" : "varer"} lagt i kurven.`
			: "Ingen varer ble lagt i kurven.";
	const utsolgt =
		utfall.utsolgt > 0
			? ` ${utfall.utsolgt} ${utfall.utsolgt === 1 ? "vare er utsolgt" : "varer er utsolgte"} og ble hoppet over.`
			: "";
	return lagt + utsolgt;
}

/** Én ordre i historikken — ren presentasjon (props inn, handlinger ut). */
export function OrdreRad({
	ordre,
	travel,
	onKjopIgjen,
}: {
	ordre: OrdreOppsummering;
	travel: boolean;
	onKjopIgjen: () => void;
}) {
	const etikett = STATUS_ETIKETT[ordre.status] ?? {
		tittel: ordre.status,
		variant: "noytral" as const,
	};
	return (
		<View style={styles.ordreRad}>
			<View style={styles.ordreTopp}>
				<Text style={styles.ordreTittel}>
					{`Bestilt ${klokkeslett(ordre.opprettet)}`}
				</Text>
				<Merkelapp tekst={etikett.tittel} variant={etikett.variant} />
			</View>
			<Text style={styles.ordreDetalj}>
				{`${ordre.id.slice(0, 8)}…`}
				{ordre.antallVarer !== null
					? ` · ${ordre.antallVarer} ${ordre.antallVarer === 1 ? "vare" : "varer"}`
					: ""}
				{` · ${kronerDesimal(ordre.belop_brutto)}`}
			</Text>
			<View style={styles.ordreKnapp}>
				<Knapp
					tittel={travel ? "Legger i kurven…" : "Kjøp igjen"}
					variant="sekundaer"
					disabled={travel}
					onPress={onKjopIgjen}
					tilgjengelighetEtikett={`Kjøp varene fra ordre ${ordre.id.slice(0, 8)} igjen`}
				/>
			</View>
		</View>
	);
}

export default function MineOrdrer() {
	const [ordrer, setOrdrer] = useState<OrdreOppsummering[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [travelOrdre, setTravelOrdre] = useState<string | null>(null);
	const [resultat, setResultat] = useState<{
		ordreId: string;
		utfall: KjopIgjenUtfall;
	} | null>(null);

	// ---------- lesing: egne ordrer under RLS (kun B2C, nyeste først) ----------
	const last = useCallback(async () => {
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}
		try {
			const ordreRes = await supabase
				.from("ordre")
				.select("id, status, belop_brutto, opprettet")
				.eq("type", "b2c")
				.order("opprettet", { ascending: false });
			if (ordreRes.error) {
				throw new Error(ordreRes.error.message);
			}
			const rader = ordreRes.data ?? [];

			// Varetelling per ordre fra ordrelinje-radene (RLS: kun egne ordrers
			// linjer) — samme spørring som web T21.
			const antall = new Map<string, number>();
			if (rader.length > 0) {
				const linjeRes = await supabase
					.from("ordrelinje")
					.select("ordre_id, linjetype")
					.in(
						"ordre_id",
						rader.map((o) => o.id),
					)
					.eq("linjetype", "vare");
				for (const l of linjeRes.error ? [] : (linjeRes.data ?? [])) {
					antall.set(l.ordre_id, (antall.get(l.ordre_id) ?? 0) + 1);
				}
			}
			setOrdrer(
				rader.map((o) => ({
					id: o.id,
					status: o.status,
					belop_brutto: Number(o.belop_brutto),
					opprettet: o.opprettet,
					antallVarer: antall.has(o.id) ? (antall.get(o.id) ?? 0) : null,
				})),
			);
		} catch (e) {
			setFeil(
				`Kunne ikke lese ordrene: ${e instanceof Error ? e.message : "ukjent feil"}`,
			);
		} finally {
			setLaster(false);
		}
	}, []);

	useFocusEffect(
		useCallback(() => {
			void last();
		}, [last]),
	);

	// ---------- «kjøp igjen»: core-rot kjopIgjen → legg_i_kurv-RPC ----------
	async function kjopIgjenTrykk(ordreId: string) {
		if (travelOrdre) return;
		setTravelOrdre(ordreId);
		setResultat(null);
		try {
			const utfall = await kjopIgjen(supabase, ordreId);
			setResultat({ ordreId, utfall });
		} catch {
			setResultat({
				ordreId,
				utfall: { ok: false, feil: "kurv", lagt: 0 },
			});
		} finally {
			setTravelOrdre(null);
		}
	}

	return (
		<SkjermSkall tittel="Mine ordrer" tilbakeTil="/min-side">
			<Text style={styles.tittel}>Mine ordrer</Text>
			<Text style={styles.ingress}>
				Ordrehistorikken din — legg de samme varene i kurven igjen med ett
				trykk.
			</Text>

			{feil ? (
				<Text accessibilityRole="alert" style={styles.feil}>
					{feil}
				</Text>
			) : null}

			{resultat ? (
				<Kort style={styles.resultatKort}>
					<Text
						accessibilityRole={resultat.utfall.ok ? "text" : "alert"}
						style={resultat.utfall.ok ? styles.resultat : styles.feilTekst}
					>
						{`${kjopIgjenMelding(resultat.utfall)} (ordre ${resultat.ordreId.slice(0, 8)}…)`}
					</Text>
					{resultat.utfall.ok && resultat.utfall.lagt > 0 ? (
						<View style={styles.resultatKnapp}>
							<Knapp
								tittel="Se kurven"
								onPress={() => router.push("/kurv")}
								tilgjengelighetEtikett="Gå til handlekurven"
							/>
						</View>
					) : null}
				</Kort>
			) : null}

			{laster ? (
				<Text style={styles.status}>Laster…</Text>
			) : ordrer.length === 0 ? (
				<Kort style={styles.tomKort}>
					<Text style={styles.tomTittel}>Ingen ordrer ennå</Text>
					<Text style={styles.tomTekst}>
						Når du handler, samles ordrene dine her med status og beløp.
					</Text>
					<View style={styles.resultatKnapp}>
						<Knapp
							tittel="Gå til butikken"
							onPress={() => router.push("/katalog")}
						/>
					</View>
				</Kort>
			) : (
				<Kort style={styles.listeKort}>
					{ordrer.map((o) => (
						<OrdreRad
							key={o.id}
							ordre={o}
							travel={travelOrdre === o.id}
							onKjopIgjen={() => void kjopIgjenTrykk(o.id)}
						/>
					))}
				</Kort>
			)}
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	ingress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	feil: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.error,
		marginBottom: 12,
	},
	resultatKort: {
		marginBottom: 16,
	},
	resultat: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	feilTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.error,
	},
	resultatKnapp: {
		marginTop: 12,
	},
	status: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	tomKort: {
		alignItems: "flex-start",
	},
	tomTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	tomTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	listeKort: {
		padding: 0,
	},
	ordreRad: {
		paddingHorizontal: 16,
		paddingVertical: 12,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	ordreTopp: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		marginBottom: 4,
	},
	ordreTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
		flexShrink: 1,
		marginRight: 8,
	},
	ordreDetalj: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	ordreKnapp: {
		alignItems: "flex-start",
	},
});
