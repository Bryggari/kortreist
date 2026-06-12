#!/usr/bin/env node
/**
 * verify-konformanse-mobil.js — STÅENDE konformanse-rigg for mobilflaten
 * (MOB-T14; spec/07 §P8, §P5; spec/06 §M10; revisorrapport unison §7:
 * verify-mot-live). Kjørbar i CI som regresjon + interessent-demo.
 *
 * Riggen beviser fire akseptkriterier og skriver et maskinlesbart MANIFEST
 * (.argus/konformanse-mobil/manifest.json) med status, eksakt antall
 * sammenlignede varer/felter, avvik og sti til reproduserbare artefakter:
 *
 *  (P) PARITET    samme seed → mobil-katalog og web /butikk viser samme
 *      produsenter/varer/priser/proveny. Mobil-siden er PartiKort RENDRET
 *      FRA TS-KILDEN (react-native-web + renderToStaticMarkup — aldri
 *      replika); web-siden er LIVE HTML fra kjørende next-server (alle
 *      paginerte /butikk-sider); fasiten er FAKTISKE POSTGRES-RADER
 *      (pris_grunnlag/proveny_andel/kvalitetsklasse/hentested/…) formatert
 *      via de transpilerte core-funksjonene begge kanaler bruker. Diff
 *      felt-for-felt per parti_id; krav: avvik == 0 og ≥3 varer.
 *      Artefakt: paritet-diff.json (+ web-butikk-side1.html, rå).
 *  (S) SØMLØSHET (§P5)  agent (EKTE apps/json-server, N2-nøkkel) → kurv →
 *      handoff (kortreist://kurv fra transpilert lib/linking) → appen leser
 *      SAMME kurv-rad på samme konto → totaler BYTE-FOR-BYTE like agent-
 *      svarets og uavhengig pg-fasit → appens lesing skriver INGENTING
 *      (pg-snapshot) → gater bekreftes i appens kodevei → simulert betaling
 *      (eneste simulerte ledd, WEB-T12-adapteret) fullføres via
 *      ordre_betalt_hendelse_b → agent-kanalen ser fullfort med samme
 *      ordre_id. Måles som suksess (boolske krav), ikke anekdote.
 *      Artefakt: somloshet.json.
 *  (G) GATE-PARITET (T35–T39)  identiske kurver (samme parti/mengde, pg-
 *      tilbakestilt mellom flytene) kjøres gjennom BEGGE kanaler: web
 *      (cookie-login → /api/vipps/start → retur) og mobil-kodeveien
 *      (gateKravFor/vurderGater/lagreGateBekreftelser → RPC). Hver server-
 *      gate gir samme utfall: T36 betalingsplikt (knappetekst i begge
 *      renderinger + blokkering), T38 avvik (409 == vurderGater-mangler,
 *      server-avledet tekst == pg rescue_story), T37 terskel (409 ==
 *      mangler; core-fasit-tekst i webs HTML OG mobilens markup), T35
 *      angrerett (samme etikett i begge renderinger + samme
 *      ordrelinje.angrerett_status), T39 avrunding (web 400 uten eksplisitt
 *      rund_opp; ingen kontroll forhåndsavkrysset i noen kanal; betalt
 *      web-ordre og mobil-ordre har IDENTISK belop_brutto/avrunding ==
 *      uavhengig pg-ceil-fasit). Logget utfall diff-es felt-for-felt
 *      (ordre/ordrelinje/betaling-rader). Artefakt: gate-paritet.json.
 *  (F) F4-STATISK  ingen mobil-skjerm reimplementerer atomisk RPC: alle
 *      .rpc(-navn finnes i supabase/migrations; ingen insert/upsert/delete/
 *      update mot RPC-eide tabeller (kurv|ordre|ordrelinje|reservasjon|
 *      betaling|salgsbilag|sporingspost|parti|haccp) — ENESTE unntak er
 *      kurv-UPDATE avgrenset til gate-/leveringskolonnene (avvik_aksept,
 *      terskel_bekreftelse, leveringsvalg, hentepunkt, adresse — samme
 *      persistering web gjør i /api/vipps/start); ingen SQL-funksjons-
 *      definisjon i appkode; de atomiske flytene kaller de kanoniske RPC-ene.
 *
 *  (R) OPPRYDDING  testordrer/-kurver/-reservasjoner slettes via pg,
 *      parti-tellere og karis kurv tilbakestilles — verifisert og rapportert
 *      i manifestet.
 *
 * EPISTEMIKK (merket i manifestet): EKTE_RUNTIME = apps/web- og apps/json-
 * next-servere, lokal Supabase/Postgres, DB-RPC-ene; SIMULERT = Vipps-
 * adapteret bak WEB-T12-kontrakten (eneste simulerte ledd); STATISK =
 * F4-skann av kilden.
 *
 * Hemmeligheter: anon-nøkkel hentes runtime fra `supabase status`, DB-URL
 * fra env/gitignored .env.local, apps/json-nøkkelhemmelighet er tilfeldig
 * per kjøring — INGENTING av dette skrives til logg, manifest eller
 * artefakter.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-konformanse-mobil.js
 * (Gjenbruk av kjørende web-server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const TMP = path.join(ROT, "scripts", ".tmp-konformanse-mobil");
const ARGUS_DIR = path.join(ROT, ".argus", "konformanse-mobil");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const KARI = "kari@kunde.no"; // forbruker — SAMME konto i alle kanaler (§P5)

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	resultater.push({ klasse, ok, navn });
	console.log(
		`[${klasse}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
	return ok;
}

function lesDbUrl() {
	if (process.env.LOKAL_DB_URL) return process.env.LOKAL_DB_URL;
	const envSti = path.join(ROT, ".env.local");
	if (fs.existsSync(envSti)) {
		const linje = fs
			.readFileSync(envSti, "utf8")
			.split("\n")
			.find((l) => l.startsWith("LOKAL_DB_URL="));
		if (linje) return linje.slice("LOKAL_DB_URL=".length).trim();
	}
	console.error(
		"[verify-konformanse-mobil] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
	);
	process.exit(1);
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

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Whitespace-normalisering (nb-NO bruker no-break/narrow space i tall). */
const norm = (s) => String(s).replace(/\s+/g, " ").trim();
/** HTML → ren tekst med node-skille (verdier er én tekstnode i begge kanaler). */
const tekstFra = (html) =>
	html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, "␟")
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#x27;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");
/** Finnes `verdi` som sammenhengende tekst i HTML-en? (normalisert) */
const htmlHar = (html, verdi) =>
	norm(tekstFra(html)).includes(norm(String(verdi)));

// ------------------------------------------------------------------
// Transpilerings-rigg (samme teknikk som verify-MOB-T10/T11): NØYAKTIG
// skjermenes/komponentenes TS-kilde — aldri replika. react-native →
// react-native-web for markup; expo-router/lib-stubs.
// ------------------------------------------------------------------
const ts = require(path.join(ROT, "node_modules", "typescript"));

function transpiler(kildeSti, utSti) {
	const kilde = fs.readFileSync(kildeSti, "utf8");
	const ut = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
			jsx: ts.JsxEmit.ReactJSX,
			esModuleInterop: true,
		},
		fileName: kildeSti,
	}).outputText;
	fs.mkdirSync(path.dirname(utSti), { recursive: true });
	fs.writeFileSync(utSti, ut);
}

function byggRigg() {
	fs.rmSync(TMP, { recursive: true, force: true });
	fs.mkdirSync(TMP, { recursive: true });
	for (const navn of [
		"supabase",
		"auth",
		"domene",
		"lesemodell",
		"validering",
		"katalog",
		"kurv",
		"ordre",
		"format",
		"theme",
		"motion",
		"pexels",
		"vipps",
		"vipps/type",
		"vipps/simulertAdapter",
	]) {
		transpiler(
			path.join(CORE, `${navn}.ts`),
			path.join(TMP, "core", `${navn}.js`),
		);
	}
	// Mobil-skallet: checkout-skjermen (gate-kodeveien) + katalogens varekort
	// (paritetsrenderingen) + primitivene, i samme katalogstruktur så relative
	// imports løser naturlig.
	transpiler(
		path.join(MOBIL, "app", "checkout", "index.tsx"),
		path.join(TMP, "app", "checkout", "index.js"),
	);
	for (const navn of [
		"Knapp",
		"Kort",
		"Merkelapp",
		"PartiKort",
		"ProvenyBadge",
		"SkjermSkall",
		"TekstFelt",
	]) {
		transpiler(
			path.join(MOBIL, "components", "ui", `${navn}.tsx`),
			path.join(TMP, "components", "ui", `${navn}.js`),
		);
	}
	transpiler(path.join(MOBIL, "theme.ts"), path.join(TMP, "theme.js"));
	for (const navn of ["motion", "vipps", "linking", "pexels"]) {
		transpiler(
			path.join(MOBIL, "lib", `${navn}.ts`),
			path.join(TMP, "lib", `${navn}.js`),
		);
	}
	fs.writeFileSync(
		path.join(TMP, "stub-expo-router.js"),
		`module.exports = { router: { replace() {}, push() {}, back() {}, canGoBack: () => false }, useFocusEffect() {} };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "supabase.js"),
		`module.exports = { supabase: null };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "auth.js"),
		`module.exports = { hentGjeldendeBruker: async () => null };`,
	);
	fs.writeFileSync(path.join(TMP, "stub-tom.js"), "module.exports = {};");
	fs.writeFileSync(
		path.join(TMP, "stub-safe-area.js"),
		`const RN = require("react-native");
module.exports = {
	SafeAreaView: RN.View,
	SafeAreaProvider: RN.View,
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
};`,
	);

	const reactSti = require.resolve("react", { paths: [MOBIL] });
	const jsxRuntimeSti = require.resolve("react/jsx-runtime", {
		paths: [MOBIL],
	});
	const reactDomServerSti = require.resolve("react-dom/server", {
		paths: [MOBIL],
	});
	const rnwSti = require.resolve("react-native-web", { paths: [ROT] });
	const KART = new Map([
		["react", reactSti],
		["react/jsx-runtime", jsxRuntimeSti],
		["react-dom/server", reactDomServerSti],
		["react-native", rnwSti],
		["react-native-safe-area-context", path.join(TMP, "stub-safe-area.js")],
		["expo-router", path.join(TMP, "stub-expo-router.js")],
		["react-native-url-polyfill/auto", path.join(TMP, "stub-tom.js")],
		[
			"@react-native-async-storage/async-storage",
			path.join(TMP, "stub-tom.js"),
		],
	]);
	const origResolve = Module._resolveFilename;
	Module._resolveFilename = function (request, parent, isMain, options) {
		if (KART.has(request)) return KART.get(request);
		if (request.startsWith("@kortreist/core/")) {
			return path.join(
				TMP,
				"core",
				`${request.slice("@kortreist/core/".length)}.js`,
			);
		}
		return origResolve.call(this, request, parent, isMain, options);
	};

	return {
		checkout: require(path.join(TMP, "app", "checkout", "index.js")),
		PartiKort: require(path.join(TMP, "components", "ui", "PartiKort.js"))
			.PartiKort,
		linking: require(path.join(TMP, "lib", "linking.js")),
		coreSupabase: require(path.join(TMP, "core", "supabase.js")),
		coreAuth: require(path.join(TMP, "core", "auth.js")),
		coreKatalog: require(path.join(TMP, "core", "katalog.js")),
		coreDomene: require(path.join(TMP, "core", "domene.js")),
		coreKurv: require(path.join(TMP, "core", "kurv.js")),
		coreOrdre: require(path.join(TMP, "core", "ordre.js")),
		coreFormat: require(path.join(TMP, "core", "format.js")),
		coreValidering: require(path.join(TMP, "core", "validering.js")),
		coreVipps: require(path.join(TMP, "core", "vipps.js")),
		React: require(reactSti),
		renderToStaticMarkup: require(reactDomServerSti).renderToStaticMarkup,
	};
}

/** In-memory lagring med AsyncStorage-form. */
function minneLagring() {
	const kart = new Map();
	return {
		getItem: async (k) => (kart.has(k) ? kart.get(k) : null),
		setItem: async (k, v) => {
			kart.set(k, v);
		},
		removeItem: async (k) => {
			kart.delete(k);
		},
	};
}

function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 120 * 1000,
	});
	if (r.status !== 0 || !r.stdout) return null;
	const start = r.stdout.indexOf("{");
	const slutt = r.stdout.lastIndexOf("}");
	if (start === -1 || slutt <= start) return null;
	try {
		return JSON.parse(r.stdout.slice(start, slutt + 1));
	} catch {
		return null;
	}
}

/** Ledig port testet med wildcard-binding (samme som `next start`). */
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
			s.listen(p);
		};
		prøv(fra);
	});
}

function kjørSync(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

function startNext(appDir, port, env) {
	const nextBin = path.join(ROT, "node_modules", "next", "dist", "bin", "next");
	return spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
		cwd: appDir,
		env: { ...process.env, ...env, CI: "1", FORCE_COLOR: "0" },
		detached: true,
		stdio: "ignore",
	});
}

function drep(prosess) {
	if (!prosess) return;
	try {
		process.kill(-prosess.pid, "SIGKILL");
	} catch {
		try {
			prosess.kill("SIGKILL");
		} catch {
			// allerede død
		}
	}
}

// ---------- HTTP-hjelpere (web-kanalen, cookie-jar fra verify-WEB-T37) ----------
class CookieJar {
	constructor() {
		this.kart = new Map();
	}
	oppdaterFra(res) {
		const liste =
			typeof res.headers.getSetCookie === "function"
				? res.headers.getSetCookie()
				: [];
		for (const rå of liste) {
			const [par, ...attrs] = rå.split(";");
			const i = par.indexOf("=");
			if (i === -1) continue;
			const navn = par.slice(0, i).trim();
			const verdi = par.slice(i + 1).trim();
			const lavAttrs = attrs.join(";").toLowerCase();
			const maxAge = lavAttrs.match(/max-age=(-?\d+)/);
			const slettet =
				verdi === "" ||
				(maxAge && Number(maxAge[1]) <= 0) ||
				lavAttrs.includes("expires=thu, 01 jan 1970");
			if (slettet) this.kart.delete(navn);
			else this.kart.set(navn, verdi);
		}
	}
	header() {
		return [...this.kart.entries()].map(([n, v]) => `${n}=${v}`).join("; ");
	}
	authCookieNavn() {
		return [...this.kart.keys()].filter((n) =>
			/^sb-.*-auth-token(\.\d+)?$/.test(n),
		);
	}
}

function hentAccessToken(jar) {
	const navn = jar.authCookieNavn().sort((a, b) => {
		const ax = a.match(/\.(\d+)$/);
		const bx = b.match(/\.(\d+)$/);
		return (ax ? Number(ax[1]) : -1) - (bx ? Number(bx[1]) : -1);
	});
	if (navn.length === 0) return null;
	let verdi = navn.map((n) => jar.kart.get(n)).join("");
	try {
		verdi = decodeURIComponent(verdi);
	} catch {
		// base64url har ikke %-sekvenser
	}
	try {
		const json = verdi.startsWith("base64-")
			? Buffer.from(verdi.slice("base64-".length), "base64url").toString("utf8")
			: verdi;
		const sesjon = JSON.parse(json);
		return typeof sesjon.access_token === "string" ? sesjon.access_token : null;
	} catch {
		return null;
	}
}

async function postSkjema(base, sti, felter, jar) {
	const res = await fetch(base + sti, {
		method: "POST",
		body: new URLSearchParams(felter || {}),
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

async function postJson(base, sti, body, jar) {
	const res = await fetch(base + sti, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(jar && jar.kart.size ? { cookie: jar.header() } : {}),
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30000),
	});
	let json = null;
	try {
		json = await res.json();
	} catch {
		// ikke-JSON — håndteres av kallerne
	}
	return { status: res.status, json };
}

async function hentMedJar(base, sti, jar) {
	const res = await fetch(base + sti, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		signal: AbortSignal.timeout(30000),
	});
	const body = await res.text();
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, body };
}

async function hentRedirect(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

/** Agent-kanal-kall (apps/json) med Bearer-nøkkel. */
async function agentKall(base, sti, opts = {}) {
	const res = await fetch(`${base}${sti}`, {
		method: opts.method || "GET",
		headers: {
			...(opts.body !== undefined
				? { "Content-Type": "application/json" }
				: {}),
			...(opts.nokkel ? { Authorization: `Bearer ${opts.nokkel}` } : {}),
			...(opts.idem ? { "Idempotency-Key": opts.idem } : {}),
		},
		body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
		signal: AbortSignal.timeout(30000),
	});
	const tekst = await res.text();
	let data = null;
	try {
		data = JSON.parse(tekst);
	} catch {
		data = null;
	}
	return { status: res.status, data, tekst };
}

/** Speil av apps/json/src/lib/nokkel.ts (ka1.<payload>.<hmac-sha256>) —
 *  nøkkelen utstedes av et MENNESKE via CLI/verify, aldri av et endepunkt. */
function mintNokkel(hemmelighet, input) {
	const naa = new Date();
	const fullmakt = {
		v: 1,
		kid: `kid-${crypto.randomBytes(8).toString("base64url")}`,
		sub_epost: input.epost,
		niva: input.niva,
		spend_cap_nok: input.niva === "N3" ? (input.spend_cap_nok ?? null) : null,
		utstedt: naa.toISOString(),
		utloper: new Date(naa.getTime() + 3600 * 1000).toISOString(),
	};
	const payload = Buffer.from(JSON.stringify(fullmakt), "utf8").toString(
		"base64url",
	);
	const sig = crypto
		.createHmac("sha256", hemmelighet)
		.update(payload)
		.digest("base64url");
	return `ka1.${payload}.${sig}`;
}

/** RPC-brutto-fasit (0007-heltallsformelen, kroner). */
function fasitBrutto(linjer, gebyrKroner, rundOpp) {
	let sumTusendelsOre = 0;
	for (const l of linjer) {
		sumTusendelsOre += Math.round(l.pris * 100) * Math.round(l.mengde * 1000);
	}
	sumTusendelsOre += Math.round(gebyrKroner * 100) * 1000;
	let ore;
	if (rundOpp) {
		const rest = sumTusendelsOre % 100000;
		ore = ((sumTusendelsOre - rest) / 100000 + (rest > 0 ? 1 : 0)) * 100;
	} else {
		const rest = sumTusendelsOre % 1000;
		ore = (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
	}
	return ore / 100;
}

// ------------------------------------------------------------------
// Webs steg-2-komponenter rendret fra TS-KILDEN (samme ESM-loader-hook-
// teknikk som verify-WEB-T36): BestillingsSeksjon (§16-knappen, T36) og
// RundOppValg (init-tilstand, T39) er klient-rendret i steg 2 og finnes
// derfor ikke i SSR-HTML — komponentens egen markup er web-fasiten.
// ------------------------------------------------------------------
function rendreWebKomponenter(props) {
	const WEB = path.join(ROT, "apps", "web");
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-konf-mobil-"));
	const hook = path.join(dir, "hook.mjs");
	const boot = path.join(dir, "boot.mjs");
	const tsLib = path
		.join(ROT, "node_modules", "typescript", "lib", "typescript.js")
		.replace(/\\/g, "/");
	const webSrc = path.join(WEB, "src").replace(/\\/g, "/");
	fs.writeFileSync(
		hook,
		`import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from ${JSON.stringify(tsLib)};

const WEB_SRC = ${JSON.stringify(webSrc)};

function provVarianter(basePath) {
  for (const k of [basePath, basePath + ".ts", basePath + ".tsx",
                   basePath + "/index.ts", basePath + "/index.tsx"]) {
    if (fs.existsSync(k) && fs.statSync(k).isFile()) return k;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const treff = provVarianter(WEB_SRC + "/" + specifier.slice(2));
    if (treff) return { url: pathToFileURL(treff).href, format: "module", shortCircuit: true };
    throw new Error("fant ikke @/-import: " + specifier);
  }
  try {
    return await nextResolve(specifier, context);
  } catch (feil) {
    if (/^\\.{1,2}\\//.test(specifier) && context.parentURL) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      const treff = provVarianter(base);
      if (treff) return { url: pathToFileURL(treff).href, format: "module", shortCircuit: true };
    }
    if (!specifier.startsWith(".") && !specifier.endsWith(".js")) {
      try {
        return await nextResolve(specifier + ".js", context);
      } catch {
        // fall gjennom til opprinnelig feil
      }
    }
    throw feil;
  }
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && /\\.tsx?$/.test(url)) {
    const kilde = fs.readFileSync(fileURLToPath(url), "utf8");
    const ut = ts.transpileModule(kilde, {
      fileName: fileURLToPath(url),
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    return { format: "module", source: ut.outputText, shortCircuit: true };
  }
  return nextLoad(url, context);
}
`,
	);
	fs.writeFileSync(
		boot,
		`import { register } from "node:module";
register(new URL("./hook.mjs", import.meta.url));
`,
	);
	const skjemaSti = path
		.join(WEB, "src", "app", "checkout", "CheckoutSkjema.tsx")
		.replace(/\\/g, "/");
	const webPkg = path.join(WEB, "package.json").replace(/\\/g, "/");
	const harness = `
import { createRequire } from "node:module";
const requireWeb = createRequire(${JSON.stringify(webPkg)});
const { createElement } = requireWeb("react");
const { renderToStaticMarkup } = requireWeb("react-dom/server");
const { BestillingsSeksjon, RundOppValg } = await import(${JSON.stringify(skjemaSti)});

const input = JSON.parse(process.env.KONF_PROPS || "{}");
const seksjon = renderToStaticMarkup(
  createElement(BestillingsSeksjon, {
    utkast: input.utkast,
    leveringsvalg: input.leveringsvalg,
    leveringssted: input.leveringssted,
    avvikPerParti: new Map(input.avvik_entries || []),
    betaler: false,
    betalFeil: null,
  }),
);
const rundOpp = renderToStaticMarkup(createElement(RundOppValg, { valgt: false }));
console.log("__KONF__" + JSON.stringify({ seksjon, rundOpp }));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, KONF_PROPS: JSON.stringify(props) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__KONF__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `web-komponentene kunne ikke rendres fra TS-kilden: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return JSON.parse(m[1]);
}

const TOTAL_FELT = [
	"sum_varer_inkl_mva",
	"leveringsgebyr_inkl_mva",
	"mva_total",
	"total_inkl_mva",
	"avrunding_til_stiftelse",
];
const plukkTotaler = (t) =>
	JSON.stringify(Object.fromEntries(TOTAL_FELT.map((f) => [f, t[f]])));

/** Varekort-blokker avgrenset til </article> (samme som verify-WEB-T05/MOB-T05). */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0]);
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

async function alleKortFraButikk(basisUrl) {
	const kort = [];
	let url = `${basisUrl}/butikk`;
	let førsteSide = null;
	const sett = new Set();
	while (url && !sett.has(url)) {
		sett.add(url);
		const res = await hentMedJar("", url, null); // url er alltid absolutt her
		if (res.status !== 200) throw new Error(`GET ${url} → ${res.status}`);
		if (førsteSide === null) førsteSide = res.body;
		kort.push(...lesVarekort(res.body));
		const neste = finnRelNext(res.body);
		url = neste ? new URL(neste, basisUrl).toString() : null;
	}
	return { kort, førsteSide };
}

// ------------------------------------------------------------------
// (F) F4-STATISK — ingen mobil-skjerm reimplementerer atomisk RPC
// ------------------------------------------------------------------
function alleTsFiler(dir, ut = []) {
	if (!fs.existsSync(dir)) return ut;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		if (e.name === "node_modules" || e.name.startsWith(".")) continue;
		const p = path.join(dir, e.name);
		if (e.isDirectory()) alleTsFiler(p, ut);
		else if (/\.(ts|tsx)$/.test(e.name)) ut.push(p);
	}
	return ut;
}

function migrasjonsFunksjoner() {
	const dir = path.join(ROT, "supabase", "migrations");
	const navn = new Set();
	for (const fil of fs.readdirSync(dir)) {
		if (!fil.endsWith(".sql")) continue;
		const sql = fs.readFileSync(path.join(dir, fil), "utf8");
		for (const m of sql.matchAll(
			/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z_0-9]+)/gi,
		)) {
			navn.add(m[1].toLowerCase());
		}
	}
	return navn;
}

/** Balansert paren-uttrekk fra `fra` (peker på "("). */
function balansertParen(kode, fra) {
	let dybde = 0;
	for (let i = fra; i < kode.length && i < fra + 4000; i++) {
		if (kode[i] === "(") dybde++;
		else if (kode[i] === ")") {
			dybde--;
			if (dybde === 0) return kode.slice(fra + 1, i);
		}
	}
	return null;
}

function sjekkF4() {
	const feil = [];
	const TILLATTE_RPC = migrasjonsFunksjoner();
	const BESKYTTEDE =
		"kurv|ordre|ordrelinje|reservasjon|betaling|salgsbilag|sporingspost|parti|haccp";
	// kurv-UPDATE-unntaket: NØYAKTIG kolonnene web persisterer i
	// /api/vipps/start (gate-/leveringstilstand — ikke en atomisk operasjon).
	const KURV_UPDATE_KOLONNER = new Set([
		"avvik_aksept",
		"terskel_bekreftelse",
		"leveringsvalg",
		"hentepunkt",
		"adresse",
	]);
	const filer = [
		...alleTsFiler(path.join(MOBIL, "app")),
		...alleTsFiler(path.join(MOBIL, "components")),
		...alleTsFiler(path.join(MOBIL, "lib")),
	];
	const rpcKall = new Set();
	for (const fil of filer) {
		const rel = path.relative(ROT, fil);
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		for (const m of kode.matchAll(/\.rpc\(\s*["']([a-z_0-9]+)["']/g)) {
			rpcKall.add(m[1]);
			if (!TILLATTE_RPC.has(m[1])) {
				feil.push(
					`${rel}: kaller RPC «${m[1]}» som ikke finnes i migrasjonene`,
				);
			}
		}
		if (/create\s+(or\s+replace\s+)?function/i.test(kode)) {
			feil.push(`${rel}: definerer SQL-funksjon (ny RPC i appkode er forbudt)`);
		}
		const tabRe = new RegExp(
			`\\.from\\(\\s*["'](${BESKYTTEDE})["']\\s*\\)`,
			"g",
		);
		for (const m of kode.matchAll(tabRe)) {
			const tabell = m[1];
			const vindu = kode.slice(m.index, m.index + 260);
			const w = vindu.match(/\.(insert|update|upsert|delete)\(/);
			if (!w) continue; // ren lesing
			if (tabell === "kurv" && w[1] === "update") {
				const parenStart = m.index + vindu.indexOf(w[0]) + w[0].length - 1;
				const innhold = balansertParen(kode, parenStart) || "";
				const objekt = innhold.match(/\{([\s\S]*)\}/);
				const kolonner = [
					...(objekt ? objekt[1] : innhold).matchAll(
						/(?:^|[,{\s])([a-zA-Z_]\w*)\s*:/g,
					),
				].map((k) => k[1]);
				const ulovlige = kolonner.filter((k) => !KURV_UPDATE_KOLONNER.has(k));
				if (kolonner.length === 0 || ulovlige.length > 0) {
					feil.push(
						`${rel}: kurv-update utenfor gate-/leveringskolonnene (${ulovlige.join(",") || "uleselig"})`,
					);
				}
				continue;
			}
			feil.push(
				`${rel}: ${w[1]} direkte mot RPC-eid tabell «${tabell}» (F4 / §18.1.4)`,
			);
		}
	}
	// De atomiske flytene KALLER de kanoniske RPC-ene (vindu, ikke kalkulator).
	for (const [fil, rpc] of [
		["apps/mobil/app/checkout/index.tsx", "ordre_betalt_hendelse_b"],
		["apps/mobil/app/kurv/index.tsx", "reserver_for_kurv"],
		["apps/mobil/app/vare/[parti_id].tsx", "legg_i_kurv"],
	]) {
		const sti = path.join(ROT, fil);
		if (
			!fs.existsSync(sti) ||
			!utenKommentarer(fs.readFileSync(sti, "utf8")).includes(`.rpc("${rpc}"`)
		) {
			feil.push(`${fil}: kaller ikke den kanoniske RPC-en ${rpc}`);
		}
	}
	const ok = feil.length === 0;
	logg(
		"F",
		ok,
		"(F) F4-statisk: alle RPC-navn finnes i migrasjonene; ingen direkte skriv mot RPC-eide tabeller (kurv-update kun gate-/leveringskolonner); atomiske flyter kaller kanonisk RPC",
		ok
			? `${filer.length} filer; RPC-kall i mobil: ${[...rpcKall].sort().join(", ")}`
			: feil.join(" | "),
	);
	return { ok, filer: filer.length, rpcKall: [...rpcKall].sort(), feil };
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	const startTid = new Date().toISOString();
	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};
	fs.mkdirSync(ARGUS_DIR, { recursive: true });

	const manifest = {
		rigg: "verify-konformanse-mobil",
		kommando: "node scripts/verify-konformanse-mobil.js",
		start_tid: startTid,
		slutt_tid: null,
		exit_kode: null,
		epistemikk: {
			EKTE_RUNTIME: [
				"apps/web next-server (next build + next start, live HTML)",
				"apps/json next-server (next build + next start, ekte HTTP)",
				"lokal Supabase/Postgres (samme seed, pg-rader som fasit)",
				"DB-RPC-ene (legg_i_kurv, ordre_betalt_hendelse_b, …)",
			],
			SIMULERT: [
				"Vipps-adapteret (WEB-T12-kontrakten) — ENESTE simulerte ledd",
			],
			STATISK: ["F4-skann av apps/mobil-kilden (app/components/lib)"],
		},
		hemmeligheter:
			"anon-nøkkel/DB-URL/agent-hemmelighet hentes runtime og logges ALDRI (heller ikke i artefaktene)",
		kriterier: {},
	};

	// ---------- (F) F4-statisk (ingen servere nødvendig) ----------
	const f4 = sjekkF4();
	kjør(f4.ok);
	manifest.kriterier.f4_statisk = {
		status: f4.ok ? "PASS" : "FAIL",
		epistemikk: "STATISK",
		filer_skannet: f4.filer,
		rpc_kall: f4.rpcKall,
		feil: f4.feil,
	};

	// ---------- lokal stack ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (apiUrl !== LOKAL_API_URL || !anonNøkkel) {
		logg(
			"R",
			false,
			"(R0) lokal stack",
			`API_URL=${apiUrl || "(mangler)"} — kjør \`pnpm db:start\``,
		);
		process.exit(1);
	}

	const rigg = byggRigg();
	const { checkout, React, renderToStaticMarkup } = rigg;
	const lagEl = React.createElement;

	const { Client } = require("pg");
	const pg = new Client({ connectionString: lesDbUrl() });
	await pg.connect();

	// Mobil-kanalen: core-factory-klient (AsyncStorage-form), kari.
	const mobil = rigg.coreSupabase.lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});
	rigg.coreSupabase.settAktivKlient(mobil);
	const innMobil = await rigg.coreAuth.loggInn(KARI, TEST_PASSORD);
	if (!innMobil.ok) {
		logg("R", false, "(R0) innlogging", "kari kunne ikke logge inn");
		process.exit(1);
	}

	// Snapshot + normalisering av karis kurv (tilbakestilles i opprydding).
	const kurvFør = await rigg.coreKurv.hentMinKurv(mobil);
	const linjerFør = kurvFør ? kurvFør.linjer : [];
	for (const l of linjerFør) {
		await mobil.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvFør.kurvId,
			p_parti_id: l.parti_id,
		});
	}

	// Test-parti for (S) og (G): avviksklasse + kg + rescue_story, mengde over
	// terskelen, øre-rest i brutto (T39-ceil > 0), nok kjøpbart.
	const KG_TERSKEL = rigg.coreOrdre.UVANLIG_MENGDE_TERSKEL.kg;
	const MENGDE = KG_TERSKEL + 2.5;
	const partiRes = await pg.query(
		`select p.id, p.pris_grunnlag::float8 as pris, p.rescue_story, p.kvalitetsklasse,
		        p.mengde_tilgjengelig::float8 as tilgjengelig, p.mengde_reservert::float8 as reservert,
		        pr.navn, pr.enhet, pr.kategori,
		        (p.mengde_tilgjengelig - p.mengde_reservert)::float8 as kjopbar
		   from parti p join produkt pr on pr.id = p.produkt_id
		  where p.status = 'pakket' and p.kvalitetsklasse in ('B','E','2_ukurant')
		    and p.rescue_story is not null and pr.enhet = 'kg'
		    and (p.mengde_tilgjengelig - p.mengde_reservert) >= $1
		  order by p.pris_grunnlag asc`,
		[MENGDE + 2],
	);
	const testParti = partiRes.rows.find(
		(p) => Math.round(p.pris * MENGDE * 100) % 100 !== 0,
	);
	if (!testParti) {
		logg(
			"R",
			false,
			"(R0) test-parti",
			"ingen avviksklasse-kg-parti med øre-rest",
		);
		process.exit(1);
	}
	console.log(
		`[R0] test-parti (pg): ${testParti.navn} (${testParti.kvalitetsklasse}, ` +
			`${testParti.pris} kr/kg, kjøpbar ${testParti.kjopbar} kg, rescue_story ` +
			`«${testParti.rescue_story}») — mengde ${MENGDE} kg (kg-terskel ${KG_TERSKEL})`,
	);
	const tilbakestillParti = () =>
		pg.query(
			"update parti set mengde_tilgjengelig = $2, mengde_reservert = $3 where id = $1",
			[testParti.id, testParti.tilgjengelig, testParti.reservert],
		);

	const ordreIder = [];
	const kurvIder = [];
	let webProsess = null;
	let jsonProsess = null;
	const demo = { paritet: null, somloshet: null, gate: null };

	try {
		// ============================================================
		// Web-serveren (EKTE next build + start, eller VERIFY_WEB_URL)
		// ============================================================
		let webBase = process.env.VERIFY_WEB_URL || null;
		const webEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
		};
		if (!webBase) {
			console.log("[R1] bygger apps/web (next build) …");
			const bygg = kjørSync(["pnpm", "--filter", "web", "build"], {
				env: webEnv,
			});
			if (bygg.kode !== 0) {
				throw new Error(`next build apps/web: ${bygg.ut.slice(-1500)}`);
			}
			const webPort = await ledigPort(4500, 4600);
			webProsess = startNext(path.join(ROT, "apps", "web"), webPort, webEnv);
			webBase = `http://127.0.0.1:${webPort}`;
			const frist = Date.now() + 120 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				try {
					const r = await fetch(`${webBase}/butikk`, {
						signal: AbortSignal.timeout(4000),
					});
					if (r.status === 200) {
						oppe = true;
						break;
					}
				} catch {
					// booter
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("apps/web svarte ikke innen 120s");
		}
		logg("R", true, "(R1) web-kanalen kjører (ekte next-server)", webBase);

		// ============================================================
		// (P) PARITET — rendret PartiKort (TS-kilden) ↔ live /butikk ↔ pg
		// ============================================================
		{
			// SAMME core-kodevei som mobil-katalogskjermen (hentBerikedePartier).
			const { createClient } = require("@supabase/supabase-js");
			const anon = createClient(apiUrl, anonNøkkel, {
				auth: {
					persistSession: false,
					autoRefreshToken: false,
					detectSessionInUrl: false,
				},
			});
			const katalog = await rigg.coreKatalog.hentBerikedePartier(anon);

			// FAKTAFORANKRING: pg-rader er fasiten for alle sammenlignede tall.
			const pgRader = await pg.query(
				`select p.id, p.pris_grunnlag::float8 as pris, p.ordinaer_pris::float8 as ordinaer,
				        p.kvalitetsklasse, p.proveny_andel::float8 as proveny, p.status,
				        p.hentested, p.selger_av_rekord,
				        (p.mengde_tilgjengelig - p.mengde_reservert)::float8 as kjopbar,
				        pr.navn as produkt_navn, pr.enhet,
				        prod.navn as produsent_navn, prod.sted,
				        n.region,
				        coalesce(prod.naeringsdrivende_erklaering -> 'bekreftet' = 'true'::jsonb, false) as naeringsdrivende
				   from parti p
				   join produkt pr on pr.id = p.produkt_id
				   join produsent prod on prod.id = pr.produsent_id
				   left join nedslagsfelt n on n.id = prod.nedslagsfelt_id
				  where p.status = 'pakket'`,
			);
			const pgPerId = new Map(pgRader.rows.map((r) => [r.id, r]));

			const { kort, førsteSide } = await alleKortFraButikk(webBase);
			fs.writeFileSync(
				path.join(ARGUS_DIR, "web-butikk-side1.html"),
				førsteSide,
			);

			const diff = [];
			let varerSammenlignet = 0;
			let felterSammenlignet = 0;
			let avvik = 0;
			const demoRader = [];
			for (const b of katalog) {
				const ra = pgPerId.get(b.parti.id);
				if (!ra) {
					avvik++;
					diff.push({ parti_id: b.parti.id, avvik: "mangler i pg-fasit" });
					continue;
				}
				// Mobil-renderingen: NØYAKTIG PartiKort fra TS-kilden.
				const mobilMarkup = renderToStaticMarkup(lagEl(rigg.PartiKort, { b }));
				// Web-kortet: identifisert ÉN-TIL-ÉN på kanonisk /vare/<parti_id>.
				const kandidater = kort.filter((k) =>
					k.includes(`/vare/${b.parti.id}`),
				);
				if (kandidater.length !== 1) {
					avvik++;
					diff.push({
						parti_id: b.parti.id,
						avvik: `${kandidater.length} web-kort med /vare/<parti_id> (forventet 1)`,
					});
					continue;
				}
				const webKort = kandidater[0];

				// Forventede felt fra PG-RADEN via de transpilerte core-funksjonene
				// (samme funksjoner begge kanaler bruker — aldri replika-regning her).
				const pris = rigg.coreDomene.prisInklMva(ra.pris);
				const selger =
					ra.selger_av_rekord === "kortreist"
						? "Selges av Kortreist (næringsdrivende)"
						: `Selges av ${ra.produsent_navn}${ra.naeringsdrivende ? " (næringsdrivende)" : ""}`;
				const utsolgtPg = ra.kjopbar <= 0 || ra.status === "utsolgt";
				const felt = {
					produkt_navn: ra.produkt_navn,
					selger,
					klasse: rigg.coreDomene.KLASSE_ETIKETT[ra.kvalitetsklasse],
					pris: rigg.coreFormat.enhetspris(pris, ra.enhet),
					jamforpris: `Enhetspris ${rigg.coreFormat.jamforpris(pris, ra.enhet)} · inkl. mva`,
					proveny: `${Math.round(ra.proveny * 100)} % til bonden`,
				};
				if (ra.hentested) felt.hentested = `Henting: ${ra.hentested}`;
				const rabatt = rigg.coreDomene.rabattProsent({
					pris_grunnlag: ra.pris,
					ordinaer_pris: ra.ordinaer,
				});
				if (rabatt) felt.rabatt = `−${rabatt} %`;

				const rad = { parti_id: b.parti.id, felt: {}, avvik: [] };
				for (const [navn, verdi] of Object.entries(felt)) {
					felterSammenlignet++;
					const iMobil = htmlHar(mobilMarkup, verdi);
					const iWeb = htmlHar(webKort, verdi);
					rad.felt[navn] = { pg_fasit: verdi, mobil: iMobil, web: iWeb };
					if (!iMobil || !iWeb) {
						avvik++;
						rad.avvik.push(`${navn}: «${verdi}» mobil=${iMobil} web=${iWeb}`);
					}
				}
				// Utsolgt-TILSTAND (boolsk) — samme regel i begge kanaler.
				felterSammenlignet++;
				const utsolgtMobil = /Utsolgt/.test(tekstFra(mobilMarkup));
				const utsolgtWeb = />\s*Utsolgt\s*</.test(webKort);
				rad.felt.utsolgt = {
					pg_fasit: utsolgtPg,
					mobil: utsolgtMobil,
					web: utsolgtWeb,
				};
				if (utsolgtMobil !== utsolgtPg || utsolgtWeb !== utsolgtPg) {
					avvik++;
					rad.avvik.push(
						`utsolgt: pg=${utsolgtPg} mobil=${utsolgtMobil} web=${utsolgtWeb}`,
					);
				}
				varerSammenlignet++;
				diff.push(rad);
				if (demoRader.length < 4) {
					demoRader.push({ felt, mobilMarkup, webKort });
				}
			}
			const antallLikt = kort.length === katalog.length;
			if (!antallLikt) avvik++;
			fs.writeFileSync(
				path.join(ARGUS_DIR, "paritet-diff.json"),
				JSON.stringify(
					{
						web_varekort: kort.length,
						mobil_katalog: katalog.length,
						varer_sammenlignet: varerSammenlignet,
						felter_sammenlignet: felterSammenlignet,
						avvik,
						diff,
					},
					null,
					2,
				),
			);
			const pOk =
				avvik === 0 &&
				varerSammenlignet >= 3 &&
				antallLikt &&
				varerSammenlignet === katalog.length;
			kjør(
				logg(
					"P",
					pOk,
					"(P) paritet: rendret PartiKort (TS-kilden) == live web /butikk == pg-fasit, felt-for-felt",
					`${varerSammenlignet} varer × felt (totalt ${felterSammenlignet} felt-sammenligninger), ` +
						`web-kort=${kort.length} == mobil-katalog=${katalog.length}, avvik=${avvik}`,
				),
			);
			manifest.kriterier.paritet = {
				status: pOk ? "PASS" : "FAIL",
				epistemikk: "EKTE_RUNTIME (web-HTML + pg) + render fra TS-kilde",
				varer_sammenlignet: varerSammenlignet,
				felter_sammenlignet: felterSammenlignet,
				web_varekort: kort.length,
				mobil_katalog: katalog.length,
				avvik,
				artefakt: ".argus/konformanse-mobil/paritet-diff.json",
				web_html_artefakt: ".argus/konformanse-mobil/web-butikk-side1.html",
			};
			demo.paritet = demoRader;
		}

		// ============================================================
		// (S) SØMLØSHET §P5 — agent (apps/json) → kurv → handoff → app → betal
		// ============================================================
		{
			const HEMMELIGHET = crypto.randomBytes(24).toString("base64url");
			const jsonEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
				AGENT_NOKKEL_HEMMELIGHET: HEMMELIGHET,
				KORTREIST_AGENT_BRUKER_PASSORD: TEST_PASSORD,
			};
			console.log("[R2] bygger apps/json (next build) …");
			const bygg = kjørSync(["pnpm", "--filter", "json", "build"], {
				env: jsonEnv,
			});
			if (bygg.kode !== 0) {
				throw new Error(`next build apps/json: ${bygg.ut.slice(-1500)}`);
			}
			const jsonPort = await ledigPort(4630, 4700);
			jsonProsess = startNext(
				path.join(ROT, "apps", "json"),
				jsonPort,
				jsonEnv,
			);
			const jsonBase = `http://127.0.0.1:${jsonPort}`;
			{
				const frist = Date.now() + 90 * 1000;
				let klar = false;
				while (Date.now() < frist) {
					try {
						const r = await fetch(`${jsonBase}/`, {
							signal: AbortSignal.timeout(4000),
						});
						if (r.ok) {
							klar = true;
							break;
						}
					} catch {
						// booter
					}
					await pause(1500);
				}
				if (!klar) throw new Error("apps/json svarte ikke innen 90s");
			}
			logg(
				"R",
				true,
				"(R2) agent-kanalen kjører (ekte next-server, apps/json)",
				jsonBase,
			);

			const N2 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N2" });
			const krav = []; // boolske suksesskrav — sømløshet måles, ikke fortelles

			// 1) Agenten skriver kurven (N2) — EKTE HTTP mot apps/json.
			const agentSvar = await agentKall(jsonBase, "/checkout", {
				method: "POST",
				nokkel: N2,
				idem: crypto.randomUUID(),
				body: {
					linjer: [{ parti_id: testParti.id, mengde: MENGDE }],
					leveringsvalg: "levering",
					adresse: "Testveien 1, 0001 Oslo",
				},
			});
			if (agentSvar.status !== 201 || !agentSvar.data?.sesjons_id) {
				throw new Error(
					`agent POST /checkout → ${agentSvar.status}: ${agentSvar.tekst.slice(0, 300)}`,
				);
			}
			const kurvId = agentSvar.data.sesjons_id;
			kurvIder.push(kurvId);
			const agentTotaler = agentSvar.data.totaler;

			// pg: kurv-raden finnes, INGEN ordre før betaling. Snapshot.
			const kurvRad = await pg.query(
				"select id, status, linjer, leveringsvalg, hentepunkt, adresse, avvik_aksept, terskel_bekreftelse from kurv where id = $1",
				[kurvId],
			);
			const ordreFør = await pg.query(
				"select count(*)::int n from ordre where kurv_id = $1",
				[kurvId],
			);
			krav.push({
				navn: "agent skrev kurv-raden i basen; ingen ordre før betaling",
				ok: kurvRad.rows.length === 1 && ordreFør.rows[0].n === 0,
				detalj: `kurv-rader=${kurvRad.rows.length}, ordre-rader=${ordreFør.rows[0].n}`,
			});
			const snapshotFør = JSON.stringify(kurvRad.rows[0]);
			const resvFør = await pg.query(
				"select id, parti_id, mengde::float8 m, status from reservasjon where kurv_id = $1 order by id",
				[kurvId],
			);

			// 2) Handoff: lenken løser stien; appen leser SAMME kurv (egen RLS).
			const sti = rigg.linking.stiFraHandoffUrl("kortreist://kurv");
			const minKurv = await rigg.coreKurv.hentMinKurv(mobil);
			const visning = await rigg.coreKurv.berikMinKurv(mobil, minKurv);
			const linjer = rigg.coreOrdre.tilCheckoutLinjer(visning);
			const utkast = rigg.coreOrdre.utkastFraCheckoutLinjer(linjer, "levering");
			krav.push({
				navn: "kortreist://kurv → samme kurv-rad på samme konto (ingen tilstand i lenken)",
				ok: sti === "/kurv" && minKurv && minKurv.kurvId === kurvId,
				detalj: `sti=${sti}; app kurv_id=${minKurv && minKurv.kurvId} == agent sesjons_id=${kurvId}`,
			});

			// 3) Verdier: agent == app == uavhengig pg-fasit (byte-for-byte).
			const fasitSum = Math.round(testParti.pris * MENGDE * 1.15);
			const fasitGebyr = Math.round(79 * 1.25);
			const fasitMva = Math.round(
				fasitSum - fasitSum / 1.15 + (fasitGebyr - fasitGebyr / 1.25),
			);
			const fasitTotaler = {
				sum_varer_inkl_mva: fasitSum,
				leveringsgebyr_inkl_mva: fasitGebyr,
				mva_total: fasitMva,
				total_inkl_mva: fasitSum + fasitGebyr,
				avrunding_til_stiftelse: 0,
			};
			const agentJson = plukkTotaler(agentTotaler);
			const appJson = plukkTotaler(utkast);
			krav.push({
				navn: "totaler byte-for-byte like: agent == app (core-rekomputert) == pg-fasit",
				ok: agentJson === appJson && appJson === plukkTotaler(fasitTotaler),
				detalj: `agent=${agentJson} app=${appJson} pg-fasit=${plukkTotaler(fasitTotaler)}`,
			});

			// 4) Ingen gjenskapt tilstand: appens lesing skrev INGENTING.
			const kurvEtter = await pg.query(
				"select id, status, linjer, leveringsvalg, hentepunkt, adresse, avvik_aksept, terskel_bekreftelse from kurv where id = $1",
				[kurvId],
			);
			const resvEtter = await pg.query(
				"select id, parti_id, mengde::float8 m, status from reservasjon where kurv_id = $1 order by id",
				[kurvId],
			);
			krav.push({
				navn: "appens handoff-lesing ga ingen ny skriv (pg-snapshot uendret)",
				ok:
					JSON.stringify(kurvEtter.rows[0]) === snapshotFør &&
					JSON.stringify(resvEtter.rows) === JSON.stringify(resvFør.rows),
				detalj: `kurv-rad identisk; ${resvFør.rows.length} reservasjon(er) identiske`,
			});

			// 5) Gater i appens kodevei → 6) simulert betaling fullføres.
			const gateKrav = checkout.gateKravFor(linjer, utkast.sum_varer_inkl_mva);
			const tomKryss = checkout.lesKryssKanalBekreftelser(null, null);
			const naa = new Date().toISOString();
			const lagreFeil = await checkout.lagreGateBekreftelser(
				mobil,
				kurvId,
				checkout.byggAvvikAksept(gateKrav.avvik, tomKryss, naa),
				checkout.byggTerskelBekreftelse(gateKrav.terskel, tomKryss, naa),
			);
			const vurdering = checkout.vurderGater(gateKrav, {
				aksepterteAvvik: new Set(gateKrav.avvik.map((a) => a.parti_id)),
				bekreftedeTerskelLinjer: new Set(
					gateKrav.terskel.linjer.map((t) => t.parti_id),
				),
				terskelTotalBekreftet: true,
				betalingspliktBekreftet: true,
			});
			const vipps = await rigg.coreVipps.opprettBetaling(
				kurvId,
				Math.round(utkast.total_inkl_mva * 100) / 100,
			);
			const rpc = await mobil.rpc("ordre_betalt_hendelse_b", {
				p_kurv_id: kurvId,
				p_vipps_ref: vipps.orderId,
				p_leveringsgebyr: utkast.leveringsgebyr_inkl_mva,
				p_avrund_oppover: false,
				p_provisjonsats: 0.1,
			});
			if (rpc.error)
				throw new Error(`ordre_betalt_hendelse_b: ${rpc.error.message}`);
			ordreIder.push(rpc.data.ordre_id);
			const ordreRad = (
				await pg.query(
					"select id, belop_brutto::float8 b, avrunding_til_stiftelse::float8 a from ordre where kurv_id = $1",
					[kurvId],
				)
			).rows;
			const fasit = fasitBrutto(
				[{ pris: testParti.pris, mengde: MENGDE }],
				utkast.leveringsgebyr_inkl_mva,
				false,
			);
			krav.push({
				navn: "gater bekreftet i appens kodevei; simulert betaling fullført; brutto == pg-heltallsfasit",
				ok:
					lagreFeil === null &&
					vurdering.klar &&
					vipps.status === "fullført" &&
					vipps.test === true &&
					ordreRad.length === 1 &&
					ordreRad[0].id === rpc.data.ordre_id &&
					ordreRad[0].b === fasit,
				detalj: `vurderGater.klar=${vurdering.klar}; vipps=${vipps.status} (test=${vipps.test}); belop_brutto=${ordreRad[0] && ordreRad[0].b} == fasit ${fasit}`,
			});

			// 7) Agent-kanalen ser konvergensen — én sannhet i basen.
			const agentEtter = await agentKall(jsonBase, `/checkout/${kurvId}`, {
				nokkel: N2,
			});
			krav.push({
				navn: "agent ser appens betaling: GET /checkout/{id} → fullfort med samme ordre_id",
				ok:
					agentEtter.status === 200 &&
					agentEtter.data?.status === "fullfort" &&
					agentEtter.data?.ordre_id === rpc.data.ordre_id,
				detalj: `status=${agentEtter.data && agentEtter.data.status}, ordre_id match=${agentEtter.data && agentEtter.data.ordre_id === rpc.data.ordre_id}`,
			});

			const sOk = krav.every((k) => k.ok);
			for (const k of krav) {
				console.log(
					`    [S→] ${k.ok ? "ok " : "FEIL"} ${k.navn} — ${k.detalj}`,
				);
			}
			kjør(
				logg(
					"S",
					sOk,
					"(S) sømløshet §P5: agent fyller (apps/json, N2) → handoff → app leser samme kurv → identiske totaler/gater → simulert betaling fullført",
					`${krav.filter((k) => k.ok).length}/${krav.length} suksesskrav`,
				),
			);
			fs.writeFileSync(
				path.join(ARGUS_DIR, "somloshet.json"),
				JSON.stringify(
					{
						suksesskrav: krav,
						agent_svar: {
							endepunkt: "POST /checkout (apps/json)",
							status: agentSvar.status,
							body: agentSvar.data,
						},
						app_utkast: utkast,
						pg_fasit_totaler: fasitTotaler,
						pg_ordre: ordreRad[0] || null,
					},
					null,
					2,
				),
			);
			manifest.kriterier.somloshet = {
				status: sOk ? "PASS" : "FAIL",
				epistemikk:
					"EKTE_RUNTIME (apps/json + Postgres + RPC); SIMULERT kun Vipps-adapteret",
				suksesskrav_grønne: krav.filter((k) => k.ok).length,
				suksesskrav_totalt: krav.length,
				artefakt: ".argus/konformanse-mobil/somloshet.json",
			};
			demo.somloshet = {
				kurvId,
				agentJson,
				appJson,
				fasitJson: plukkTotaler(fasitTotaler),
				seksjonMarkup: renderToStaticMarkup(
					lagEl(checkout.BestillingsSeksjon, {
						utkast,
						leveringssted: "Testveien 1, 0001 Oslo",
						avvikPerParti: new Map(
							gateKrav.avvik.map((a) => [a.parti_id, a.tekst]),
						),
						avrundingOre: 0,
						betaler: false,
						betalFeil: null,
					}),
				),
			};
			await tilbakestillParti();
		}

		// ============================================================
		// (G) GATE-PARITET T35–T39 — identiske kurver gjennom begge kanaler
		// ============================================================
		{
			const utfall = {}; // per gate: web-utfall, mobil-utfall, likt
			const jar = new CookieJar();
			const inn = await postSkjema(
				webBase,
				"/api/auth/innlogging",
				{ epost: KARI, passord: TEST_PASSORD },
				jar,
			);
			const token = hentAccessToken(jar);
			if (inn.status !== 303 || inn.location.includes("feil=") || !token) {
				throw new Error(`web-login: status=${inn.status} ${inn.location}`);
			}
			const { createClient } = require("@supabase/supabase-js");
			const kKari = createClient(apiUrl, anonNøkkel, {
				auth: {
					persistSession: false,
					autoRefreshToken: false,
					detectSessionInUrl: false,
				},
				global: { headers: { Authorization: `Bearer ${token}` } },
			});

			// ---------- Flyt W: web-kanalen ----------
			const leggW = await kKari.rpc("legg_i_kurv", {
				p_parti_id: testParti.id,
				p_mengde: MENGDE,
			});
			if (leggW.error) throw new Error(`legg_i_kurv W: ${leggW.error.message}`);
			const kurvW = leggW.data.kurv_id;
			kurvIder.push(kurvW);

			// Mobil-kravene på de SAMME DB-linjene (kodeveien fra skjermen) — for
			// tekst-paritet trengs core-fasitene før web-kallene.
			const minKurvW = await rigg.coreKurv.hentMinKurv(mobil);
			const visningW = await rigg.coreKurv.berikMinKurv(mobil, minKurvW);
			const linjerW = rigg.coreOrdre.tilCheckoutLinjer(visningW);
			const utkastW = rigg.coreOrdre.utkastFraCheckoutLinjer(
				linjerW,
				"levering",
			);
			const kravW = checkout.gateKravFor(linjerW, utkastW.sum_varer_inkl_mva);
			const terskelTekst = kravW.terskel.linjer[0]?.tekst || null;
			const angrerettEtikett =
				rigg.coreValidering.ANGRERETT_ETIKETT[linjerW[0].angrerett];

			// Webs kasse-HTML (live, SSR-steget) — terskel-kontroll + etiketter.
			const kasse = await hentMedJar(webBase, "/checkout", jar);
			// Webs steg-2-komponenter (klient-rendret — finnes ikke i SSR-HTML):
			// rendres fra TS-KILDEN med EKTE utkast (WEB-T36-teknikken).
			const webRender = rendreWebKomponenter({
				utkast: utkastW,
				leveringsvalg: "levering",
				leveringssted: "Testveien 1, 0001 Oslo",
				avvik_entries: kravW.avvik.map((a) => [a.parti_id, a.tekst]),
			});
			if (webRender.feil) throw new Error(webRender.feil);
			const rundOppTag = (webRender.rundOpp.match(
				/<input\b[^>]*data-rund-opp[^>]*>/,
			) || [null])[0];

			// T38/T37/T39-utfall UTEN bekreftelser (server-gatene).
			const startBody = {
				kurv_id: kurvW,
				rund_opp: false,
				leveringsvalg: "levering",
				adresse: "Testveien 1, 0001 Oslo",
			};
			const utenAvvik = await postJson(
				webBase,
				"/api/vipps/start",
				startBody,
				jar,
			);
			const utenTerskel = await postJson(
				webBase,
				"/api/vipps/start",
				{ ...startBody, aksepterte_avvik: [testParti.id] },
				jar,
			);
			const utenRundOpp = await postJson(
				webBase,
				"/api/vipps/start",
				{
					kurv_id: kurvW,
					leveringsvalg: "levering",
					adresse: "Testveien 1, 0001 Oslo",
					aksepterte_avvik: [testParti.id],
					terskel_bekreftede_linjer: [testParti.id],
					terskel_total_bekreftet: true,
				},
				jar,
			);

			// Mobil-utfall på samme kurv: vurderGater (skjermens dom).
			const altW = {
				aksepterteAvvik: new Set([testParti.id]),
				bekreftedeTerskelLinjer: new Set([testParti.id]),
				terskelTotalBekreftet: true,
				betalingspliktBekreftet: true,
			};
			const mUtenAvvik = checkout.vurderGater(kravW, {
				...altW,
				aksepterteAvvik: new Set(),
			});
			const mUtenTerskel = checkout.vurderGater(kravW, {
				...altW,
				bekreftedeTerskelLinjer: new Set(),
			});
			const mUtenBetalingsplikt = checkout.vurderGater(kravW, {
				...altW,
				betalingspliktBekreftet: false,
			});

			// Mobil-renderinger fra TS-kilden (markup-fasit for tekst-paritet).
			const seksjonM = renderToStaticMarkup(
				lagEl(checkout.BestillingsSeksjon, {
					utkast: utkastW,
					leveringssted: "Testveien 1, 0001 Oslo",
					avvikPerParti: new Map(kravW.avvik.map((a) => [a.parti_id, a.tekst])),
					avrundingOre: 0,
					betaler: false,
					betalFeil: null,
				}),
			);
			const gateM = terskelTekst
				? renderToStaticMarkup(
						lagEl(checkout.GateAvkryssing, {
							tekst: terskelTekst,
							bekreftet: false,
						}),
					)
				: "";
			const rundOppM = renderToStaticMarkup(
				lagEl(checkout.RundOppValg, { valgt: false }),
			);

			// T36 — betalingsplikt: samme knappetekst i begge renderinger; begge
			// kanaler har ingen vei utenom (web: knappen poster; mobil: vurderGater).
			utfall.T36_betalingsplikt = {
				web: {
					// §16-knappen bor i steg 2 (klient-rendret) — webs fasit er
					// BestillingsSeksjon rendret fra TS-kilden med ekte utkast.
					knapp_i_seksjon: htmlHar(
						webRender.seksjon,
						"Bestill med betalingsplikt",
					),
				},
				mobil: {
					markup_knapp: htmlHar(seksjonM, "Bestill med betalingsplikt"),
					blokkert_uten: mUtenBetalingsplikt.mangler.includes("betalingsplikt"),
				},
				likt: null,
			};
			utfall.T36_betalingsplikt.likt =
				utfall.T36_betalingsplikt.web.knapp_i_seksjon &&
				utfall.T36_betalingsplikt.mobil.markup_knapp &&
				utfall.T36_betalingsplikt.mobil.blokkert_uten;

			// T38 — avvik: web 409 m/ server-avledet tekst == mobilens kravtekst
			// == pg rescue_story; mobil blokkerer samme parti.
			const webAvvikMangel = (utenAvvik.json?.mangler || []).find(
				(m) => m.parti_id === testParti.id,
			);
			utfall.T38_avvik = {
				web: {
					status: utenAvvik.status,
					feilstatus: utenAvvik.json?.status,
					avvik_tekst: webAvvikMangel?.avvik ?? null,
				},
				mobil: {
					mangler: mUtenAvvik.mangler,
					krav_tekst:
						kravW.avvik.find((a) => a.parti_id === testParti.id)?.tekst ?? null,
				},
				pg_fasit: testParti.rescue_story,
				likt: null,
			};
			utfall.T38_avvik.likt =
				utenAvvik.status === 409 &&
				utenAvvik.json?.status === "avvik_ikke_akseptert" &&
				utfall.T38_avvik.web.avvik_tekst === testParti.rescue_story &&
				utfall.T38_avvik.mobil.krav_tekst === testParti.rescue_story &&
				mUtenAvvik.mangler.includes(`avvik:${testParti.id}`);

			// T37 — terskel: web 409 m/ mangler-linje; core-fasit-teksten står i
			// webs kasse-HTML OG i mobilens GateAvkryssing-markup.
			const webTerskelMangel = (utenTerskel.json?.mangler?.linjer || []).find(
				(m) => m.parti_id === testParti.id,
			);
			utfall.T37_terskel = {
				web: {
					status: utenTerskel.status,
					feilstatus: utenTerskel.json?.status,
					mangler_parti: Boolean(webTerskelMangel),
					tekst_i_kasse: terskelTekst
						? htmlHar(kasse.body, terskelTekst)
						: false,
				},
				mobil: {
					mangler: mUtenTerskel.mangler,
					tekst_i_markup: terskelTekst ? htmlHar(gateM, terskelTekst) : false,
				},
				core_fasit_tekst: terskelTekst,
				likt: null,
			};
			utfall.T37_terskel.likt =
				utenTerskel.status === 409 &&
				utenTerskel.json?.status === "terskel_ikke_bekreftet" &&
				utfall.T37_terskel.web.mangler_parti &&
				utfall.T37_terskel.web.tekst_i_kasse &&
				utfall.T37_terskel.mobil.tekst_i_markup &&
				mUtenTerskel.mangler.includes(`terskel:${testParti.id}`);

			// T35 — angrerett: samme core-etikett i webs kasse og mobilens seksjon.
			utfall.T35_angrerett = {
				web: { etikett_i_kasse: htmlHar(kasse.body, angrerettEtikett) },
				mobil: { etikett_i_markup: htmlHar(seksjonM, angrerettEtikett) },
				core_etikett: angrerettEtikett,
				ordrelinje_status: null, // fylles etter betaling
				likt: null,
			};

			// T39 — avrunding: web 400 uten eksplisitt rund_opp; ingen kontroll
			// forhåndsavkrysset i noen kanal.
			utfall.T39_avrunding = {
				web: {
					status_uten_felt: utenRundOpp.status,
					kontroll_finnes: Boolean(rundOppTag),
					forhåndsavkrysset: rundOppTag
						? /\schecked(=|\s|\/|>)/.test(rundOppTag)
						: null,
				},
				mobil: {
					init_aria_checked_false:
						rundOppM.includes('aria-checked="false"') &&
						!rundOppM.includes("✓"),
				},
				ordre_avrunding: null, // fylles etter betaling
				likt: null,
			};

			// Web-betaling MED alle bekreftelser + aktivt rund_opp (T39-utfall).
			const startOk = await postJson(
				webBase,
				"/api/vipps/start",
				{
					...startBody,
					rund_opp: true,
					aksepterte_avvik: [testParti.id],
					terskel_bekreftede_linjer: [testParti.id],
					terskel_total_bekreftet: true,
				},
				jar,
			);
			if (startOk.status !== 200 || !startOk.json?.videre_url) {
				throw new Error(
					`vipps/start med bekreftelser: ${startOk.status} ${JSON.stringify(startOk.json || {}).slice(0, 200)}`,
				);
			}
			const retur = await hentRedirect(
				new URL(startOk.json.videre_url, webBase).href,
				jar,
			);
			const ordreWId = (retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i) ||
				[])[1];
			if (retur.status !== 303 || !ordreWId) {
				throw new Error(
					`vipps-retur: status=${retur.status} location=${retur.location}`,
				);
			}
			ordreIder.push(ordreWId);
			await tilbakestillParti();

			// ---------- Flyt M: mobil-kodeveien på IDENTISK kurv ----------
			const leggM = await mobil.rpc("legg_i_kurv", {
				p_parti_id: testParti.id,
				p_mengde: MENGDE,
			});
			if (leggM.error) throw new Error(`legg_i_kurv M: ${leggM.error.message}`);
			const kurvM = leggM.data.kurv_id;
			kurvIder.push(kurvM);
			const minKurvM = await rigg.coreKurv.hentMinKurv(mobil);
			const visningM = await rigg.coreKurv.berikMinKurv(mobil, minKurvM);
			const linjerM = rigg.coreOrdre.tilCheckoutLinjer(visningM);
			const utkastM = rigg.coreOrdre.utkastFraCheckoutLinjer(
				linjerM,
				"levering",
			);
			const kravM = checkout.gateKravFor(linjerM, utkastM.sum_varer_inkl_mva);
			const tomKryss = checkout.lesKryssKanalBekreftelser(null, null);
			const naaM = new Date().toISOString();
			const lagreFeilM = await checkout.lagreGateBekreftelser(
				mobil,
				kurvM,
				checkout.byggAvvikAksept(kravM.avvik, tomKryss, naaM),
				checkout.byggTerskelBekreftelse(kravM.terskel, tomKryss, naaM),
			);
			if (lagreFeilM) throw new Error(lagreFeilM);
			const totalOreM = Math.round(utkastM.total_inkl_mva * 100);
			const avrundingOreM = (100 - (totalOreM % 100)) % 100;
			const vippsM = await rigg.coreVipps.opprettBetaling(
				kurvM,
				(totalOreM + avrundingOreM) / 100,
			);
			const rpcM = await mobil.rpc("ordre_betalt_hendelse_b", {
				p_kurv_id: kurvM,
				p_vipps_ref: vippsM.orderId,
				p_leveringsgebyr: utkastM.leveringsgebyr_inkl_mva,
				p_avrund_oppover: true, // == rundOpp etter AKTIVT opt-in i skjermen
				p_provisjonsats: 0.1,
			});
			if (rpcM.error) throw new Error(`RPC M: ${rpcM.error.message}`);
			ordreIder.push(rpcM.data.ordre_id);
			await tilbakestillParti();

			// ---------- pg-diff: logget utfall W vs M, felt-for-felt ----------
			const hentLogget = async (ordreId) => {
				const o = (
					await pg.query(
						"select status, belop_brutto::float8 b, avrunding_til_stiftelse::float8 a, terskel_bekreftelse from ordre where id = $1",
						[ordreId],
					)
				).rows[0];
				const l = (
					await pg.query(
						"select angrerett_status, avvik_akseptert, terskel_bekreftet from ordrelinje where ordre_id = $1 and linjetype = 'vare'",
						[ordreId],
					)
				).rows[0];
				const bet = (
					await pg.query(
						"select belop::float8 b, avrunding_til_stiftelse::float8 a from betaling where ordre_id = $1",
						[ordreId],
					)
				).rows[0];
				const tl = o.terskel_bekreftelse?.linjer?.[testParti.id] || {};
				return {
					ordre_status: o.status,
					belop_brutto: o.b,
					avrunding_til_stiftelse: o.a,
					terskel_linje_mengde: tl.mengde ?? null,
					terskel_linje_enhet: tl.enhet ?? null,
					terskel_linje_produkt: tl.produkt_navn ?? null,
					terskel_total: o.terskel_bekreftelse?.total ?? null,
					angrerett_status: l.angrerett_status,
					avvik_tekst: l.avvik_akseptert?.avvik ?? null,
					terskel_bekreftet_mengde: l.terskel_bekreftet?.mengde ?? null,
					terskel_bekreftet_enhet: l.terskel_bekreftet?.enhet ?? null,
					betaling_belop: bet.b,
					betaling_avrunding: bet.a,
				};
			};
			const loggetW = await hentLogget(ordreWId);
			const loggetM = await hentLogget(rpcM.data.ordre_id);
			const diffFelt = [];
			for (const felt of Object.keys(loggetW)) {
				if (JSON.stringify(loggetW[felt]) !== JSON.stringify(loggetM[felt])) {
					diffFelt.push(
						`${felt}: web=${JSON.stringify(loggetW[felt])} mobil=${JSON.stringify(loggetM[felt])}`,
					);
				}
			}
			// Uavhengig pg-ceil-fasit (T39-utfallet i kroner).
			const råBrutto =
				Math.round(
					(testParti.pris * MENGDE + utkastM.leveringsgebyr_inkl_mva) * 100,
				) / 100;
			const fasitCeil = Math.ceil(råBrutto);
			const fasitAvrunding = Math.round((fasitCeil - råBrutto) * 100) / 100;

			utfall.T35_angrerett.ordrelinje_status = {
				web: loggetW.angrerett_status,
				mobil: loggetM.angrerett_status,
			};
			utfall.T35_angrerett.likt =
				utfall.T35_angrerett.web.etikett_i_kasse &&
				utfall.T35_angrerett.mobil.etikett_i_markup &&
				loggetW.angrerett_status === loggetM.angrerett_status &&
				typeof loggetW.angrerett_status === "string";
			utfall.T39_avrunding.ordre_avrunding = {
				web: loggetW.avrunding_til_stiftelse,
				mobil: loggetM.avrunding_til_stiftelse,
				pg_ceil_fasit: fasitAvrunding,
			};
			utfall.T39_avrunding.likt =
				utenRundOpp.status === 400 &&
				utfall.T39_avrunding.web.kontroll_finnes &&
				utfall.T39_avrunding.web.forhåndsavkrysset === false &&
				utfall.T39_avrunding.mobil.init_aria_checked_false &&
				fasitAvrunding > 0 &&
				loggetW.avrunding_til_stiftelse === fasitAvrunding &&
				loggetM.avrunding_til_stiftelse === fasitAvrunding &&
				loggetW.belop_brutto === fasitCeil &&
				loggetM.belop_brutto === fasitCeil;

			const gOk =
				utfall.T35_angrerett.likt &&
				utfall.T36_betalingsplikt.likt &&
				utfall.T37_terskel.likt &&
				utfall.T38_avvik.likt &&
				utfall.T39_avrunding.likt &&
				diffFelt.length === 0;
			for (const [gate, u] of Object.entries(utfall)) {
				console.log(
					`    [G→] ${u.likt ? "ok " : "FEIL"} ${gate}: samme utfall i begge kanaler`,
				);
			}
			kjør(
				logg(
					"G",
					gOk,
					"(G) gate-paritet T35–T39: hver server-gate gir samme utfall i mobil-checkout som web; logget pg-utfall felt-for-felt identisk",
					gOk
						? `5/5 gater like; ${Object.keys(loggetW).length} loggede felt diff=0; brutto=${loggetW.belop_brutto} == ceil-fasit ${fasitCeil}, avrunding=${fasitAvrunding}`
						: diffFelt.join(" | ") || "se gate-paritet.json",
				),
			);
			fs.writeFileSync(
				path.join(ARGUS_DIR, "gate-paritet.json"),
				JSON.stringify(
					{
						parti_id: testParti.id,
						mengde: MENGDE,
						utfall,
						logget_web: loggetW,
						logget_mobil: loggetM,
						logget_diff: diffFelt,
						pg_ceil_fasit: { brutto: fasitCeil, avrunding: fasitAvrunding },
						responser_uten_bekreftelse: {
							web_uten_avvik: {
								status: utenAvvik.status,
								body: utenAvvik.json,
							},
							web_uten_terskel: {
								status: utenTerskel.status,
								body: utenTerskel.json,
							},
							web_uten_rund_opp: { status: utenRundOpp.status },
						},
					},
					null,
					2,
				),
			);
			manifest.kriterier.gate_paritet = {
				status: gOk ? "PASS" : "FAIL",
				epistemikk:
					"EKTE_RUNTIME (web-server + Postgres + RPC) + steg-2-komponenter rendret fra TS-kilde; SIMULERT kun Vipps-adapteret",
				gater: Object.fromEntries(
					Object.entries(utfall).map(([k, v]) => [k, Boolean(v.likt)]),
				),
				loggede_felt_sammenlignet: Object.keys(loggetW).length,
				logget_diff: diffFelt.length,
				artefakt: ".argus/konformanse-mobil/gate-paritet.json",
			};
			demo.gate = { utfall, loggetW, loggetM };
		}
	} catch (e) {
		kjør(logg("R", false, "(R) runtime-flyt", e.message));
	} finally {
		// ---------- (R) opprydding ----------
		try {
			if (ordreIder.length > 0) {
				await pg.query("delete from betaling where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from salgsbilag where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from ordrelinje where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from ordre where id = any($1)", [ordreIder]);
			}
			if (kurvIder.length > 0) {
				await pg.query("delete from reservasjon where kurv_id = any($1)", [
					kurvIder,
				]);
				await pg.query("delete from kurv where id = any($1)", [kurvIder]);
			}
			await tilbakestillParti();
			for (const l of linjerFør) {
				await mobil.rpc("legg_i_kurv", {
					p_parti_id: l.parti_id,
					p_mengde: l.mengde,
				});
			}
			const igjen = await pg.query(
				"select count(*)::int n from ordre where id = any($1)",
				[
					ordreIder.length > 0
						? ordreIder
						: ["00000000-0000-4000-8000-000000000000"],
				],
			);
			const partiEtter = await pg.query(
				"select mengde_tilgjengelig::float8 t, mengde_reservert::float8 r from parti where id = $1",
				[testParti.id],
			);
			const kurvEtterRydd = await rigg.coreKurv.hentMinKurv(mobil);
			const linjerEtter = kurvEtterRydd ? kurvEtterRydd.linjer : [];
			const sorter = (a) =>
				JSON.stringify(
					[...a].sort((x, y) => x.parti_id.localeCompare(y.parti_id)),
				);
			const tilbakestilt =
				igjen.rows[0].n === 0 &&
				partiEtter.rows[0].t === testParti.tilgjengelig &&
				partiEtter.rows[0].r === testParti.reservert &&
				sorter(linjerEtter) === sorter(linjerFør);
			kjør(
				logg(
					"R",
					tilbakestilt,
					"(R) opprydding: testordrer/-kurver slettet, parti-tellere og karis kurv tilbakestilt",
					`ordre-rader igjen=${igjen.rows[0].n}; parti t/r=${partiEtter.rows[0].t}/${partiEtter.rows[0].r} ` +
						`(før ${testParti.tilgjengelig}/${testParti.reservert}); kurvlinjer før=${linjerFør.length} etter=${linjerEtter.length}`,
				),
			);
			manifest.kriterier.opprydding = {
				status: tilbakestilt ? "PASS" : "FAIL",
				epistemikk: "EKTE_RUNTIME (pg)",
				ordre_slettet: ordreIder.length,
				kurver_slettet: kurvIder.length,
			};
		} catch (e) {
			kjør(logg("R", false, "(R) opprydding", e.message));
			manifest.kriterier.opprydding = { status: "FAIL", feil: e.message };
		}
		await mobil.auth.signOut();
		await pg.end();
		drep(jsonProsess);
		if (!process.env.VERIFY_WEB_URL) drep(webProsess);
	}

	// ---------- interessent-demo (beholdes i .argus/) ----------
	const demoHtml = `<!doctype html><html lang="no"><head><meta charset="utf-8">
<title>Konformanse mobil↔web — interessent-demo (MOB-T14)</title>
<style>body{font-family:-apple-system,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#222}
section{border:1px solid #ddd;border-radius:8px;padding:16px;margin:16px 0}
.par{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.kanal{border:1px solid #eee;border-radius:6px;padding:10px;overflow:auto}
.kanal h4{margin:0 0 8px}
pre{background:#f6f6f4;padding:12px;border-radius:6px;overflow:auto;font-size:12px}
table{border-collapse:collapse;font-size:13px}td,th{border:1px solid #ddd;padding:4px 8px;text-align:left}</style>
</head><body>
<h1>Én base, tre vinduer — app og web viser samme sannhet</h1>
<p>Generert ${new Date().toISOString()} av scripts/verify-konformanse-mobil.js (stående regresjon).
Mobil-siden er skjermkomponentene RENDRET FRA TS-KILDEN (react-native-web);
web-siden er LIVE HTML fra kjørende next-server; alle tall er Postgres-rader.</p>
<section><h2>1 · Paritet — samme vare i begge kanaler</h2>
${(demo.paritet || [])
	.map(
		(
			r,
		) => `<div class="par"><div class="kanal"><h4>Mobil (rendret PartiKort)</h4>${r.mobilMarkup}</div>
<div class="kanal"><h4>Web (live /butikk-kort)</h4><article>${r.webKort}</article></div></div>
<table><tr><th>felt</th><th>pg-fasit</th></tr>${Object.entries(r.felt)
			.map(([n, v]) => `<tr><td>${n}</td><td>${String(v)}</td></tr>`)
			.join("")}</table>`,
	)
	.join("\n")}
<p>Full felt-for-felt-diff: <code>paritet-diff.json</code></p></section>
<section><h2>2 · Sømløshet (§P5) — «agenten fyller, du betaler»</h2>
${
	demo.somloshet
		? `<p>Agenten (apps/json, N2) skrev kurv <code>${demo.somloshet.kurvId}</code>;
appen åpnet <code>kortreist://kurv</code> på samme konto og leste samme kurv-rad.</p>
<pre>agent-totaler : ${demo.somloshet.agentJson}
app-totaler   : ${demo.somloshet.appJson}
pg-fasit      : ${demo.somloshet.fasitJson}</pre>
<div class="kanal"><h4>Kassens bestillingsseksjon over den agent-skrevne kurven</h4>${demo.somloshet.seksjonMarkup}</div>`
		: "<p>(feilet før demo)</p>"
}
<p>Suksesskrav + rå svar: <code>somloshet.json</code></p></section>
<section><h2>3 · Gate-paritet T35–T39 — samme regel, samme utfall</h2>
${
	demo.gate
		? `<table><tr><th>gate</th><th>likt utfall</th></tr>${Object.entries(
				demo.gate.utfall,
			)
				.map(
					([g, u]) => `<tr><td>${g}</td><td>${u.likt ? "JA" : "NEI"}</td></tr>`,
				)
				.join("")}</table>
<pre>logget web-ordre : ${JSON.stringify(demo.gate.loggetW)}
logget mobil-ordre: ${JSON.stringify(demo.gate.loggetM)}</pre>`
		: "<p>(feilet før demo)</p>"
}
<p>Full utfalls-tabell: <code>gate-paritet.json</code></p></section>
</body></html>`;
	fs.writeFileSync(path.join(ARGUS_DIR, "demo.html"), demoHtml);

	manifest.slutt_tid = new Date().toISOString();
	manifest.exit_kode = alleOk ? 0 : 1;
	manifest.demo = ".argus/konformanse-mobil/demo.html";
	fs.writeFileSync(
		path.join(ARGUS_DIR, "manifest.json"),
		JSON.stringify(manifest, null, 2),
	);

	fs.rmSync(TMP, { recursive: true, force: true });
	console.log("");
	console.log(
		`verify-konformanse-mobil: ${alleOk ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			resultater.map((r) => `${r.klasse}:${r.ok ? "PASS" : "FAIL"}`).join(" ") +
			` — manifest: .argus/konformanse-mobil/manifest.json`,
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-konformanse-mobil: uventet feil:", e);
	process.exit(1);
});
