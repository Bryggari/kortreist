// verify-design.js v2 — design-gate (Kortreist_Design_kanon.md + spec/01-design-system.md).
// HARD-FEIL (exit 1):
//   1. Hardkodet farge: #hex, rgb(, rgba( i UI-filer (utenom theme.ts / kanon-md).
//   2. Font-størrelse < 12 (med mindre referer token).
//   3. Animated importert uten reduced-motion-håndtering.
//   4. Blink-keywords (flash/blink/strobe) utenfor kommentar.
// ADVARSEL (logges, exit 0):
//   - Touch-target minHeight/height < 24 i Pressable/TouchableOpacity-kontekst.
//   - infinite scroll-keyword.

const fs = require("fs");
const path = require("path");

const ROOTS = ["components", "app"];
const EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);
const FONT_MIN = 12;
const FORBUDTE_BASENAMES = new Set(["theme.ts", "Kortreist_Design_kanon.md"]);

const hardFeil = [];
const advarsler = [];
let filerSkannet = 0;

function walk(dir) {
	if (!fs.existsSync(dir)) return;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) {
			walk(p);
		} else if (EXT.has(path.extname(e.name))) {
			if (FORBUDTE_BASENAMES.has(path.basename(p))) continue;
			sjekkFil(p);
		}
	}
}

function erKommentar(linje) {
	const trimmet = linje.trim();
	return (
		trimmet.startsWith("//") ||
		trimmet.startsWith("*") ||
		trimmet.startsWith("/*")
	);
}

function sjekkFil(fil) {
	filerSkannet += 1;
	const innhold = fs.readFileSync(fil, "utf8");
	const linjer = innhold.split("\n");

	// 1. Hardkodet farge (linjevis)
	linjer.forEach((linje, idx) => {
		const lnr = idx + 1;
		if (erKommentar(linje)) return;

		if (/#[0-9A-Fa-f]{3,8}\b/.test(linje)) {
			hardFeil.push(`${fil}:${lnr}: hardkodet hex-farge (bruk theme.color.X)`);
		}
		if (/\brgba?\s*\(/.test(linje)) {
			hardFeil.push(
				`${fil}:${lnr}: hardkodet rgb/rgba-farge (bruk theme.color.X)`,
			);
		}

		// 2. Font-størrelse < FONT_MIN. Tillat token-referanser theme.font.size.X.
		const fz = linje.match(/fontSize\s*[:=]\s*(\d+)/);
		if (fz && !linje.includes("theme.font.size")) {
			const verdi = Number(fz[1]);
			if (verdi < FONT_MIN) {
				hardFeil.push(
					`${fil}:${lnr}: fontSize ${verdi} < ${FONT_MIN} (bruk theme.font.size.X)`,
				);
			}
		}

		// 4. Blink-keywords
		if (/\b(flash|blink|strobe)\b/i.test(linje)) {
			hardFeil.push(
				`${fil}:${lnr}: blink-keyword (flash/blink/strobe) — WCAG 2.3.1`,
			);
		}

		// ADVARSEL: minHeight/height < 24 i fil med Pressable/TouchableOpacity
		const m = linje.match(/(?:min)?[Hh]eight\s*[:=]\s*(\d+)/);
		if (m && /Pressable|Touchable/.test(innhold) && Number(m[1]) < 24) {
			advarsler.push(
				`${fil}:${lnr}: mulig touch-target ${m[1]}px < 24 (WCAG 2.5.8)`,
			);
		}

		// ADVARSEL: infinite scroll
		if (/\binfinite\s*-?\s*scroll\b/i.test(linje)) {
			advarsler.push(
				`${fil}:${lnr}: 'infinite scroll' nevnt — vurder paginering`,
			);
		}
	});

	// 3. Animated importert → må ha reduced-motion-håndtering
	const importerAnimated =
		/from\s+["']react-native["']/.test(innhold) && /\bAnimated\b/.test(innhold);
	const motionHåndtering =
		/useReducedMotion|bevegelseSkalar|reducedMotionScalar|isReduceMotionEnabled|AccessibilityInfo/.test(
			innhold,
		);

	if (importerAnimated && !motionHåndtering) {
		hardFeil.push(
			`${fil}: bruker Animated uten reduced-motion (importer useReducedMotion/bevegelseSkalar fra lib/motion)`,
		);
	}
}

ROOTS.forEach(walk);

console.log(`[design] Skannet ${filerSkannet} filer.`);
for (const f of hardFeil) {
	console.error(`[design] HARD-FEIL: ${f}`);
}
for (const a of advarsler) {
	console.warn(`[design] ADVARSEL: ${a}`);
}

if (hardFeil.length > 0) {
	console.error(
		`[design] Resultat: FAIL (${hardFeil.length} hard-feil, ${advarsler.length} advarsler)`,
	);
	process.exit(1);
}

console.log(
	`[design] Resultat: PASS (0 hard-feil, ${advarsler.length} advarsler)`,
);
process.exit(0);
