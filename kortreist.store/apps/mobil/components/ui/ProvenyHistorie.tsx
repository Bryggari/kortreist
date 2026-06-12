// ProvenyHistorie — progressiv proveny-avsløring (MOB-T07: native paritet med
// web ProvenyHistorie, funksjonsspec §3.2 / design-kanon maks 2 nivå).
// Nivå 1: produsentfoto + avledet kort_historie (core §18.3-avledning —
// komponenten trunkerer ALDRI selv). Nivå 2: full historie bak «Les hele
// historien»-toggle, KUN når den avledede kortversjonen faktisk er en
// trunkering (samme regel som web: fullTekst !== kortTekst). Seed-foto
// (Pexels, /seed/-sti) merkes som illustrasjonsfoto — aldri presentert som
// ekte gårdsbilde (§4.2b). Serif for navn/historie, sans for UI.
// Props er additive over M3-formen (sporing-skjermen sender produsentNavn/
// sted/historie uten kortHistorie — da vises hele historien i nivå 1).

import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Props = {
	produsentNavn: string;
	sted?: string;
	historie?: string;
	/** Core-avledet kort_historie (§18.3). Uten den vises hele historien. */
	kortHistorie?: string;
	bildeUrl?: string;
	/** Varesiden viser det store produsentbildet i hero — da droppes bildefeltet her. */
	utenBilde?: boolean;
};

export function ProvenyHistorie({
	produsentNavn,
	sted,
	historie,
	kortHistorie,
	bildeUrl,
	utenBilde = false,
}: Props) {
	const [apen, setApen] = useState(false);

	const fullTekst = (historie ?? "").trim();
	const kortTekst = (kortHistorie ?? "").trim() || fullTekst;
	// Nivå 2 finnes kun når den avledede kortversjonen faktisk er en
	// trunkering — ellers er hele historien allerede vist i nivå 1 (web-regel).
	const harNivaaTo = fullTekst !== "" && fullTekst !== kortTekst;
	const erIllustrasjon = !!bildeUrl && bildeUrl.includes("/seed/");

	return (
		<View style={styles.holder}>
			{utenBilde ? null : bildeUrl ? (
				<View style={styles.bildeHolder}>
					<Image
						source={{ uri: bildeUrl }}
						style={styles.bilde}
						resizeMode="cover"
						accessibilityLabel={
							erIllustrasjon
								? `${produsentNavn} (illustrasjonsfoto)`
								: `Bilde av ${produsentNavn}`
						}
					/>
					{erIllustrasjon ? (
						<View style={styles.illustrasjonBadge}>
							<Text style={styles.illustrasjonTekst}>Illustrasjonsfoto</Text>
						</View>
					) : null}
				</View>
			) : (
				<View
					style={[styles.bilde, styles.bildePlaceholder]}
					accessibilityRole="image"
					accessibilityLabel={`${produsentNavn} (illustrasjon)`}
				>
					<Text style={styles.placeholderTekst}>{produsentNavn}</Text>
				</View>
			)}

			<View style={styles.tekstHolder}>
				<Text style={styles.produsent}>{produsentNavn}</Text>
				{sted ? <Text style={styles.sted}>{sted}</Text> : null}
				{fullTekst === "" ? (
					<Text style={styles.tomHistorie}>
						Produsenten har ikke skrevet historien sin ennå.
					</Text>
				) : (
					<>
						<Text style={styles.historie}>{apen ? fullTekst : kortTekst}</Text>
						{harNivaaTo ? (
							<Pressable
								onPress={() => setApen(!apen)}
								style={styles.toggle}
								accessibilityRole="button"
								accessibilityLabel={
									apen ? "Vis mindre av historien" : "Les hele historien"
								}
							>
								<Text style={styles.toggleTekst}>
									{apen ? "Vis mindre" : "Les hele historien"}
								</Text>
							</Pressable>
						) : null}
					</>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	holder: {
		marginBottom: 12,
	},
	bildeHolder: {
		position: "relative",
	},
	bilde: {
		width: "100%",
		aspectRatio: 16 / 9,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
	},
	bildePlaceholder: {
		alignItems: "center",
		justifyContent: "center",
	},
	illustrasjonBadge: {
		position: "absolute",
		bottom: 8,
		left: 8,
		backgroundColor: theme.color.overlay,
		paddingHorizontal: 8,
		paddingVertical: 4,
		borderRadius: theme.radius.sm,
	},
	illustrasjonTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.onPrimary,
	},
	placeholderTekst: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		color: theme.color.textSecondary,
	},
	tekstHolder: {
		marginTop: 12,
	},
	produsent: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 2,
	},
	sted: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	historie: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
	},
	tomHistorie: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textTertiary,
	},
	toggle: {
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
		alignSelf: "flex-start",
	},
	toggleTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
});
