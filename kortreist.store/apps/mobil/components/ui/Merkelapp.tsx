// Merkelapp — liten pill for klasse 2 / rabatt / verifisert / advarsel.

import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Variant = "klasse2" | "rabatt" | "verifisert" | "advarsel";

type Props = {
	tekst: string;
	variant: Variant;
};

export function Merkelapp({ tekst, variant }: Props) {
	const farger = farger_for(variant);
	return (
		<View
			style={[styles.pill, { backgroundColor: farger.bg }]}
			accessibilityRole="text"
		>
			<Text style={[styles.tekst, { color: farger.fg }]}>{tekst}</Text>
		</View>
	);
}

function farger_for(variant: Variant): { bg: string; fg: string } {
	switch (variant) {
		case "klasse2":
			return {
				bg: theme.color.badgeKlasse2Bg,
				fg: theme.color.badgeKlasse2Text,
			};
		case "rabatt":
			return { bg: theme.color.success, fg: theme.color.onPrimary };
		case "verifisert":
			return {
				bg: theme.color.verifisertBg,
				fg: theme.color.verifisertText,
			};
		case "advarsel":
			return { bg: theme.color.warning, fg: theme.color.onPrimary };
	}
}

const styles = StyleSheet.create({
	pill: {
		alignSelf: "flex-start",
		borderRadius: theme.radius.pill,
		paddingHorizontal: 10,
		paddingVertical: 4,
	},
	tekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
	},
});
