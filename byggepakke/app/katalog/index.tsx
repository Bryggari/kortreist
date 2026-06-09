// app/katalog/index.tsx — Handle-skjerm (M3-T03)
// Tittel «Handle», underoverskrift «Kategorier». Søkefelt. 13 kategori-seksjoner
// med norske etiketter. Grupper på PRODUKT (ikke parti). Tap → /vare/[produkt_id].
// INGEN «Legg i handlekurv» på listekortet.
// Spec-kilder: Kortreist_Sprak_og_UX_spec.md §1+§2, byggebrief §2.B.2, ordrer/M3-T03.md.

import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Image,
	Pressable,
	StyleSheet,
	Text,
	View,
	type ViewStyle,
} from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../lib/auth";
import { hentBilde } from "../../lib/pexels";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// 13 kanoniske kategorier i visningsrekkefølge (Sprak_og_UX_spec.md §2).
const KATEGORI_REKKEFOLGE: { nokkel: string; etikett: string }[] = [
	{ nokkel: "gronnsaker", etikett: "Grønnsaker" },
	{ nokkel: "frukt_baer", etikett: "Frukt & bær" },
	{ nokkel: "egg", etikett: "Egg" },
	{ nokkel: "honning", etikett: "Honning" },
	{ nokkel: "fisk_sjomat", etikett: "Fisk & sjømat" },
	{ nokkel: "kjott", etikett: "Kjøtt" },
	{ nokkel: "meieri_ost", etikett: "Meieri & ost" },
	{ nokkel: "bakst_korn", etikett: "Bakst & korn" },
	{ nokkel: "syltetoy_konserves", etikett: "Syltetøy & konserves" },
	{ nokkel: "drikke", etikett: "Drikke" },
	{ nokkel: "palegg_spekevarer", etikett: "Pålegg & spekevarer" },
	{ nokkel: "urter_krydder", etikett: "Urter & krydder" },
	{ nokkel: "reddet_mat", etikett: "Reddet mat" },
];

type ProduktRad = {
	id: string;
	navn: string;
	kategori: string;
	enhet: string;
	bilde_url: string | null;
	produsent: {
		id: string;
		navn: string;
		reko_ring: string | null;
	} | null;
};

type PartiRad = {
	id: string;
	produkt_id: string;
	kvalitetsklasse: string;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	pris_grunnlag: number | null;
};

type ProduktVisning = {
	produkt: ProduktRad;
	fraPris: number | null;
	totaltLedig: number;
	harReddet: boolean;
};

function formaterPris(verdi: number | null): string {
	if (verdi === null) return "—";
	return `${Number(verdi).toFixed(2).replace(".", ",")} kr`;
}

export default function HandleSkjerm() {
	const [produkter, setProdukter] = useState<ProduktRad[]>([]);
	const [partier, setPartier] = useState<PartiRad[]>([]);
	const [sok, setSok] = useState("");
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);

	const lastHandle = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}

		// Hent alle produkter med produsent. RLS-policy produkt_select_offentlig_katalog
		// (migr. 0006) tillater forbruker SELECT på tvers av produsenter.
		const { data: produktData, error: produktFeil } = await supabase
			.from("produkt")
			.select(
				"id, navn, kategori, enhet, bilde_url, " +
					"produsent:produsent_id (id, navn, reko_ring)",
			)
			.order("navn", { ascending: true });

		if (produktFeil) {
			setLaster(false);
			setFeil(
				`Kunne ikke laste varer: ${produktFeil.message}. Trykk Prøv igjen.`,
			);
			return;
		}

		// Hent alle partier i pakket-status med ledig mengde for å beregne fra-pris,
		// status og «Reddet»-merke. RLS-policy parti_select_offentlig_katalog
		// (migr. 0006) viser kun pakkede partier med ledig mengde.
		const { data: partiData, error: partiFeil } = await supabase
			.from("parti")
			.select(
				"id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, pris_grunnlag",
			)
			.eq("status", "pakket");

		setLaster(false);
		if (partiFeil) {
			setFeil(
				`Kunne ikke laste partier: ${partiFeil.message}. Trykk Prøv igjen.`,
			);
			return;
		}

		setProdukter((produktData as unknown as ProduktRad[]) ?? []);
		setPartier((partiData as unknown as PartiRad[]) ?? []);
	}, []);

	useEffect(() => {
		void lastHandle();
	}, [lastHandle]);

	// Aggreger pr. produkt: laveste pris, total ledig mengde og om noen er reddet.
	const produktVisning = useMemo<Map<string, ProduktVisning>>(() => {
		const kart = new Map<string, ProduktVisning>();
		for (const p of produkter) {
			kart.set(p.id, {
				produkt: p,
				fraPris: null,
				totaltLedig: 0,
				harReddet: false,
			});
		}
		for (const parti of partier) {
			const visning = kart.get(parti.produkt_id);
			if (!visning) continue;
			const ledig =
				Number(parti.mengde_tilgjengelig) - Number(parti.mengde_reservert ?? 0);
			if (ledig > 0) {
				visning.totaltLedig += ledig;
			}
			if (parti.pris_grunnlag !== null) {
				const pris = Number(parti.pris_grunnlag);
				if (visning.fraPris === null || pris < visning.fraPris) {
					visning.fraPris = pris;
				}
			}
			if (
				parti.kvalitetsklasse === "E" ||
				parti.kvalitetsklasse === "2_ukurant"
			) {
				visning.harReddet = true;
			}
		}
		return kart;
	}, [produkter, partier]);

	// Filtrer på søketekst (produktnavn ILIKE) og grupper pr. kategori.
	const grupper = useMemo<Map<string, ProduktVisning[]>>(() => {
		const sokLav = sok.trim().toLowerCase();
		const ut = new Map<string, ProduktVisning[]>();
		for (const k of KATEGORI_REKKEFOLGE) {
			ut.set(k.nokkel, []);
		}
		for (const visning of produktVisning.values()) {
			if (sokLav.length > 0) {
				if (!visning.produkt.navn.toLowerCase().includes(sokLav)) continue;
			}
			const liste = ut.get(visning.produkt.kategori);
			if (liste) liste.push(visning);
		}
		// Sorter hver gruppe alfabetisk på produktnavn.
		for (const liste of ut.values()) {
			liste.sort((a, b) =>
				a.produkt.navn.localeCompare(b.produkt.navn, "nb-NO"),
			);
		}
		return ut;
	}, [produktVisning, sok]);

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Handle</Text>
			<Text style={styles.undertittel}>Kategorier</Text>

			<View style={styles.sokRad}>
				<TekstFelt
					etikett="Søk i varer"
					placeholder="F.eks. egg, gulrot, fisk..."
					value={sok}
					onChangeText={setSok}
					autoCapitalize="none"
					autoCorrect={false}
				/>
			</View>

			<View style={styles.handlinger}>
				<Knapp
					tittel="Til handlekurv"
					variant="sekundaer"
					onPress={() => router.push("/kurv")}
				/>
			</View>

			{feil ? (
				<View>
					<Text style={styles.feil}>{feil}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={() => void lastHandle()}
							fullbredde
						/>
					</View>
				</View>
			) : null}

			{laster ? <Text style={styles.tom}>Laster varer...</Text> : null}

			{!laster && !feil
				? KATEGORI_REKKEFOLGE.map((k) => {
						const liste = grupper.get(k.nokkel) ?? [];
						if (liste.length === 0) return null;
						return (
							<View key={k.nokkel} style={styles.kategoriSeksjon}>
								<Text style={styles.kategoriTittel}>{k.etikett}</Text>
								<Text style={styles.kategoriAntall}>
									{liste.length} {liste.length === 1 ? "vare" : "varer"}
								</Text>
								{liste.map((v) => (
									<ProduktKort key={v.produkt.id} visning={v} />
								))}
							</View>
						);
					})
				: null}

			{!laster && !feil && produkter.length === 0 ? (
				<Text style={styles.tom}>
					Ingen varer i Handle akkurat nå. Sjekk igjen senere.
				</Text>
			) : null}
		</SkjermSkall>
	);
}

function ProduktKort({ visning }: { visning: ProduktVisning }) {
	const { produkt, fraPris, totaltLedig, harReddet } = visning;
	const erUtsolgt = totaltLedig <= 0;
	const faIgjen = !erUtsolgt && totaltLedig < 5;
	const sted = produkt.produsent?.reko_ring ?? null;
	const kategoriEtikett =
		KATEGORI_REKKEFOLGE.find((k) => k.nokkel === produkt.kategori)?.etikett ??
		produkt.kategori;
	const [pexelsBilde, setPexelsBilde] = useState<string | null>(null);

	useEffect(() => {
		if (produkt.bilde_url) return;
		let avbrutt = false;
		void (async () => {
			const url = await hentBilde(produkt.navn);
			if (!avbrutt) setPexelsBilde(url);
		})();
		return () => {
			avbrutt = true;
		};
	}, [produkt.bilde_url, produkt.navn]);

	const visBildeUrl = produkt.bilde_url ?? pexelsBilde;

	return (
		<Pressable
			onPress={() => router.push(`/vare/${produkt.id}`)}
			accessibilityRole="button"
			accessibilityLabel={`Åpne ${produkt.navn}`}
			style={({ pressed }) =>
				[styles.kortHolder, pressed ? styles.kortPressed : null] as ViewStyle[]
			}
		>
			<Kort>
				{visBildeUrl ? (
					<Image
						source={{ uri: visBildeUrl }}
						style={styles.bilde}
						resizeMode="cover"
						accessibilityLabel={`Bilde av ${produkt.navn}`}
					/>
				) : (
					<View style={[styles.bilde, styles.bildePlaceholder]}>
						<Text style={styles.bildePlaceholderTekst}>Illustrasjonsfoto</Text>
					</View>
				)}

				<Text style={styles.produktNavn}>{produkt.navn}</Text>

				<Text style={styles.produsentLinje}>
					{produkt.produsent?.navn ?? "Ukjent produsent"}
					{sted ? ` · ${sted}` : ""}
				</Text>

				<View style={styles.merkerad}>
					<Merkelapp tekst={kategoriEtikett} variant="verifisert" />
					{harReddet ? <Merkelapp tekst="Reddet" variant="klasse2" /> : null}
					{erUtsolgt ? <Merkelapp tekst="Utsolgt" variant="advarsel" /> : null}
					{faIgjen ? <Merkelapp tekst="Få igjen" variant="advarsel" /> : null}
				</View>

				<View style={styles.prisRad}>
					<Text style={styles.fraEtikett}>fra</Text>
					<Text style={styles.fraPris}>{formaterPris(fraPris)}</Text>
					<Text style={styles.enhet}>
						{produkt.enhet ? ` / ${produkt.enhet}` : ""}
					</Text>
				</View>
			</Kort>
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
		fontSize: theme.font.size.h3,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	sokRad: {
		marginBottom: 8,
	},
	handlinger: {
		flexDirection: "row",
		marginBottom: 8,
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
	knapprad: {
		marginTop: 16,
	},
	kategoriSeksjon: {
		marginTop: 24,
	},
	kategoriTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	kategoriAntall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	kortHolder: {
		marginTop: 12,
	},
	kortPressed: {
		opacity: 0.85,
	},
	bilde: {
		width: "100%",
		aspectRatio: 16 / 9,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
		marginBottom: 12,
	},
	bildePlaceholder: {
		alignItems: "center",
		justifyContent: "center",
	},
	bildePlaceholderTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	produktNavn: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	produsentLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	merkerad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginBottom: 8,
	},
	prisRad: {
		flexDirection: "row",
		alignItems: "baseline",
		marginTop: 4,
	},
	fraEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginRight: 4,
	},
	fraPris: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	enhet: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
});
