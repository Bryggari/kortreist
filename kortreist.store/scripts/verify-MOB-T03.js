#!/usr/bin/env node
/**
 * verify-MOB-T03.js — selv-verifisering for MOB-T03 (theme.ts-paritet + native
 * design-lint, spec/07 §P3.3; kanon spec/01-design-system.md §2/§3/§4/§6/§7).
 *
 * Krav (ordre MOB-T03 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK   apps/mobil/theme.ts er ren re-eksportflate for
 *       @kortreist/core/theme — ingen lokale råverdier (hex/tall) i mobilfila.
 *  (p1) PARITET   programmatisk: theme lastet fra apps/mobil/theme.ts er
 *       dypt identisk (deepStrictEqual) med theme fra packages/core/theme.ts.
 *       Lasting via typescript.transpileModule + node:vm (ingen gjetting på
 *       kildetekst — faktiske verdier sammenlignes).
 *  (k1) KANON     lastede tokens matcher spec/01 §2-invariantene:
 *       touchTargetMin 44; motion enter=225/exit=195/standard=300/tak(max)=400
 *       og ALLE varigheter ≤ 400; reducedMotionScalar finnes (default 1);
 *       easing-kurver; spacing 8pt [0,4,8,12,16,24,32,48]; radius sm8/md12/lg16;
 *       typeskala display→micro med min=12 og alle ≥ 12; vekt 400/500/600;
 *       serif+sans; fargegrupper (canvas off-white-lys, primær grønn, aksent
 *       terrakotta, dybde via elevation none/sm/md); rules.maxFlashesPerSecond=3.
 *  (l1) LINT-FANGST  plantet testfil med hardkodet farge, font<12, literal
 *       duration, Animated uten håndtering, touch-target<44, blink-keyword og
 *       infinite<334ms gir exit ≠ 0 i scripts/verify-design-native.js og
 *       ALLE HARD-FEIL-klassene (1–5, 7 funn) meldes for den plantede fila.
 *       Testfilen ryddes ALLTID opp (finally).
 *  (l2) LINT-GRØNN   verify-design-native.js på hele apps/mobil → exit 0
 *       (0 HARD-FEIL i eksisterende skjermer).
 *  (l3) PLAN      alle UI-MOB-tasks i plan-mobil.sjef.json har
 *       verify-design-native.js i verify_command (lint påført hver UI-task).
 *  (t)  RUNTIME   `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T03.js
 */

const { spawnSync } = require("node:child_process");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const ROT = path.resolve(__dirname, "..");
const MOBIL_ROT = path.join(ROT, "apps", "mobil");
const MOBIL_THEME = path.join(MOBIL_ROT, "theme.ts");
const CORE_THEME = path.join(ROT, "packages", "core", "theme.ts");
const LINT = path.join(ROT, "scripts", "verify-design-native.js");
const PLAN = path.join(ROT, "plan-mobil.sjef.json");
const PLANTET = path.join(MOBIL_ROT, "components", "__mob-t03-plantet.tsx");
const PLANTET_THEME = path.join(MOBIL_ROT, "components", "theme.ts");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

// ------------------------------------------------------------------
// TS-modullaster: transpiler .ts → CommonJS og evaluer i node:vm med
// minimal require-oppløsning (relativt + @kortreist/core/*). Gir de
// FAKTISKE token-verdiene — ikke regex-gjetting på kildetekst.
// ------------------------------------------------------------------
function lastTsModul(fil, cache = new Map()) {
	const nokkel = path.resolve(fil);
	if (cache.has(nokkel)) return cache.get(nokkel).exports;
	const kilde = fs.readFileSync(nokkel, "utf8");
	const js = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
		},
		fileName: nokkel,
	}).outputText;
	const modul = { exports: {} };
	cache.set(nokkel, modul);
	const losOpp = (spes) => {
		if (spes.startsWith(".")) {
			const basis = path.resolve(path.dirname(nokkel), spes);
			for (const kandidat of [basis, `${basis}.ts`, `${basis}/index.ts`]) {
				if (fs.existsSync(kandidat) && fs.statSync(kandidat).isFile()) {
					return kandidat;
				}
			}
			throw new Error(`fant ikke relativ import «${spes}» fra ${nokkel}`);
		}
		if (spes.startsWith("@kortreist/core/")) {
			const rest = spes.slice("@kortreist/core/".length);
			const kandidat = path.join(ROT, "packages", "core", `${rest}.ts`);
			if (fs.existsSync(kandidat)) return kandidat;
			throw new Error(`fant ikke ${spes} → ${kandidat}`);
		}
		throw new Error(
			`uventet import «${spes}» i token-kjeden (theme skal være avhengighetsfri)`,
		);
	};
	vm.runInNewContext(
		js,
		{
			module: modul,
			exports: modul.exports,
			require: (spes) => lastTsModul(losOpp(spes), cache),
		},
		{ filename: nokkel },
	);
	return modul.exports;
}

// ------------------------------------------------------------------
// (s1) STATISK — mobil-theme er ren re-eksport, ingen lokale råverdier
// ------------------------------------------------------------------
function sjekkReEksport() {
	const feil = [];
	if (!fs.existsSync(MOBIL_THEME)) {
		logg("STATISK", false, "(s1) apps/mobil/theme.ts", "fila mangler");
		return false;
	}
	const kilde = fs.readFileSync(MOBIL_THEME, "utf8");
	if (!/export\s+\*\s+from\s+["']@kortreist\/core\/theme["']/.test(kilde)) {
		feil.push("re-eksporterer ikke @kortreist/core/theme");
	}
	const kode = kilde
		.split("\n")
		.filter((l) => {
			const t = l.trim();
			return (
				t && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*")
			);
		})
		.join("\n");
	if (/#[0-9A-Fa-f]{3,8}\b|\b\d{2,}\b/.test(kode)) {
		feil.push(
			"inneholder lokale råverdier (hex/tall) — skal være ren re-eksport",
		);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) apps/mobil/theme.ts er ren re-eksport av @kortreist/core/theme",
		feil.length ? feil.join(" | ") : "ingen lokale token-verdier",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (p1) PARITET — mobil-theme === core-theme (dyp, programmatisk)
// ------------------------------------------------------------------
function sjekkParitet() {
	try {
		const mobil = lastTsModul(MOBIL_THEME);
		const core = lastTsModul(CORE_THEME);
		if (!mobil.theme || !core.theme) {
			logg(
				"PARITET",
				false,
				"(p1) theme-eksport",
				"theme-objekt mangler i eksport",
			);
			return { ok: false, theme: null };
		}
		// JSON-normalisering: modulene evalueres i separate vm-realmer med ulike
		// Object.prototype — verdiidentitet er kravet, ikke realm-identitet.
		const mobilNorm = JSON.parse(JSON.stringify(mobil.theme));
		const coreNorm = JSON.parse(JSON.stringify(core.theme));
		assert.deepStrictEqual(mobilNorm, coreNorm);
		logg(
			"PARITET",
			true,
			"(p1) apps/mobil/theme.ts ≡ packages/core/theme.ts",
			`deepStrictEqual OK (${Object.keys(coreNorm).length} token-grupper: ${Object.keys(coreNorm).join(", ")})`,
		);
		return { ok: true, theme: coreNorm };
	} catch (e) {
		logg("PARITET", false, "(p1) token-paritet", e.message.slice(0, 300));
		return { ok: false, theme: null };
	}
}

// ------------------------------------------------------------------
// (k1) KANON — tokens matcher spec/01 §2-invariantene
// ------------------------------------------------------------------
function hexTilRgb(hex) {
	const h = hex.replace("#", "");
	const f =
		h.length === 3
			? h
					.split("")
					.map((c) => c + c)
					.join("")
			: h;
	return {
		r: parseInt(f.slice(0, 2), 16),
		g: parseInt(f.slice(2, 4), 16),
		b: parseInt(f.slice(4, 6), 16),
	};
}

function sjekkKanon(t) {
	if (!t) {
		logg(
			"KANON",
			false,
			"(k1) kanon-sammenligning",
			"ingen theme lastet (p1 feilet)",
		);
		return false;
	}
	const feil = [];
	const krev = (betingelse, melding) => {
		if (!betingelse) feil.push(melding);
	};

	// Motion (spec/01 §2: enter225/exit195/standard300/tak400 + reducedMotionScalar).
	krev(
		t.motion.duration.enter === 225,
		`motion.duration.enter=${t.motion.duration.enter}≠225`,
	);
	krev(
		t.motion.duration.exit === 195,
		`motion.duration.exit=${t.motion.duration.exit}≠195`,
	);
	krev(
		t.motion.duration.standard === 300,
		`motion.duration.standard=${t.motion.duration.standard}≠300`,
	);
	krev(
		t.motion.duration.max === 400,
		`motion.duration.max=${t.motion.duration.max}≠400 (tak)`,
	);
	krev(
		Object.values(t.motion.duration).every((v) => v <= 400),
		"varighet over tak 400ms",
	);
	krev(
		typeof t.motion.reducedMotionScalar === "number" &&
			t.motion.reducedMotionScalar === 1,
		`reducedMotionScalar=${t.motion.reducedMotionScalar}≠1 (default)`,
	);
	krev(
		["standard", "decelerate", "accelerate"].every(
			(k) =>
				typeof t.motion.easing?.[k] === "string" &&
				t.motion.easing[k].startsWith("cubic-bezier"),
		),
		"easing-kurver (standard/decelerate/accelerate) mangler",
	);

	// Touch-target (spec/01 §2: touchTargetMin 44).
	krev(t.touchTargetMin === 44, `touchTargetMin=${t.touchTargetMin}≠44`);

	// Spacing 8pt (4–48) og radius sm8/md12/lg16.
	try {
		assert.deepStrictEqual([...t.space], [0, 4, 8, 12, 16, 24, 32, 48]);
	} catch {
		feil.push(`space=[${t.space}]≠[0,4,8,12,16,24,32,48]`);
	}
	krev(t.radius.sm === 8, `radius.sm=${t.radius.sm}≠8`);
	krev(t.radius.md === 12, `radius.md=${t.radius.md}≠12`);
	krev(t.radius.lg === 16, `radius.lg=${t.radius.lg}≠16`);

	// Type (serif+sans, skala display→micro, min 12, vekt 400/500/600).
	krev(
		typeof t.font.serif === "string" && t.font.serif.length > 0,
		"font.serif mangler",
	);
	krev(
		typeof t.font.sans === "string" && t.font.sans.length > 0,
		"font.sans mangler",
	);
	const s = t.font.size;
	krev(
		s.min === 12 && s.micro === 12,
		`font.size.min/micro=${s.min}/${s.micro}≠12`,
	);
	krev(
		s.display > s.h1 &&
			s.h1 > s.h2 &&
			s.h2 > s.h3 &&
			s.h3 >= s.body &&
			s.body > s.small &&
			s.small > s.micro,
		"typeskala ikke fallende display→micro",
	);
	krev(
		Object.values(s).every((v) => v >= 12),
		"font-størrelse under 12 i skalaen",
	);
	krev(
		t.font.weight.regular === "400" &&
			t.font.weight.medium === "500" &&
			t.font.weight.semibold === "600",
		`font.weight=${JSON.stringify(t.font.weight)}≠400/500/600`,
	);

	// Farge (off-white/grønn/terrakotta + dybde) — karaktertest på faktiske hex.
	for (const k of [
		"canvas",
		"surface",
		"primary",
		"onPrimary",
		"accent",
		"success",
		"warning",
		"error",
		"textPrimary",
	]) {
		krev(
			typeof t.color[k] === "string" && t.color[k].length > 0,
			`color.${k} mangler`,
		);
	}
	const canvas = hexTilRgb(t.color.canvas);
	krev(
		canvas.r >= 230 &&
			canvas.g >= 230 &&
			canvas.b >= 220 &&
			canvas.r >= canvas.b,
		`color.canvas=${t.color.canvas} er ikke varm off-white`,
	);
	const prim = hexTilRgb(t.color.primary);
	krev(
		prim.g > prim.r && prim.g > prim.b,
		`color.primary=${t.color.primary} er ikke grønn`,
	);
	const aksent = hexTilRgb(t.color.accent);
	krev(
		aksent.r > aksent.g && aksent.g > aksent.b,
		`color.accent=${t.color.accent} er ikke terrakotta`,
	);

	// Dybde: elevation none/sm/md (premium, ikke flatt).
	krev(t.elevation.none?.elevation === 0, "elevation.none ikke 0");
	for (const k of ["sm", "md"]) {
		krev(
			t.elevation[k] &&
				t.elevation[k].shadowOpacity > 0 &&
				t.elevation[k].elevation > 0,
			`elevation.${k} mangler dybde`,
		);
	}

	// Lovgulv-regler i tokens (spec/01 §7).
	krev(
		t.rules.maxFlashesPerSecond === 3,
		`rules.maxFlashesPerSecond=${t.rules.maxFlashesPerSecond}≠3`,
	);
	krev(t.rules.wcagLevel === "AA", `rules.wcagLevel=${t.rules.wcagLevel}≠AA`);

	logg(
		"KANON",
		feil.length === 0,
		"(k1) tokens matcher spec/01 §2-invariantene",
		feil.length
			? feil.join(" | ")
			: `enter=225 exit=195 standard=300 max=400 scalar=1 touch=44 space=8pt(0–48) radius=8/12/16 min-font=12 vekt=400/500/600 canvas=${t.color.canvas} primær=${t.color.primary} aksent=${t.color.accent}`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (l1)+(l2) LINT — plantet brudd fanges; ren kjøring er grønn
// ------------------------------------------------------------------
function kjorLint() {
	const r = spawnSync("node", [LINT], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, FORCE_COLOR: "0" },
		timeout: 120 * 1000,
	});
	return { status: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const PLANTET_KILDE = `import { Animated, Pressable, Text } from "react-native";
export function PlantetLintTest() {
	return (
		<Pressable style={{ height: 30 }}>
			<Text style={{ fontSize: 10, color: "#FF0000" }}>plantet</Text>
		</Pressable>
	);
}
export const plantetMotion = { duration: 200 };
export const plantetAnimasjon = "blink 100ms infinite";
`;

function sjekkLintFangst() {
	const feil = [];
	try {
		fs.writeFileSync(PLANTET, PLANTET_KILDE);
		// Loophole-test: en theme.ts plantet INNE i skannerøttene er IKKE
		// token-laget og SKAL lintes fullt ut (råverdi der = HARD-FEIL).
		fs.writeFileSync(PLANTET_THEME, 'export const lokal = "#123456";\n');
		const { status, ut } = kjorLint();
		if (status === 0) feil.push("lint exitet 0 med plantet brudd");
		const relPlantet = path.relative(ROT, PLANTET);
		const relPlantetTheme = path.relative(ROT, PLANTET_THEME);
		if (
			!ut
				.split("\n")
				.some(
					(l) => /hardkodet hex-farge/.test(l) && l.includes(relPlantetTheme),
				)
		) {
			feil.push(
				"plantet theme.ts i components/ ble ikke lintet (basename-loophole)",
			);
		}
		const klasser = [
			["hardkodet hex-farge", /hardkodet hex-farge/],
			["fontSize < 12", /fontSize 10 < 12/],
			[
				"literal duration uten skalar",
				/literal duration 200 uten reducedMotionScalar/,
			],
			[
				"Animated uten reduced-motion",
				/animasjons-API \(Animated\/reanimated\) uten reduced-motion/,
			],
			["blink-keyword (WCAG 2.3.1)", /blink-keyword \(flash\/blink\/strobe\)/],
			[
				"infinite < 334ms (WCAG 2.3.1)",
				/infinite animasjon med varighet 100ms/,
			],
			["touch-target < 44", /touch-target 30px < 44/],
		];
		for (const [navn, re] of klasser) {
			const linje = ut
				.split("\n")
				.find((l) => re.test(l) && l.includes(relPlantet));
			if (!linje)
				feil.push(`HARD-FEIL-klasse «${navn}» ikke meldt for plantet fil`);
		}
		logg(
			"LINT",
			feil.length === 0,
			"(l1) plantet brudd gir exit ≠ 0 med alle HARD-FEIL-klasser (1–5)",
			feil.length
				? feil.join(" | ")
				: `exit=${status}, alle 7 funn (klasse 1–5) meldt for ${relPlantet}`,
		);
	} catch (e) {
		feil.push(e.message);
		logg("LINT", false, "(l1) plantet brudd", e.message);
	} finally {
		// Oppryddingsgaranti: testfilene skal ALDRI bli liggende.
		for (const f of [PLANTET, PLANTET_THEME]) {
			if (fs.existsSync(f)) fs.unlinkSync(f);
		}
	}
	return feil.length === 0;
}

function sjekkLintGronn() {
	const { status, ut } = kjorLint();
	const sisteLinje = ut.trim().split("\n").pop();
	logg(
		"LINT",
		status === 0,
		"(l2) verify-design-native.js på hele apps/mobil → 0 HARD-FEIL",
		`exit=${status}; ${sisteLinje}`,
	);
	return status === 0;
}

// ------------------------------------------------------------------
// (l3) PLAN — lint påført verify_command på alle UI-MOB-tasks
// ------------------------------------------------------------------
const UI_TASKS = [
	"MOB-T05",
	"MOB-T06",
	"MOB-T07",
	"MOB-T08",
	"MOB-T10",
	"MOB-T12",
	"MOB-T13",
];

function sjekkPlan() {
	const feil = [];
	try {
		const plan = JSON.parse(fs.readFileSync(PLAN, "utf8"));
		for (const id of UI_TASKS) {
			const task = (plan.tasks || []).find((t) => t.id === id);
			if (!task) {
				feil.push(`${id} mangler i plan-mobil.sjef.json`);
			} else if (
				!String(task.verify_command || "").includes("verify-design-native.js")
			) {
				feil.push(`${id}.verify_command mangler verify-design-native.js`);
			}
		}
	} catch (e) {
		feil.push(`kunne ikke lese plan: ${e.message}`);
	}
	logg(
		"PLAN",
		feil.length === 0,
		"(l3) verify-design-native.js i verify_command på alle UI-MOB-tasks",
		feil.length
			? feil.join(" | ")
			: `${UI_TASKS.length} UI-tasks (${UI_TASKS.join(", ")})`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (t) RUNTIME — tsc --noEmit i apps/mobil
// ------------------------------------------------------------------
function sjekkTsc() {
	const r = spawnSync("pnpm", ["exec", "tsc", "--noEmit"], {
		cwd: MOBIL_ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	const ut = (r.stdout || "") + (r.stderr || "");
	logg(
		"RUNTIME",
		r.status === 0,
		"(t) tsc --noEmit apps/mobil",
		r.status === 0 ? "grønt" : ut.slice(-1500),
	);
	return r.status === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
const krav = {};
krav.s1 = sjekkReEksport();
const paritet = sjekkParitet();
krav.p1 = paritet.ok;
krav.k1 = sjekkKanon(paritet.theme);
krav.l1 = sjekkLintFangst();
krav.l2 = sjekkLintGronn();
krav.l3 = sjekkPlan();
krav.t = sjekkTsc();

const alle = Object.values(krav).every(Boolean);
console.log("");
console.log(
	`verify-MOB-T03: ${alle ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
		Object.entries(krav)
			.map(([k, v]) => `${k}=${v ? "PASS" : "FAIL"}`)
			.join(" "),
);
process.exit(alle ? 0 : 1);
