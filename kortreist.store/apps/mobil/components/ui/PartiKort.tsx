// PartiKort — varekort i mobil-katalogen (MOB-T05): native paritet med web
// PartiKort (WEB-T05/T27/T42) og design-kanon §5 (B2C, proveny-forward).
// ALLE viste tall er FERDIGBEREGNET i core (spec/07 §P2): prisInklMva,
// enhetspris, jamforpris, kjopbarMengde, rabattProsent — kortet regner ikke
// selv. Avstand kommer ferdigberegnet fra call-site (core avstandKm over
// valgt nedslagsfelt, T06) og vises kun når den finnes (ærlig — aldri
// gjettet). Lenken bærer kanonisk parti_id (/vare/<parti.id>, §P4/MOB-T02).
// INGEN «Legg i handlekurv» på listekortet (M3-T03-regelen består).
// Trykkrespons: token-styrt Animated-skala via varighet() — reduced-motion-
// håndtert (skalar 0 → 0 ms). Touch-target ≥ theme.touchTargetMin (44).

import {
	type BeriketParti,
	KLASSE_ETIKETT,
	type Kvalitetsklasse,
	kjopbarMengde,
	prisInklMva,
	rabattProsent,
} from "@kortreist/core/domene";
import { enhetspris, jamforpris, mengde } from "@kortreist/core/format";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
	Animated,
	Image,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useReducedMotion, varighet } from "../../lib/motion";
import { hentBilde } from "../../lib/pexels";
import { theme } from "../../theme";
import { Kort } from "./Kort";
import { Merkelapp } from "./Merkelapp";
import { ProvenyBadge } from "./ProvenyBadge";

// Klasse 2 / B / E er ukurant-/reddet-klasser (fremhevet tone); 1/A nøytral.
// Samme tone-mapping som web PartiKort (KLASSE_TONE).
const KLASSE_TONE: Record<Kvalitetsklasse, "klasse2" | "noytral"> = {
	"1_kurant": "noytral",
	"2_ukurant": "klasse2",
	A: "noytral",
	B: "klasse2",
	E: "klasse2",
};

// Avstand i km med ÉN desimal, nb-NO — identisk format som web PartiKort
// (KM_FORMAT, WEB-T27 §4.1: «hentested + avstand fra kjøper»).
const KM_FORMAT = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});

type Props = {
	b: BeriketParti;
	/** Avstand kjøper→hentested i km (core avstandKm). Utelatt/null = vises ikke. */
	avstandKm?: number | null;
};

export function PartiKort({ b, avstandKm }: Props) {
	const { parti, produkt, produsent } = b;

	// Core-beregnede verdier (§P2) — kortet viser, regner ikke.
	const ledig = kjopbarMengde(parti);
	const utsolgt = ledig <= 0 || parti.status === "utsolgt";
	const rabatt = rabattProsent(parti);
	const pris = prisInklMva(parti.pris_grunnlag);

	// Selgerlinje (WEB-T42, angrl. § 9 a (1) b): «(næringsdrivende)» KUN på
	// grunnlag av lagret egenerklæring — samme regel og tekst som web.
	const selgerTekst =
		parti.selger_av_rekord === "kortreist"
			? "Selges av Kortreist (næringsdrivende)"
			: `Selges av ${produsent.navn}${produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;
	const stedOgRegion = [produsent.sted, produsent.region]
		.filter(Boolean)
		.join(", ");

	// Hentested + avstand på ÉN linje — samme sammensetting som web.
	const henteTekst = [
		parti.hentested ? `Henting: ${parti.hentested}` : null,
		avstandKm != null ? `${KM_FORMAT.format(avstandKm)} km fra deg` : null,
	]
		.filter(Boolean)
		.join(" · ");

	// Bilde: ekte produktbilde når satt; ellers Pexels-illustrasjon (eksisterende
	// mobil-fallback). Tom streng fra core-read-modellen = ikke satt.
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
	const visBildeUrl = produkt.bilde_url || pexelsBilde;

	// Token-styrt trykkrespons (< 400 ms-følelse): kort skala-dipp, multiplisert
	// med reduced-motion-skalar (0 → ingen bevegelse).
	const reduced = useReducedMotion();
	const skala = useRef(new Animated.Value(1)).current;
	const trykk = (til: number) => {
		Animated.timing(skala, {
			toValue: til,
			duration: varighet(theme.motion.duration.fast, reduced),
			useNativeDriver: true,
		}).start();
	};

	return (
		<Pressable
			onPress={() => router.push(`/vare/${parti.id}`)}
			onPressIn={() => trykk(0.98)}
			onPressOut={() => trykk(1)}
			accessibilityRole="button"
			accessibilityLabel={`Åpne ${produkt.navn}`}
			style={styles.trykkflate}
		>
			<Animated.View style={{ transform: [{ scale: skala }] }}>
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
							<Text style={styles.bildePlaceholderTekst}>
								Illustrasjonsfoto
							</Text>
						</View>
					)}

					<View style={styles.merkerad}>
						<Merkelapp
							tekst={KLASSE_ETIKETT[parti.kvalitetsklasse]}
							variant={KLASSE_TONE[parti.kvalitetsklasse]}
						/>
						{rabatt ? (
							<Merkelapp tekst={`−${rabatt} %`} variant="rabatt" />
						) : null}
						{utsolgt ? <Merkelapp tekst="Utsolgt" variant="advarsel" /> : null}
					</View>

					<Text style={styles.selgerLinje}>
						{`${selgerTekst}${stedOgRegion ? ` · ${stedOgRegion}` : ""}`}
					</Text>

					<Text style={styles.tittel}>{produkt.navn}</Text>

					<ProvenyBadge andel={parti.proveny_andel} />

					{henteTekst ? (
						<Text style={styles.henteLinje}>{henteTekst}</Text>
					) : null}

					{/* Tilgjengelig — utregnet i core (kjopbarMengde, §4.1). */}
					<Text style={styles.tilgjengeligLinje}>
						{utsolgt
							? "Utsolgt"
							: `${mengde(ledig, produkt.enhet)} tilgjengelig`}
					</Text>

					<View style={styles.prisRad}>
						<View>
							<Text style={styles.pris}>{enhetspris(pris, produkt.enhet)}</Text>
							{rabatt && parti.ordinaer_pris ? (
								<Text style={styles.forPris}>
									{enhetspris(prisInklMva(parti.ordinaer_pris), produkt.enhet)}
								</Text>
							) : null}
							<Text style={styles.jamforLinje}>
								{`Enhetspris ${jamforpris(pris, produkt.enhet)} · inkl. mva`}
							</Text>
						</View>
					</View>
				</Kort>
			</Animated.View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	trykkflate: {
		marginTop: 12,
		minHeight: theme.touchTargetMin,
	},
	bilde: {
		width: "100%",
		aspectRatio: 4 / 3,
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
	merkerad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginBottom: 8,
	},
	selgerLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 4,
	},
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	henteLinje: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	tilgjengeligLinje: {
		marginTop: 4,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	prisRad: {
		flexDirection: "row",
		alignItems: "flex-end",
		justifyContent: "space-between",
		marginTop: 8,
	},
	pris: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	forPris: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
		textDecorationLine: "line-through",
	},
	jamforLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
		marginTop: 2,
	},
});
