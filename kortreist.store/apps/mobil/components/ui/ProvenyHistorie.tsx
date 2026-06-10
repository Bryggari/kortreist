// ProvenyHistorie — stort produsentbilde + navn + sted + historie.
// Serif-tittel (theme.font.serif), body i sans. Placeholder hvis bilde mangler.

import { Image, StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Props = {
	produsentNavn: string;
	sted?: string;
	historie?: string;
	bildeUrl?: string;
};

export function ProvenyHistorie({
	produsentNavn,
	sted,
	historie,
	bildeUrl,
}: Props) {
	return (
		<View style={styles.holder}>
			{bildeUrl ? (
				<Image
					source={{ uri: bildeUrl }}
					style={styles.bilde}
					resizeMode="cover"
					accessibilityLabel={`Bilde av ${produsentNavn}`}
				/>
			) : (
				<View style={[styles.bilde, styles.bildePlaceholder]}>
					<Text style={[styles.placeholderTekst]}>{produsentNavn}</Text>
				</View>
			)}

			<View style={styles.tekstHolder}>
				<Text style={[styles.produsent, { color: theme.color.textPrimary }]}>
					{produsentNavn}
				</Text>
				{sted ? (
					<Text style={[styles.sted, { color: theme.color.textSecondary }]}>
						{sted}
					</Text>
				) : null}
				{historie ? (
					<Text style={[styles.historie, { color: theme.color.textPrimary }]}>
						{historie}
					</Text>
				) : null}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	holder: {
		marginBottom: 12,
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
		marginBottom: 2,
	},
	sted: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		marginBottom: 8,
	},
	historie: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
	},
});
