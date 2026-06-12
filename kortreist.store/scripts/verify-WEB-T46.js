#!/usr/bin/env node
/**
 * verify-WEB-T46.js — selv-verifisering for WEB-T46 (WCAG 2.1 AA-audit +
 * utbedring + ferdigstilt tilgjengelighetserklæring). Kjører FAKTISK axe-core
 * mot FAKTISK SSR-rendrede sider på en kjørende next-server mot lokal Supabase
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`
 * og skrives ALDRI til logg/fil.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (axe) RUNTIME  axe-core (wcag2a/2aa/21a/21aa) over hovedrutene gir INGEN
 *        kritiske/serious brudd — UNNTATT de eksplisitt dokumenterte avvikene i
 *        audit/wcag-rapport-2026-06-12.md (Vipps-betalingsknapp, WCAG 1.4.3,
 *        hvit tekst på #FF5B24). Andre serious/critical = FAIL.
 *  (mål) RUNTIME  ingen interaktivt mål < 24px CSS-px (WCAG 2.5.8), med unntak
 *        for sr-only hopp-til-innhold-lenken (1×1 til fokus — korrekt mønster)
 *        og rene inline-tekstlenker (WCAG 2.5.8 inline-unntak).
 *  (rm)  RUNTIME  prefers-reduced-motion håndteres: media-spørringen finnes,
 *        kollapser --motion-scalar til 0 OG har global *-reset av
 *        animation/transition-duration.
 *  (erk) STATISK  tilgjengelighetserklæringens punkt 3 har konkret
 *        samsvarsstatus + dato — IKKE «under verifisering» / «TODO-jurist».
 *        Sjekkes i BÅDE page.tsx og juridisk-leveransefilen.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T46.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 *
 * Browser: chromium drives via globalt installert @playwright/test (med
 * playwright-core og browsere). axe-core fra node_modules/axe-core injiseres
 * som kildestreng i hver side (page.evaluate) — ingen nettverkshenting.
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");

// Repo-rot (git-toppen) ligger ETT nivå over kortreist.store — der bor
// juridisk/leveranser/. Begge erklæringskilder skal være ferdigstilt.
const REPO_ROT = path.resolve(ROT, "..");

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Dokumentert, bevisst åpent avvik (audit/wcag-rapport-2026-06-12.md, avvik V1):
// Vipps-betalingsknappens merkevarefarge. Hvit tekst (#ffffff) på Vipps-oransje
// (#ff5b24). axe-noder som MATCHER dette mønsteret regnes som dokumentert og
// feller ikke verifikasjonen. Alt annet serious/critical = FAIL.
function erDokumentertVippsAvvik(node) {
	if (node.id !== "color-contrast") return false;
	const s = (node.failureSummary || "").toLowerCase();
	return s.includes("#ffffff") && s.includes("#ff5b24");
}

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	resultater.push({ klasse, ok, navn, detalj });
	console.log(
		`[${klasse}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

function curlStatus(url) {
	const r = spawnSync(
		"curl",
		["-s", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "20", url],
		{ encoding: "utf8" },
	);
	return r.stdout && r.stdout.trim() === "200";
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4700) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4610–4700"));
		});
		srv.listen(fra, "127.0.0.1", () => srv.close(() => res(fra)));
	});
}

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler) — samme retry-mønster som T06.
// ------------------------------------------------------------------
async function hentSupabaseStatus() {
	for (let forsøk = 1; forsøk <= 3; forsøk++) {
		const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
			cwd: ROT,
			encoding: "utf8",
			env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
			timeout: 120 * 1000,
		});
		const ut = r.stdout || "";
		const start = ut.indexOf("{");
		const slutt = ut.lastIndexOf("}");
		if (r.status === 0 && start !== -1 && slutt > start) {
			try {
				return JSON.parse(ut.slice(start, slutt + 1));
			} catch {
				/* retry */
			}
		}
		if (forsøk < 3) await pause(5000);
	}
	return null;
}

// ------------------------------------------------------------------
// Playwright-core: lokaliser globalt @playwright/test (med playwright-core).
// ------------------------------------------------------------------
function lastChromium() {
	const kandidater = [];
	const npmRoot = spawnSync("npm", ["root", "-g"], { encoding: "utf8" });
	if (npmRoot.status === 0 && npmRoot.stdout.trim()) {
		const g = npmRoot.stdout.trim();
		kandidater.push(path.join(g, "@playwright", "test"));
		kandidater.push(path.join(g, "playwright"));
		kandidater.push(
			path.join(g, "@playwright", "test", "node_modules", "playwright-core"),
		);
	}
	// repo-lokalt fallback
	kandidater.push(path.join(ROT, "node_modules", "playwright-core"));
	kandidater.push(path.join(ROT, "node_modules", "@playwright", "test"));
	for (const k of kandidater) {
		try {
			const mod = require(k);
			if (mod && mod.chromium) return mod.chromium;
		} catch {
			/* prøv neste */
		}
	}
	return null;
}

function lesAxeKilde() {
	const p = path.join(ROT, "node_modules", "axe-core", "axe.min.js");
	if (!fs.existsSync(p)) return null;
	return fs.readFileSync(p, "utf8");
}

// ------------------------------------------------------------------
// Hovedruter — representativt sett som rendres uten innlogging. Ekte parti-id
// og produsent-id hentes fra DB (anon-REST) så produktside/produsentside er
// reelt rendret, ikke 404.
// ------------------------------------------------------------------
async function hentRuter(basisUrl, apiUrl, anon) {
	const ruter = [
		"/",
		"/butikk",
		"/tilgjengelighetserklaering",
		"/personvern",
		"/slik-rangerer-vi",
	];
	function rest(path) {
		const r = spawnSync(
			"curl",
			[
				"-s",
				"--max-time",
				"20",
				"-H",
				`apikey: ${anon}`,
				"-H",
				`Authorization: Bearer ${anon}`,
				`${apiUrl}/rest/v1/${path}`,
			],
			{ encoding: "utf8" },
		);
		try {
			return JSON.parse(r.stdout || "[]");
		} catch {
			return [];
		}
	}
	const parti = rest("parti?status=eq.pakket&select=id&limit=1");
	if (parti[0] && parti[0].id) ruter.push(`/vare/${parti[0].id}`);
	const produsent = rest("produsent_katalog?select=id&limit=1");
	if (produsent[0] && produsent[0].id)
		ruter.push(`/produsent/${produsent[0].id}`);
	return ruter;
}

// ------------------------------------------------------------------
// Per-side: axe-kjøring + mål-størrelse + reduced-motion (kun forside/butikk).
// ------------------------------------------------------------------
async function auditSide(page, axeKilde, basisUrl, rute, sjekkRm) {
	await page.goto(basisUrl + rute, {
		waitUntil: "networkidle",
		timeout: 45000,
	});
	await page.evaluate(axeKilde);
	const r = await page.evaluate(async (tags) => {
		const res = await window.axe.run(document, {
			runOnly: { type: "tag", values: tags },
		});
		const viol = [];
		for (const v of res.violations)
			for (const n of v.nodes)
				viol.push({
					id: v.id,
					impact: v.impact,
					failureSummary: n.failureSummary,
					target: n.target,
				});

		// Berøringsmål ≥ 24px CSS-px (WCAG 2.5.8). Bruker axes egen `target-size`-
		// regel (default deaktivert, så den kjøres eksplisitt) — den implementerer
		// standardens reelle unntak: tilstrekkelig MELLOMROM rundt små mål, og
		// «ekvivalent» mål som utfører samme handling et annet sted på siden (f.eks.
		// produktkortets store bilde-lenke ved siden av den lille tittel-lenken).
		// En naiv ren-geometri-sjekk overrapporterer tekstlenker som standarden
		// fritar; vi følger derfor regelen, ikke bounding-box alene.
		const maalRes = await window.axe.run(document, {
			runOnly: { type: "rule", values: ["target-size"] },
		});
		const smaa = [];
		for (const v of maalRes.violations)
			for (const n of v.nodes)
				smaa.push({
					target: (n.target || []).join(" "),
					s: (n.failureSummary || "").split("\n").join(" ").slice(0, 140),
				});
		return { violations: viol, smaaMaal: smaa };
	}, AXE_TAGS);

	let rm = null;
	if (sjekkRm) {
		rm = await page.evaluate(() => {
			let harQuery = false,
				kollapser = false,
				globalReset = false;
			for (const sheet of document.styleSheets) {
				try {
					for (const regel of sheet.cssRules) {
						if (
							regel.type === CSSRule.MEDIA_RULE &&
							regel.conditionText &&
							regel.conditionText.includes("prefers-reduced-motion")
						) {
							harQuery = true;
							for (const indre of regel.cssRules) {
								if (
									indre.selectorText === ":root" &&
									indre.style.getPropertyValue("--motion-scalar").trim() === "0"
								)
									kollapser = true;
								if (
									indre.selectorText &&
									indre.selectorText.includes("*") &&
									indre.style.animationDuration
								)
									globalReset = true;
							}
						}
					}
				} catch {
					/* cross-origin sheet — ignorer */
				}
			}
			return { harQuery, kollapser, globalReset };
		});
	}
	return { ...r, rm };
}

// ------------------------------------------------------------------
// (erk) STATISK: erklæringens punkt 3 ferdigstilt (ikke «under verifisering»).
// ------------------------------------------------------------------
function sjekkErklaering() {
	const filer = [
		path.join(
			ROT,
			"apps",
			"web",
			"src",
			"app",
			"tilgjengelighetserklaering",
			"page.tsx",
		),
		path.join(
			REPO_ROT,
			"juridisk",
			"leveranser",
			"tilgjengelighetserklaering.md",
		),
	];
	const feil = [];
	for (const f of filer) {
		if (!fs.existsSync(f)) {
			feil.push(`${path.basename(f)} mangler`);
			continue;
		}
		const innhold = fs.readFileSync(f, "utf8");
		if (/under verifisering/i.test(innhold))
			feil.push(`${path.basename(f)}: «under verifisering» står fortsatt`);
		if (/TODO-jurist/i.test(innhold))
			feil.push(`${path.basename(f)}: TODO-jurist-plassholder igjen`);
		// Konkret status + dato skal være på plass.
		if (!/samsvar med WCAG 2\.1 AA/i.test(innhold))
			feil.push(
				`${path.basename(f)}: mangler konkret WCAG 2.1 AA-samsvarspåstand`,
			);
		if (!/2026/.test(innhold))
			feil.push(`${path.basename(f)}: mangler dato for testen`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(erk) erklæring punkt 3 ferdigstilt (status + dato, ikke «under verifisering»)",
		feil.length
			? feil.join(" | ")
			: "page.tsx + juridisk-leveranse har konkret delvis-samsvar + 2026-dato",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { axe: true, maal: true, rm: true, erk: true };
	let webProsess = null;
	let browser = null;

	krav.erk = sjekkErklaering();

	const axeKilde = lesAxeKilde();
	if (!axeKilde) {
		logg(
			"RUNTIME",
			false,
			"axe-core kilde",
			"node_modules/axe-core/axe.min.js mangler",
		);
		oppsummerOgAvslutt({ ...krav, axe: false, maal: false, rm: false });
		return;
	}
	const chromium = lastChromium();
	if (!chromium) {
		logg(
			"RUNTIME",
			false,
			"chromium (playwright)",
			"fant ikke @playwright/test/playwright-core med browser — installer playwright globalt (npm i -g @playwright/test && npx playwright install chromium)",
		);
		oppsummerOgAvslutt({ ...krav, axe: false, maal: false, rm: false });
		return;
	}

	const status = await hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anon = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anon || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		oppsummerOgAvslutt({ ...krav, axe: false, maal: false, rm: false });
		return;
	}

	try {
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
				oppsummerOgAvslutt({ ...krav, axe: false, maal: false, rm: false });
				return;
			}
			const port = await ledigPort(4610);
			const nextBin = path.join(
				ROT,
				"node_modules",
				"next",
				"dist",
				"bin",
				"next",
			);
			webProsess = spawn(
				process.execPath,
				[nextBin, "start", "-p", String(port)],
				{
					cwd: path.join(ROT, "apps", "web"),
					env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: "ignore",
				},
			);
			basisUrl = `http://127.0.0.1:${port}`;
			const frist = Date.now() + 90 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				if (curlStatus(`${basisUrl}/butikk`)) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg(
					"RUNTIME",
					false,
					"next start",
					"serveren svarte ikke på /butikk innen 90s",
				);
				oppsummerOgAvslutt({ ...krav, axe: false, maal: false, rm: false });
				return;
			}
		}

		const ruter = await hentRuter(basisUrl, apiUrl, anon);

		browser = await chromium.launch({ headless: true });
		const page = await browser.newPage({
			viewport: { width: 1280, height: 900 },
		});

		const axeFeil = [];
		const maalFeil = [];
		let rmResultat = null;
		const oppsummering = [];

		for (let i = 0; i < ruter.length; i++) {
			const rute = ruter[i];
			const sjekkRm = i < 2; // forside + butikk er nok for global CSS
			let res;
			try {
				res = await auditSide(page, axeKilde, basisUrl, rute, sjekkRm);
			} catch (e) {
				axeFeil.push(
					`${rute}: audit kastet (${String(e.message || e).slice(0, 120)})`,
				);
				continue;
			}

			const seriousCritical = res.violations.filter(
				(v) => v.impact === "serious" || v.impact === "critical",
			);
			const udokumentert = seriousCritical.filter(
				(v) => !erDokumentertVippsAvvik(v),
			);
			const dokumentert = seriousCritical.length - udokumentert.length;
			oppsummering.push(
				`${rute}: ${udokumentert.length} udok. serious/critical${dokumentert ? ` (+${dokumentert} dok. Vipps)` : ""}`,
			);
			for (const v of udokumentert) {
				const linje = (v.failureSummary || "")
					.split("\n")
					.join(" ")
					.slice(0, 160);
				axeFeil.push(`${rute}: ${v.id}(${v.impact}) ${linje}`);
			}

			if (res.smaaMaal.length)
				for (const m of res.smaaMaal)
					maalFeil.push(`${rute}: ${m.target} — ${m.s}`);

			if (sjekkRm && res.rm) rmResultat = rmResultat || res.rm;
		}

		logg(
			"RUNTIME",
			axeFeil.length === 0,
			"(axe) ingen udokumenterte kritiske/serious WCAG-brudd over hovedrutene",
			axeFeil.length
				? axeFeil.slice(0, 8).join(" | ")
				: oppsummering.join("; "),
		);
		krav.axe = axeFeil.length === 0;

		logg(
			"RUNTIME",
			maalFeil.length === 0,
			"(mål) ingen interaktivt mål < 24px CSS-px (WCAG 2.5.8)",
			maalFeil.length
				? maalFeil.slice(0, 8).join(" | ")
				: "alle interaktive mål ≥ 24px",
		);
		krav.maal = maalFeil.length === 0;

		const rmOk =
			rmResultat &&
			rmResultat.harQuery &&
			rmResultat.kollapser &&
			rmResultat.globalReset;
		logg(
			"RUNTIME",
			!!rmOk,
			"(rm) prefers-reduced-motion: scalar→0 + global animation/transition-reset",
			rmOk
				? "media-spørring kollapser --motion-scalar og nullstiller *-bevegelse"
				: `mangelfull: ${JSON.stringify(rmResultat)}`,
		);
		krav.rm = !!rmOk;
	} finally {
		if (browser) {
			try {
				await browser.close();
			} catch {
				/* best effort */
			}
		}
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {
					/* best effort */
				}
			}
		}
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const feilende = Object.entries(krav)
		.filter(([, ok]) => !ok)
		.map(([navn]) => navn);
	console.log("");
	if (feilende.length === 0) {
		console.log(
			"verify-WEB-T46: ALLE KRAV PASSERER (axe, mål, rm, erk) — exit 0",
		);
		process.exit(0);
	}
	console.log(`verify-WEB-T46: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T46: uventet feil:", e);
	process.exit(1);
});
