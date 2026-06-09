import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../../components/ui/Knapp";
import { Kort } from "../../../components/ui/Kort";
import { Merkelapp } from "../../../components/ui/Merkelapp";
import { SkjermSkall } from "../../../components/ui/SkjermSkall";
import { TekstFelt } from "../../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../../lib/auth";
import { supabase } from "../../../lib/supabase";
import { theme } from "../../../theme";

type PartiRad = {
	id: string;
	produkt_id: string;
	kvalitetsklasse: string;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	status: string;
	sporings_id: string;
	merking_navn: string | null;
	opprettet: string;
	produkt: { navn: string; kategori: string } | null;
};

const STATUS_ETIKETT: Record<string, string> = {
	pakket: "Pakket",
	i_transport: "I transport",
	levert: "Levert",
	utsolgt: "Utsolgt",
	kassert: "Kassert",
};

function klasseEtikett(klasse: string): string {
	if (klasse === "A" || klasse === "1_kurant") return "A (førsteklasses)";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E (Reddet)";
	return klasse;
}

type StatusFilter = "alle" | "aktive" | "utsolgt" | "levert";

export default function PartiListe() {
	const [partier, setPartier] = useState<PartiRad[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [sok, setSok] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("aktive");

	const lastPartier = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}
		const { data, error } = await supabase
			.from("parti")
			.select(
				"id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, status, sporings_id, merking_navn, opprettet, produkt:produkt_id (navn, kategori)",
			)
			.order("opprettet", { ascending: false });
		setLaster(false);
		if (error) {
			setFeil(
				`Kunne ikke laste partier: ${error.message}. Trykk Prøv igjen, eller logg ut og inn dersom feilen vedvarer.`,
			);
			return;
		}
		setPartier((data as unknown as PartiRad[]) ?? []);
	}, []);

	function prøvIgjen() {
		void lastPartier();
	}

	useEffect(() => {
		void lastPartier();
	}, [lastPartier]);

	const filtrert = useMemo(() => {
		const sokLav = sok.trim().toLowerCase();
		return partier.filter((p) => {
			if (sokLav.length > 0) {
				const navn = (p.produkt?.navn ?? p.merking_navn ?? "").toLowerCase();
				if (!navn.includes(sokLav)) return false;
			}
			if (statusFilter === "aktive") {
				return p.status === "pakket" || p.status === "i_transport";
			}
			if (statusFilter === "utsolgt") return p.status === "utsolgt";
			if (statusFilter === "levert") return p.status === "levert";
			return true;
		});
	}, [partier, sok, statusFilter]);

	const filtere: { key: StatusFilter; etikett: string }[] = [
		{ key: "aktive", etikett: "Aktive" },
		{ key: "utsolgt", etikett: "Utsolgt" },
		{ key: "levert", etikett: "Levert" },
		{ key: "alle", etikett: "Alle" },
	];

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Mine partier</Text>
			<Text style={styles.undertittel}>
				{laster
					? "Laster..."
					: `${filtrert.length} av ${partier.length} parti${
							partier.length === 1 ? "" : "er"
						}`}
			</Text>

			<View style={styles.knapprad}>
				<Knapp
					tittel="Nytt parti"
					onPress={() => router.push("/bonde/parti/ny")}
					fullbredde
				/>
			</View>

			<TekstFelt
				etikett="Søk i mine partier"
				value={sok}
				onChangeText={setSok}
				placeholder="Produktnavn"
				autoCapitalize="none"
			/>

			<View style={styles.filterRad}>
				{filtere.map((f) => {
					const aktiv = statusFilter === f.key;
					return (
						<Pressable
							key={f.key}
							onPress={() => setStatusFilter(f.key)}
							accessibilityRole="button"
							accessibilityLabel={`Filter ${f.etikett}`}
							style={[styles.filterChip, aktiv ? styles.filterChipAktiv : null]}
						>
							<Text
								style={[
									styles.filterChipTekst,
									aktiv ? styles.filterChipTekstAktiv : null,
								]}
							>
								{f.etikett}
							</Text>
						</Pressable>
					);
				})}
			</View>

			{feil ? (
				<View>
					<Text style={styles.feil}>{feil}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={prøvIgjen}
							fullbredde
						/>
					</View>
				</View>
			) : null}

			{!laster && filtrert.length === 0 && !feil ? (
				<Text style={styles.tom}>
					{partier.length === 0
						? "Du har ingen partier ennå. Opprett et nytt for å pakke og signere."
						: "Ingen partier matcher søket eller filteret."}
				</Text>
			) : null}

			{filtrert.map((p) => (
				<Kort key={p.id} style={styles.partiKort}>
					<View style={styles.kortHeader}>
						<Text style={styles.partiNavn}>
							{p.produkt?.navn ?? p.merking_navn ?? "Ukjent produkt"}
						</Text>
						{p.kvalitetsklasse === "2_ukurant" ? (
							<Merkelapp tekst="Klasse 2" variant="klasse2" />
						) : null}
					</View>
					<View style={styles.partiRad}>
						<Text style={styles.partiEtikett}>Mengde</Text>
						<Text style={styles.partiVerdi}>
							{Number(p.mengde_tilgjengelig).toFixed(3)}
							{p.mengde_reservert > 0
								? ` (reservert ${Number(p.mengde_reservert).toFixed(3)})`
								: ""}
						</Text>
					</View>
					<View style={styles.partiRad}>
						<Text style={styles.partiEtikett}>Klasse</Text>
						<Text style={styles.partiVerdi}>
							{klasseEtikett(p.kvalitetsklasse)}
						</Text>
					</View>
					<View style={styles.partiRad}>
						<Text style={styles.partiEtikett}>Status</Text>
						<Text style={styles.partiVerdi}>
							{STATUS_ETIKETT[p.status] ?? p.status}
						</Text>
					</View>
					<View style={styles.partiRad}>
						<Text style={styles.partiEtikett}>Sporing</Text>
						<Text style={styles.partiSporing}>{p.sporings_id}</Text>
					</View>
				</Kort>
			))}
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
	knapprad: {
		marginTop: 12,
		marginBottom: 8,
	},
	filterRad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginTop: 8,
		marginBottom: 8,
	},
	filterChip: {
		paddingHorizontal: 14,
		paddingVertical: 8,
		borderRadius: theme.radius.lg,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
	},
	filterChipAktiv: {
		backgroundColor: theme.color.primary,
		borderColor: theme.color.primary,
	},
	filterChipTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	filterChipTekstAktiv: {
		color: theme.color.onPrimary,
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
	partiKort: {
		marginTop: 12,
	},
	kortHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		marginBottom: 8,
		gap: 12,
	},
	partiNavn: {
		flex: 1,
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	partiRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	partiEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	partiVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	partiSporing: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
	},
});
