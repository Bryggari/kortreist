// app/(tabs)/_layout.tsx — Tabs-rotskall.
// Tre tabs: Handle (katalog), Handlekurv, Min side. Headers skjult — hver
// skjerm har egen tittel-håndtering via SkjermSkall.
// tabBarIcon = emoji (unngår at react-native-web rendrer default-ikonet
// som unicode-pilkarakter; emoji-fallback uten ikon-bibliotek, jf. M3-T10).

import { Tabs } from "expo-router";
import { Text } from "react-native";
import { theme } from "../../theme";

function ikon(symbol: string) {
	return ({ color, size }: { color: string; size: number }) => (
		<Text style={{ color, fontSize: size }}>{symbol}</Text>
	);
}

export default function TabsLayout() {
	return (
		<Tabs
			screenOptions={{
				tabBarActiveTintColor: theme.color.primary,
				tabBarInactiveTintColor: theme.color.textSecondary,
				tabBarStyle: {
					backgroundColor: theme.color.surface,
					borderTopColor: theme.color.border,
				},
				headerShown: false,
			}}
		>
			<Tabs.Screen
				name="handle"
				options={{ title: "Handle", tabBarIcon: ikon("🛒") }}
			/>
			<Tabs.Screen
				name="kurv"
				options={{ title: "Handlekurv", tabBarIcon: ikon("🧺") }}
			/>
			<Tabs.Screen
				name="min-side"
				options={{ title: "Min side", tabBarIcon: ikon("👤") }}
			/>
		</Tabs>
	);
}
