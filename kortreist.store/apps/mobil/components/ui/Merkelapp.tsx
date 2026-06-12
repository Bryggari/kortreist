// Merkelapp — liten pill for klasse 2 / rabatt / verifisert / advarsel /
// nøytral / proveny (MOB-T05: native paritet med web Merkelapp-tonene).

import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Variant =
	| "klasse2"
	| "rabatt"
	| "verifisert"
	| "advarsel"
	| "noytral"
	| "proveny";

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
		case "noytral":
			return { bg: theme.color.subtle, fg: theme.color.textSecondary };
		case "proveny":
			// Paritet med web-tonen `bg-accent/12 text-accent-pressed`:
			// 12 % alfa (0x1F) lagt på token-fargen — theme er fortsatt eneste
			// fargekilde (ingen rå fargeverdi her).
			return {
				bg: `${theme.color.accent}1F`,
				fg: theme.color.accentPressed,
			};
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
