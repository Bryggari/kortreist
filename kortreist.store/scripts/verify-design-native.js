#!/usr/bin/env node
// verify-design-native.js — design-gate for native-kanalen (apps/mobil, MOB-T03).
// RN-variant av scripts/verify-design.js (web v3) + port av
// byggepakke/scripts/verify-design.js (mobil v2). Kanon: spec/01-design-system.md
// §3/§4/§6/§7; spec/07 §P3.3. Token-kilde: apps/mobil/theme.ts (re-eksport av
// packages/core/theme.ts — ENESTE fargekilde).
//
// Skanner apps/mobil/{app,components,lib} (.ts/.tsx/.js/.jsx). apps/mobil/App.tsx
// skannes IKKE: package.json main er "expo-router/entry" — App.tsx er ikke en
// skjerm i router-treet (samme rot-avgrensning som mobil-lint v2: components+app).
//
// HARD-FEIL (exit 1):
//   1. Hardkodet farge (#hex, rgb()/rgba(), hsl()/hsla()) utenfor token-laget
//      (theme.ts). Bruk theme.color.X.
//   2. Font-størrelse < 12 (fontSize-literal) med mindre linjen refererer
//      theme.font.size.
//   3. Blink (WCAG 2.3.1): flash/blink/strobe-keywords, eller `infinite` med
//      varighet < 334ms (> 3 blink/sek) på samme linje.
//   4. Motion uten reducedMotionScalar-håndtering (kanon §4):
//      a) Fil bruker Animated (react-native) eller react-native-reanimated uten
//         useReducedMotion/bevegelseSkalar/varighet/reducedMotionScalar/
//         AccessibilityInfo i samme fil.
//      b) Literal numerisk `duration:`/`transition`-varighet uten skalar-
//         referanse (skalar/bevegelseSkalar/varighet() ) på linjen.
//      c) `theme.motion.duration.X` brukt som duration uten skalar på linjen —
//         token-varighet SKAL multipliseres med skalar (kanon §4: ALL bevegelse).
//   5. Touch-target < 44 (theme.touchTargetMin; kanon §3: Knapp minHeight 44,
//      ListRad ≥44) der det er maskinelt avgjørbart: interaktivt element
//      (Pressable/Touchable*) med style som gir literal (min)height < 44
//      (justert for literal hitSlop). Ikke-avgjørbare (variabler, innholds-
//      dimensjonert) hard-feiler ikke.
//   6. Token-kjede brutt: apps/mobil/theme.ts er ikke ren re-eksport av
//      @kortreist/core/theme, eller inneholder lokale råverdier. Dette er
//      native-ekvivalenten til web-lintens regel 5 (generert tokens-blokk i
//      globals.css): native har ikke CSS-lag — tokens importeres direkte fra
//      theme.ts, og kjeden core → mobil SKAL være intakt på hver UI-task.
// ADVARSEL (logges, exit 0):
//   - (min)Height-literal < 24 (WCAG 2.5.8) i fil med Pressable/Touchable,
//     UNNTATT når literalen ligger i en StyleSheet-blokk som beviselig kun
//     refereres av ikke-interaktive elementer (View/Text — dekorativ strek,
//     spacer o.l.) eller av interaktive (da eier regel 5 funnet som HARD-FEIL).
//   - «infinite scroll» nevnt i commerce-flyt.
//
// Kjøres fra monorepo-rot: node scripts/verify-design-native.js

const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const MOBIL = path.join(ROT, "apps", "mobil");
const SKANN_ROETTER = [
	path.join(MOBIL, "app"),
	path.join(MOBIL, "components"),
	path.join(MOBIL, "lib"),
];

const EXT = new Set([".ts", ".tsx", ".js", ".jsx"]);
const FONT_MIN = 12;
const TOUCH_MIN = 44; // theme.touchTargetMin (kanon §2/§3)
const BLINK_MAKS_MS = 1000 / 3; // > 3 blink/sek forbudt (WCAG 2.3.1)
const HOPP_OVER_KATALOGER = new Set(["node_modules", "dist", ".expo"]);

// Token-laget er KUN apps/mobil/theme.ts (re-eksport, håndhevet av regel 6) og
// ligger utenfor skannerøttene. Ingen basename-unntak i skannet: en theme.ts
// plassert i app/components/lib lintes fullt ut (ingen loophole for råverdier).

const INTERAKTIVE = [
	"Pressable",
	"TouchableOpacity",
	"TouchableHighlight",
	"TouchableWithoutFeedback",
];

const hardFeil = [];
const advarsler = [];
let filerSkannet = 0;

function walk(dir) {
	if (!fs.existsSync(dir)) return;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		if (HOPP_OVER_KATALOGER.has(e.name) || e.name.startsWith(".")) continue;
		const p = path.join(dir, e.name);
		if (e.isDirectory()) {
			walk(p);
		} else if (EXT.has(path.extname(e.name))) {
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

/**
 * Finn et StyleSheet-objekt `navn: { … }` i kilden og returner blokkteksten
 * (brace-balansert, første nivå-treff), eller null.
 */
function finnStilBlokk(kilde, navn) {
	const re = new RegExp(`(?:^|[\\s{,])${navn}\\s*:\\s*\\{`, "g");
	const m = re.exec(kilde);
	if (!m) return null;
	const start = m.index + m[0].length - 1; // peker på '{'
	let dybde = 0;
	for (let i = start; i < kilde.length; i++) {
		if (kilde[i] === "{") dybde++;
		else if (kilde[i] === "}") {
			dybde--;
			if (dybde === 0) return kilde.slice(start, i + 1);
		}
	}
	return null;
}

/**
 * Maskinelt avgjørbar høyde fra en stiltekst:
 *  - { hoyde: tall }  når literal minHeight/height finnes (maks av dem),
 *  - { token: true }  når theme.touchTargetMin refereres,
 *  - null             når ikke avgjørbart (variabel/innholdsdimensjonert).
 */
function avgjorHoyde(stilTekst) {
	if (/\b(?:minHeight|height)\s*:\s*theme\.touchTargetMin\b/.test(stilTekst)) {
		return { token: true };
	}
	let maks = null;
	const re = /\b(?:minHeight|height)\s*:\s*(\d+(?:\.\d+)?)/g;
	let m;
	while ((m = re.exec(stilTekst)) !== null) {
		const v = Number(m[1]);
		if (maks === null || v > maks) maks = v;
	}
	return maks === null ? null : { hoyde: maks };
}

/**
 * Hent JSX-åpningstagger: fra `<Navn` til matchende `>` på brace-dybde 0
 * ({}-bevisst, så `=>` i style-funksjoner ikke avslutter taggen).
 */
function finnTagger(kilde, navneRegex) {
	const tagger = [];
	const re = new RegExp(`<(${navneRegex})\\b`, "g");
	let m;
	while ((m = re.exec(kilde)) !== null) {
		let dybde = 0;
		for (let i = m.index; i < kilde.length; i++) {
			const c = kilde[i];
			if (c === "{") dybde++;
			else if (c === "}") dybde--;
			else if (c === ">" && dybde === 0) {
				tagger.push({
					navn: m[1],
					tekst: kilde.slice(m.index, i + 1),
					linje: kilde.slice(0, m.index).split("\n").length,
				});
				break;
			}
		}
	}
	return tagger;
}

function finnInteraktiveTagger(kilde) {
	return finnTagger(kilde, INTERAKTIVE.join("|"));
}

/**
 * Kartlegg stilreferanser: styles.NAVN → hvilke tagnavn som bruker stilen,
 * og linjeintervall for stilblokken (for å klassifisere height-literaler).
 */
function kartleggStilBruk(kilde) {
	const bruk = new Map(); // navn → Set(tagNavn)
	for (const tag of finnTagger(kilde, "[A-Za-z][A-Za-z0-9_.]*")) {
		for (const sm of tag.tekst.matchAll(/\bstyles\.([A-Za-z0-9_]+)/g)) {
			if (!bruk.has(sm[1])) bruk.set(sm[1], new Set());
			bruk.get(sm[1]).add(tag.navn);
		}
	}
	const blokker = []; // { navn, fraLinje, tilLinje }
	for (const navn of bruk.keys()) {
		const re = new RegExp(`(?:^|[\\s{,])${navn}\\s*:\\s*\\{`, "g");
		const m = re.exec(kilde);
		if (!m) continue;
		const start = m.index + m[0].length - 1;
		let dybde = 0;
		for (let i = start; i < kilde.length; i++) {
			if (kilde[i] === "{") dybde++;
			else if (kilde[i] === "}") {
				dybde--;
				if (dybde === 0) {
					blokker.push({
						navn,
						fraLinje: kilde.slice(0, start).split("\n").length,
						tilLinje: kilde.slice(0, i).split("\n").length,
					});
					break;
				}
			}
		}
	}
	return { bruk, blokker };
}

// Regel 5 — touch-target < 44 på interaktivt element (maskinelt avgjørbart).
function sjekkTouchTargets(fil, kilde, rel) {
	for (const tag of finnInteraktiveTagger(kilde)) {
		// hitSlop utvider effektivt mål: literal tall → +2×slop.
		const slopM = tag.tekst.match(/\bhitSlop=\{(\d+(?:\.\d+)?)\}/);
		const slop = slopM ? Number(slopM[1]) : 0;

		const kandidater = [];
		// a) inline style-objekt i taggen.
		const inline = avgjorHoyde(tag.tekst);
		if (inline) kandidater.push(inline);
		// b) styles.NAVN-referanser i taggen → slå opp i StyleSheet-blokken.
		for (const sm of tag.tekst.matchAll(/\bstyles\.([A-Za-z0-9_]+)/g)) {
			const blokk = finnStilBlokk(kilde, sm[1]);
			if (!blokk) continue;
			const h = avgjorHoyde(blokk);
			if (h) kandidater.push(h);
		}

		if (kandidater.length === 0) continue; // ikke maskinelt avgjørbart
		if (kandidater.some((k) => k.token)) continue; // theme.touchTargetMin → OK

		const maks = Math.max(...kandidater.map((k) => k.hoyde));
		const effektiv = maks + 2 * slop;
		if (effektiv < TOUCH_MIN) {
			hardFeil.push(
				`${rel}:${tag.linje}: <${tag.navn}> med touch-target ${effektiv}px < ${TOUCH_MIN} (bruk theme.touchTargetMin — kanon §3)`,
			);
		}
	}
}

function sjekkFil(fil) {
	filerSkannet += 1;
	const innhold = fs.readFileSync(fil, "utf8");
	const linjer = innhold.split("\n");
	const rel = path.relative(ROT, fil);
	const harTouchKomponent = INTERAKTIVE.some((n) => innhold.includes(n));
	const stilBruk = kartleggStilBruk(innhold);

	linjer.forEach((linje, idx) => {
		const lnr = idx + 1;
		if (erKommentar(linje)) return;
		const renset = utenFalskeHexKilder(linje);

		// 1. Hardkodet farge utenfor token-laget.
		if (/#[0-9A-Fa-f]{3,8}\b/.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: hardkodet hex-farge (bruk theme.color.X fra theme.ts)`,
			);
		}
		if (/\b(?:rgb|hsl)a?\s*\(/.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: hardkodet rgb/hsl-farge (bruk theme.color.X fra theme.ts)`,
			);
		}

		// 2. Font-størrelse < 12 (token-referanser tillatt).
		const erTokenFont = linje.includes("theme.font.size");
		const fz = renset.match(/fontSize\s*[:=]\s*[{"']?\s*(\d+(?:\.\d+)?)/);
		if (fz && !erTokenFont && Number(fz[1]) < FONT_MIN) {
			hardFeil.push(
				`${rel}:${lnr}: fontSize ${fz[1]} < ${FONT_MIN} (bruk theme.font.size.X, min micro=12)`,
			);
		}

		// 3a. Blink-keywords (WCAG 2.3.1).
		if (/\b(flash|blink|strobe)\b/i.test(renset)) {
			hardFeil.push(
				`${rel}:${lnr}: blink-keyword (flash/blink/strobe) — WCAG 2.3.1`,
			);
		}

		// 3b. Blink-rate: infinite animasjon raskere enn 334ms.
		if (/\binfinite\b/i.test(renset)) {
			const min = minsteVarighetMs(renset);
			if (min !== null && min < BLINK_MAKS_MS) {
				hardFeil.push(
					`${rel}:${lnr}: infinite animasjon med varighet ${min}ms (> 3/sek) — WCAG 2.3.1`,
				);
			}
		}

		// 4b. Literal numerisk duration uten skalar-referanse på linjen.
		const durM = renset.match(
			/\b(?:duration|animationDuration|transitionDuration)\s*:\s*(\d+(?:\.\d+)?)\b/,
		);
		const harSkalarPaaLinje =
			/\b(?:skalar|bevegelseSkalar|reducedMotionScalar|varighet)\b/.test(linje);
		if (durM && Number(durM[1]) > 0 && !harSkalarPaaLinje) {
			hardFeil.push(
				`${rel}:${lnr}: literal duration ${durM[1]} uten reducedMotionScalar (bruk varighet(theme.motion.duration.X, reduced))`,
			);
		}

		// 4c. theme.motion.duration brukt som duration uten skalar på linjen.
		if (
			/\bduration\s*:\s*[^,\n]*theme\.motion\.duration\./.test(renset) &&
			!harSkalarPaaLinje
		) {
			hardFeil.push(
				`${rel}:${lnr}: theme.motion.duration uten reducedMotionScalar — ALL bevegelse multipliseres med skalar (kanon §4)`,
			);
		}

		// ADVARSEL: (min)height-literal < 24 i fil med touch-komponent (WCAG 2.5.8).
		// Presisjon: literal i en stilblokk som beviselig kun brukes av ikke-
		// interaktive elementer (dekorativ strek/spacer) er ikke et touch-target;
		// blokker brukt av interaktive eies av regel 5 (HARD-FEIL < 44).
		const hM = renset.match(/\b(?:minHeight|height)\s*:\s*(\d+(?:\.\d+)?)\b/);
		if (hM && harTouchKomponent && Number(hM[1]) < 24) {
			const blokk = stilBruk.blokker.find(
				(b) => lnr >= b.fraLinje && lnr <= b.tilLinje,
			);
			const referertAv = blokk ? stilBruk.bruk.get(blokk.navn) : null;
			const kunDekorativ =
				referertAv &&
				referertAv.size > 0 &&
				[...referertAv].every((tag) => !INTERAKTIVE.includes(tag));
			const eidAvRegel5 =
				referertAv && [...referertAv].some((tag) => INTERAKTIVE.includes(tag));
			if (!kunDekorativ && !eidAvRegel5) {
				advarsler.push(
					`${rel}:${lnr}: mulig touch-target ${hM[1]}px < 24 (WCAG 2.5.8)`,
				);
			}
		}

		// ADVARSEL: infinite scroll i commerce-flyt.
		if (/\binfinite\s*-?\s*scroll\b/i.test(renset)) {
			advarsler.push(
				`${rel}:${lnr}: «infinite scroll» nevnt — vurder paginering`,
			);
		}
	});

	// 4a. Animasjons-API uten reduced-motion-håndtering i samme fil.
	const harAnimatedRN =
		/from\s+["']react-native["']/.test(innhold) && /\bAnimated\b/.test(innhold);
	const harReanimated = /from\s+["']react-native-reanimated["']/.test(innhold);
	const harHandtering =
		/useReducedMotion|bevegelseSkalar|reducedMotionScalar|isReduceMotionEnabled|AccessibilityInfo|\bvarighet\s*\(/.test(
			innhold,
		);
	if ((harAnimatedRN || harReanimated) && !harHandtering) {
		hardFeil.push(
			`${rel}: animasjons-API (Animated/reanimated) uten reduced-motion-håndtering (bruk useReducedMotion/bevegelseSkalar fra lib/motion)`,
		);
	}

	// Regel 5 — touch-target 44 (maskinelt avgjørbart).
	sjekkTouchTargets(fil, innhold, rel);
}

// Regel 6 — token-kjede-integritet (native-ekvivalent av web-lintens regel 5):
// apps/mobil/theme.ts SKAL være ren re-eksport av @kortreist/core/theme.
function sjekkTokenKjede() {
	const mobilTheme = path.join(MOBIL, "theme.ts");
	const relTheme = path.relative(ROT, mobilTheme);
	if (!fs.existsSync(mobilTheme)) {
		hardFeil.push(`${relTheme}: mangler — token-kjeden core → mobil er brutt`);
		return;
	}
	const kilde = fs.readFileSync(mobilTheme, "utf8");
	if (!/export\s+\*\s+from\s+["']@kortreist\/core\/theme["']/.test(kilde)) {
		hardFeil.push(
			`${relTheme}: re-eksporterer ikke @kortreist/core/theme — token-kjeden er brutt`,
		);
	}
	const kode = kilde
		.split("\n")
		.filter((l) => !erKommentar(l) && l.trim())
		.join("\n");
	if (/#[0-9A-Fa-f]{3,8}\b|\b\d{2,}\b/.test(kode)) {
		hardFeil.push(
			`${relTheme}: lokale råverdier i mobil-theme — tokens SKAL bo i packages/core/theme.ts (eneste kilde)`,
		);
	}
}

// ---------- kjøring ----------
sjekkTokenKjede();
for (const rot of SKANN_ROETTER) walk(rot);

// Dedup (samme funn skal ikke telles dobbelt).
const sett = new Set();
const hardUnik = hardFeil.filter((f) => {
	if (sett.has(f)) return false;
	sett.add(f);
	return true;
});

console.log(
	`[design-native] Skannet ${filerSkannet} filer (apps/mobil/{app,components,lib}).`,
);
for (const f of hardUnik) console.error(`[design-native] HARD-FEIL: ${f}`);
for (const a of advarsler) console.warn(`[design-native] ADVARSEL: ${a}`);

if (hardUnik.length > 0) {
	console.error(
		`[design-native] Resultat: FAIL (${hardUnik.length} hard-feil, ${advarsler.length} advarsler)`,
	);
	process.exit(1);
}
console.log(
	`[design-native] Resultat: PASS (0 hard-feil, ${advarsler.length} advarsler)`,
);
process.exit(0);
