// Vurdering — snitt + antall (design-kanon §1/§3, native paritet med web
// components/Vurdering.tsx): snittet presenteres først ved ≥5 anmeldelser
// (statistisk ærlig signal); under 5 vises «Få anmeldelser (n)» i stedet.
// Lave snitt (<5,0) skjules ALDRI — tillit > pen profil. Tallformat som web:
// snitt.toFixed(1) + «· n anmeldelser».

import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Props = {
	snitt: number;
	antall: number;
};

/** Terskel for å vise snitt (design-kanon §1: «≥5 vist»). */
export const SNITT_VISES_FRA = 5;

export function Vurdering({ snitt, antall }: Props) {
	if (antall < SNITT_VISES_FRA) {
		return (
			<View style={styles.rad}>
				<Text
					style={[styles.fåAnmeldelser, { color: theme.color.textSecondary }]}
					accessibilityLabel={`Få anmeldelser (${antall}) — snitt vises fra ${SNITT_VISES_FRA}`}
				>
					{`Få anmeldelser (${antall})`}
				</Text>
			</View>
		);
	}
	return (
		<View
			style={styles.rad}
			accessibilityLabel={`${snitt.toFixed(1)} av 5 stjerner, ${antall} anmeldelser`}
		>
			<Text style={[styles.stjerne, { color: theme.color.ratingStar }]}>★</Text>
			<Text style={[styles.snitt, { color: theme.color.textPrimary }]}>
				{snitt.toFixed(1)}
			</Text>
			<Text style={[styles.antall, { color: theme.color.textSecondary }]}>
				{` · ${antall} ${antall === 1 ? "anmeldelse" : "anmeldelser"}`}
			</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	rad: {
		flexDirection: "row",
		alignItems: "center",
		flexWrap: "wrap",
	},
	stjerne: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		marginRight: 4,
	},
	snitt: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
	},
	antall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
	},
	fåAnmeldelser: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
	},
});
