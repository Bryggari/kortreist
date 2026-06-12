// SorteringsVelger (native) — MOB-T06: sortering for felt-avgrenset katalog,
// paritet med webs SorteringsVelger (WEB-T27): samme fire valg
// (avstand/sted/produsent/pris), samme chip-språk (aktiv = primary-fylt),
// avstand er default når nedslagsfelt er valgt. Verdiliste/etiketter kommer
// fra ./sortering (ETT paritetsanker — ingen skjerm-egen liste). Native
// presentasjon (§P3.2): Pressable-chips, touch-target ≥ 44
// (theme.touchTargetMin), tokens KUN fra theme.ts.

import { Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";
import { SORTERING_ETIKETT, SORTERINGER, type Sortering } from "./sortering";

type Props = {
	/** Aktiv sortering (skjermen sender default «avstand» når felt er valgt). */
	valgt: Sortering;
	/** Kalles med valgt sortering når en chip trykkes. */
	onVelg: (sortering: Sortering) => void;
};

export function SorteringsVelger({ valgt, onVelg }: Props) {
	return (
		<View style={styles.rad} accessibilityRole="radiogroup">
			<Text style={styles.etikett}>Sortering</Text>
			{SORTERINGER.map((s) => {
				const aktiv = valgt === s;
				return (
					<Pressable
						key={s}
						onPress={() => onVelg(s)}
						accessibilityRole="radio"
						accessibilityLabel={`Sorter på ${SORTERING_ETIKETT[s].toLowerCase()}`}
						accessibilityState={{ selected: aktiv }}
						style={({ pressed }) => [
							styles.chip,
							aktiv ? styles.chipAktiv : styles.chipInaktiv,
							pressed && !aktiv ? styles.chipTrykket : null,
						]}
					>
						<Text style={aktiv ? styles.chipTekstAktiv : styles.chipTekst}>
							{SORTERING_ETIKETT[s]}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	rad: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 8,
		marginBottom: 8,
	},
	etikett: {
		width: "100%",
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textTertiary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
	},
	chip: {
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
		borderRadius: theme.radius.pill,
		borderWidth: 1,
		paddingHorizontal: 16,
		paddingVertical: 6,
	},
	chipAktiv: {
		borderColor: theme.color.primary,
		backgroundColor: theme.color.primary,
	},
	chipInaktiv: {
		borderColor: theme.color.borderStrong,
		backgroundColor: theme.color.surface,
	},
	chipTrykket: {
		backgroundColor: theme.color.subtle,
	},
	chipTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	chipTekstAktiv: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.onPrimary,
	},
});
