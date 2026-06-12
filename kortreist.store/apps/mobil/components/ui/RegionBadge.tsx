// RegionBadge — MOB-T06: badge-indikasjon av valgt nedslagsfelt i appen,
// paritet med webs header-badge (WEB-T26, Header.tsx): én sammenhengende
// tekst «Din region: X» når valgt, «Velg sted» ellers — alltid en lenke til
// region-velgeren (/velg-sted), aldri tvang (design-kanon). Native
// presentasjon (§P3.2): Pressable-pill, touch-target ≥ 44
// (theme.touchTargetMin), tokens KUN fra theme.ts.

import { router } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { theme } from "../../theme";
import type { RegionValg } from "./region";

type Props = {
	/** Gjeldende valg (fra lesRegionValg) — null = ikke valgt. */
	valg: RegionValg | null;
};

export function RegionBadge({ valg }: Props) {
	const tekst = valg ? `Din region: ${valg.navn}` : "Velg sted";
	return (
		<Pressable
			onPress={() => router.push("/velg-sted")}
			accessibilityRole="button"
			accessibilityLabel={
				valg ? `Din region: ${valg.navn} — bytt sted` : "Velg sted"
			}
			style={({ pressed }) => [styles.pill, pressed ? styles.trykket : null]}
		>
			<Text style={styles.tekst} numberOfLines={1}>
				{tekst}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	pill: {
		alignSelf: "flex-start",
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
		borderRadius: theme.radius.pill,
		borderWidth: 1,
		borderColor: theme.color.borderStrong,
		backgroundColor: theme.color.surface,
		paddingHorizontal: 16,
		paddingVertical: 6,
	},
	trykket: {
		backgroundColor: theme.color.subtle,
	},
	tekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.primary,
	},
});
