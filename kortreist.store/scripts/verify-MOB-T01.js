#!/usr/bin/env node
/**
 * verify-MOB-T01.js — selv-verifisering for MOB-T01 (kjerne-i-rot-
 * konsolidering + mobil-konformitet, spec/07 §P1b/§P2/§P6). Alt kjører mot
 * LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime
 * fra `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre MOB-T01 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  ingen mobil-skjerm beregner mva/kr/kg/tilgjengelig inline:
 *       ingen `mengde_tilgjengelig − mengde_reservert`-aritmetikk, ingen
 *       mva-satser (0.15/0.25/«* (1 +»), ingen Math.ceil-avrunding, ingen
 *       toFixed(2)/toFixed(0)-prisformat, ingen LEVERINGSGEBYR-konstant —
 *       og skjermene importerer core-symbolene (kjopbarMengde, prisInklMva,
 *       utkastFraCheckoutLinjer, kroner, erReddetKlasse, KATEGORI_ETIKETT).
 *  (s2) STATISK  ingen mobil-fil reimplementerer atomiske operasjoner:
 *       alle .rpc()-kall er i den lukkede listen av EKSISTERENDE RPC-er;
 *       ingen insert/update/upsert/delete mot kurv/ordre/ordrelinje/
 *       reservasjon/betaling/salgsbilag/sporingspost/parti/haccp; ingen
 *       SQL-funksjonsdefinisjon i mobil-treet.
 *  (s3) STATISK  mobil-typer kun fra genererte typer (WEB-T32/§18.4-G4):
 *       ingen håndskrevne `type *Rad/*Oppslag/*Detalj = { … }`-radmodeller;
 *       hver skjerm som leser DB importerer Tables/Database fra
 *       @kortreist/core (domene/db.types).
 *  (s4) STATISK  kjerne-i-rot på plass: core-rot eier format/merking/
 *       lesemodell/katalog/kurv/ordre/favoritt/parti/regnskapseksport-
 *       grunnlag; core/web/format + merking er rene re-eksport-skall; web
 *       lib/kurv+ordre+favoritt re-importerer core-rot.
 *  (t)  RUNTIME  `tsc --noEmit` grønt i BÅDE apps/mobil og apps/web.
 *  (w)  RUNTIME  web-regresjon: verify-WEB-T05 + T06 + T07 fortsatt grønne
 *       (katalog/produktside/produsentside) mot ÉN delt next-server
 *       (VERIFY_WEB_URL-gjenbruk — scriptene curl-er selv og verifiserer
 *       servert HTML).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T01.js
 * (VERIFY_MOB_SKIP_WEB=1 hopper over (w) — KUN for rask lokal iterasjon,
 *  gir exit 1 slik at gaten aldri kan bestås uten web-regresjonen.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const MOBIL_APP = path.join(ROT, "apps", "mobil", "app");
const MOBIL_ROT = path.join(ROT, "apps", "mobil");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 15 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4980) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4910–4980"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

function alleTsxFiler(dir) {
	const ut = [];
	for (const navn of fs.readdirSync(dir)) {
		const sti = path.join(dir, navn);
		const st = fs.statSync(sti);
		if (st.isDirectory()) ut.push(...alleTsxFiler(sti));
		else if (/\.(tsx|ts)$/.test(navn)) ut.push(sti);
	}
	return ut;
}

/** Kodelinjer uten kommentarer (kommentarer kan omtale forbudene). */
function utenKommentarer(kilde) {
	return kilde
		.split("\n")
		.filter((l) => {
			const t = l.trim();
			return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
		})
		.join("\n");
}

const rel = (sti) => path.relative(ROT, sti);

// ------------------------------------------------------------------
// (s1) STATISK — ingen inline beregning av mva/kr/kg/tilgjengelig
// ------------------------------------------------------------------
function sjekkInlineBeregning() {
	const feil = [];
	const filer = alleTsxFiler(MOBIL_APP);
	const FORBUD = [
		[
			/mengde_tilgjengelig[^\n]{0,120}[-+][^\n]{0,120}mengde_reservert/,
			"tilgjengelig regnes inline (mengde_tilgjengelig ± mengde_reservert) — bruk core kjopbarMengde",
		],
		[
			/Math\.ceil\(/,
			"Math.ceil-avrunding i skjerm — avrunding eies av core/RPC (0007)",
		],
		[
			/\*\s*\(\s*1\s*\+/,
			"mva regnes inline (* (1 + …)) — bruk core prisInklMva/byggOrdreUtkast",
		],
		[
			/(^|[^\d.])0\.15(?![\d])/,
			"mva-sats 0.15 hardkodet i skjerm — satsene bor i core (MVA_VARE)",
		],
		[
			/(^|[^\d.])0\.25(?![\d])/,
			"mva-sats 0.25 hardkodet i skjerm — satsene bor i core (MVA_TJENESTE)",
		],
		[
			/toFixed\(\s*[02]\s*\)/,
			"prisformat med toFixed(2)/toFixed(0) — bruk core kroner/kronerDesimal",
		],
		[
			/LEVERINGSGEBYR/,
			"skjerm-egen leveringsgebyr-konstant — gebyret kommer fra core-kontrakten",
		],
	];
	for (const fil of filer) {
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		for (const [mønster, melding] of FORBUD) {
			if (mønster.test(kode)) feil.push(`${rel(fil)}: ${melding}`);
		}
	}

	// Skjermene som viser tall SKAL hente dem fra core-symboler.
	const KRAV = [
		[
			"app/katalog/index.tsx",
			["kjopbarMengde", "prisInklMva", "erReddetKlasse", "KATEGORI_ETIKETT"],
		],
		[
			// MOB-T02: vareruten er migrert til kanonisk parti_id (spec/07 §P4).
			"app/vare/[parti_id].tsx",
			["kjopbarMengde", "prisInklMva", "kanoniskKlasse", "KATEGORI_ETIKETT"],
		],
		[
			"app/kurv/index.tsx",
			[
				"utkastFraCheckoutLinjer",
				"prisInklMva",
				"kroner",
				"hentMinKurv",
				"RESERVASJON_TTL_SEKUNDER",
			],
		],
		[
			"app/checkout/index.tsx",
			["utkastFraCheckoutLinjer", "kroner", "hentMinKurv"],
		],
		[
			"app/bonde/parti/index.tsx",
			["kanoniskKlasse", "klasseEtikett", "erReddetKlasse", "KATEGORI_ETIKETT"],
		],
	];
	for (const [relSti, symboler] of KRAV) {
		const sti = path.join(MOBIL_ROT, relSti);
		if (!fs.existsSync(sti)) {
			feil.push(`${relSti}: mangler`);
			continue;
		}
		const kilde = fs.readFileSync(sti, "utf8");
		if (!/from\s+["']@kortreist\/core\//.test(kilde)) {
			feil.push(`${relSti}: importerer ikke fra @kortreist/core`);
		}
		for (const symbol of symboler) {
			if (!kilde.includes(symbol)) {
				feil.push(`${relSti}: bruker ikke core-symbolet ${symbol}`);
			}
		}
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) ingen inline mva/kr-kg/tilgjengelig-beregning i mobil-skjermer",
		feil.length
			? feil.join(" | ")
			: `${filer.length} filer sjekket; core-symboler i bruk`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s2) STATISK — ingen reimplementasjon av atomiske operasjoner
// ------------------------------------------------------------------
function sjekkAtomiskeOperasjoner() {
	const feil = [];
	// De EKSISTERENDE RPC-ene mobil har lov å kalle (ordre MOB-T01 + lesende
	// hjelpe-RPC min_plukkrute fra 0008 — definert i supabase/migrations).
	const TILLATTE_RPC = new Set([
		"legg_i_kurv",
		"oppdater_kurv_mengde",
		"fjern_fra_kurv",
		"reserver_for_kurv",
		"ordre_betalt_hendelse_b",
		"pakk_signer_hendelse_a_v2",
		"sjafor_bekreft_levering",
		"min_plukkrute",
	]);
	// Tabeller der skriving KUN skjer via RPC (kanon §18.1.4 / F4).
	const BESKYTTEDE_TABELLER =
		"kurv|ordre|ordrelinje|reservasjon|betaling|salgsbilag|sporingspost|parti|haccp";
	const SKRIVE_MØNSTER = new RegExp(
		`\\.from\\(\\s*["'](?:${BESKYTTEDE_TABELLER})["']\\s*\\)[\\s\\S]{0,160}?\\.(insert|update|upsert|delete)\\(`,
	);

	const filer = alleTsxFiler(MOBIL_ROT).filter(
		(f) =>
			!f.includes(`${path.sep}node_modules${path.sep}`) &&
			!f.includes(`${path.sep}dist${path.sep}`),
	);
	const rpcKall = new Set();
	for (const fil of filer) {
		const kilde = fs.readFileSync(fil, "utf8");
		const kode = utenKommentarer(kilde);
		for (const m of kode.matchAll(/\.rpc\(\s*["']([a-z_0-9]+)["']/g)) {
			rpcKall.add(m[1]);
			if (!TILLATTE_RPC.has(m[1])) {
				feil.push(`${rel(fil)}: kaller ukjent/ny RPC «${m[1]}»`);
			}
		}
		if (SKRIVE_MØNSTER.test(kode)) {
			feil.push(
				`${rel(fil)}: skriver direkte mot RPC-eid tabell (${BESKYTTEDE_TABELLER})`,
			);
		}
		if (/create\s+(or\s+replace\s+)?function/i.test(kode)) {
			feil.push(
				`${rel(fil)}: ser ut til å definere en SQL-funksjon (ny RPC er forbudt)`,
			);
		}
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s2) atomiske operasjoner kun via eksisterende RPC",
		feil.length
			? feil.join(" | ")
			: `RPC-kall i mobil: ${[...rpcKall].sort().join(", ") || "(ingen)"}`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s3) STATISK — typer kun fra genererte typer
// ------------------------------------------------------------------
function sjekkTyper() {
	const feil = [];
	const filer = alleTsxFiler(MOBIL_APP);
	for (const fil of filer) {
		const kilde = fs.readFileSync(fil, "utf8");
		const kode = utenKommentarer(kilde);
		// Håndskrevne rad-modeller (objekt-literal) er forbudt — rad-typer
		// avledes med Pick<Tables<…>>/Database[…] fra db.types (§18.4-G4).
		const m = kode.match(/type\s+[A-Za-z]*(Rad|Oppslag|Detalj)\b\s*=\s*\{/);
		if (m) {
			feil.push(`${rel(fil)}: håndskrevet rad-type («${m[0].trim()} …»)`);
		}
		// Skjermer som leser DB skal hente typene fra core/db.types.
		if (
			/\.from\(\s*["']/.test(kode) &&
			!/from\s+["']@kortreist\/core\/(domene|db\.types)["']/.test(kilde)
		) {
			feil.push(
				`${rel(fil)}: leser DB uten typer fra @kortreist/core/domene|db.types`,
			);
		}
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s3) mobil-typer kun fra genererte typer (db.types)",
		feil.length ? feil.join(" | ") : `${filer.length} filer sjekket`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s4) STATISK — kjerne-i-rot: core-rot eier logikken, skallene re-eksporterer
// ------------------------------------------------------------------
function sjekkKjerneIRot() {
	const feil = [];
	const KJERNEFILER = [
		["packages/core/format.ts", /export function kroner/],
		["packages/core/merking.ts", /export function lovpaalagtMerking/],
		["packages/core/lesemodell.ts", /export function tilParti/],
		["packages/core/katalog.ts", /export async function hentBerikedePartier/],
		["packages/core/kurv.ts", /export async function hentMinKurv/],
		["packages/core/ordre.ts", /export function utkastFraCheckoutLinjer/],
		// F1 (revisor 2026-06-11): kjøpsgate-HÅNDHEVINGEN (avvik/terskel-
		// avvisningen) løftet fra web-lokal beginOrder til core-rot.
		["packages/core/ordre.ts", /export function validerKjøpsgater/],
		["packages/core/favoritt.ts", /export function velgHandlelisteParti/],
		["packages/core/parti.ts", /export async function pakkSignerHendelseA/],
		[
			"packages/core/regnskapseksport-grunnlag.ts",
			/export async function hentEksportGrunnlag/,
		],
		["packages/core/domene.ts", /export function kanoniskKlasse/],
	];
	for (const [relSti, mønster] of KJERNEFILER) {
		const sti = path.join(ROT, relSti);
		if (!fs.existsSync(sti)) {
			feil.push(`${relSti}: mangler`);
			continue;
		}
		if (!mønster.test(fs.readFileSync(sti, "utf8"))) {
			feil.push(`${relSti}: mangler forventet core-rot-symbol (${mønster})`);
		}
	}
	// Presentasjonsskall: kun re-eksport (web-importflater stabile).
	for (const [relSti, mønster] of [
		["packages/core/web/format.ts", /^export \* from "\.\.\/format";$/m],
		["packages/core/web/merking.ts", /^export \* from "\.\.\/merking";$/m],
		[
			"apps/web/src/lib/parti.ts",
			/^export \* from "@kortreist\/core\/parti";$/m,
		],
		[
			"apps/web/src/lib/regnskapseksport.ts",
			/^export \* from "@kortreist\/core\/regnskapseksport-grunnlag";$/m,
		],
		["apps/web/src/kurv/kurvBeregning.ts", /from "@kortreist\/core\/ordre"/],
		["apps/web/src/lib/kurv.ts", /from "@kortreist\/core\/kurv"/],
		["apps/web/src/lib/ordre.ts", /from "@kortreist\/core\/ordre"/],
		// F1: beginOrder kaller den løftede core-funksjonen, re-implementerer
		// ikke avvik/terskel-avvisningen lokalt (revisor-funn, atferdsnøytralt).
		["apps/web/src/lib/ordre.ts", /validerKjøpsgater\(/],
		["apps/web/src/lib/favoritt.ts", /from "@kortreist\/core\/favoritt"/],
	]) {
		const sti = path.join(ROT, relSti);
		if (!fs.existsSync(sti)) {
			feil.push(`${relSti}: mangler`);
			continue;
		}
		if (!mønster.test(fs.readFileSync(sti, "utf8"))) {
			feil.push(`${relSti}: re-importerer ikke core-rot (${mønster})`);
		}
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s4) kjerne-i-rot: core-rot eier logikken, skallene re-importerer",
		feil.length ? feil.join(" | ") : "10 core-rot-moduler + 8 skall verifisert",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (t) RUNTIME — tsc --noEmit i begge apper
// ------------------------------------------------------------------
function sjekkTsc(app) {
	const r = kjør(["pnpm", "exec", "tsc", "--noEmit"], {
		cwd: path.join(ROT, "apps", app),
		timeout: 10 * 60 * 1000,
	});
	logg(
		"RUNTIME",
		r.kode === 0,
		`(t) tsc --noEmit apps/${app}`,
		r.kode === 0 ? "grønt" : r.ut.slice(-1500),
	);
	return r.kode === 0;
}

// ------------------------------------------------------------------
// (w) RUNTIME — web-regresjon: T05 + T06 + T07 mot delt server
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

async function kjørWebRegresjon() {
	if (process.env.VERIFY_MOB_SKIP_WEB === "1") {
		logg(
			"RUNTIME",
			false,
			"(w) web-regresjon",
			"hoppet over (VERIFY_MOB_SKIP_WEB=1) — gaten er IKKE bestått",
		);
		return false;
	}
	const status = await hentSupabaseStatus();
	const apiUrl = status?.API_URL || status?.api_url;
	const anonNøkkel = status?.ANON_KEY || status?.anon_key;
	if (!apiUrl || !anonNøkkel) {
		logg(
			"RUNTIME",
			false,
			"(w) web-regresjon",
			"fikk ikke lokal Supabase-status (kjør `supabase start`)",
		);
		return false;
	}

	let webProsess = null;
	let basisUrl = process.env.VERIFY_WEB_URL || null;
	try {
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "(w) next build", bygg.ut.slice(-2000));
				return false;
			}
			const port = await ledigPort(4910);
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
			// Vent til serveren svarer.
			const frist = Date.now() + 90 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = spawnSync(
					"curl",
					["-s", "-o", "/dev/null", "-w", "%{http_code}", `${basisUrl}/butikk`],
					{ encoding: "utf8", timeout: 30 * 1000 },
				);
				if ((r.stdout || "").trim() === "200") {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg(
					"RUNTIME",
					false,
					"(w) next start",
					"serveren svarte ikke 200 på /butikk innen 90 s",
				);
				return false;
			}
		}

		let alleOk = true;
		for (const script of [
			"verify-WEB-T05.js",
			"verify-WEB-T06.js",
			"verify-WEB-T07.js",
		]) {
			const r = kjør(["node", path.join("scripts", script)], {
				env: { VERIFY_WEB_URL: basisUrl },
				timeout: 15 * 60 * 1000,
			});
			logg(
				"RUNTIME",
				r.kode === 0,
				`(w) ${script}`,
				r.kode === 0 ? "grønt (exit 0)" : r.ut.slice(-1800),
			);
			if (r.kode !== 0) alleOk = false;
		}
		return alleOk;
	} finally {
		if (webProsess?.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {
					/* allerede død */
				}
			}
		}
	}
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	const krav = {};
	krav.s1 = sjekkInlineBeregning();
	krav.s2 = sjekkAtomiskeOperasjoner();
	krav.s3 = sjekkTyper();
	krav.s4 = sjekkKjerneIRot();
	krav.tMobil = sjekkTsc("mobil");
	krav.tWeb = sjekkTsc("web");
	krav.w = await kjørWebRegresjon();

	const alle = Object.values(krav).every(Boolean);
	console.log("");
	console.log(
		`verify-MOB-T01: ${alle ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			Object.entries(krav)
				.map(([k, v]) => `${k}=${v ? "PASS" : "FAIL"}`)
				.join(" "),
	);
	process.exit(alle ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T01: uventet feil:", e);
	process.exit(1);
});
