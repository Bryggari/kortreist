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
	holdbarhet: string | null;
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

// Normaliser kvalitetsklasse: DB har historisk '1_kurant'/'2_ukurant', nyere A/B/E.
function normalisertKlasse(klasse: string): "A" | "B" | "E" | "annet" {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return "annet";
}

const KATEGORI_ETIKETT: Record<string, string> = {
	gronnsaker: "Grønnsaker",
	frukt_baer: "Frukt & bær",
	egg: "Egg",
	honning: "Honning",
	fisk_sjomat: "Fisk & sjømat",
	kjott: "Kjøtt",
	meieri_ost: "Meieri & ost",
	bakst_korn: "Bakst & korn",
	syltetoy_konserves: "Syltetøy & konserves",
	drikke: "Drikke",
	palegg_spekevarer: "Pålegg & spekevarer",
	urter_krydder: "Urter & krydder",
	reddet_mat: "Reddet mat",
};

function kategoriEtikett(slug: string): string {
	return KATEGORI_ETIKETT[slug] ?? slug;
}

function erUtlopt(p: PartiRad): boolean {
	if (!p.holdbarhet) return false;
	const d = Date.parse(p.holdbarhet);
	if (Number.isNaN(d)) return false;
	return d < Date.now() - 24 * 60 * 60 * 1000; // utløpt = holdbarhetsdato passert
}

type StatusFilter = "alle" | "aktive" | "utlopt" | "utsolgt" | "levert";
type KlasseFilter = "alle" | "A" | "B" | "E";

// Batch-størrelse for rendering — holder lista navigerbar ved 200+ partier.
const SIDE_STORRELSE = 30;

export default function PartiListe() {
	const [partier, setPartier] = useState<PartiRad[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [sok, setSok] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("aktive");
	const [kategoriFilter, setKategoriFilter] = useState<string>("alle");
	const [klasseFilter, setKlasseFilter] = useState<KlasseFilter>("alle");
	const [visAntall, setVisAntall] = useState(SIDE_STORRELSE);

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
				"id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, status, sporings_id, merking_navn, holdbarhet, opprettet, produkt:produkt_id (navn, kategori)",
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

	// Nullstill batch-grensen når søk eller filter endres, så lista starter på topp.
	function settSok(verdi: string) {
		setSok(verdi);
		setVisAntall(SIDE_STORRELSE);
	}
	function settStatusFilter(verdi: StatusFilter) {
		setStatusFilter(verdi);
		setVisAntall(SIDE_STORRELSE);
	}
	function settKategoriFilter(verdi: string) {
		setKategoriFilter(verdi);
		setVisAntall(SIDE_STORRELSE);
	}
	function settKlasseFilter(verdi: KlasseFilter) {
		setKlasseFilter(verdi);
		setVisAntall(SIDE_STORRELSE);
	}

	// Kategorier som faktisk finnes blant bondens partier.
	const kategorier = useMemo(() => {
		const sett = new Set<string>();
		for (const p of partier) {
			if (p.produkt?.kategori) sett.add(p.produkt.kategori);
		}
		return [...sett].sort((a, b) =>
			kategoriEtikett(a).localeCompare(kategoriEtikett(b), "nb"),
		);
	}, [partier]);

	const filtrert = useMemo(() => {
		const sokLav = sok.trim().toLowerCase();
		return partier.filter((p) => {
			if (sokLav.length > 0) {
				const navn = (p.produkt?.navn ?? p.merking_navn ?? "").toLowerCase();
				if (!navn.includes(sokLav)) return false;
			}
			if (kategoriFilter !== "alle" && p.produkt?.kategori !== kategoriFilter) {
				return false;
			}
			if (
				klasseFilter !== "alle" &&
				normalisertKlasse(p.kvalitetsklasse) !== klasseFilter
			) {
				return false;
			}
			if (statusFilter === "aktive") {
				return (
					(p.status === "pakket" || p.status === "i_transport") && !erUtlopt(p)
				);
			}
			if (statusFilter === "utlopt") return erUtlopt(p);
			if (statusFilter === "utsolgt") return p.status === "utsolgt";
			if (statusFilter === "levert") return p.status === "levert";
			return true;
		});
	}, [partier, sok, statusFilter, kategoriFilter, klasseFilter]);

	const synlige = filtrert.slice(0, visAntall);

	const statusFiltere: { key: StatusFilter; etikett: string }[] = [
		{ key: "aktive", etikett: "Aktive" },
		{ key: "utlopt", etikett: "Utløpt" },
		{ key: "utsolgt", etikett: "Utsolgt" },
		{ key: "levert", etikett: "Levert" },
		{ key: "alle", etikett: "Alle" },
	];

	const klasseFiltere: { key: KlasseFilter; etikett: string }[] = [
		{ key: "alle", etikett: "Alle" },
		{ key: "A", etikett: "A (Prima)" },
		{ key: "B", etikett: "B (Avvik)" },
		{ key: "E", etikett: "E (Reddet)" },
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
				onChangeText={settSok}
				placeholder="Produktnavn"
				autoCapitalize="none"
			/>

			<Text style={styles.filterEtikett}>Status</Text>
			<View style={styles.filterRad}>
				{statusFiltere.map((f) => (
					<FilterChip
						key={f.key}
						etikett={f.etikett}
						aktiv={statusFilter === f.key}
						onPress={() => settStatusFilter(f.key)}
					/>
				))}
			</View>

			{kategorier.length > 1 ? (
				<View>
					<Text style={styles.filterEtikett}>Kategori</Text>
					<View style={styles.filterRad}>
						<FilterChip
							etikett="Alle"
							aktiv={kategoriFilter === "alle"}
							onPress={() => settKategoriFilter("alle")}
						/>
						{kategorier.map((k) => (
							<FilterChip
								key={k}
								etikett={kategoriEtikett(k)}
								aktiv={kategoriFilter === k}
								onPress={() => settKategoriFilter(k)}
							/>
						))}
					</View>
				</View>
			) : null}

			<Text style={styles.filterEtikett}>Kvalitetsklasse</Text>
			<View style={styles.filterRad}>
				{klasseFiltere.map((f) => (
					<FilterChip
						key={f.key}
						etikett={f.etikett}
						aktiv={klasseFilter === f.key}
						onPress={() => settKlasseFilter(f.key)}
					/>
				))}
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

			{synlige.map((p) => (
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

			{filtrert.length > synlige.length ? (
				<View style={styles.knapprad}>
					<Knapp
						tittel={`Vis flere (${filtrert.length - synlige.length} igjen)`}
						variant="sekundaer"
						onPress={() => setVisAntall((n) => n + SIDE_STORRELSE)}
						fullbredde
					/>
				</View>
			) : null}
		</SkjermSkall>
	);
}

function FilterChip({
	etikett,
	aktiv,
	onPress,
}: {
	etikett: string;
	aktiv: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityState={{ selected: aktiv }}
			accessibilityLabel={`Filter ${etikett}`}
			style={[styles.filterChip, aktiv ? styles.filterChipAktiv : null]}
		>
			<Text
				style={[
					styles.filterChipTekst,
					aktiv ? styles.filterChipTekstAktiv : null,
				]}
			>
				{etikett}
			</Text>
		</Pressable>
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
	filterEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textSecondary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
		marginTop: 8,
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
