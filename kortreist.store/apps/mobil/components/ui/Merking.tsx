// Merking — lovpålagt merking per kategori (MOB-T07: native paritet med web
// Merking, funksjonsspec §4.2 / varematrise §5). Rendres fra MerkeFelt[]
// bygd av @kortreist/core/merking (lovpaalagtMerking), som leser
// produkt.juridisk_status (jsonb) via §5-aksessorene i core — SAMME utledning
// som web og som håndheves ved opprettelse. Komponenten har INGEN egen
// merkelogikk og INGEN egen juridisk tekst. Advarsler bæres av FORM
// (etikett-tekst «Advarsel» fra core + ikon-glyf), ikke farge alene
// (design-kanon §4).

import type { MerkeFelt } from "@kortreist/core/merking";
import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

export function Merking({ felter }: { felter: MerkeFelt[] }) {
	return (
		<View accessibilityLabel="Lovpålagt merking">
			{felter.map((m) => (
				<View key={m.etikett} style={styles.rad}>
					<Text style={styles.etikett}>{m.etikett}</Text>
					<Text style={[styles.verdi, m.advarsel ? styles.advarsel : null]}>
						{m.advarsel ? "⚠ " : ""}
						{m.verdi}
					</Text>
				</View>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	rad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		gap: 12,
		paddingVertical: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	etikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		flex: 1,
	},
	verdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		flex: 2,
		textAlign: "right",
	},
	advarsel: {
		color: theme.color.warning,
		fontWeight: theme.font.weight.semibold,
	},
});
