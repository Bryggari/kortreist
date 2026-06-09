// ListRad — universell radkomponent (≥44 px target). Tittel + valgfri undertittel + høyre-slot + ikon.

import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";

type Props = {
	tittel: string;
	undertittel?: string;
	hoyre?: ReactNode;
	ikon?: ReactNode;
	onPress?: () => void;
};

export function ListRad({ tittel, undertittel, hoyre, ikon, onPress }: Props) {
	const innhold = (
		<View style={styles.rad}>
			{ikon ? <View style={styles.ikon}>{ikon}</View> : null}
			<View style={styles.tekstHolder}>
				<Text style={[styles.tittel, { color: theme.color.textPrimary }]}>
					{tittel}
				</Text>
				{undertittel ? (
					<Text
						style={[styles.undertittel, { color: theme.color.textSecondary }]}
					>
						{undertittel}
					</Text>
				) : null}
			</View>
			{hoyre ? <View style={styles.hoyre}>{hoyre}</View> : null}
		</View>
	);

	if (onPress) {
		return (
			<Pressable
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={tittel}
				style={({ pressed }) => [
					pressed ? { backgroundColor: theme.color.subtle } : null,
				]}
			>
				{innhold}
			</Pressable>
		);
	}
	return innhold;
}

const styles = StyleSheet.create({
	rad: {
		minHeight: theme.touchTargetMin,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: 16,
		paddingVertical: 12,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	ikon: {
		marginRight: 12,
		justifyContent: "center",
	},
	tekstHolder: {
		flex: 1,
	},
	tittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
	},
	undertittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		marginTop: 2,
	},
	hoyre: {
		marginLeft: 12,
		alignItems: "flex-end",
		justifyContent: "center",
	},
});
