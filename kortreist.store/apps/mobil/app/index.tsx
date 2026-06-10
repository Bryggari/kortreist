// app/index.tsx — sesjons-gate. Redirect til /login eller /(tabs)/handle.
// All UI flyttet til /(tabs)/* per M3-T06.

import { router } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SkjermSkall } from "../components/ui/SkjermSkall";
import { hentSesjon } from "../lib/auth";
import { theme } from "../theme";

export default function HovedSkjerm() {
	useEffect(() => {
		let aktiv = true;
		(async () => {
			const sesjon = await hentSesjon();
			if (!aktiv) return;
			if (!sesjon.ok || !sesjon.sesjon) {
				router.replace("/login");
				return;
			}
			router.replace("/(tabs)/handle");
		})();
		return () => {
			aktiv = false;
		};
	}, []);

	return (
		<SkjermSkall scroll={false} visHeader={false}>
			<View style={styles.midt}>
				<Text style={styles.status}>Laster...</Text>
			</View>
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	midt: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	status: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
});
