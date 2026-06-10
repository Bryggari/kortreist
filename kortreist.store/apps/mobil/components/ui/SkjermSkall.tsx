// SkjermSkall — felles wrapper for hver skjerm. SafeAreaView + canvas-bakgrunn + ScrollView (valgfri).
// Default header med tilbakepil: «‹ Tilbake» → router.back() når canGoBack, ellers router.replace(tilbakeTil ?? "/").
// Tab-rot-skjermer setter visHeader={false}.

import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { theme } from "../../theme";

type Props = {
	children: ReactNode;
	scroll?: boolean;
	padding?: number;
	visHeader?: boolean;
	tittel?: string;
	tilbakeTil?: string;
	tilbakeEtikett?: string;
};

export function SkjermSkall({
	children,
	scroll = true,
	padding = 16,
	visHeader = true,
	tittel,
	tilbakeTil,
	tilbakeEtikett = "Tilbake",
}: Props) {
	const padded = { padding };

	function gaaTilbake() {
		if (router.canGoBack()) {
			router.back();
			return;
		}
		router.replace(tilbakeTil ?? "/");
	}

	const header = visHeader ? (
		<View style={styles.header}>
			<Pressable
				onPress={gaaTilbake}
				accessibilityRole="button"
				accessibilityLabel="Gå tilbake"
				hitSlop={8}
				style={({ pressed }) => [
					styles.headerKnapp,
					pressed ? styles.headerKnappPressed : null,
				]}
			>
				<Text style={styles.headerKnappTekst}>{`‹ ${tilbakeEtikett}`}</Text>
			</Pressable>
			{tittel ? (
				<Text style={styles.headerTittel} numberOfLines={1}>
					{tittel}
				</Text>
			) : null}
			<View style={styles.headerHoyre} />
		</View>
	) : null;

	if (scroll) {
		return (
			<SafeAreaView style={styles.skall} edges={["top", "left", "right"]}>
				{header}
				<ScrollView
					style={styles.flex}
					contentContainerStyle={[styles.scrollInnhold, padded]}
					keyboardShouldPersistTaps="handled"
				>
					{children}
				</ScrollView>
			</SafeAreaView>
		);
	}

	return (
		<SafeAreaView style={styles.skall} edges={["top", "left", "right"]}>
			{header}
			<View style={[styles.flex, padded]}>{children}</View>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	skall: {
		flex: 1,
		backgroundColor: theme.color.canvas,
	},
	flex: {
		flex: 1,
	},
	scrollInnhold: {
		paddingBottom: 48,
	},
	header: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingHorizontal: 8,
		paddingVertical: 4,
		minHeight: theme.touchTargetMin,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
		backgroundColor: theme.color.canvas,
	},
	headerKnapp: {
		minHeight: theme.touchTargetMin,
		minWidth: theme.touchTargetMin,
		paddingHorizontal: 12,
		paddingVertical: 8,
		justifyContent: "center",
	},
	headerKnappPressed: {
		opacity: 0.6,
	},
	headerKnappTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.primary,
		fontWeight: theme.font.weight.medium,
	},
	headerTittel: {
		flex: 1,
		textAlign: "center",
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		paddingHorizontal: 8,
	},
	headerHoyre: {
		minWidth: theme.touchTargetMin,
	},
});
