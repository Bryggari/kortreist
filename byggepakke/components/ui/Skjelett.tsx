// Skjelett — last-tilstand med subtil puls. Skalar = 0 → statisk (ingen animation).

import { useEffect, useRef } from "react";
import { Animated, type DimensionValue, StyleSheet } from "react-native";
import { bevegelseSkalar, useReducedMotion } from "../../lib/motion";
import { theme } from "../../theme";

type Props = {
	bredde?: DimensionValue;
	høyde?: number;
	radius?: number;
};

export function Skjelett({
	bredde = "100%",
	høyde = 16,
	radius = theme.radius.sm,
}: Props) {
	const reduced = useReducedMotion();
	const skalar = bevegelseSkalar(reduced);
	const opacity = useRef(new Animated.Value(0.6)).current;

	useEffect(() => {
		if (skalar === 0) {
			opacity.setValue(0.6);
			return;
		}
		const periode = Math.round(theme.motion.duration.standard * skalar * 3);
		const halv = Math.max(150, Math.round(periode / 2));
		const løkke = Animated.loop(
			Animated.sequence([
				Animated.timing(opacity, {
					toValue: 0.9,
					duration: halv,
					useNativeDriver: true,
				}),
				Animated.timing(opacity, {
					toValue: 0.6,
					duration: halv,
					useNativeDriver: true,
				}),
			]),
		);
		løkke.start();
		return () => løkke.stop();
	}, [skalar, opacity]);

	return (
		<Animated.View
			style={[
				styles.boks,
				{
					width: bredde,
					height: høyde,
					borderRadius: radius,
					opacity,
				},
			]}
		/>
	);
}

const styles = StyleSheet.create({
	boks: {
		backgroundColor: theme.color.subtle,
		marginVertical: 4,
	},
});
