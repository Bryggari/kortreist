#!/usr/bin/env node
/**
 * verify-WEB-T36.js — selv-verifisering for WEB-T36 (kasse: betalingspliktig
 * bestillingsknapp + nøkkelopplysninger rett før den; juridisk funn #13).
 *
 * Rettsgrunnlag (angrerettloven LOV-2014-06-20-27 — lovtekst LEST fra
 * kanonisk speil av lovdata.no/pro, canonical hash
 * sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245):
 *   § 16 (1)  «skal den næringsdrivende tydelig og i fremhevet form gjøre
 *             forbrukeren oppmerksom på opplysningene fastsatt i § 8 første
 *             ledd bokstav a, e, og n umiddelbart før forbrukeren foretar
 *             bestillingen»;
 *   § 16 (2)  «Utføres bestillingen ved å aktivere en knapp eller annen
 *             funksjon, skal knappen eller funksjonen være merket på en lett
 *             leselig måte med «bestilling med forpliktelse til å betale»
 *             eller tilsvarende»;
 *   § 16 (3)  ellers «blir forbrukeren ikke bundet av avtalen eller
 *             bestillingen»;
 *   § 8 (1) a varenes viktigste egenskaper; e samlet pris medregnet avgifter
 *             + tilleggskostnader til levering; n avtalens varighet/binding
 *             (ikke relevant: engangskjøp). I tillegg per ordre: angrerett-
 *             status per linje (T35, § 8 (1) h/k) og selger-av-rekord.
 *
 * §16-punktet er knappen som utløser betalingsforpliktelsen — «Bestill med
 * betalingsplikt»-knappen i betal-steget. Betal-steget er KLIENT-rendret
 * (vises først etter beginOrder), så markup-fasiten måles ved å rendre den
 * EKTE, eksporterte BestillingsSeksjon-komponenten fra TS-KILDEN
 * (CheckoutSkjema.tsx) med renderToStaticMarkup og et EKTE ordreutkast fra
 * POST /api/ordre (DB-beregnede beløp) — komponenten selv er fasiten, aldri
 * en replika her (T35/T38/T40-mønsteret). Beløpene i HTML sammenlignes mot
 * Postgres-rader (pris_grunnlag) via §7-kontraktens formel (T11-mønsteret).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  Bestillingsoppsummering.tsx: section[data-bestillings-
 *        oppsummering] i fremhevet token-form (border-primary), opplysnings-
 *        blokk [data-nokkelopplysninger], {children} (knappen) ETTER
 *        opplysningene i samme seksjon, ingen skjemafelt (visning, ikke
 *        felt). CheckoutSkjema.tsx: eksportert BestillingsSeksjon rendrer
 *        <Bestillingsoppsummering med <Knapp data-bestillingsknapp merket
 *        «Bestill med betalingsplikt» som children; betal-steget bruker
 *        <BestillingsSeksjon; gammel «Betal med Vipps»-knappetekst borte;
 *        T35-/T38-vern står (AngrerettMerke ×2, data-avvik-akseptert,
 *        «Vipps simulert …», rund_opp, min-h-[48px]).
 *  (a)   FELT-TAK  blandet kurv (ferskvare + lang holdbarhet m/ avvik):
 *        GET /checkout viser ≤8 synlige skjemafelt (NØYAKTIG T11-tellingen).
 *  (b)   UTKAST==DB  POST /api/ordre (henting m/ akseptert avvik, og
 *        levering): utkast-beløpene == Postgres-fasit (pris_grunnlag ×
 *        mengde × 1,15 per varelinje; levering 25 %); angrerett per linje
 *        (unntatt_ferskvare + angrerett_14_dager) og selger_av_rekord == DB.
 *  (i)   KNAPP  den rendrede §16-knappen (data-bestillingsknapp) er merket
 *        «Bestill med betalingsplikt» (teksten printes), ≥44px-klasser.
 *  (ii)  STRUKTUR  i rendret DOM: opplysningsblokken [data-nokkelopplys-
 *        ninger] er nærmeste søsken FØR knappen — neste element-tag etter at
 *        blokken lukkes ER knappen; ingen <section>-grense imellom; begge i
 *        samme section[data-bestillingsoppsummering]; 0 skjemafelt i
 *        seksjonen.
 *  (iii) INNHOLD  opplysningsblokken inneholder: vare(r) (mengde × navn),
 *        total inkl. 15 % mva == DB-beregnet, «Herav mva» == DB-beregnet,
 *        leveringsvalg + -sted + kostnad (Gratis / DB-gebyr), angrerett-
 *        status per linje (core-etikettene fra TS-kilden), selger-av-rekord
 *        per linje (begge etikettene), akseptert avvik (T38).
 *  (v)   BLANDET KURV  BEGGE angrerett-statusene står i oppsummeringen
 *        (data-angrerett unntatt_ferskvare OG angrerett_14_dager).
 *  (r)   OPPRYDDING  testkurver/varer slettet i finally; produkt/parti/
 *        produsent/ordre/kurv tilbake til baseline (seed: 130 produkter).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Testbruker: kari@kunde.no med LOKAL_TEST_PASSORD (lokal fixture) — ev.
 * KORTREIST_TEST_PASSORD i env overstyrer. Credentials logges aldri.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T36.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB og ha T36-koden.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const TESTMERKE = "VERIFY-T36-";
const FELT_TAK = 8; // hardt tak (§8.1: 7–8 felt) — oppsummeringen er visning
const KNAPPETEKST = "Bestill med betalingsplikt"; // § 16 (2)-merkingen
const MVA_VARE = 0.15;
const MVA_TJENESTE = 0.25;
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const KARI = "kari@kunde.no";
const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const krav = {
	s: true,
	a: true,
	b: true,
	i: true,
	ii: true,
	iii: true,
	v: true,
	r: true,
};
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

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
		"[verify-WEB-T36] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
	);
	process.exit(1);
}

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

function hentSupabaseStatus() {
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
			return null;
		}
	}
	return null;
}

/** Fjern kommentarer fra TS/TSX før grep (T23/T27-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "");
}

// ------------------------------------------------------------------
// kroner-replika — samme Intl-format som core (T11-mønsteret; kun FORMAT
// replikeres, beløpene kommer fra Postgres + §7-formelen).
// ------------------------------------------------------------------
const kr = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const kroner = (belop) => kr.format(belop);
const linjebelopVare = (pris, mengde) =>
	Math.round(pris * mengde * (1 + MVA_VARE));

/** §7-kontraktens totaler fra Postgres-priser (T11-replikaen). */
function forventetTotaler(varer, leveringEksMva) {
	const lb = varer.map((v) => linjebelopVare(v.pris, v.mengde));
	const sumVarer = lb.reduce((s, x) => s + x, 0);
	const levInkl =
		leveringEksMva > 0 ? Math.round(leveringEksMva * (1 + MVA_TJENESTE)) : 0;
	const mvaVarer = lb.reduce((s, x) => s + x - x / (1 + MVA_VARE), 0);
	const mvaTjeneste = levInkl ? levInkl - levInkl / (1 + MVA_TJENESTE) : 0;
	return {
		sumVarer,
		levInkl,
		mvaTotal: Math.round(mvaVarer + mvaTjeneste),
		total: sumVarer + levInkl,
	};
}

// ------------------------------------------------------------------
// HTTP-hjelpere (T35/T38-mønsteret).
// ------------------------------------------------------------------
function curl(url) {
	const r = spawnSync(
		"curl",
		[
			"-s",
			"-S",
			"--max-time",
			"30",
			"-w",
			"\n__HTTP_STATUS__:%{http_code}",
			url,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
	};
}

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
		// base64url har ikke %-sekvenser — behold rå verdi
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

/** Ledig port testet med WILDCARD-binding (samme som `next start`):
 *  en fremmed server med dual-stack *:PORT gjør 127.0.0.1-testen falskt
 *  positiv — da dør vår server stille på EADDRINUSE og målingen treffer
 *  feil server (delt-tre-lærdommen fra første T36-kjøring). */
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

function lagTokenKlient(apiUrl, anonNøkkel, accessToken) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
		global: { headers: { Authorization: `Bearer ${accessToken}` } },
	});
}

async function ryddKurver(klient) {
	const kurver = await klient
		.from("kurv")
		.select("id, linjer")
		.eq("status", "åpen");
	if (kurver.error) return false;
	for (const rad of kurver.data || []) {
		for (const linje of rad.linjer || []) {
			await klient.rpc("fjern_fra_kurv", {
				p_kurv_id: rad.id,
				p_parti_id: linje.parti_id,
			});
		}
		await klient.from("kurv").delete().eq("id", rad.id);
	}
	return true;
}

/** Slot-id «i morgen kl. 16–18» — samme lokale datoform som core/ordre. */
function morgendagensSlotId() {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}/16-18`;
}

// ------------------------------------------------------------------
// HTML-lesere (rå streng — aldri JS-kjøring i målingen).
// ------------------------------------------------------------------

/** <main>-utsnitt + felt-telling — NØYAKTIG samme som verify-WEB-T11. */
function mainUtsnitt(html) {
	const start = html.indexOf("<main");
	const slutt = html.indexOf("</main>");
	if (start === -1 || slutt === -1) return null;
	return html.slice(start, slutt);
}
function tellFelter(htmlUtsnitt) {
	const re = /<(input|select|textarea)\b[^>]*>/gi;
	let m;
	let n = 0;
	while ((m = re.exec(htmlUtsnitt)) !== null) {
		if (/type="hidden"/i.test(m[0])) continue;
		n++;
	}
	return n;
}

/** Posisjonen der elementet som starter på `fra` lukkes (balansert telling
 *  av samme tagnavn) — for å finne hva som står RETT ETTER blokken. */
function sluttAvElement(html, fra, tagNavn) {
	const re = new RegExp(`<\\/?${tagNavn}\\b[^>]*>`, "gi");
	re.lastIndex = fra;
	let dybde = 0;
	let m;
	while ((m = re.exec(html)) !== null) {
		if (m[0][1] === "/") {
			dybde--;
			if (dybde === 0) return m.index + m[0].length;
		} else if (!/\/>$/.test(m[0])) {
			dybde++;
		}
	}
	return -1;
}

/** Synlig tekst i et HTML-utsnitt. */
function synligTekst(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

// ------------------------------------------------------------------
// Rendret §16-seksjon fra TS-KILDEN: transpiler-hook (typescript) + node
// ESM-loader, BestillingsSeksjon rendres med renderToStaticMarkup og EKTE
// ordreutkast (API-svar). React/jsx-runtime pinnes til apps/web-instansen
// (react 19) — komponentens egen markup er fasiten (T35/T38-prinsippet).
// ------------------------------------------------------------------
function rendreBestillingsSeksjon(props) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t36-"));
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
	const valideringSti = path
		.join(ROT, "packages", "core", "validering.ts")
		.replace(/\\/g, "/");
	const webPkg = path.join(WEB, "package.json").replace(/\\/g, "/");
	const harness = `
import { createRequire } from "node:module";
const requireWeb = createRequire(${JSON.stringify(webPkg)});
const { createElement } = requireWeb("react");
const { renderToStaticMarkup } = requireWeb("react-dom/server");
const { BestillingsSeksjon } = await import(${JSON.stringify(skjemaSti)});
const { ANGRERETT_ETIKETT } = await import(${JSON.stringify(valideringSti)});

const input = JSON.parse(process.env.T36_PROPS || "{}");
const html = renderToStaticMarkup(
  createElement(BestillingsSeksjon, {
    utkast: input.utkast,
    leveringsvalg: input.leveringsvalg,
    leveringssted: input.leveringssted,
    avvikPerParti: new Map(input.avvik_entries || []),
    betaler: false,
    betalFeil: null,
  }),
);
console.log("__T36__" + JSON.stringify({ html, etiketter: ANGRERETT_ETIKETT }));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T36_PROPS: JSON.stringify(props) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T36__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `BestillingsSeksjon kunne ikke rendres fra TS-kilden: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return JSON.parse(m[1]);
}

/** Strukturanalyse av den rendrede §16-seksjonen. */
function analyserSeksjon(html) {
	const ut = { feil: [] };
	const seksjonM = html.match(
		/<section\b[^>]*data-bestillingsoppsummering[^>]*>/,
	);
	if (!seksjonM) {
		ut.feil.push("section[data-bestillingsoppsummering] mangler i rendret DOM");
		return ut;
	}
	const antallSeksjoner = (html.match(/<section\b/g) || []).length;
	if (antallSeksjoner !== 1)
		ut.feil.push(
			`${antallSeksjoner} <section>-elementer i §16-seksjonen != 1 — opplysninger og knapp skal stå i SAMME seksjon uten seksjoner imellom`,
		);
	const seksjonSlutt = sluttAvElement(html, seksjonM.index, "section");

	const blokkM = html.match(/<div\b[^>]*data-nokkelopplysninger[^>]*>/);
	if (!blokkM) {
		ut.feil.push("opplysningsblokken [data-nokkelopplysninger] mangler");
		return ut;
	}
	const blokkSlutt = sluttAvElement(html, blokkM.index, "div");
	if (blokkSlutt === -1) {
		ut.feil.push("fant ikke slutten av opplysningsblokken (ubalansert div)");
		return ut;
	}
	ut.opplysninger = html.slice(blokkM.index, blokkSlutt);

	const knappM = html.match(/<button\b[^>]*data-bestillingsknapp[^>]*>/);
	if (!knappM) {
		ut.feil.push("knappen [data-bestillingsknapp] mangler i rendret DOM");
		return ut;
	}
	const knappSlutt = html.indexOf("</button>", knappM.index);
	ut.knappTag = knappM[0];
	ut.knappTekst = synligTekst(html.slice(knappM.index, knappSlutt));

	// § 16 (1) «umiddelbart før»: neste element-tag etter at opplysnings-
	// blokken lukkes SKAL være knappen — ingenting annet imellom.
	const mellom = html.slice(blokkSlutt, knappM.index);
	if (mellom.trim() !== "")
		ut.feil.push(
			`DOM-innhold mellom opplysningsblokken og knappen: «${mellom.slice(0, 120)}» — knappen er ikke nærmeste søsken`,
		);
	if (/<section\b/.test(mellom))
		ut.feil.push("en <section>-grense ligger mellom opplysningene og knappen");
	if (
		!(
			blokkM.index > seksjonM.index &&
			knappM.index >= blokkSlutt &&
			(seksjonSlutt === -1 || knappSlutt < seksjonSlutt)
		)
	)
		ut.feil.push(
			"opplysningsblokk og knapp ligger ikke begge inne i section[data-bestillingsoppsummering]",
		);

	// Felt-vern: §16-blokken er visning — ingen skjemafelt i seksjonen.
	const felter = tellFelter(html);
	if (felter !== 0)
		ut.feil.push(`${felter} skjemafelt i §16-seksjonen != 0 (felt-taket, T11)`);
	return ut;
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const les = (rel) => {
		const sti = path.join(ROT, rel);
		return fs.existsSync(sti) ? fs.readFileSync(sti, "utf8") : null;
	};

	const oppsummering = les(
		"apps/web/src/components/Bestillingsoppsummering.tsx",
	);
	if (!oppsummering) {
		feil.push("components/Bestillingsoppsummering.tsx mangler");
	} else {
		const kode = utenKommentarer(oppsummering);
		if (
			!/<section[^>]*data-bestillingsoppsummering/.test(
				kode.replace(/\s+/g, " "),
			)
		)
			feil.push(
				"Bestillingsoppsummering: section mangler data-bestillingsoppsummering",
			);
		if (!/data-nokkelopplysninger/.test(kode))
			feil.push(
				"Bestillingsoppsummering: opplysningsblokken mangler data-nokkelopplysninger",
			);
		if (!/border-primary/.test(kode))
			feil.push(
				"Bestillingsoppsummering: mangler fremhevet token-form (border-primary) — § 16 (1) «i fremhevet form»",
			);
		const blokkIdx = kode.indexOf("data-nokkelopplysninger");
		const childrenIdx = kode.lastIndexOf("{children}");
		if (childrenIdx === -1)
			feil.push("Bestillingsoppsummering: {children} (knappeplassen) mangler");
		if (blokkIdx !== -1 && childrenIdx !== -1 && childrenIdx < blokkIdx)
			feil.push(
				"Bestillingsoppsummering: {children} står FØR opplysningsblokken",
			);
		if (/<(input|select|textarea)\b/.test(kode))
			feil.push(
				"Bestillingsoppsummering: inneholder skjemafelt (skal være ren visning)",
			);
		if (!/linjeMerker/.test(kode))
			feil.push(
				"Bestillingsoppsummering: mangler linjeMerker-flaten (T35/T38-merkene per linje)",
			);
	}

	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (!skjema) {
		feil.push("CheckoutSkjema.tsx mangler");
	} else {
		const kode = utenKommentarer(skjema);
		if (!/export function BestillingsSeksjon/.test(kode))
			feil.push(
				"CheckoutSkjema: BestillingsSeksjon er ikke eksportert (verify-flaten)",
			);
		if (!/<Bestillingsoppsummering/.test(kode))
			feil.push(
				"CheckoutSkjema: BestillingsSeksjon bruker ikke Bestillingsoppsummering",
			);
		if (!/data-bestillingsknapp/.test(kode))
			feil.push(
				"CheckoutSkjema: knappen mangler data-bestillingsknapp-markøren",
			);
		if (!kode.includes(KNAPPETEKST))
			feil.push(
				`CheckoutSkjema: knappeteksten «${KNAPPETEKST}» mangler (§ 16 (2))`,
			);
		if (/Betal med Vipps(?!s)/.test(kode))
			feil.push(
				"CheckoutSkjema: gammel «Betal med Vipps»-knappetekst står igjen — § 16 (2) krever betalingsplikt-merking",
			);
		if (!/<BestillingsSeksjon/.test(kode))
			feil.push(
				"CheckoutSkjema: betal-steget rendrer ikke <BestillingsSeksjon",
			);
		// §16-knappen skal være children av Bestillingsoppsummering i kilden:
		const oppsumIdx = kode.indexOf("<Bestillingsoppsummering");
		const knappIdx = kode.indexOf("data-bestillingsknapp");
		const oppsumSlutt = kode.indexOf("</Bestillingsoppsummering>");
		if (
			oppsumIdx === -1 ||
			knappIdx === -1 ||
			oppsumSlutt === -1 ||
			!(oppsumIdx < knappIdx && knappIdx < oppsumSlutt)
		)
			feil.push(
				"CheckoutSkjema: §16-knappen er ikke children av Bestillingsoppsummering (samme blokk-kravet)",
			);
		// T35-/T38-/T12-vern — refaktoreringen skal ikke velte søsterordrene:
		const antallMerker = (kode.match(/<AngrerettMerke/g) || []).length;
		if (antallMerker < 2)
			feil.push(
				`CheckoutSkjema: AngrerettMerke i ${antallMerker} av ≥2 steg (T35-regresjon)`,
			);
		if (!/data-avvik-akseptert/.test(kode))
			feil.push("CheckoutSkjema: data-avvik-akseptert borte (T38-regresjon)");
		if (!skjema.includes("Vipps simulert til selskapsregistrering"))
			feil.push("CheckoutSkjema: simulert-flagget borte (T12-regresjon)");
		if (!/rund_opp/.test(skjema))
			feil.push("CheckoutSkjema: rund-opp-valget borte (T12-regresjon)");
		if (!/min-h-\[48px\]/.test(kode))
			feil.push(
				"CheckoutSkjema: §16-knappen mangler ≥44px touch-mål (min-h-[48px])",
			);
		// Leveringsopplysningen bygges av serverens ekko (hentested/slot/adresse):
		if (!/leveringssted/.test(kode) || !/klart\.hentested/.test(kode))
			feil.push(
				"CheckoutSkjema: leveringssted-opplysningen bygges ikke av utkast-ekkoet",
			);
	}

	logg(
		"s",
		feil.length === 0,
		"statisk: §16-seksjon (fremhevet form, opplysninger → children-knapp, ingen felt) + betalingsplikt-knapp + T35/T38/T12-vern",
		feil.length === 0 ? "alle statiske krav OK" : feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	sjekkStatisk();

	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	// Åpne TOMME kurver holdes utenfor baseline (delt lokal stack — mobil-
	// sporet skaper transiente tomme kurver; T38/T40-presedens).
	const radtall = async () => {
		const r = await klient.query(
			`select (select count(*)::int from public.parti)     as parti,
			        (select count(*)::int from public.produkt)   as produkt,
			        (select count(*)::int from public.produsent) as produsent,
			        (select count(*)::int from public.ordre)     as ordre,
			        (select count(*)::int from public.kurv
			          where not (status = 'åpen'
			                     and jsonb_array_length(coalesce(linjer, '[]'::jsonb)) = 0)
			        ) as kurv`,
		);
		return r.rows[0];
	};

	const ryddTestdata = async () => {
		await klient.query(
			`delete from public.ordre where id in (
			   select distinct ol.ordre_id from public.ordrelinje ol
			   join public.parti pa on pa.id = ol.parti_id
			   where pa.sporings_id like $1)`,
			[`${TESTMERKE}%`],
		);
		await klient.query(
			`delete from public.kurv where id in (
			   select k.id from public.kurv k,
			        lateral jsonb_array_elements(coalesce(k.linjer,'[]'::jsonb)) e
			   where (e->>'parti_id') in (
			     select id::text from public.parti where sporings_id like $1))`,
			[`${TESTMERKE}%`],
		);
		await klient.query(
			`delete from public.parti where sporings_id like $1
			    or produkt_id in (select id from public.produkt where navn like $1)`,
			[`${TESTMERKE}%`],
		);
		await klient.query("delete from public.produkt where navn like $1", [
			`${TESTMERKE}%`,
		]);
		await klient.query("delete from public.produsent where navn like $1", [
			`${TESTMERKE}%`,
		]);
	};
	await ryddTestdata();
	const baseline = await radtall();
	if (baseline.produkt !== 130) {
		console.error(
			`[verify-WEB-T36] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Testdata: blandet kurv som dekker §16-settet:
		//   F = ferskvare (gronnsaker → unntatt_ferskvare), selger produsent
		//   L = lang holdbarhet (honning → angrerett_14_dager), selger
		//       kortreist, klasse B med rescue_story (T38-avvik i blokken)
		// ----------------------------------------------------------
		const brukerId = (
			await klient.query(
				"select id from public.bruker order by opprettet limit 1",
			)
		).rows[0]?.id;
		if (!brukerId) throw new Error("ingen bruker-rad i DB (er seeden kjørt?)");
		const produsent = (
			await klient.query(
				`insert into public.produsent (bruker_id, navn, sted, status, historie, bilde_url)
				 values ($1, $2, $3, 'aktiv', '', '') returning id`,
				[brukerId, `${TESTMERKE}Solgården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		const AVVIK_L =
			"Overskuddsparti fra honninghøsten — kortere datostempel, full kvalitet.";
		const HENTESTED = `${TESTMERKE}Hentested`;
		const testvarer = [
			{
				nokkel: "F",
				navn: `${TESTMERKE}sommersalat`,
				kategori: "gronnsaker",
				kvalitetsklasse: "A",
				rescue_story: null,
				selger: "produsent",
				pris: 12.5,
				mengde: 1,
				forventetAngrerett: "unntatt_ferskvare",
			},
			{
				nokkel: "L",
				navn: `${TESTMERKE}lynghonning`,
				kategori: "honning",
				kvalitetsklasse: "B",
				rescue_story: AVVIK_L,
				selger: "kortreist",
				pris: 89,
				mengde: 2,
				forventetAngrerett: "angrerett_14_dager",
			},
		];
		const parti = {};
		for (const t of testvarer) {
			const produkt = (
				await klient.query(
					`insert into public.produkt
					   (produsent_id, navn, kategori, enhet, allergener)
					 values ($1, $2, $3, 'stk', $4) returning id`,
					[produsent.id, t.navn, t.kategori, ["ingen"]],
				)
			).rows[0];
			const rad = (
				await klient.query(
					`insert into public.parti
					   (produkt_id, kvalitetsklasse, rescue_story, mengde_tilgjengelig,
					    selger_av_rekord, sporings_id, status, pris_grunnlag, hentested)
					 values ($1, $2, $3, 8, $4, $5, 'pakket', $6, $7)
					 returning id, pris_grunnlag::float as pris, selger_av_rekord`,
					[
						produkt.id,
						t.kvalitetsklasse,
						t.rescue_story,
						t.selger,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						t.pris,
						HENTESTED,
					],
				)
			).rows[0];
			parti[t.nokkel] = rad.id;
			t.dbPris = rad.pris; // Postgres-fasiten for beløpene
			t.dbSelger = rad.selger_av_rekord;
		}
		console.log(
			`[setup] ${TESTMERKE}Solgården: F=gronnsaker/A/produsent (1 stk) + L=honning/B m/ avvik/kortreist (2 stk)`,
		);

		// DB-fasit for §7-beløpene (T11-formelen på Postgres-prisene):
		const varer = testvarer.map((t) => ({ pris: t.dbPris, mengde: t.mengde }));
		const fasitHenting = forventetTotaler(varer, 0);

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T35/T38-mønster).
		// ----------------------------------------------------------
		const status = hentSupabaseStatus();
		const apiUrl = status && status.API_URL;
		const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
		if (!apiUrl || !anonNøkkel || apiUrl !== LOKAL_API_URL) {
			throw new Error(
				"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm db:start`)",
			);
		}
		let base = process.env.VERIFY_WEB_URL || null;
		if (!base) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0)
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
			const port = await ledigPort(4610, 4690);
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
					cwd: WEB,
					env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: "ignore",
				},
			);
			base = `http://127.0.0.1:${port}`;
			const frist = Date.now() + 120 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				// Døde VÅR prosess (f.eks. EADDRINUSE mot en fremmed server),
				// skal vi ALDRI fortsette å måle mot det som svarer på porten.
				if (webProsess.exitCode !== null)
					throw new Error(
						`next start døde (exit ${webProsess.exitCode}) — porten kan ha vært falskt ledig (fremmed server?)`,
					);
				const r = curl(`${base}/butikk`);
				if (r.ok) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		// ----------------------------------------------------------
		// Login kari (webets egen flyt) + blandet kurv.
		// ----------------------------------------------------------
		const jar = new CookieJar();
		const inn = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: KARI, passord: PASSORD },
			jar,
		);
		const token = hentAccessToken(jar);
		if (inn.status !== 303 || inn.location.includes("feil=") || !token) {
			throw new Error(
				`web-login ${KARI}: status=${inn.status} ${inn.location}`,
			);
		}
		const kKari = lagTokenKlient(apiUrl, anonNøkkel, token);
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		for (const t of testvarer) {
			const r = await kKari.rpc("legg_i_kurv", {
				p_parti_id: parti[t.nokkel],
				p_mengde: t.mengde,
			});
			if (r.error)
				throw new Error(`legg_i_kurv ${t.nokkel}: ${r.error.message}`);
		}

		// ================== (a) felt-taket i kassen (T11-tellingen) ==================
		{
			const feil = [];
			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`GET /checkout → ${kasse.status}`);
			const main = mainUtsnitt(
				kasse.body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
			);
			let felter = -1;
			if (!main) {
				feil.push("<main>-utsnitt ikke funnet");
			} else {
				felter = tellFelter(main);
				if (felter > FELT_TAK)
					feil.push(`${felter} synlige skjemafelt > tak ${FELT_TAK}`);
				if (felter < 1) feil.push("ingen skjemafelt funnet (skjema mangler)");
				for (const t of testvarer) {
					if (!main.includes(t.navn)) feil.push(`«${t.navn}» mangler i kassen`);
				}
			}
			logg(
				"a",
				feil.length === 0,
				"felt-taket består med blandet kurv (T11-tellingen i <main>)",
				feil.length === 0
					? `${felter}/${FELT_TAK} synlige felt`
					: feil.join(" | "),
			);
		}

		// ================== (b) ordreutkast == Postgres-fasit ==================
		const kontakt = {
			navn: "Kari Verifikasjon",
			epost: KARI,
			telefon: "99887766",
		};
		const slotId = morgendagensSlotId();
		let utkastHenting = null;
		let utkastLevering = null;
		let henteSlotEtikett = "";
		{
			const feil = [];
			const henting = await postJson(
				base,
				"/api/ordre",
				{
					...kontakt,
					leveringsvalg: "henting",
					hentested: HENTESTED,
					hente_slot: slotId,
					aksepterte_avvik: [parti.L],
				},
				jar,
			);
			if (
				henting.status !== 200 ||
				!henting.json ||
				henting.json.status !== "utkast_klart"
			) {
				feil.push(
					`henting: POST /api/ordre → ${henting.status} ${JSON.stringify(henting.json || {}).slice(0, 200)}`,
				);
			} else {
				utkastHenting = henting.json;
				henteSlotEtikett =
					(utkastHenting.hente_slot && utkastHenting.hente_slot.etikett) || "";
				const linjer = utkastHenting.utkast.linjer || [];
				for (const t of testvarer) {
					const l = linjer.find((x) => x.parti_id === parti[t.nokkel]);
					if (!l) {
						feil.push(`${t.nokkel}: varelinje mangler i utkastet`);
						continue;
					}
					if (l.angrerett !== t.forventetAngrerett)
						feil.push(
							`${t.nokkel}: angrerett=${l.angrerett} != ${t.forventetAngrerett}`,
						);
					if (l.selger_av_rekord !== t.dbSelger)
						feil.push(
							`${t.nokkel}: selger_av_rekord=${l.selger_av_rekord} != DB=${t.dbSelger}`,
						);
					if (l.mva_sats !== MVA_VARE)
						feil.push(`${t.nokkel}: mva_sats=${l.mva_sats} != ${MVA_VARE}`);
					const forventet = linjebelopVare(t.dbPris, t.mengde);
					if (l.linjebelop_inkl_mva !== forventet)
						feil.push(
							`${t.nokkel}: linjebeløp=${l.linjebelop_inkl_mva} != round(${t.dbPris}×${t.mengde}×1,15)=${forventet}`,
						);
				}
				if (utkastHenting.utkast.total_inkl_mva !== fasitHenting.total)
					feil.push(
						`henting: total=${utkastHenting.utkast.total_inkl_mva} != DB-beregnet ${fasitHenting.total}`,
					);
				if (utkastHenting.utkast.mva_total !== fasitHenting.mvaTotal)
					feil.push(
						`henting: mva_total=${utkastHenting.utkast.mva_total} != DB-beregnet ${fasitHenting.mvaTotal}`,
					);
			}

			const levering = await postJson(
				base,
				"/api/ordre",
				{
					...kontakt,
					leveringsvalg: "levering",
					adresse: "Storgata 1, 3256 Larvik",
					aksepterte_avvik: [parti.L],
				},
				jar,
			);
			if (
				levering.status !== 200 ||
				!levering.json ||
				levering.json.status !== "utkast_klart"
			) {
				feil.push(`levering: POST /api/ordre → ${levering.status}`);
			} else {
				utkastLevering = levering.json;
				const lev = (utkastLevering.utkast.linjer || []).find(
					(l) => l.linjetype === "levering",
				);
				if (!lev) {
					feil.push("levering: tjenestelinjen mangler i utkastet");
				} else {
					const fasitLevering = forventetTotaler(
						varer,
						Number(lev.enhetspris_eks_mva) * Number(lev.mengde),
					);
					if (lev.mva_sats !== MVA_TJENESTE)
						feil.push(
							`leveringslinje: mva_sats=${lev.mva_sats} != ${MVA_TJENESTE}`,
						);
					if (
						utkastLevering.utkast.leveringsgebyr_inkl_mva !==
						fasitLevering.levInkl
					)
						feil.push(
							`leveringsgebyr=${utkastLevering.utkast.leveringsgebyr_inkl_mva} != DB-beregnet ${fasitLevering.levInkl}`,
						);
					if (utkastLevering.utkast.total_inkl_mva !== fasitLevering.total)
						feil.push(
							`levering: total=${utkastLevering.utkast.total_inkl_mva} != DB-beregnet ${fasitLevering.total}`,
						);
					utkastLevering.fasit = fasitLevering;
				}
			}
			logg(
				"b",
				feil.length === 0,
				"ordreutkastene (henting + levering) == Postgres-fasit: angrerett/selger per linje, beløp per §7-formelen",
				feil.length === 0
					? `henting total ${kroner(fasitHenting.total)} (mva ${kroner(fasitHenting.mvaTotal)}); levering total ${kroner(utkastLevering.fasit.total)} m/ gebyr ${kroner(utkastLevering.fasit.levInkl)} — alle fra pris_grunnlag i Postgres`
					: feil.join(" | "),
			);
			if (feil.length || !utkastHenting) {
				throw new Error(
					"uten DB-forankret ordreutkast kan §16-DOMen ikke måles",
				);
			}
		}

		// ----------------------------------------------------------
		// Rendret §16-seksjon (samme komponent som klienten bruker) med
		// EKTE utkast — leveringssted bygges av serverens ekko, som klienten.
		// ----------------------------------------------------------
		const avvikEntries = [[parti.L, AVVIK_L]];
		const rendretHenting = rendreBestillingsSeksjon({
			utkast: utkastHenting.utkast,
			leveringsvalg: "henting",
			leveringssted: `${utkastHenting.hentested}${henteSlotEtikett ? ` — ${henteSlotEtikett}` : ""}`,
			avvik_entries: avvikEntries,
		});
		const rendretLevering = utkastLevering
			? rendreBestillingsSeksjon({
					utkast: utkastLevering.utkast,
					leveringsvalg: "levering",
					leveringssted: utkastLevering.adresse || "",
					avvik_entries: avvikEntries,
				})
			: { feil: "levering-utkastet mangler" };
		// Visuell inspeksjon (valgfri): full rendret §16-HTML til fil — endrer
		// ALDRI målingene eller exit-logikken, kun et vindu inn i samme DOM.
		if (process.env.VERIFY_T36_DUMP_HTML && rendretHenting.html) {
			fs.writeFileSync(
				process.env.VERIFY_T36_DUMP_HTML,
				`<!-- henting -->\n${rendretHenting.html}\n<!-- levering -->\n${rendretLevering.html || ""}\n`,
			);
		}
		if (rendretHenting.feil || rendretLevering.feil) {
			logg(
				"i",
				false,
				"rendring av BestillingsSeksjon fra TS-kilden",
				rendretHenting.feil || rendretLevering.feil,
			);
			throw new Error("rendringen feilet — §16-kravene kan ikke måles");
		}
		const etiketter = rendretHenting.etiketter;

		// ================== (i) knappen er merket med betalingsplikt ==================
		{
			const feil = [];
			const s = analyserSeksjon(rendretHenting.html);
			if (!s.knappTag) {
				feil.push(s.feil.join(" | ") || "knappen mangler");
			} else {
				console.log(`[i] rendret §16-knapp: ${s.knappTag}`);
				console.log(`[i] knappetekst: «${s.knappTekst}»`);
				if (s.knappTekst !== KNAPPETEKST)
					feil.push(`knappetekst «${s.knappTekst}» != «${KNAPPETEKST}»`);
				if (!/min-h-\[4[48]px\]/.test(s.knappTag))
					feil.push("knappen mangler ≥44px-klassen i rendret DOM");
				if (/\sdisabled(=|\s|>)/.test(s.knappTag))
					feil.push("knappen er disabled i utgangstilstanden");
			}
			logg(
				"i",
				feil.length === 0,
				"§ 16 (2): bestillingsknappen er merket «bestilling med forpliktelse til å betale»-ekvivalent",
				feil.length === 0
					? `knappen viser «${KNAPPETEKST}» (≥44px, aktiv)`
					: feil.join(" | "),
			);
		}

		// ================== (ii) opplysningene UMIDDELBART før knappen ==================
		{
			const sH = analyserSeksjon(rendretHenting.html);
			const sL = analyserSeksjon(rendretLevering.html);
			const feil = [
				...sH.feil.map((f) => `henting: ${f}`),
				...sL.feil.map((f) => `levering: ${f}`),
			];
			logg(
				"ii",
				feil.length === 0,
				"§ 16 (1): opplysningsblokken er nærmeste søsken FØR knappen, samme seksjon, ingen seksjoner/innhold imellom, 0 skjemafelt",
				feil.length === 0
					? "…</div [data-nokkelopplysninger]> → <button data-bestillingsknapp> i begge leveringsvalg"
					: feil.join(" | "),
			);
		}

		// ================== (iii) + (v) innholdet i opplysningsblokken ==================
		{
			const feil = [];
			const s = analyserSeksjon(rendretHenting.html);
			const blokk = s.opplysninger || "";
			const tekst = synligTekst(blokk);

			// § 8 (1) a — varens viktigste egenskaper (mengde × navn, produsent):
			for (const t of testvarer) {
				if (!tekst.includes(`${t.mengde} × ${t.navn}`))
					feil.push(`«${t.mengde} × ${t.navn}» mangler i opplysningsblokken`);
			}
			// § 8 (1) e — samlet pris medregnet avgifter + leveringskostnad.
			// Beløp måles i RÅ blokk-HTML: kroner() bruker Intl-nbsp (U+00A0),
			// som synligTekst() normaliserer bort — rå streng bærer fasiten.
			if (!blokk.includes(kroner(fasitHenting.total)))
				feil.push(`total ${kroner(fasitHenting.total)} (DB-beregnet) mangler`);
			if (
				!tekst.includes("Herav mva") ||
				!blokk.includes(kroner(fasitHenting.mvaTotal))
			)
				feil.push(
					`«Herav mva» ${kroner(fasitHenting.mvaTotal)} (DB-beregnet) mangler`,
				);
			if (!/15\s*% mva/.test(tekst))
				feil.push("«15 % mva» per varelinje mangler");
			if (!tekst.includes("Henting") || !tekst.includes("Gratis"))
				feil.push("leveringsvalget «Henting · Gratis» mangler");
			if (!tekst.includes(HENTESTED)) feil.push("hentestedet mangler");
			if (henteSlotEtikett && !tekst.includes(henteSlotEtikett))
				feil.push(`hente-slot «${henteSlotEtikett}» mangler`);
			// Selger-av-rekord per linje (begge etikettene):
			if (!tekst.includes("Selger: bonden"))
				feil.push("«Selger: bonden» (produsent-linjen) mangler");
			if (!tekst.includes("Selger: Kortreist"))
				feil.push("«Selger: Kortreist» (kortreist-linjen) mangler");
			// (v) BEGGE angrerett-statusene (T35-merkene, core-etikettene):
			for (const [status, t] of [
				["unntatt_ferskvare", testvarer[0]],
				["angrerett_14_dager", testvarer[1]],
			]) {
				if (!new RegExp(`data-angrerett="${status}"`).test(blokk))
					feil.push(
						`data-angrerett="${status}" mangler i blokken (${t.nokkel})`,
					);
				if (!tekst.includes(etiketter[status]))
					feil.push(
						`core-etiketten «${etiketter[status]}» mangler (${t.nokkel})`,
					);
			}
			// T38: det aksepterte avviket vises i blokken:
			if (!new RegExp(`data-avvik-akseptert="${parti.L}"`).test(blokk))
				feil.push("data-avvik-akseptert for avvikslinjen mangler");
			if (!tekst.includes(AVVIK_L))
				feil.push("den konkrete avviksteksten mangler");

			// Levering-varianten: leveringskostnad + total m/ levering
			// (beløp i rå blokk-HTML av samme nbsp-grunn som over):
			const sLev = analyserSeksjon(rendretLevering.html);
			const blokkLev = sLev.opplysninger || "";
			const tekstLev = synligTekst(blokkLev);
			if (!tekstLev.includes("Hjemlevering"))
				feil.push("levering: «Hjemlevering» mangler");
			if (!blokkLev.includes(kroner(utkastLevering.fasit.levInkl)))
				feil.push(
					`levering: gebyret ${kroner(utkastLevering.fasit.levInkl)} (DB-beregnet) mangler`,
				);
			if (!blokkLev.includes(kroner(utkastLevering.fasit.total)))
				feil.push(
					`levering: total ${kroner(utkastLevering.fasit.total)} (DB-beregnet) mangler`,
				);
			if (!tekstLev.includes("Storgata 1"))
				feil.push("levering: adressen mangler");

			console.log(
				`[iii] opplysningsblokken (henting): «${tekst.slice(0, 360)}…»`,
			);
			logg(
				"iii",
				feil.length === 0,
				"§ 8 (1) a/e + T35/T38 + selger: vare, total inkl. 15 % mva == DB, levering m/ kostnad, angrerett + avvik + selger per linje",
				feil.length === 0
					? `total ${kroner(fasitHenting.total)}, mva ${kroner(fasitHenting.mvaTotal)}, levering ${kroner(utkastLevering.fasit.levInkl)} — alle == Postgres-fasit`
					: feil.join(" | "),
			);
			logg(
				"v",
				!feil.some((f) => f.includes("angrerett")),
				"blandet kurv: BEGGE angrerett-statusene står i oppsummeringen",
				`data-angrerett unntatt_ferskvare («${etiketter.unntatt_ferskvare}») + angrerett_14_dager («${etiketter.angrerett_14_dager}»)`,
			);
		}

		await ryddKurver(kKari);
	} finally {
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {
					// allerede død
				}
			}
		}
		// (r) opprydding: testdata slettes; tall == baseline.
		try {
			await ryddTestdata();
			const etter = await radtall();
			const lik =
				etter.parti === baseline.parti &&
				etter.produkt === baseline.produkt &&
				etter.produsent === baseline.produsent &&
				etter.ordre === baseline.ordre &&
				etter.kurv === baseline.kurv;
			logg(
				"r",
				lik && etter.produkt === 130,
				"testdata slettet — produkt/parti/produsent/ordre/kurv tilbake til baseline (130 produkter)",
				`baseline=${JSON.stringify(baseline)} → etter=${JSON.stringify(etter)}`,
			);
		} catch (ryddefeil) {
			logg("r", false, "opprydding feilet", String(ryddefeil));
		}
		await klient.end();
	}
}

(async () => {
	let uventet = null;
	try {
		await hoved();
	} catch (feil) {
		uventet = feil;
	}
	if (uventet) {
		console.error("verify-WEB-T36: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T36 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
