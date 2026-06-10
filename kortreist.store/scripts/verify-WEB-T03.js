#!/usr/bin/env node
/**
 * verify-WEB-T03.js — selv-verifisering for WEB-T03 (theme.ts → CSS-variabler +
 * Tailwind + web-design-lint). Evidens E2: parsede datapunkter + kildeutdrag.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (a) STATISK   generator (packages/core/web/tokens-css.ts) finnes, leser
 *                ../theme.ts og inneholder selv ingen råverdier (hex);
 *                apps/web/tailwind.config.ts finnes og leser UTELUKKENDE
 *                CSS-variabler (var(--…)) — ingen hex/rgb/hsl;
 *                globals.css laster Tailwind + @config og har generert blokk.
 *  (b) GENERATOR generatoren kjører (Node type-stripping) og output kryssjekkes
 *                UAVHENGIG mot theme.ts-KILDETEKSTEN: alle fargeverdier (hex +
 *                rgba), type-skala, vekter, linjehøyder, 8pt-spacing, radius,
 *                elevasjon (hex+opasitet → rgba), motion-varigheter som
 *                calc(Nms * var(--motion-scalar)), easing, skalar, touch-target.
 *  (c) DIFF TOM  generator-output finnes VERBATIM og nøyaktig én gang i
 *                apps/web/src/app/globals.css (linjediff rapporteres ellers).
 *  (d) RUNTIME   `pnpm --filter web build` exit 0; emitted CSS i .next beviser
 *                bindingene: tokens-variabler + utilities som leser var(--…).
 *  (e) LINT      `node scripts/verify-design.js` exit 0 (web-design-gate).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T03.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const THEME = path.join(ROT, "packages", "core", "theme.ts");
const GENERATOR = path.join(ROT, "packages", "core", "web", "tokens-css.ts");
const GLOBALS = path.join(ROT, "apps", "web", "src", "app", "globals.css");
const TWCONFIG = path.join(ROT, "apps", "web", "tailwind.config.ts");

const MARKOR_START =
	"/* ===== GENERERT:TOKENS START — kilde: packages/core/theme.ts (generator: packages/core/web/tokens-css.ts) ===== */";
const MARKOR_SLUTT = "/* ===== GENERERT:TOKENS SLUTT ===== */";

const krav = { a: true, b: true, c: true, d: true, e: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
	return ok;
}

function kebab(navn) {
	return navn
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/_/g, "-")
		.toLowerCase();
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return {
		kode: r.status,
		ut: (r.stdout || "") + (r.stderr || ""),
		stdout: r.stdout || "",
	};
}

/** Alle *.css rekursivt under en katalog. */
function cssFiler(dir) {
	const funn = [];
	if (!fs.existsSync(dir)) return funn;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) funn.push(...cssFiler(p));
		else if (e.name.endsWith(".css")) funn.push(p);
	}
	return funn;
}

// ---------- (a) STATISK ----------
function sjekkStatisk() {
	if (!logg("a", fs.existsSync(THEME), "(a) theme.ts (token-kilde)", THEME))
		return;
	if (!logg("a", fs.existsSync(GENERATOR), "(a) generator finnes", GENERATOR))
		return;
	if (!logg("a", fs.existsSync(GLOBALS), "(a) globals.css finnes", GLOBALS))
		return;
	if (
		!logg(
			"a",
			fs.existsSync(TWCONFIG),
			"(a) tailwind.config.ts finnes",
			TWCONFIG,
		)
	)
		return;

	const gen = fs.readFileSync(GENERATOR, "utf8");
	logg(
		"a",
		/from\s+"\.\.\/theme\.ts"/.test(gen),
		"(a) generator importerer ../theme.ts",
		"theme.ts er eneste token-kilde (kanon §16)",
	);
	logg(
		"a",
		!/#[0-9A-Fa-f]{6}\b/.test(gen),
		"(a) generator uten råverdier",
		"ingen hex-litteraler i tokens-css.ts (alt avledes fra theme)",
	);

	const tw = fs.readFileSync(TWCONFIG, "utf8");
	const varAntall = (tw.match(/var\(--[a-z0-9-]+\)/g) || []).length;
	logg(
		"a",
		varAntall >= 35,
		"(a) tailwind.config leser CSS-variabler",
		`${varAntall} var(--…)-referanser (krav ≥ 35; farge ligger i @theme-delen av generert blokk)`,
	);
	logg(
		"a",
		!/#[0-9A-Fa-f]{3,8}\b/.test(tw) && !/\b(?:rgb|hsl)a?\s*\(/.test(tw),
		"(a) tailwind.config uten råverdier",
		"ingen hex/rgb/hsl i config",
	);
	const nsKrav = [
		"fontFamily",
		"fontSize",
		"fontWeight",
		"lineHeight",
		"spacing",
		"borderRadius",
		"boxShadow",
		"transitionTimingFunction",
		"transitionDuration",
	];
	const manglerNs = nsKrav.filter((n) => !tw.includes(`${n}:`));
	logg(
		"a",
		manglerNs.length === 0,
		"(a) tailwind.config dekker alle token-namespaces",
		manglerNs.length === 0
			? nsKrav.join(", ")
			: `mangler: ${manglerNs.join(", ")}`,
	);

	const glob = fs.readFileSync(GLOBALS, "utf8");
	logg(
		"a",
		/@import\s+"tailwindcss"/.test(glob),
		"(a) globals.css laster tailwindcss",
	);
	logg(
		"a",
		/@config\s+"\.\.\/\.\.\/tailwind\.config\.ts"/.test(glob),
		"(a) globals.css laster @config ../../tailwind.config.ts",
	);
}

// ---------- (b) GENERATOR ↔ THEME (uavhengig kryssjekk av kildeteksten) ----------
function sjekkGenerator() {
	const r = kjør(["node", GENERATOR]);
	if (
		!logg(
			"b",
			r.kode === 0 &&
				r.stdout.includes(MARKOR_START) &&
				r.stdout.includes(MARKOR_SLUTT),
			"(b) generator kjører og emitterer markert blokk",
			r.kode === 0 ? `${r.stdout.split("\n").length} linjer` : r.ut.slice(-800),
		)
	)
		return null;
	const blokk = r.stdout.replace(/\n$/, "");
	const kilde = fs.readFileSync(THEME, "utf8");

	// Alle hex-verdier i theme.ts skal finnes i blokken — direkte, eller (for
	// elevation.shadowColor) som beregnet rgba(r, g, b, …).
	const hexAlle = [...kilde.matchAll(/"(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]);
	const manglerHex = [];
	for (const hex of new Set(hexAlle)) {
		if (blokk.includes(hex)) continue;
		const r0 = parseInt(hex.slice(1, 3), 16);
		const g0 = parseInt(hex.slice(3, 5), 16);
		const b0 = parseInt(hex.slice(5, 7), 16);
		if (blokk.includes(`rgba(${r0}, ${g0}, ${b0},`)) continue; // skygge-farge
		manglerHex.push(hex);
	}
	logg(
		"b",
		hexAlle.length >= 50 && manglerHex.length === 0,
		"(b) alle fargeverdier fra theme.ts i blokken",
		manglerHex.length === 0
			? `${new Set(hexAlle).size} unike hex (av ${hexAlle.length} forekomster) dekket`
			: `mangler: ${manglerHex.join(", ")}`,
	);

	// rgba-verdier (overlay) verbatim.
	const rgbaAlle = [...kilde.matchAll(/"(rgba\([^"]+\))"/g)].map((m) => m[1]);
	const manglerRgba = rgbaAlle.filter((v) => !blokk.includes(v));
	logg(
		"b",
		manglerRgba.length === 0,
		"(b) rgba-tokens (overlay) i blokken",
		manglerRgba.length === 0
			? rgbaAlle.join(" | ")
			: `mangler: ${manglerRgba.join(", ")}`,
	);

	// Farge ligger i @theme-namespacet (gir utilities + opasitets-modifier),
	// med alias-utilities som var()-referanser til kanoniske tokens.
	const themeIdx = blokk.indexOf("@theme {");
	const themeSlutt = themeIdx === -1 ? -1 : blokk.indexOf("}", themeIdx);
	const themeDel = themeIdx === -1 ? "" : blokk.slice(themeIdx, themeSlutt);
	logg(
		"b",
		themeIdx !== -1 &&
			themeDel.includes("--color-canvas:") &&
			themeDel.includes("--color-ink: var(--color-text-primary);") &&
			themeDel.includes("--color-klasse2-bg: var(--color-badge-klasse2-bg);"),
		"(b) farge i @theme-namespace + alias→kanonisk var()-kjede",
	);

	// Hjelper: nøkkel/verdi-par fra et objektlitteral i kildeteksten.
	const par = (re, verdiRe) => {
		const m = kilde.match(re);
		if (!m) return null;
		return [...m[1].matchAll(verdiRe)].map((p) => [p[1], p[2]]);
	};

	const sjekkPar = (navn, liste, tilLinje) => {
		if (!liste || liste.length === 0) {
			logg("b", false, `(b) ${navn}`, "fant ikke seksjonen i theme.ts");
			return;
		}
		const mangler = liste
			.map(([k, v]) => tilLinje(k, v))
			.filter((linje) => !blokk.includes(linje));
		logg(
			"b",
			mangler.length === 0,
			`(b) ${navn}`,
			mangler.length === 0
				? `${liste.length} tokens dekket`
				: `mangler: ${mangler.slice(0, 3).join(" | ")}`,
		);
	};

	sjekkPar(
		"type-skala (font.size)",
		par(/size:\s*\{([^}]*)\}/, /(\w+):\s*(\d+)/g),
		(k, v) => `--text-${kebab(k)}: ${v}px;`,
	);
	sjekkPar(
		"font-vekter",
		par(/weight:\s*\{([^}]*)\}/, /(\w+):\s*"(\d+)"/g),
		(k, v) => `--font-weight-${kebab(k)}: ${v};`,
	);
	sjekkPar(
		"linjehøyder",
		par(/lineHeight:\s*\{([^}]*)\}/, /(\w+):\s*([\d.]+)/g),
		(k, v) => `--leading-${kebab(k)}: ${v};`,
	);
	sjekkPar(
		"radius",
		par(/[^\w]radius:\s*\{([^}]*)\}/, /(\w+):\s*(\d+)/g),
		(k, v) => `--radius-${kebab(k)}: ${v}px;`,
	);
	sjekkPar(
		"motion-varigheter × skalar",
		par(/duration:\s*\{([^}]*)\}/, /(\w+):\s*(\d+)/g),
		(k, v) => `--dur-${kebab(k)}: calc(${v}ms * var(--motion-scalar));`,
	);
	sjekkPar(
		"easing-kurver",
		par(/easing:\s*\{([^}]*)\}/, /(\w+):\s*"([^"]+)"/g),
		(k, v) => `--ease-${kebab(k)}: ${v};`,
	);

	// 8pt-spacing.
	const spaceM = kilde.match(/space:\s*\[([^\]]*)\]/);
	const tall = spaceM ? spaceM[1].match(/\d+/g).map(Number) : [];
	const manglerSpace = tall
		.map((v, i) => `--space-${i}: ${v}px;`)
		.filter((l) => !blokk.includes(l));
	logg(
		"b",
		tall.length === 8 && manglerSpace.length === 0,
		"(b) 8pt-spacing (theme.space)",
		manglerSpace.length === 0
			? `${tall.length} trinn: ${tall.join(",")}`
			: `mangler: ${manglerSpace.join(" | ")}`,
	);

	// Skalar, touch-target og reduced-motion-overstyring.
	const skalarM = kilde.match(/reducedMotionScalar:\s*([\d.]+)/);
	logg(
		"b",
		!!skalarM && blokk.includes(`--motion-scalar: ${skalarM[1]};`),
		"(b) reduced-motion-skalar fra theme.motion",
		skalarM
			? `--motion-scalar: ${skalarM[1]}`
			: "reducedMotionScalar ikke funnet",
	);
	const ttM = kilde.match(/touchTargetMin:\s*(\d+)/);
	logg(
		"b",
		!!ttM && blokk.includes(`--touch-target-min: ${ttM[1]}px;`),
		"(b) touch-target-token",
		ttM ? `${ttM[1]}px` : "ikke funnet",
	);
	const mediaIdx = blokk.indexOf("@media (prefers-reduced-motion: reduce)");
	const media = mediaIdx === -1 ? "" : blokk.slice(mediaIdx);
	logg(
		"b",
		mediaIdx !== -1 &&
			/--motion-scalar:\s*0;/.test(media) &&
			/animation-duration:[^;]*!important/.test(media) &&
			/transition-duration:[^;]*!important/.test(media),
		"(b) prefers-reduced-motion → skalar 0 + global overstyring",
	);

	return blokk;
}

// ---------- (c) DIFF TOM ----------
function sjekkDiff(blokk) {
	const glob = fs.readFileSync(GLOBALS, "utf8");
	const første = glob.indexOf(blokk);
	const enGang = første !== -1 && glob.indexOf(blokk, første + 1) === -1;
	if (enGang) {
		logg(
			"c",
			true,
			"(c) diff tom",
			"generator-output verbatim nøyaktig én gang i globals.css (0 avvikende linjer)",
		);
		return;
	}
	// Rapportér linjediff mellom blokken i fila (mellom markørene) og generatoren.
	const start = glob.indexOf(MARKOR_START);
	const slutt = glob.indexOf(MARKOR_SLUTT);
	if (start === -1 || slutt === -1) {
		logg("c", false, "(c) diff tom", "markører mangler i globals.css");
		return;
	}
	const iFila = glob.slice(start, slutt + MARKOR_SLUTT.length).split("\n");
	const generert = blokk.split("\n");
	const avvik = [];
	const n = Math.max(iFila.length, generert.length);
	for (let i = 0; i < n && avvik.length < 5; i++) {
		if (iFila[i] !== generert[i]) {
			avvik.push(
				`linje ${i + 1}: fil=«${(iFila[i] ?? "<mangler>").trim()}» generator=«${(generert[i] ?? "<mangler>").trim()}»`,
			);
		}
	}
	logg("c", false, "(c) diff tom", `avvik: ${avvik.join(" ; ")}`);
}

// ---------- (d) RUNTIME: bygg + emitted CSS ----------
function sjekkBygg() {
	const bygg = kjør(["pnpm", "--filter", "web", "build"]);
	if (
		!logg(
			"d",
			bygg.kode === 0,
			"(d) pnpm --filter web build",
			bygg.kode === 0 ? "exit 0" : `exit=${bygg.kode}\n${bygg.ut.slice(-3000)}`,
		)
	)
		return;

	// KUN prod-output (.next/static) — .next/dev kan inneholde stale dev-chunks.
	const filer = cssFiler(path.join(ROT, "apps", "web", ".next", "static"));
	const css = filer.map((f) => fs.readFileSync(f, "utf8")).join("\n");
	const norm = css.toLowerCase().replace(/\s+/g, "");
	logg(
		"d",
		filer.length > 0,
		"(d) emitted CSS funnet (prod)",
		`${filer.length} css-filer under apps/web/.next/static`,
	);

	// Opasitets-modifier: Tailwind beregner alpha BUILD-TIME for kjente @theme-
	// farger (#rrggbbaa), eller emitterer color-mix(var(--…)) når verdien er
	// dynamisk. Begge beviser at modifieren kompileres fra token. Forventet
	// foldet hex avledes fra theme.ts-kilden (uavhengig kryssbevis).
	const kilde = fs.readFileSync(THEME, "utf8");
	const hexFor = (nøkkel) => {
		const m = kilde.match(new RegExp(`${nøkkel}:\\s*"(#[0-9A-Fa-f]{6})"`));
		return m ? m[1].toLowerCase() : null;
	};
	const medAlpha = (hex, andel) =>
		hex
			? `${hex}${Math.round(andel * 255)
					.toString(16)
					.padStart(2, "0")}`
			: null;
	const kravEn = (navn, kandidater) => {
		const funn = kandidater.filter(Boolean).find((k) => norm.includes(k));
		logg(
			"d",
			!!funn,
			`(d) ${navn}`,
			funn ? `«${funn}» i emitted CSS` : `ingen av: ${kandidater.join(" | ")}`,
		);
	};

	const bevis = [
		["token-variabel palett", "--color-canvas:#faf7f0"],
		["token-variabel ekstern brand", "--ekstern-vipps:#ff5b24"],
		["alias-utility → kanonisk token", "--color-ink:var(--color-text-primary)"],
		["utility leser tekstfarge-token", ".text-ink{color:var(--color-ink)}"],
		["utility leser radius-token", "var(--radius-lg)"],
		["skygge-token i bruk", "var(--shadow-sm)"],
		["8pt-spacing-token", "--space-5:24px"],
		["motion-skalar nullstilles", "--motion-scalar:0"],
		["reduced-motion-medieregel", "prefers-reduced-motion"],
	];
	for (const [navn, nål] of bevis) {
		logg("d", norm.includes(nål), `(d) ${navn}`, `«${nål}» i emitted CSS`);
	}
	kravEn("opasitets-modifier bg-canvas/90 fra token", [
		medAlpha(hexFor("canvas"), 0.9),
		"var(--color-canvas)90%",
	]);
	kravEn("opasitets-modifier bg-success/15 fra token", [
		medAlpha(hexFor("success"), 0.15),
		"var(--color-success)15%",
	]);
}

// ---------- (e) design-lint ----------
function sjekkLint() {
	const r = kjør(["node", path.join(ROT, "scripts", "verify-design.js")]);
	process.stdout.write(r.ut);
	logg(
		"e",
		r.kode === 0,
		"(e) node scripts/verify-design.js",
		`exit=${r.kode}`,
	);
}

// ---------- kjøring ----------
sjekkStatisk();
const blokk = sjekkGenerator();
if (blokk) sjekkDiff(blokk);
else logg("c", false, "(c) diff tom", "hoppet over — generator feilet");
sjekkBygg();
sjekkLint();

const altOk = Object.values(krav).every(Boolean);
console.log("\n=== WEB-T03 verifisering ===");
for (const [k, v] of Object.entries(krav))
	console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
process.exit(altOk ? 0 : 1);
