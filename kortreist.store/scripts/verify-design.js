#!/usr/bin/env node
// verify-design.js v3 — design-gate for web-kanalen (kortreist.store, WEB-T03).
// Port + utvidelse av byggepakke/scripts/verify-design.js (mobil-løpet) til
// monorepo-rot: web-glob dekker apps/web/src, apps/web/tailwind.config.ts og
// packages/core/web. Kanon: spec/01-design-system.md §4/§6/§7.
// Token-kilde: packages/core/theme.ts → generert blokk i globals.css
// (packages/core/web/tokens-css.ts) → Tailwind-utilities (tailwind.config.ts).
//
// HARD-FEIL (exit 1):
//   1. Hardkodet farge (#hex, rgb()/rgba(), hsl()/hsla()) utenfor token-laget.
//      Token-lag = theme.ts, tokens-css.ts og den genererte blokken i globals.css.
//   2. Font-størrelse < 12px (fontSize-prop, text-[Npx]-utility, font-size i CSS)
//      med mindre verdien er en token-referanse.
//   3. Blink (WCAG 2.3.1): flash/blink/strobe-keywords, eller animasjon med
//      `infinite` og varighet < 334ms (> 3 blink/sek).
//   4. Motion uten reduced-motion-skalar (kanon §4):
//      a) globals.css MÅ definere --motion-scalar OG sette den til 0 under
//         @media (prefers-reduced-motion: reduce) + global varighets-overstyring.
//      b) Literal varighet (ms/s) i transition/animation i TS/TSX/CSS uten
//         var(--dur-*) / var(--motion-scalar).
//      c) Animasjonsbibliotek importert uten reduced-motion-håndtering i fila.
//   5. Generert tokens-blokk mangler/duplisert i globals.css.
// ADVARSEL (logges, exit 0):
//   - Tailwind default-palett-klasser (bg-red-500 o.l.) — farge utenfor theme.ts.
//   - Mulig touch-target < 24px (h-1..h-5 på interaktiv linje, WCAG 2.5.8).
//   - «infinite scroll» nevnt i commerce-flyt.
//
// Kjøres fra monorepo-rot: node scripts/verify-design.js

const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SKANN_ROETTER = [
	path.join(ROT, "apps", "web", "src"),
	path.join(ROT, "packages", "core", "web"),
];
const ENKELTFILER = [path.join(ROT, "apps", "web", "tailwind.config.ts")];
const GLOBALS = path.join(ROT, "apps", "web", "src", "app", "globals.css");

const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".css"]);
const FONT_MIN = 12;
const BLINK_MAKS_MS = 1000 / 3; // > 3 blink/sek forbudt (WCAG 2.3.1)

// Token-laget definerer verdiene — eneste sted råverdier er lov.
const TOKENLAG_BASENAMES = new Set(["theme.ts", "tokens-css.ts"]);

const MARKOR_START =
	"/* ===== GENERERT:TOKENS START — kilde: packages/core/theme.ts (generator: packages/core/web/tokens-css.ts) ===== */";
const MARKOR_SLUTT = "/* ===== GENERERT:TOKENS SLUTT ===== */";

const hardFeil = [];
const advarsler = [];
let filerSkannet = 0;

function walk(dir) {
	if (!fs.existsSync(dir)) return;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		if (e.name === "node_modules" || e.name.startsWith(".")) continue;
		const p = path.join(dir, e.name);
		if (e.isDirectory()) {
			walk(p);
		} else if (EXT.has(path.extname(e.name))) {
			if (TOKENLAG_BASENAMES.has(path.basename(p))) continue;
			if (p === GLOBALS) continue; // håndteres av sjekkGlobals (blokk-fri skann)
			sjekkFil(p);
		}
	}
}

function erKommentar(linje) {
	const t = linje.trim();
	return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*");
}

/** Fjern mønstre som ligner hex men ikke er farge (SVG-refs, HTML-entiteter, ankre). */
function utenFalskeHexKilder(linje) {
	return linje
		.replace(/url\(\s*#[^)]*\)/g, "url()")
		.replace(/&#x?[0-9A-Fa-f]+;/g, "")
		.replace(/href="#[^"]*"/g, 'href=""');
}

/** Minste varighet (ms) nevnt i en streng, eller null. */
function minsteVarighetMs(tekst) {
	let min = null;
	const re = /(\d+(?:\.\d+)?)\s*(ms|s)\b/gi;
	let m;
	while ((m = re.exec(tekst)) !== null) {
		const ms = parseFloat(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1);
		if (min === null || ms < min) min = ms;
	}
	return min;
}

function sjekkFil(fil, innholdOverstyring) {
	filerSkannet += 1;
	const innhold =
		innholdOverstyring !== undefined
			? innholdOverstyring
			: fs.readFileSync(fil, "utf8");
	const linjer = innhold.split("\n");
	const erCss = fil.endsWith(".css");
	const rel = path.relative(ROT, fil);

	linjer.forEach((linje, idx) => {
		const lnr = idx + 1;
		if (erKommentar(linje)) return;
		const renset = utenFalskeHexKilder(linje);

		// 1. Hardkodet farge utenfor token-laget.
		if (/#[0-9A-Fa-f]{3,8}\b/.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: hardkodet hex-farge (bruk var(--…) fra generert tokens-blokk / theme.ts)`,
			);
		}
		if (/\b(?:rgb|hsl)a?\s*\(/.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: hardkodet rgb/hsl-farge (bruk var(--…) fra generert tokens-blokk / theme.ts)`,
			);
		}

		// 2. Font-størrelse < 12 (token-referanser tillatt).
		const erTokenFont =
			linje.includes("theme.font.size") || linje.includes("var(--text-");
		const fz = renset.match(/fontSize\s*[:=]\s*[{"']?\s*(\d+(?:\.\d+)?)/);
		if (fz && !erTokenFont && Number(fz[1]) < FONT_MIN) {
			hardFeil.push(
				`${rel}:${lnr}: fontSize ${fz[1]} < ${FONT_MIN} (bruk type-skalaen, f.eks. text-micro)`,
			);
		}
		const tw = renset.match(/text-\[(\d+(?:\.\d+)?)px\]/);
		if (tw && Number(tw[1]) < FONT_MIN) {
			hardFeil.push(
				`${rel}:${lnr}: text-[${tw[1]}px] < ${FONT_MIN}px (bruk type-skalaen, min text-xs/text-micro)`,
			);
		}
		const fcss = renset.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/);
		if (fcss && !erTokenFont && Number(fcss[1]) < FONT_MIN) {
			hardFeil.push(
				`${rel}:${lnr}: font-size ${fcss[1]}px < ${FONT_MIN}px (bruk var(--text-…))`,
			);
		}

		// 3a. Blink-keywords (WCAG 2.3.1).
		if (/\b(flash|blink|strobe)\b/i.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: blink-keyword (flash/blink/strobe) — WCAG 2.3.1`,
			);
		}

		// 3b. Blink-rate: infinite animasjon raskere enn 334ms.
		if (/\binfinite\b/.test(renset) && /animation|animate-/.test(renset)) {
			const min = minsteVarighetMs(renset);
			if (min !== null && min < BLINK_MAKS_MS) {
				hardFeil.push(
					`${rel}:${lnr}: infinite animasjon med varighet ${min}ms (> 3/sek) — WCAG 2.3.1`,
				);
			}
		}

		// 4b. Literal varighet i transition/animation uten skalar-referanse.
		const harMotionDecl = erCss
			? /(?:^|[;{\s])(?:animation|transition)(?:-duration)?\s*:/.test(renset)
			: /\b(?:animation|transition|animationDuration|transitionDuration)\s*:/.test(
					renset,
				);
		if (harMotionDecl) {
			const min = minsteVarighetMs(renset);
			const harSkalar =
				linje.includes("var(--dur-") || linje.includes("var(--motion-scalar)");
			if (min !== null && min > 0.01 && !harSkalar) {
				hardFeil.push(
					`${rel}:${lnr}: motion med literal varighet uten reduced-motion-skalar (bruk var(--dur-…))`,
				);
			}
		}

		// ADVARSEL: Tailwind default-palett — farge utenfor theme.ts-paletten.
		if (
			/\b(?:bg|text|border|ring|fill|stroke|from|via|to|accent|decoration|outline|divide|caret)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/.test(
				renset,
			)
		) {
			advarsler.push(
				`${rel}:${lnr}: Tailwind default-palett-klasse — farge utenfor theme.ts`,
			);
		}

		// ADVARSEL: mulig touch-target < 24px på interaktiv linje (WCAG 2.5.8).
		if (/<(?:button|a\s|Link)/.test(linje) && /\bh-[1-5]\b/.test(linje)) {
			advarsler.push(
				`${rel}:${lnr}: mulig touch-target < 24px (h-1..h-5 på interaktivt element)`,
			);
		}

		// ADVARSEL: infinite scroll i commerce-flyt.
		if (/\binfinite\s*-?\s*scroll\b/i.test(renset)) {
			advarsler.push(
				`${rel}:${lnr}: «infinite scroll» nevnt — vurder paginering`,
			);
		}
	});

	// 4c. Animasjonsbibliotek uten reduced-motion-håndtering i samme fil.
	const harMotionLib =
		/from\s+["'](?:framer-motion|motion|motion\/react|react-spring|@react-spring\/[a-z-]+)["']/.test(
			innhold,
		);
	const harHandtering =
		/useReducedMotion|MotionConfig|prefers-reduced-motion|var\(--motion-scalar\)/.test(
			innhold,
		);
	if (harMotionLib && !harHandtering) {
		hardFeil.push(
			`${rel}: animasjonsbibliotek importert uten reduced-motion-håndtering (useReducedMotion/MotionConfig)`,
		);
	}
}

// ---------- globals.css: generert blokk + strukturelt reduced-motion-krav ----------
function sjekkGlobals() {
	if (!fs.existsSync(GLOBALS)) {
		hardFeil.push(`${path.relative(ROT, GLOBALS)}: globals.css mangler`);
		return;
	}
	const innhold = fs.readFileSync(GLOBALS, "utf8");
	const rel = path.relative(ROT, GLOBALS);

	const start = innhold.indexOf(MARKOR_START);
	const slutt = innhold.indexOf(MARKOR_SLUTT);
	const enGang =
		start !== -1 &&
		slutt !== -1 &&
		start < slutt &&
		innhold.indexOf(MARKOR_START, start + 1) === -1 &&
		innhold.indexOf(MARKOR_SLUTT, slutt + 1) === -1;
	if (!enGang) {
		hardFeil.push(
			`${rel}: generert tokens-blokk mangler eller er duplisert (kjør: node packages/core/web/tokens-css.ts --skriv)`,
		);
		// Skann hele fila som vanlig fil når blokken ikke kan skilles ut.
		sjekkFil(GLOBALS, innhold);
		return;
	}

	// 4a. Strukturelt krav: --motion-scalar + prefers-reduced-motion → 0 + global kill.
	const mediaIdx = innhold.indexOf("@media (prefers-reduced-motion: reduce)");
	const mediaBlokk =
		mediaIdx === -1 ? "" : innhold.slice(mediaIdx, mediaIdx + 1200);
	const harSkalarDef = /--motion-scalar\s*:\s*[\d.]+/.test(innhold);
	const harSkalarNull = /--motion-scalar\s*:\s*0\b/.test(mediaBlokk);
	const harGlobalKill =
		/animation-duration\s*:[^;]*!important/.test(mediaBlokk) &&
		/transition-duration\s*:[^;]*!important/.test(mediaBlokk);
	if (!harSkalarDef || mediaIdx === -1 || !harSkalarNull || !harGlobalKill) {
		hardFeil.push(
			`${rel}: reduced-motion-skalar mangler (krav: --motion-scalar definert, satt til 0 under @media (prefers-reduced-motion: reduce), global varighets-overstyring)`,
		);
	}

	// Skann KUN det håndskrevne (utenfor generert blokk) for råverdier.
	const utenBlokk =
		innhold.slice(0, start) + innhold.slice(slutt + MARKOR_SLUTT.length);
	sjekkFil(GLOBALS, utenBlokk);
}

// ---------- kjøring ----------
sjekkGlobals();
for (const rot of SKANN_ROETTER) walk(rot);
for (const fil of ENKELTFILER) {
	if (fs.existsSync(fil)) {
		if (!TOKENLAG_BASENAMES.has(path.basename(fil))) sjekkFil(fil);
	} else {
		hardFeil.push(`${path.relative(ROT, fil)}: mangler (kreves av WEB-T03)`);
	}
}

// Dedup (samme funn skal ikke telles dobbelt).
const sett = new Set();
const hardUnik = hardFeil.filter((f) => {
	if (sett.has(f)) return false;
	sett.add(f);
	return true;
});

console.log(
	`[design] Skannet ${filerSkannet} filer (web-glob fra monorepo-rot).`,
);
for (const f of hardUnik) console.error(`[design] HARD-FEIL: ${f}`);
for (const a of advarsler) console.warn(`[design] ADVARSEL: ${a}`);

if (hardUnik.length > 0) {
	console.error(
		`[design] Resultat: FAIL (${hardUnik.length} hard-feil, ${advarsler.length} advarsler)`,
	);
	process.exit(1);
}
console.log(
	`[design] Resultat: PASS (0 hard-feil, ${advarsler.length} advarsler)`,
);
process.exit(0);
