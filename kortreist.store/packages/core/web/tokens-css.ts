// tokens-css.ts — generator: theme.ts → CSS-variabler for web (WEB-T03).
// theme.ts er ENESTE token-kilde (kanon §16); denne filen oversetter mekanisk
// til en markert blokk i apps/web/src/app/globals.css. verify-WEB-T03.js krever
// at blokken i globals.css er IDENTISK med generatorens output (diff tom).
//
// Kjøring (Node ≥ 23.6, innebygd type-stripping):
//   node packages/core/web/tokens-css.ts            → blokk til stdout
//   node packages/core/web/tokens-css.ts --skriv    → erstatter blokken i globals.css
//
// Importeres aldri av app-kode (kun script-/verify-land) — derfor eksplisitt
// ".ts"-endelse i importen (krav fra Nodes type-stripping for relative stier).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { theme } from "../theme.ts";

export const MARKOR_START =
	"/* ===== GENERERT:TOKENS START — kilde: packages/core/theme.ts (generator: packages/core/web/tokens-css.ts) ===== */";
export const MARKOR_SLUTT = "/* ===== GENERERT:TOKENS SLUTT ===== */";

// Fontnavn i theme.ts → CSS-stack. next/font (apps/web/src/app/layout.tsx)
// definerer --font-inter/--font-garamond på <html>; fallbacks er systemfonter.
const FONT_STACK: Record<string, string> = {
	Inter: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
	EBGaramond: "var(--font-garamond), ui-serif, Georgia, serif",
};

/** camelCase / snake_case → kebab-case (badgeKlasse2Bg → badge-klasse2-bg). */
function kebab(navn: string): string {
	return navn
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/_/g, "-")
		.toLowerCase();
}

function px(verdi: number): string {
	return `${verdi}px`;
}

/** #RRGGBB + opasitet → rgba(r, g, b, a) — for elevasjon → box-shadow. */
function hexTilRgba(hex: string, opasitet: number): string {
	const m = /^#([0-9A-Fa-f]{6})$/.exec(hex);
	if (!m) throw new Error(`hexTilRgba: ugyldig hex «${hex}»`);
	const r = parseInt(m[1].slice(0, 2), 16);
	const g = parseInt(m[1].slice(2, 4), 16);
	const b = parseInt(m[1].slice(4, 6), 16);
	return `rgba(${r}, ${g}, ${b}, ${opasitet})`;
}

function fontStack(navn: string): string {
	const stack = FONT_STACK[navn];
	if (!stack)
		throw new Error(
			`tokens-css: ukjent fontnavn «${navn}» i theme.font — legg til i FONT_STACK`,
		);
	return stack;
}

// Etablert web-vokabular (klassenavn i komponentene) → kanoniske theme-tokens.
// Aliasene gir utilities som text-ink/bg-klasse2-bg; verdien er alltid en
// var()-referanse til den kanoniske variabelen (theme.ts-navnet).
const FARGE_ALIAS: Record<string, string> = {
	ink: "textPrimary",
	"ink-2": "textSecondary",
	"ink-3": "textTertiary",
	star: "ratingStar",
	"klasse2-bg": "badgeKlasse2Bg",
	"klasse2-text": "badgeKlasse2Text",
};

/** Hele den genererte blokken (inkl. markører) — deterministisk fra theme.ts. */
export function genererTokensCss(): string {
	const l: string[] = [];

	l.push(MARKOR_START);
	l.push(
		"/* IKKE REDIGER FOR HÅND. Regenerer: node packages/core/web/tokens-css.ts --skriv */",
	);

	// Farge ligger i Tailwinds @theme-namespace: det gir bg-/text-/border-
	// utilities MED fungerende opasitets-modifier (bg-canvas/90 → color-mix).
	l.push("@theme {");
	l.push("\t/* — farge (theme.color), kanoniske tokens — */");
	for (const [navn, verdi] of Object.entries(theme.color)) {
		l.push(`\t--color-${kebab(navn)}: ${verdi};`);
	}
	l.push(
		"\t/* — alias-utilities (etablert web-vokabular) → kanoniske tokens — */",
	);
	for (const [alias, kanonisk] of Object.entries(FARGE_ALIAS)) {
		if (!(kanonisk in theme.color))
			throw new Error(
				`tokens-css: alias «${alias}» peker på ukjent theme.color.${kanonisk}`,
			);
		l.push(`\t--color-${alias}: var(--color-${kebab(kanonisk)});`);
	}
	l.push("}");
	l.push("");

	l.push(":root {");
	l.push("\t/* — illustrasjon (theme.illustrasjon) — */");
	for (const [navn, verdi] of Object.entries(theme.illustrasjon.kart)) {
		l.push(`\t--ill-kart-${kebab(navn)}: ${verdi};`);
	}
	for (const [kategori, tone] of Object.entries(theme.illustrasjon.kategori)) {
		l.push(`\t--ill-kategori-${kebab(kategori)}-fra: ${tone.fra};`);
		l.push(`\t--ill-kategori-${kebab(kategori)}-til: ${tone.til};`);
	}

	l.push("\t/* — eksterne brandfarger (theme.ekstern) — */");
	for (const [navn, verdi] of Object.entries(theme.ekstern)) {
		l.push(`\t--ekstern-${kebab(navn)}: ${verdi};`);
	}

	l.push("\t/* — typografi (theme.font) — */");
	l.push(`\t--font-sans: ${fontStack(theme.font.sans)};`);
	l.push(`\t--font-serif: ${fontStack(theme.font.serif)};`);
	for (const [navn, verdi] of Object.entries(theme.font.size)) {
		l.push(`\t--text-${kebab(navn)}: ${px(verdi)};`);
	}
	for (const [navn, verdi] of Object.entries(theme.font.weight)) {
		l.push(`\t--font-weight-${kebab(navn)}: ${verdi};`);
	}
	for (const [navn, verdi] of Object.entries(theme.font.lineHeight)) {
		l.push(`\t--leading-${kebab(navn)}: ${verdi};`);
	}

	l.push("\t/* — spacing 8pt-rutenett (theme.space) — */");
	theme.space.forEach((verdi, indeks) => {
		l.push(`\t--space-${indeks}: ${px(verdi)};`);
	});

	l.push("\t/* — radius (theme.radius) — */");
	for (const [navn, verdi] of Object.entries(theme.radius)) {
		l.push(`\t--radius-${kebab(navn)}: ${px(verdi)};`);
	}

	l.push("\t/* — elevasjon (theme.elevation → box-shadow) — */");
	for (const [navn, e] of Object.entries(theme.elevation)) {
		if (e.shadowOpacity === 0 || !("shadowColor" in e)) {
			l.push(`\t--shadow-${kebab(navn)}: none;`);
		} else {
			const skygge = `0 ${px(e.shadowOffset.height)} ${px(e.shadowRadius)} ${hexTilRgba(e.shadowColor, e.shadowOpacity)}`;
			l.push(`\t--shadow-${kebab(navn)}: ${skygge};`);
		}
	}

	l.push(
		"\t/* — motion (theme.motion) — ALL varighet multipliseres med --motion-scalar (kanon §4) — */",
	);
	l.push(`\t--motion-scalar: ${theme.motion.reducedMotionScalar};`);
	for (const [navn, ms] of Object.entries(theme.motion.duration)) {
		l.push(`\t--dur-${kebab(navn)}: calc(${ms}ms * var(--motion-scalar));`);
	}
	for (const [navn, kurve] of Object.entries(theme.motion.easing)) {
		l.push(`\t--ease-${kebab(navn)}: ${kurve};`);
	}

	l.push("\t/* — interaksjon (theme.touchTargetMin) — */");
	l.push(`\t--touch-target-min: ${px(theme.touchTargetMin)};`);
	l.push("}");
	l.push("");

	l.push(
		"/* prefers-reduced-motion (kanon §4/§7, WCAG): skalar 0 → all token-styrt",
	);
	l.push(
		"   varighet kollapser til 0ms; global overstyring fanger resten (Tailwind-",
	);
	l.push("   utilities m.m.) slik at ingen bevegelse unnslipper skalaren. */");
	l.push("@media (prefers-reduced-motion: reduce) {");
	l.push("\t:root {");
	l.push("\t\t--motion-scalar: 0;");
	l.push("\t}");
	l.push("\t*,");
	l.push("\t*::before,");
	l.push("\t*::after {");
	l.push("\t\tanimation-duration: 0.001ms !important;");
	l.push("\t\tanimation-iteration-count: 1 !important;");
	l.push("\t\ttransition-duration: 0.001ms !important;");
	l.push("\t\tscroll-behavior: auto !important;");
	l.push("\t}");
	l.push("}");
	l.push(MARKOR_SLUTT);

	return l.join("\n");
}

/** Bytt ut blokken mellom markørene i globals.css med fersk generator-output. */
export function skrivTilGlobalsCss(globalsSti: string): void {
	const innhold = readFileSync(globalsSti, "utf8");
	const start = innhold.indexOf(MARKOR_START);
	const slutt = innhold.indexOf(MARKOR_SLUTT);
	if (start === -1 || slutt === -1) {
		throw new Error(
			`tokens-css --skriv: fant ikke markørene i ${globalsSti} — plasser blokken manuelt første gang`,
		);
	}
	const nytt =
		innhold.slice(0, start) +
		genererTokensCss() +
		innhold.slice(slutt + MARKOR_SLUTT.length);
	writeFileSync(globalsSti, nytt);
}

const erHovedmodul =
	typeof process !== "undefined" &&
	process.argv[1] !== undefined &&
	import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (erHovedmodul) {
	if (process.argv.includes("--skriv")) {
		const rot = resolve(
			dirname(fileURLToPath(import.meta.url)),
			"..",
			"..",
			"..",
		);
		const globals = resolve(rot, "apps", "web", "src", "app", "globals.css");
		skrivTilGlobalsCss(globals);
		console.log(`[tokens-css] skrev generert blokk til ${globals}`);
	} else {
		console.log(genererTokensCss());
	}
}
