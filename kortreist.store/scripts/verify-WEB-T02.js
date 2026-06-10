#!/usr/bin/env node
/**
 * verify-WEB-T02.js — selv-verifisering for WEB-T02 (Next.js App Router-skall, SSR verifisert).
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) STATISK  App Router-skall finnes: rot-layout, forside, helse-rute; @kortreist/core
 *               er avhengighet og transpileres; forsidens datasti går til @kortreist/core
 *               (direkte import eller via re-eksportflate i src/lib).
 *  (b) RUNTIME  prod-bygg: `pnpm --filter web build` exit 0 og .next/BUILD_ID finnes.
 *  (c) RUNTIME  `next start` (prod-modus) på ledig port; rå HTML hentes UTEN JS-kjøring:
 *               - GET /          → 200 text/html
 *               - <script>-blokker strippes; det som er igjen (det en JS-løs klient ser)
 *                 må inneholde ≥ MIN_MARKØRER distinkte navn-strenger hentet runtime fra
 *                 packages/core/web/data.ts → bevis på server-rendret innhold fra
 *                 @kortreist/core, ikke en tom klient-shell (RSC-payload i <script>
 *                 teller IKKE — derfor strippes script før søk).
 *               - strippet HTML har <html lang="nb"> og <h1>, og matcher IKKE
 *                 tom-shell-mønsteret <div id="root"></div> (synlig tekstlengde
 *                 logges kun informativt — kanonisk kriterium har ingen tekstterskel).
 *               - GET /api/helse → 200 og JSON { ok: true }.
 *
 * Aldri port 3000 (kan være opptatt av dev-server) — skanner 3207..3227 etter ledig.
 * Serverprosessgruppen drepes alltid (finally), også ved feil. Idempotent og ikke-interaktiv.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T02.js
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const CORE_DATA = path.join(ROT, "packages", "core", "web", "data.ts");

const MIN_MARKØRER = 3;
const START_FRIST_MS = 90 * 1000;

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
	return ok;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

// ---------- hjelpere ----------

/** Strip <script>…</script> (inkl. RSC-payload) — det som er igjen er det en JS-løs klient ser. */
function utenScript(html) {
	return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

/** Synlig tekst: strippet HTML uten tagger/entiteter, til lengdemåling. */
function synligTekst(strippetHtml) {
	return strippetHtml
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/&[a-z#0-9]+;/gi, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Navn-strenger fra @kortreist/core sin web-datamodul (runtime-kilde, ikke hardkodede kopier). */
function kjerneNavn() {
	const tekst = fs.readFileSync(CORE_DATA, "utf8");
	const navn = new Set();
	let m;
	const re = /\bnavn:\s*"([^"]{2,})"/g;
	while ((m = re.exec(tekst)) !== null) navn.add(m[1]);
	return [...navn];
}

function ledigPort(fra, til) {
	return new Promise((løs, avvis) => {
		const prøv = (p) => {
			if (p > til) return avvis(new Error(`ingen ledig port i ${fra}..${til}`));
			const s = net.createServer();
			s.once("error", () => {
				s.close(() => prøv(p + 1));
			});
			s.once("listening", () => {
				s.close(() => løs(p));
			});
			s.listen(p, "127.0.0.1");
		};
		prøv(fra);
	});
}

async function hent(url, timeoutMs = 10_000) {
	const res = await fetch(url, {
		signal: AbortSignal.timeout(timeoutMs),
		redirect: "manual",
		headers: { accept: "*/*" },
	});
	const tekst = await res.text();
	return {
		status: res.status,
		contentType: res.headers.get("content-type") || "",
		tekst,
	};
}

// ---------- sjekkene ----------

async function hoved() {
	const krav = { a: true, b: true, c: true };

	// ---------- (a) STATISK: skall + datasti til core ----------
	const layoutFil = path.join(WEB, "src", "app", "layout.tsx");
	const sideFil = path.join(WEB, "src", "app", "page.tsx");
	const helseFil = path.join(WEB, "src", "app", "api", "helse", "route.ts");

	if (fs.existsSync(layoutFil)) {
		const layout = fs.readFileSync(layoutFil, "utf8");
		const harHtml = /<html\b/.test(layout) && /\{children\}/.test(layout);
		if (
			!logg(
				"STATISK",
				harHtml,
				"(a) rot-layout",
				harHtml
					? "src/app/layout.tsx med <html> + {children}"
					: "layout mangler <html>/{children}",
			)
		)
			krav.a = false;
	} else {
		logg("STATISK", false, "(a) rot-layout", `mangler: ${layoutFil}`);
		krav.a = false;
	}

	if (
		!logg("STATISK", fs.existsSync(sideFil), "(a) forside", "src/app/page.tsx")
	)
		krav.a = false;

	if (fs.existsSync(helseFil)) {
		const helse = fs.readFileSync(helseFil, "utf8");
		const harGet = /export\s+(?:async\s+)?function\s+GET\b/.test(helse);
		if (
			!logg(
				"STATISK",
				harGet,
				"(a) helse-rute",
				harGet
					? "src/app/api/helse/route.ts eksporterer GET"
					: "route.ts mangler GET-eksport",
			)
		)
			krav.a = false;
	} else {
		logg("STATISK", false, "(a) helse-rute", `mangler: ${helseFil}`);
		krav.a = false;
	}

	const webPkg = JSON.parse(
		fs.readFileSync(path.join(WEB, "package.json"), "utf8"),
	);
	const harCoreDep = !!(webPkg.dependencies || {})["@kortreist/core"];
	const harNext = !!(webPkg.dependencies || {}).next;
	if (
		!logg(
			"STATISK",
			harCoreDep && harNext,
			"(a) avhengigheter",
			`next=${webPkg.dependencies?.next} @kortreist/core=${webPkg.dependencies?.["@kortreist/core"]}`,
		)
	)
		krav.a = false;

	const nextConfigFil = ["next.config.ts", "next.config.mjs", "next.config.js"]
		.map((f) => path.join(WEB, f))
		.find((f) => fs.existsSync(f));
	const transpilerCore = nextConfigFil
		? /transpilePackages\s*:\s*\[[^\]]*["']@kortreist\/core["']/.test(
				fs.readFileSync(nextConfigFil, "utf8"),
			)
		: false;
	if (
		!logg(
			"STATISK",
			transpilerCore,
			"(a) next.config transpilerer core",
			nextConfigFil ? path.basename(nextConfigFil) : "next.config.* mangler",
		)
	)
		krav.a = false;

	// Datastien: forsiden importerer fra @kortreist/core direkte ELLER via re-eksportflate i src/lib.
	if (fs.existsSync(sideFil)) {
		const side = fs.readFileSync(sideFil, "utf8");
		const importerCore = /from\s+"@kortreist\/core(\/[^"]*)?"/.test(side);
		const libImports = [
			...side.matchAll(/from\s+"@\/lib\/([a-zA-Z0-9_-]+)"/g),
		].map((m) => m[1]);
		const libViaCore =
			libImports.length > 0 &&
			libImports.every((navn) => {
				const fil = path.join(WEB, "src", "lib", `${navn}.ts`);
				return (
					fs.existsSync(fil) &&
					/from\s+"@kortreist\/core\//.test(fs.readFileSync(fil, "utf8"))
				);
			});
		const ok = importerCore || libViaCore;
		if (
			!logg(
				"STATISK",
				ok,
				"(a) forsidens datasti → @kortreist/core",
				importerCore
					? "direkte import"
					: libViaCore
						? `via re-eksportflater: ${libImports.join(", ")}`
						: `ingen core-sti funnet (lib-imports: ${libImports.join(", ") || "ingen"})`,
			)
		)
			krav.a = false;
	}

	const markører = kjerneNavn();
	if (
		!logg(
			"STATISK",
			markører.length >= MIN_MARKØRER,
			"(a) markør-kilde",
			`${markører.length} navn-strenger i packages/core/web/data.ts`,
		)
	)
		krav.a = false;

	// ---------- (b) RUNTIME: prod-bygg ----------
	const bygg = kjør(["pnpm", "--filter", "web", "build"]);
	const buildIdFil = path.join(WEB, ".next", "BUILD_ID");
	const byggOk = bygg.kode === 0 && fs.existsSync(buildIdFil);
	if (
		!logg(
			"RUNTIME",
			byggOk,
			"(b) next build (prod)",
			byggOk
				? `exit 0, BUILD_ID=${fs.readFileSync(buildIdFil, "utf8").trim()}`
				: `exit=${bygg.kode}\n${bygg.ut.slice(-3000)}`,
		)
	)
		krav.b = false;

	// ---------- (c) RUNTIME: next start + rå-HTML-bevis ----------
	if (!krav.b) {
		logg("RUNTIME", false, "(c) hoppet over", "(b) prod-bygg feilet");
		krav.c = false;
	} else {
		const port = await ledigPort(3207, 3227);
		const base = `http://127.0.0.1:${port}`;
		const nextBin = path.join(
			path.dirname(require.resolve("next/package.json", { paths: [WEB] })),
			"dist",
			"bin",
			"next",
		);
		let serverLogg = "";
		const server = spawn(
			process.execPath,
			[nextBin, "start", "-H", "127.0.0.1", "-p", String(port)],
			{
				cwd: WEB,
				detached: true, // egen prosessgruppe → hele treet kan drepes
				stdio: ["ignore", "pipe", "pipe"],
				env: { ...process.env, FORCE_COLOR: "0" },
			},
		);
		server.stdout.on("data", (d) => (serverLogg += d));
		server.stderr.on("data", (d) => (serverLogg += d));

		try {
			// Vent til prod-serveren svarer på helse-ruten.
			const frist = Date.now() + START_FRIST_MS;
			let oppe = false;
			while (Date.now() < frist && !oppe) {
				if (server.exitCode !== null) break; // prosessen døde under oppstart
				try {
					const r = await hent(`${base}/api/helse`, 3000);
					oppe = r.status === 200;
				} catch {
					/* ikke oppe ennå */
				}
				if (!oppe) await pause(500);
			}
			if (!oppe) {
				logg(
					"RUNTIME",
					false,
					"(c) next start",
					`serveren svarte ikke på ${base} innen ${START_FRIST_MS / 1000}s\n${serverLogg.slice(-2000)}`,
				);
				krav.c = false;
			} else {
				logg(
					"RUNTIME",
					true,
					"(c) next start (prod-modus)",
					`${base} oppe (pid ${server.pid})`,
				);

				// /api/helse → 200 { ok: true }
				const helse = await hent(`${base}/api/helse`);
				let helseOk = false;
				let helseDetalj = `status=${helse.status}`;
				try {
					const kropp = JSON.parse(helse.tekst);
					helseOk = helse.status === 200 && kropp.ok === true;
					helseDetalj = `status=${helse.status} kropp=${helse.tekst.slice(0, 120)}`;
				} catch {
					helseDetalj = `status=${helse.status} (ugyldig JSON: ${helse.tekst.slice(0, 80)})`;
				}
				if (!logg("RUNTIME", helseOk, "(c) GET /api/helse", helseDetalj))
					krav.c = false;

				// GET / → 200 text/html, rå HTML (ingen JS-kjøring i denne klienten)
				const fors = await hent(`${base}/`, 15_000);
				const erHtml =
					fors.status === 200 && /text\/html/.test(fors.contentType);
				if (
					!logg(
						"RUNTIME",
						erHtml,
						"(c) GET / svarer 200 text/html",
						`status=${fors.status} content-type=${fors.contentType}`,
					)
				)
					krav.c = false;

				if (erHtml) {
					const strippet = utenScript(fors.tekst);
					const tekst = synligTekst(strippet);

					const funnet = markører.filter((n) => strippet.includes(n));
					const nokMarkører = funnet.length >= MIN_MARKØRER;
					if (
						!logg(
							"RUNTIME",
							nokMarkører,
							"(c) server-rendret innhold fra @kortreist/core i rå HTML",
							`${funnet.length}/${markører.length} core-navn i <script>-strippet HTML (krav ≥${MIN_MARKØRER}): ${funnet.slice(0, 5).join(" | ")}${funnet.length > 5 ? " …" : ""}`,
						)
					)
						krav.c = false;

					// «Ikke tom shell» per kanonisk kriterium (byggespec §6 T02): rot-element
					// fra layout + overskrift i strippet HTML, og ikke tom-root-mønster.
					// Synlig tekstlengde logges KUN informativt — ingen vilkårlig terskel.
					const harLang = /<html\b[^>]*\blang="nb"/.test(strippet);
					const harH1 = /<h1\b/.test(strippet);
					const tomShell = /<div\s+id="root"\s*>\s*<\/div>/i.test(fors.tekst);
					const skallOk = harLang && harH1 && !tomShell;
					if (
						!logg(
							"RUNTIME",
							skallOk,
							"(c) ikke tom klient-shell",
							`lang=nb:${harLang} h1:${harH1} tom-root:${tomShell} (info: ${tekst.length} tegn synlig tekst i strippet HTML)`,
						)
					)
						krav.c = false;
				}
			}
		} finally {
			// Drep hele prosessgruppen (next start spawner workere).
			if (server.pid) {
				try {
					process.kill(-server.pid, "SIGTERM");
				} catch {
					/* allerede død */
				}
				await pause(1500);
				try {
					process.kill(-server.pid, "SIGKILL");
				} catch {
					/* borte */
				}
			}
		}
	}

	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T02 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
