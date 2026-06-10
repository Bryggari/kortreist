// tailwind.config.ts — utility-vokabular for Kortreist web (WEB-T03).
// Lastes via `@config` i src/app/globals.css (Tailwind v4-kompatlag).
// Leser UTELUKKENDE CSS-variabler fra den genererte tokens-blokken i
// globals.css (kilde: packages/core/theme.ts via packages/core/web/
// tokens-css.ts) — ingen råverdier her.
// MERK: fargene ligger IKKE her, men i @theme-delen av den genererte
// blokken — Tailwind v4 trenger @theme-namespacet for at opasitets-
// modifier (bg-canvas/90, bg-success/15) skal kompileres med color-mix.

const config = {
	theme: {
		extend: {
			fontFamily: {
				sans: "var(--font-sans)",
				serif: "var(--font-serif)",
			},
			fontSize: {
				display: "var(--text-display)",
				h1: "var(--text-h1)",
				h2: "var(--text-h2)",
				h3: "var(--text-h3)",
				body: "var(--text-body)",
				small: "var(--text-small)",
				micro: "var(--text-micro)",
			},
			fontWeight: {
				regular: "var(--font-weight-regular)",
				medium: "var(--font-weight-medium)",
				semibold: "var(--font-weight-semibold)",
			},
			lineHeight: {
				tight: "var(--leading-tight)",
				normal: "var(--leading-normal)",
				relaxed: "var(--leading-relaxed)",
			},
			// 8pt-rutenettet som navngitte spacing-tokens (p-sp-4, gap-sp-5, …) —
			// additivt, kolliderer ikke med Tailwinds numeriske skala.
			spacing: {
				"sp-0": "var(--space-0)",
				"sp-1": "var(--space-1)",
				"sp-2": "var(--space-2)",
				"sp-3": "var(--space-3)",
				"sp-4": "var(--space-4)",
				"sp-5": "var(--space-5)",
				"sp-6": "var(--space-6)",
				"sp-7": "var(--space-7)",
			},
			borderRadius: {
				sm: "var(--radius-sm)",
				md: "var(--radius-md)",
				lg: "var(--radius-lg)",
				pill: "var(--radius-pill)",
			},
			boxShadow: {
				sm: "var(--shadow-sm)",
				md: "var(--shadow-md)",
			},
			transitionTimingFunction: {
				standard: "var(--ease-standard)",
				decelerate: "var(--ease-decelerate)",
				accelerate: "var(--ease-accelerate)",
				sharp: "var(--ease-sharp)",
			},
			// Varighetene bærer --motion-scalar (0 ved prefers-reduced-motion) —
			// duration-fast/enter/… respekterer dermed skalaren automatisk.
			transitionDuration: {
				instant: "var(--dur-instant)",
				fast: "var(--dur-fast)",
				enter: "var(--dur-enter)",
				exit: "var(--dur-exit)",
				standard: "var(--dur-standard)",
				fullscreen: "var(--dur-fullscreen)",
				max: "var(--dur-max)",
			},
		},
	},
};

export default config;
