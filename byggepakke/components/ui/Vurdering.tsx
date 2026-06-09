// Vurdering — viser snitt + antall. <5 anmeldelser: vis "Få anmeldelser (n)" som tilleggslinje
// MEN behold snittet (skjul aldri lave snitt — tillit > pen profil).

import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Props = {
	snitt: number;
	antall: number;
};

export function Vurdering({ snitt, antall }: Props) {
	const fåAnmeldelser = antall < 5;
	return (
		<View style={styles.rad}>
			<Text style={[styles.stjerne, { color: theme.color.ratingStar }]}>★</Text>
			<Text style={[styles.snitt, { color: theme.color.textPrimary }]}>
				{snitt.toFixed(1)}
			</Text>
			<Text style={[styles.antall, { color: theme.color.textSecondary }]}>
				{" "}
				({antall})
			</Text>
			{fåAnmeldelser ? (
				<Text
					style={[styles.fåAnmeldelser, { color: theme.color.textSecondary }]}
				>
					{" · Få anmeldelser (" + antall + ")"}
				</Text>
			) : null}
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
