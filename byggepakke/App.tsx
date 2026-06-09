import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { supabase } from "./lib/supabase";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";

export default function App() {
	// Referer supabase slik at importen ikke fjernes av bundleren.
	const klientKlar = supabase !== undefined;

	return (
		<View style={styles.container}>
			<Text style={styles.tittel}>Kortreist</Text>
			<Text style={styles.status}>Supabase tilkoblet: {supabaseUrl}</Text>
			<Text style={styles.status}>
				Klient initialisert: {klientKlar ? "ja" : "nei"}
			</Text>
			<StatusBar style="dark" />
		</View>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		backgroundColor: "#ffffff",
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 24,
	},
	tittel: {
		fontSize: 28,
		fontWeight: "600",
		color: "#111111",
		marginBottom: 16,
	},
	status: {
		fontSize: 14,
		color: "#333333",
		textAlign: "center",
		marginTop: 8,
	},
});
