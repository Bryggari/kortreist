// Kortreist designtokens v2 — ENESTE kilde for farge/type/spacing/motion/depth.
// Portet fra byggepakke/theme.ts (delt tokenkilde med Expo-appen).
// Evidensbasert: Kortreist_Design_kanon.md. globals.css speiler disse som CSS-variabler.

export const theme = {
	color: {
		canvas: "#FAF7F0",
		surface: "#FFFFFF",
		subtle: "#F1ECE1",
		border: "#E3DCCC",
		borderStrong: "#D6CDBA",
		textPrimary: "#1E2A22",
		textSecondary: "#5B635A",
		textTertiary: "#8A8F84",
		primary: "#2F5D3A",
		primaryPressed: "#264C30",
		onPrimary: "#FFFFFF",
		accent: "#C2742D",
		accentPressed: "#A65F1F",
		success: "#3B6D11",
		warning: "#B8862F",
		error: "#B23A2E",
		info: "#2F5D3A",
		ratingStar: "#C2742D",
		badgeKlasse2Bg: "#EAEFE0",
		badgeKlasse2Text: "#3B5520",
		verifisertBg: "#E6EFE8",
		verifisertText: "#234C32",
		overlay: "rgba(20,28,24,0.45)",
	},
	font: {
		serif: "var(--font-serif)",
		sans: "var(--font-sans)",
		size: {
			display: 34,
			h1: 26,
			h2: 20,
			h3: 17,
			body: 16,
			small: 13,
			micro: 12,
			min: 12,
		},
		weight: { regular: "400", medium: "500", semibold: "600" },
		lineHeight: { tight: 1.2, normal: 1.5, relaxed: 1.6 },
	},
	space: [0, 4, 8, 12, 16, 24, 32, 48],
	radius: { sm: 8, md: 12, lg: 16, pill: 999 },
	touchTargetMin: 44,
	motion: {
		duration: {
			instant: 0,
			fast: 150,
			enter: 225,
			exit: 195,
			standard: 300,
			fullscreen: 375,
			max: 400,
		},
		easing: {
			standard: "cubic-bezier(0.4,0,0.2,1)",
			decelerate: "cubic-bezier(0,0,0.2,1)",
			accelerate: "cubic-bezier(0.4,0,1,1)",
			sharp: "cubic-bezier(0.4,0,0.6,1)",
		},
		perceivedResponseTargetMs: 400,
	},
	rules: {
		maxFlashesPerSecond: 3,
		wcagLevel: "AA",
		optimisticUi: true,
		checkoutMaxFields: 8,
	},
} as const;

export type Theme = typeof theme;
