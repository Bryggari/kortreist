import type { Database } from "@kortreist/core/db.types";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// Rad-typen er generert fra RPC-signaturen (db.types, §18.4-G4) —
// aldri en håndskrevet parallell modell.
type RuteRad =
	Database["public"]["Functions"]["min_plukkrute"]["Returns"][number];

type BekreftResultat = {
	auto_anvendt: boolean;
	havnet_i_unntaksko: boolean;
	unntak_id?: string;
	grunn?: string;
	levering_id?: string;
	sporingspost_id?: string;
	sekvens?: number;
};

const STATUS_ETIKETT: Record<string, string> = {
	betalt: "Betalt",
	plukket: "Plukket",
	levert: "Levert",
};

export default function SjaforSkjerm() {
	const [rader, setRader] = useState<RuteRad[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [bekrefterId, setBekrefterId] = useState<string | null>(null);
	const [varsel, setVarsel] = useState<string | null>(null);
	const [bekreftelse, setBekreftelse] = useState<string | null>(null);

	const lastRute = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}
		const { data, error } = await supabase.rpc("min_plukkrute");
		setLaster(false);
		if (error) {
			setFeil(
				`Kunne ikke laste rute: ${error.message}. Trykk Prøv igjen, eller logg ut og inn dersom feilen vedvarer.`,
			);
			return;
		}
		setRader((data as unknown as RuteRad[]) ?? []);
	}, []);

	useEffect(() => {
		void lastRute();
	}, [lastRute]);

	async function bekreftLevert(rad: RuteRad) {
		setBekrefterId(rad.ordre_id);
		setFeil(null);
		setVarsel(null);
		setBekreftelse(null);
		const { data, error } = await supabase.rpc("sjafor_bekreft_levering", {
			p_ordre_id: rad.ordre_id,
			p_parti_id: rad.parti_id,
			p_bekreftelse: "QR_skann",
		});
		setBekrefterId(null);
		if (error) {
			setFeil(
				`Kunne ikke bekrefte levering: ${error.message}. Prøv igjen, eller kontakt support.`,
			);
			return;
		}
		const svar = data as BekreftResultat;
		if (svar.havnet_i_unntaksko) {
			setVarsel(
				`Ordre var ${svar.grunn ?? "endret"} — bekreftelsen er sendt til manuell avstemming.`,
			);
		} else {
			setBekreftelse(`Levering bekreftet (sekvens ${svar.sekvens ?? "?"}).`);
		}
		void lastRute();
	}

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Min rute</Text>
			<Text style={styles.undertittel}>
				{laster
					? "Laster..."
					: `${rader.length} ordre${rader.length === 1 ? "" : "r"} å bekrefte`}
			</Text>

			{bekreftelse ? (
				<Text style={styles.bekreftelse}>{bekreftelse}</Text>
			) : null}

			{varsel ? <Text style={styles.varsel}>{varsel}</Text> : null}

			{feil ? (
				<View>
					<Text style={styles.feil}>{feil}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={() => void lastRute()}
							fullbredde
						/>
					</View>
				</View>
			) : null}

			{!laster && rader.length === 0 && !feil ? (
				<Text style={styles.tom}>
					Ingen ordrer i ruten din nå. Sjekk igjen senere.
				</Text>
			) : null}

			{rader.map((rad) => {
				const knappInaktiv = bekrefterId === rad.ordre_id;
				return (
					<Kort
						key={`${rad.ordre_id}-${rad.parti_id}`}
						style={styles.ordreKort}
					>
						<View style={styles.ordreRad}>
							<Text style={styles.ordreEtikett}>Ordre</Text>
							<Text style={styles.ordreVerdiSmall}>{rad.ordre_id}</Text>
						</View>
						<View style={styles.ordreRad}>
							<Text style={styles.ordreEtikett}>Parti</Text>
							<Text style={styles.ordreVerdiSmall}>{rad.parti_id}</Text>
						</View>
						<View style={styles.ordreRad}>
							<Text style={styles.ordreEtikett}>Status</Text>
							<Text style={styles.ordreVerdi}>
								{STATUS_ETIKETT[rad.status] ?? rad.status}
							</Text>
						</View>

						<View style={styles.stortBekreftHolder}>
							<Knapp
								tittel={knappInaktiv ? "Bekrefter..." : "Bekreft levert"}
								onPress={() => void bekreftLevert(rad)}
								disabled={knappInaktiv}
								fullbredde
							/>
						</View>
					</Kort>
				);
			})}
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	undertittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	bekreftelse: {
		marginTop: 8,
		marginBottom: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.success,
		fontWeight: theme.font.weight.semibold,
	},
	varsel: {
		marginTop: 8,
		marginBottom: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.warning,
		fontWeight: theme.font.weight.semibold,
	},
	feil: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	tom: {
		marginTop: 24,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	ordreKort: {
		marginTop: 12,
	},
	ordreRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	ordreEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	ordreVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.semibold,
	},
	ordreVerdiSmall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
	},
	knapprad: {
		marginTop: 12,
	},
	// Sjåfør: store bekreft-knapper (≥56 px). Knapp har minHeight 44 → forsterk her.
	stortBekreftHolder: {
		marginTop: 16,
		minHeight: 56,
	},
});
