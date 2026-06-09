// Reduced-motion-håndtering. Tokens i theme.ts er sannhet — bruk skalar fra denne.
// Når prefers-reduced-motion er på: skalar = 0 → ALL bevegelse blir 0 ms.
// Ellers: skalar = theme.motion.reducedMotionScalar (default 1).

import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { theme } from "../theme";

export function useReducedMotion(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => {
		let aktiv = true;
		AccessibilityInfo.isReduceMotionEnabled().then((v) => {
			if (aktiv) setReduced(v);
		});
		const sub = AccessibilityInfo.addEventListener(
			"reduceMotionChanged",
			(v) => {
				if (aktiv) setReduced(v);
			},
		);
		return () => {
			aktiv = false;
			sub.remove();
		};
	}, []);
	return reduced;
}

export function bevegelseSkalar(reduced: boolean): number {
	return reduced ? 0 : theme.motion.reducedMotionScalar;
}

// Helper for å beregne varighet direkte. Brukes som duration i Animated.timing.
export function varighet(basis: number, reduced: boolean): number {
	return Math.round(basis * bevegelseSkalar(reduced));
}
