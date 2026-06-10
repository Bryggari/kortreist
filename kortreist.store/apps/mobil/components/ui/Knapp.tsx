// Knapp — primær handlingsknapp. Tokens fra theme.ts. Pressed-feedback via Animated.timing.
// minHeight 44 (theme.touchTargetMin). Reduced-motion via lib/motion.

import { useEffect, useRef } from "react";
import {
	Animated,
	Pressable,
	StyleSheet,
	Text,
	type ViewStyle,
} from "react-native";
import { bevegelseSkalar, useReducedMotion } from "../../lib/motion";
import { theme } from "../../theme";

type Variant = "primary" | "sekundaer" | "fare";

type Props = {
	tittel: string;
	onPress: () => void;
	variant?: Variant;
	disabled?: boolean;
	fullbredde?: boolean;
	tilgjengelighetEtikett?: string;
};

export function Knapp({
	tittel,
	onPress,
	variant = "primary",
	disabled = false,
	fullbredde = false,
	tilgjengelighetEtikett,
}: Props) {
	const reduced = useReducedMotion();
	const skalar = bevegelseSkalar(reduced);
	const opacity = useRef(new Animated.Value(1)).current;

	useEffect(() => {
		opacity.setValue(disabled ? 0.5 : 1);
	}, [disabled, opacity]);

	function tilPressed(v: number) {
		Animated.timing(opacity, {
			toValue: v,
			duration: Math.round(theme.motion.duration.fast * skalar),
			useNativeDriver: true,
		}).start();
	}

	const erPrimary = variant === "primary";
	const erFare = variant === "fare";

	const containerBase: ViewStyle = {
		minHeight: theme.touchTargetMin,
		borderRadius: theme.radius.md,
		paddingHorizontal: 24,
		paddingVertical: 12,
		alignItems: "center",
		justifyContent: "center",
		...(fullbredde ? { alignSelf: "stretch" } : { alignSelf: "flex-start" }),
	};

	const containerVariant: ViewStyle = erPrimary
		? { backgroundColor: theme.color.primary }
		: erFare
			? { backgroundColor: theme.color.error }
			: {
					backgroundColor: theme.color.surface,
					borderWidth: 1,
					borderColor: theme.color.border,
				};

	const tekstFarge = erPrimary
		? theme.color.onPrimary
		: erFare
			? theme.color.onPrimary
			: theme.color.primary;

	return (
		<Animated.View style={{ opacity }}>
			<Pressable
				onPress={disabled ? undefined : onPress}
				onPressIn={() => !disabled && tilPressed(0.85)}
				onPressOut={() => !disabled && tilPressed(disabled ? 0.5 : 1)}
				disabled={disabled}
				accessibilityRole="button"
				accessibilityLabel={tilgjengelighetEtikett ?? tittel}
				accessibilityState={{ disabled }}
				style={({ pressed }) => [
					containerBase,
					containerVariant,
					pressed &&
						erPrimary && { backgroundColor: theme.color.primaryPressed },
					pressed && erFare && { backgroundColor: theme.color.error },
					pressed &&
						!erPrimary &&
						!erFare && { backgroundColor: theme.color.subtle },
				]}
			>
				<Text style={[styles.tekst, { color: tekstFarge }]}>{tittel}</Text>
			</Pressable>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	tekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
	},
});
