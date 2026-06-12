// Kortreist designtokens v2 — ENESTE kilde for farge/type/spacing/motion/depth.
// Evidensbasert: Kortreist_Design_kanon.md. verify-design.js håndhever bruken.

export const theme = {
	color: {
		canvas: "#FAF7F0", // varm off-white bunn
		surface: "#FFFFFF",
		subtle: "#F1ECE1",
		border: "#E3DCCC",
		borderStrong: "#D6CDBA",
		textPrimary: "#1E2A22",
		textSecondary: "#5B635A",
		// WEB-T46 (WCAG 1.4.3): #8A8F84 ga 2,7–3,3:1 mot lyse flater (under 4,5:1
		// for normal tekst). #646960 gir ≥4,6:1 mot alle reelle bakgrunner
		// (hvit, canvas, subtle, accent-/badge-tinter) og beholder muted karakter.
		textTertiary: "#646960",
		primary: "#2F5D3A", // dyp grønn — primær
		primaryPressed: "#264C30",
		onPrimary: "#FFFFFF",
		accent: "#C2742D", // terrakotta — proveny/historie
		// WEB-T46 (WCAG 1.4.3): #A65F1F ga 4,0–4,3:1 som tekst på accent/12-tint
		// (under 4,5:1). #9A5212 gir ≥4,8:1 på alle accent-tinter og dypere
		// pressed-state for accent-knapp.
		accentPressed: "#9A5212",
		success: "#3B6D11",
		warning: "#B8862F",
		error: "#B23A2E", // tydelig rød tillatt (statisk); blink forbudt (lint)
		info: "#2F5D3A",
		ratingStar: "#C2742D",
		badgeKlasse2Bg: "#EAEFE0",
		badgeKlasse2Text: "#3B5520",
		verifisertBg: "#E6EFE8",
		verifisertText: "#234C32",
		overlay: "rgba(20,28,24,0.45)",
	},
	// Illustrasjonspalett (WEB-T03, additiv): KUN eksisterende hex flyttet hit fra
	// web-komponentene Kart/KrBilde — theme.ts forblir ENESTE fargekilde (kanon §16).
	// Eksponeres som CSS-variabler (--ill-*) av packages/core/web/tokens-css.ts.
	illustrasjon: {
		kart: {
			mark: "#E9EFE3",
			aker1: "#D7E3C8",
			aker2: "#C7D8B4",
			vann: "#AFCBD4",
		},
		kategori: {
			// deterministiske gradienter per varekategori (DB CHECK 0009)
			egg: { fra: "#F3E2B3", til: "#E4C878" },
			honning: { fra: "#E8C062", til: "#C2742D" },
			fisk_sjomat: { fra: "#9DC4C9", til: "#3E6F78" },
			gronnsaker: { fra: "#A9C58A", til: "#3B6D11" },
			frukt_baer: { fra: "#C97E84", til: "#8E2C3B" },
			meieri_ost: { fra: "#EDE6D2", til: "#C9B68C" },
			kjott: { fra: "#C98F6C", til: "#8A4B2E" },
			bakst_korn: { fra: "#E3C9A0", til: "#A8763E" },
			syltetoy_konserves: { fra: "#D9A0A6", til: "#7E3B4C" },
			drikke: { fra: "#B7CFD6", til: "#4E7A8A" },
			palegg_spekevarer: { fra: "#D6A989", til: "#7E4B33" },
			urter_krydder: { fra: "#B9CDA0", til: "#54702C" },
			reddet_mat: { fra: "#CBBF9A", til: "#6E6233" },
		},
	},
	// Eksterne brandfarger (tredjeparts designkrav) — IKKE semantisk palett.
	ekstern: {
		vipps: "#FF5B24", // Vipps-merkevarefarge (Vipps designmanual, betalingsknapp)
	},
	elevation: {
		// dybde — premium, ikke flatt
		none: { shadowOpacity: 0, elevation: 0 },
		sm: {
			shadowColor: "#1E2A22",
			shadowOpacity: 0.06,
			shadowRadius: 6,
			shadowOffset: { width: 0, height: 2 },
			elevation: 2,
		},
		md: {
			shadowColor: "#1E2A22",
			shadowOpacity: 0.1,
			shadowRadius: 16,
			shadowOffset: { width: 0, height: 6 },
			elevation: 6,
		},
	},
	font: {
		serif: "EBGaramond", // overskrift + historie (Sutherland-premium)
		sans: "Inter", // UI + data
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
	space: [0, 4, 8, 12, 16, 24, 32, 48], // 8pt-rutenett
	radius: { sm: 8, md: 12, lg: 16, pill: 999 },
	touchTargetMin: 44, // Apple/Google; WCAG 2.5.8 min 24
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
			decelerate: "cubic-bezier(0,0,0.2,1)", // entering
			accelerate: "cubic-bezier(0.4,0,1,1)", // exiting
			sharp: "cubic-bezier(0.4,0,0.6,1)",
		},
		// Multipliser ALL bevegelse med dette. Sett 0 når prefers-reduced-motion er på.
		reducedMotionScalar: 1,
		perceivedResponseTargetMs: 400, // Doherty
	},
	rules: {
		maxFlashesPerSecond: 3, // WCAG 2.3.1 — lovkrav
		wcagLevel: "AA", // EU EAA / EØS
		optimisticUi: true,
		checkoutMaxFields: 8,
	},
} as const;

export type Theme = typeof theme;
