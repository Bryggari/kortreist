// Kort — surface med elevation.sm, radius.lg, default padding 16. Plattform-agnostisk.

import type { ReactNode } from "react";
import {
	Platform,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { theme } from "../../theme";

type Props = {
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
	padding?: number;
};

export function Kort({ children, style, padding = 16 }: Props) {
	return <View style={[styles.kort, { padding }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
	kort: {
		backgroundColor: theme.color.surface,
		borderRadius: theme.radius.lg,
		...Platform.select({
			ios: {
				shadowColor: theme.elevation.sm.shadowColor,
				shadowOpacity: theme.elevation.sm.shadowOpacity,
				shadowRadius: theme.elevation.sm.shadowRadius,
				shadowOffset: theme.elevation.sm.shadowOffset,
			},
			android: {
				elevation: theme.elevation.sm.elevation,
			},
		}),
	},
});
