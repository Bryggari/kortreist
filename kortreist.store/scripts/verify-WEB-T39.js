#!/usr/bin/env node
/**
 * verify-WEB-T39.js — selv-verifisering for WEB-T39 (øreavrunding: aktivt
 * opt-in, egen kvitteringslinje, depot-ruting; juridisk funn #18).
 * Evidensklasse E3: penger + adskilt regnskap — rå DB-rader inline.
 *
 * Rettsgrunnlag (markedsføringsloven LOV-2009-01-09-2 — lovtekst LEST
 * 2026-06-12 fra kanonisk speil av lovdata.no/pro, canonical
 * sha256:e17e25c5bbb7236bb23a9b29d8ae9a7449d2cc2bc00bb1ea000bd2af6e683553):
 *   § 11 fjerde ledd: «Før en avtale blir inngått, skal den næringsdrivende
 *   innhente forbrukerens uttrykkelige samtykke til enhver betaling utover
 *   vederlaget for hovedytelsen. Dersom slikt samtykke ikke er innhentet,
 *   men er lagt til grunn ved bruk av standardløsninger som forbrukeren må
 *   velge bort for å unngå tilleggsbetaling, har forbrukeren rett til å få
 *   tilbakeført tilleggsbetalingen.»
 * Vilkår § 10: «Valget er alltid frivillig og aldri forhåndsutfylt, det
 * vises som egen linje på kvitteringen, og beløpet er ikke inntekt for
 * Kortreist.» Personvern § 6: «aldri forhåndsvalgt». Arkitektur §14-R6:
 * avrunding → depot → stiftelse, adskilt regnskap.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  CheckoutSkjema: rundOpp-staten init useState(false) m/
 *        mfl. §11-anker, kontrollert RundOppValg (aldri defaultChecked,
 *        data-rund-opp, ≥44px, vilkår §10-tekst); vipps/start: rund_opp
 *        PÅKREVD eksplisitt z.boolean(); vipps/retur: metadata «1»-sjekk +
 *        eksplisitt p_avrund_oppover; 0034: default false + uendret
 *        kropp/identitet (live DB-args sjekkes i runtime); core vipps/type.ts
 *        bærer §-ankret depot-/tilbakeføringsregel i rutingpunktet;
 *        visningsflatene har data-avrunding-linje.
 *  (i)   MARKUP  RundOppValg rendret fra TS-KILDEN (T36-mønsteret) med
 *        init-tilstanden false → INGEN checked-attributt i rå markup
 *        (utdraget printes); med valgt=true → checked finnes (kontrollen
 *        virker). /checkout-HTML (innlogget, kurv m/ varer) har INGEN
 *        forhåndsavkrysset rund-opp-kontroll. BestillingsSeksjon med
 *        avrundingOre=0 → ingen avrundingslinje; >0 → EGEN linje + total
 *        inkl. avrundingen, og §16-strukturen består (ingenting mellom
 *        opplysningsblokk og knapp).
 *  (ii)  UTEN OPT-IN (E3)  full betalt flyt (T12-veien) med rund_opp=false:
 *        ordre.avrunding_til_stiftelse == 0 == betaling.avrunding_til_stiftelse
 *        (radene printes), belop == eksakt varesum med øre-desimal, og
 *        /ordre/[id] har INGEN avrundingslinje.
 *  (iii) MED OPT-IN (E3)  samme kurvinnhold med rund_opp=true: avrunding ==
 *        ceil-differansen > 0 i BEGGE rader (printes), EGEN linje i rå HTML
 *        på /ordre/[id] OG /checkout/retur (tekstene printes).
 *  (iv)  ADSKILLELSE (E3)  take_rate/spread re-regnet uavhengig fra
 *        parti-radene er IDENTISKE i begge flyter og upåvirket av
 *        avrundingen — avrundingen ligger KUN i avrunding_til_stiftelse
 *        (tallene printes). §14-R6: ikke Kortreist-inntekt.
 *  (v)   E-POST  epost_utboks-raden per flyt: uten opt-in → INGEN
 *        «Frivillig avrunding»-linje; med opt-in → egen linje med eksakt
 *        beløp i både tekst og html (linjen printes).
 *  (r)   OPPRYDDING  testordre/kurver/varer slettet i finally; tellingene
 *        tilbake til baseline (seed: 130 produkter).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Testbruker: kari@kunde.no med LOKAL_TEST_PASSORD (lokal fixture) — ev.
 * KORTREIST_TEST_PASSORD i env overstyrer. Credentials logges aldri.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T39.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB og ha T39-koden.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const TESTMERKE = "VERIFY-T39-";
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const KARI = "kari@kunde.no";
const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const krav = {
	s: true,
	i: true,
	ii: true,
	iii: true,
	iv: true,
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
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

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
		"[verify-WEB-T39] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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

/** Fjern kommentarer fra TS/TSX/SQL før grep (T23/T27-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/^\s*--.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

// ------------------------------------------------------------------
// Eksakt penge-aritmetikk (T12-kontrakten): numeric-tekst → heltall øre.
// ------------------------------------------------------------------
function tekstTilOre(numeriskTekst) {
	const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(numeriskTekst).trim());
	if (!m) throw new Error(`ikke et numeric(12,2)-beløp: ${numeriskTekst}`);
	return Number(m[1]) * 100 + Number((m[2] || "0").padEnd(2, "0"));
}
/** Half-up (Postgres round(numeric,2)) av tideler-øre → øre. */
const halvOppTidelerTilOre = (tideler) => Math.floor((tideler + 5) / 10);
/** Heltall øre → «1 234,56 kr» (samme form som core/epost formatKronerOre). */
function formatKronerOre(ore) {
	const kroner = Math.floor(ore / 100);
	const rest = ore % 100;
	const kronerTekst = String(kroner).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
	return `${kronerTekst},${String(rest).padStart(2, "0")} kr`;
}
/** NØYAKTIG samme Intl som core kronerDesimal (T13-mønsteret) — fasit-
 *  strengen matches mot rå HTML med .includes, aldri en regex-replika. */
const krDesimal = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

// ------------------------------------------------------------------
// HTTP-hjelpere (T35/T37/T38-mønsteret).
// ------------------------------------------------------------------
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

async function hentRedirect(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

/** Ledig port testet med WILDCARD-binding (T36-portfiksen, kopiert fra
 *  verify-WEB-T36/T37: dual-stack-fremmedserver gjør 127.0.0.1-testen
 *  falskt positiv — da dør vår server stille og målingen treffer feil tre). */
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

/** Synlig tekst i et HTML-utsnitt. */
function synligTekst(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Avrundingslinjen i et HTML-dokument: utsnittet rundt data-avrunding-linje. */
function lesAvrundingsLinje(html) {
	const m = html.match(/<[a-z]+\b[^>]*data-avrunding-linje[^>]*>/);
	if (!m) return null;
	const slutt = html.indexOf("</div>", m.index);
	const utsnitt = html.slice(m.index, slutt === -1 ? m.index + 600 : slutt);
	return { utsnitt, tekst: synligTekst(utsnitt) };
}

// ------------------------------------------------------------------
// Markup fra TS-KILDEN (T36/T37-mønsteret): transpiler-hook + ESM-loader.
// RundOppValg og BestillingsSeksjon rendres med renderToStaticMarkup —
// komponentene selv er fasiten, aldri en replika i verify.
// ------------------------------------------------------------------
function rendreFraKilden(input) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t39-jsx-"));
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
const { RundOppValg, BestillingsSeksjon } = await import(${JSON.stringify(skjemaSti)});

const input = JSON.parse(process.env.T39_PROPS || "{}");
const ut = {
  // Init-tilstanden i CheckoutSkjema er useState(false) (statisk verifisert)
  // — dette ER utgangs-markupen for kontrollen i betal-steget.
  rundOppFalse: renderToStaticMarkup(createElement(RundOppValg, { valgt: false })),
  rundOppTrue: renderToStaticMarkup(createElement(RundOppValg, { valgt: true })),
};
if (input.utkast) {
  for (const [navn, avrundingOre] of [["seksjonUtenAvrunding", 0], ["seksjonMedAvrunding", input.avrunding_ore]]) {
    ut[navn] = renderToStaticMarkup(
      createElement(BestillingsSeksjon, {
        utkast: input.utkast,
        leveringsvalg: input.leveringsvalg,
        leveringssted: input.leveringssted,
        avvikPerParti: new Map(),
        avrundingOre,
        betaler: false,
        betalFeil: null,
      }),
    );
  }
}
console.log("__T39JSX__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T39_PROPS: JSON.stringify(input) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T39JSX__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `komponentene kunne ikke rendres fra TS-kilden: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return JSON.parse(m[1]);
}

/** §16-strukturkjernen (T36-fasiten): ingenting mellom opplysningsblokken og
 *  bestillingsknappen. Brukes på BestillingsSeksjon-renderne i (i). */
function sjekkSeksjonsStruktur(html) {
	const feil = [];
	const blokkM = html.match(/<div\b[^>]*data-nokkelopplysninger[^>]*>/);
	const knappM = html.match(/<button\b[^>]*data-bestillingsknapp[^>]*>/);
	if (!blokkM)
		feil.push("opplysningsblokken [data-nokkelopplysninger] mangler");
	if (!knappM) feil.push("knappen [data-bestillingsknapp] mangler");
	if (blokkM && knappM) {
		// Balansert div-telling → slutten av opplysningsblokken.
		const re = /<\/?div\b[^>]*>/gi;
		re.lastIndex = blokkM.index;
		let dybde = 0;
		let blokkSlutt = -1;
		let m;
		while ((m = re.exec(html)) !== null) {
			if (m[0][1] === "/") {
				dybde--;
				if (dybde === 0) {
					blokkSlutt = m.index + m[0].length;
					break;
				}
			} else if (!/\/>$/.test(m[0])) {
				dybde++;
			}
		}
		if (blokkSlutt === -1) feil.push("ubalansert opplysningsblokk");
		else if (html.slice(blokkSlutt, knappM.index).trim() !== "")
			feil.push(
				`DOM-innhold mellom opplysningsblokken og knappen: «${html.slice(blokkSlutt, knappM.index).slice(0, 120)}»`,
			);
	}
	return feil;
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

	// --- CheckoutSkjema: init false + kontrollert opt-in-kontroll ---
	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (!skjema) feil.push("CheckoutSkjema.tsx mangler");
	else {
		const kode = utenKommentarer(skjema);
		const initM = kode.match(
			/const \[rundOpp, setRundOpp\] = useState(?:<boolean>)?\(([^)]*)\)/,
		);
		if (!initM) feil.push("CheckoutSkjema: finner ikke rundOpp-staten");
		else if (initM[1].trim() !== "false")
			feil.push(
				`CheckoutSkjema: rundOpp init er «${initM[1].trim()}» != false — mfl. § 11 (4) krever at valget er av som standard`,
			);
		else
			console.log(
				`[s-utdrag] CheckoutSkjema init: «${initM[0]}» (aldri forhåndsvalgt)`,
			);
		if (!/export function RundOppValg/.test(kode))
			feil.push(
				"CheckoutSkjema: RundOppValg er ikke eksportert (markup-fasit)",
			);
		if (!/<RundOppValg valgt=\{rundOpp\} onEndre=\{setRundOpp\}/.test(kode))
			feil.push(
				"CheckoutSkjema: betal-steget bruker ikke RundOppValg styrt av rundOpp-staten",
			);
		if (/defaultChecked/.test(kode))
			feil.push("CheckoutSkjema: defaultChecked funnet (forhåndsavkryssing)");
		if (!/data-rund-opp\b/.test(kode))
			feil.push("CheckoutSkjema: kontrollen mangler data-rund-opp-anker");
		if (!/min-h-\[44px\][^"]*"[\s\S]{0,400}data-rund-opp\b/.test(kode))
			feil.push("CheckoutSkjema: opt-in-raden mangler ≥44px touch-mål");
		// Visningstekst == vilkår § 10-løftene (frivillig/egen linje/tilbakeføring).
		for (const tekst of [
			"uavkortet til",
			"aldri forhåndsvalgt",
			"egen linje",
			"tilbakefører",
		]) {
			if (!skjema.includes(tekst))
				feil.push(
					`CheckoutSkjema: opt-in-teksten mangler «${tekst}» (vilkår § 10)`,
				);
		}
		if (!skjema.includes("LOV-2009-01-09-2") || !/§\s*11/.test(skjema))
			feil.push("CheckoutSkjema: mangler mfl. § 11-kildeanker");
		if (!/rund_opp:\s*rundOpp/.test(kode))
			feil.push(
				"CheckoutSkjema: /api/vipps/start får ikke rund_opp fra staten",
			);
		if (!/avrundingOre=\{avrundingOre\}/.test(kode))
			feil.push("CheckoutSkjema: §16-blokken får ikke avrundingOre-linjen");
	}

	// --- Bestillingsoppsummering: egen linje, aldri bakt inn ---
	const oppsummering = les(
		"apps/web/src/components/Bestillingsoppsummering.tsx",
	);
	if (!oppsummering) feil.push("Bestillingsoppsummering.tsx mangler");
	else {
		if (!/data-avrunding-linje/.test(oppsummering))
			feil.push("Bestillingsoppsummering: mangler data-avrunding-linje");
		if (!/avrundingOre = 0/.test(oppsummering))
			feil.push(
				"Bestillingsoppsummering: avrundingOre uten 0-default (T36-kontrakten)",
			);
	}

	// --- vipps/start: rund_opp PÅKREVD eksplisitt boolean ---
	const start = les("apps/web/src/app/api/vipps/start/route.ts");
	if (!start) feil.push("api/vipps/start/route.ts mangler");
	else {
		const kode = utenKommentarer(start);
		if (!/rund_opp:\s*z\.boolean\(\)\s*,/.test(kode))
			feil.push(
				"vipps/start: rund_opp er ikke påkrevd eksplisitt z.boolean() (default/optional er forbudt — § 11 (4))",
			);
		if (!/rund_opp:\s*input\.rund_opp \? "1" : "0"/.test(kode))
			feil.push("vipps/start: metadataen bærer ikke eksplisitt rund_opp-verdi");
	}

	// --- vipps/retur: «1»-sjekk + eksplisitt p_avrund_oppover ---
	const retur = les("apps/web/src/app/api/vipps/retur/route.ts");
	if (!retur) feil.push("api/vipps/retur/route.ts mangler");
	else {
		const kode = utenKommentarer(retur);
		if (!/metadata\?\.rund_opp === "1"/.test(kode))
			feil.push("vipps/retur: rund-opp er ikke false-default fra metadataen");
		if (!/p_avrund_oppover:\s*rundOpp/.test(kode))
			feil.push(
				"vipps/retur: p_avrund_oppover sendes ikke eksplisitt til RPC-en",
			);
	}

	// --- 0034: default false, identitet uendret, depot-kolonnen består ---
	const migrasjon = les("supabase/migrations/0034_avrunding_optin_default.sql");
	if (!migrasjon) feil.push("0034_avrunding_optin_default.sql mangler");
	else {
		const kode = utenKommentarer(migrasjon);
		const sig = kode.match(
			/create or replace function public\.ordre_betalt_hendelse_b\(([\s\S]*?)\)\s*returns json/,
		);
		if (!sig) feil.push("0034: redefinerer ikke ordre_betalt_hendelse_b");
		else {
			const params = sig[1].replace(/\s+/g, " ").trim();
			const forventet =
				"p_kurv_id uuid, p_vipps_ref text, p_leveringsgebyr numeric default 49.00, p_avrund_oppover boolean default false, p_provisjonsats numeric default 0.10";
			if (params !== forventet)
				feil.push(
					`0034: parametre «${params}» != 0007-identiteten med default false`,
				);
		}
		if (!/if p_avrund_oppover then/.test(kode))
			feil.push("0034: avrundingsgrenen mangler");
		if (!/avrunding_til_stiftelse/.test(kode))
			feil.push("0034: skriver ikke til egen avrunding_til_stiftelse-kolonne");
		if (!migrasjon.includes("§ 11") || !migrasjon.includes("LOV-2009-01-09-2"))
			feil.push("0034: mangler mfl. § 11-kildeanker");
		if (!/uttrykkelige samtykke/.test(migrasjon))
			feil.push("0034: siterer ikke lovteksten om uttrykkelig samtykke");
	}

	// --- core vipps/type.ts: §-ankret depot-/tilbakeføringsregel i rutingpunktet ---
	const type = les("packages/core/vipps/type.ts");
	if (!type) feil.push("packages/core/vipps/type.ts mangler");
	else {
		for (const [hva, mønster] of [
			["mfl. § 11-anker", /LOV-2009-01-09-2/],
			["§14-R6-anker", /§14-R6/],
			["depot-ruting (egen kolonne)", /avrunding_til_stiftelse/],
			["adskilt fra inntekt", /take_rate\/spread/],
			["tilbakeføringsregel", /tilbakefør/i],
			["vare-refusjon reverserer ikke avrundingen", /reverseres IKKE/],
		]) {
			if (!mønster.test(type))
				feil.push(`vipps/type.ts: rutingpunktet mangler ${hva}`);
		}
	}

	// --- kvitteringsflatene: egen linje-anker ---
	for (const [rel, navn] of [
		["apps/web/src/app/ordre/[id]/page.tsx", "/ordre/[id]"],
		["apps/web/src/app/checkout/retur/page.tsx", "/checkout/retur"],
	]) {
		const side = les(rel);
		if (!side) {
			feil.push(`${rel} mangler`);
			continue;
		}
		if (!/data-avrunding-linje/.test(side))
			feil.push(`${navn}: mangler data-avrunding-linje (egen linje-anker)`);
		if (!/avrund(?:Ore|ing) > 0 &&/.test(side))
			feil.push(`${navn}: avrundingslinjen er ikke betinget av beløp > 0`);
	}

	// --- e-postbekreftelsen: egen linje i core (T43-flaten) ---
	const epost = les("packages/core/epost/ordrebekreftelse.ts");
	if (!epost) feil.push("packages/core/epost/ordrebekreftelse.ts mangler");
	else if (
		!epost.includes("Frivillig avrunding — går uavkortet til stiftelsen")
	)
		feil.push("epost: egen avrundingslinje mangler");

	logg(
		"s",
		feil.length === 0,
		"init false m/ §11-anker + kontrollert RundOppValg + påkrevd eksplisitt rund_opp gjennom kjeden + 0034 default false + §-ankret depot-/tilbakeføringsregel + egen linje-ankre",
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
	const vert = new URL(DB_URL).hostname;
	if (vert !== "127.0.0.1" && vert !== "localhost") {
		console.error("[verify-WEB-T39] LOKAL_DB_URL peker ikke på lokal stack.");
		process.exit(1);
	}
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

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

	// Pre-/post-rydding (T35/T37/T38-mønsteret): testordre → kurver → varer.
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
			`[verify-WEB-T39] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Runtime-delen av (s): den LEVENDE RPC-defaulten er false (0034).
		// ----------------------------------------------------------
		{
			const args = await klient.query(
				`select pg_get_function_arguments(p.oid) as args
				   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
				  where n.nspname = 'public' and p.proname = 'ordre_betalt_hendelse_b'`,
			);
			const tekst = (args.rows[0] || {}).args || "";
			console.log(`[E3] live RPC-args: ${tekst}`);
			if (!/p_avrund_oppover boolean DEFAULT false/.test(tekst))
				logg(
					"s",
					false,
					"live DB-default for p_avrund_oppover",
					`«${tekst}» mangler DEFAULT false — er 0034 appliert? (supabase migration up)`,
				);
		}

		// ----------------------------------------------------------
		// Testdata: egen produsent + 2 partier som dekker BEGGE inntektsveier
		// (§14-R6-adskillelsen): P (produsent-selger → take_rate) og
		// L (kortreist-selger → spread). P prises med øre-desimal slik at
		// ceil-differansen blir > 0 ved opt-in.
		//   varesum = 60,37 × 1 + 25,00 × 2 = 110,37 kr (henting, gebyr 0)
		//   → uten opt-in: 110,37 / avrunding 0; med: 111,00 / avrunding 0,63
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
				[brukerId, `${TESTMERKE}Stiftelsesgården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		const testvarer = [
			{
				nokkel: "P",
				navn: `${TESTMERKE}honning-spann`,
				enhet: "stk",
				pris: "60.37",
				selger: "produsent",
				spread: null,
				kurvMengde: 1,
				tilgjengelig: 10,
			},
			{
				nokkel: "L",
				navn: `${TESTMERKE}eple-kasse`,
				enhet: "stk",
				pris: "25.00",
				selger: "kortreist",
				spread: "5.00",
				kurvMengde: 2,
				tilgjengelig: 10,
			},
		];
		const parti = {};
		for (const t of testvarer) {
			const produkt = (
				await klient.query(
					`insert into public.produkt
					   (produsent_id, navn, kategori, enhet, allergener)
					 values ($1, $2, 'gronnsaker', $3, $4) returning id`,
					[produsent.id, t.navn, t.enhet, ["ingen"]],
				)
			).rows[0];
			const rad = (
				await klient.query(
					`insert into public.parti
					   (produkt_id, kvalitetsklasse, mengde_tilgjengelig,
					    selger_av_rekord, sporings_id, status, pris_grunnlag,
					    spread_grunnlag, hentested)
					 values ($1, 'A', $2, $3, $4, 'pakket', $5, $6, $7)
					 returning id, pris_grunnlag::text as pris_tekst,
					           coalesce(spread_grunnlag, 0)::text as spread_tekst`,
					[
						produkt.id,
						t.tilgjengelig,
						t.selger,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						t.pris,
						t.spread,
						`${TESTMERKE}Hentested`,
					],
				)
			).rows[0];
			parti[t.nokkel] = rad.id;
			t.prisTekst = rad.pris_tekst;
			t.spreadTekst = rad.spread_tekst;
		}
		const [P, L] = testvarer;
		console.log(
			`[setup] ${TESTMERKE}Stiftelsesgården: P (1 stk à ${P.prisTekst} kr, produsent-selger) + L (2 stk à ${L.prisTekst} kr, kortreist-selger, spread ${L.spreadTekst})`,
		);

		// ---------- fasit fra DB-radene (eksakt heltall øre, 0007-formelen) ----------
		const sumVarerOre =
			tekstTilOre(P.prisTekst) * P.kurvMengde +
			tekstTilOre(L.prisTekst) * L.kurvMengde;
		const fasit = {
			utenOre: sumVarerOre, // henting → gebyr 0
			medOre: Math.ceil(sumVarerOre / 100) * 100,
			avrundOre: Math.ceil(sumVarerOre / 100) * 100 - sumVarerOre,
			takeOre: halvOppTidelerTilOre(tekstTilOre(P.prisTekst) * P.kurvMengde), // ×0,10
			spreadOre: tekstTilOre(L.spreadTekst) * L.kurvMengde,
		};
		if (fasit.avrundOre <= 0)
			throw new Error(
				"testforutsetning: ceil-differansen ble 0 (skal være > 0)",
			);
		console.log(
			`[fasit] varesum ${sumVarerOre} øre; uten opt-in ${fasit.utenOre} øre / avrunding 0; med opt-in ${fasit.medOre} øre / avrunding ${fasit.avrundOre} øre; take_rate ${fasit.takeOre} øre; spread ${fasit.spreadOre} øre`,
		);

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T36/T37-portfiksen).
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
			const port = await ledigPort(4810, 4890);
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
				// Døde VÅR prosess (EADDRINUSE mot fremmed server i delt tre):
				// aldri mål videre mot det som svarer på porten.
				if (webProsess.exitCode !== null)
					throw new Error(
						`next start døde (exit ${webProsess.exitCode}) — porten kan ha vært falskt ledig (fremmed server?)`,
					);
				try {
					const r = await fetch(`${base}/api/helse`, {
						signal: AbortSignal.timeout(5000),
					});
					if (r.ok) {
						oppe = true;
						break;
					}
				} catch {
					// booter
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		// ---------- login + felles flyt-hjelpere (T12-veien) ----------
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

		const hentingValg = {
			leveringsvalg: "henting",
			hentested: `${TESTMERKE}Hentested`,
			hente_slot: morgendagensSlotId(),
		};
		const kontakt = {
			navn: "Kari Verifikasjon",
			epost: KARI,
			telefon: "99887766",
		};

		async function leggIKurvOgReserver() {
			let kurvId = null;
			for (const t of testvarer) {
				const r = await kKari.rpc("legg_i_kurv", {
					p_parti_id: parti[t.nokkel],
					p_mengde: t.kurvMengde,
				});
				if (r.error)
					throw new Error(`legg_i_kurv ${t.nokkel}: ${r.error.message}`);
				kurvId = (r.data && r.data.kurv_id) || kurvId;
			}
			if (!kurvId) throw new Error("legg_i_kurv ga ingen kurv_id");
			for (const t of testvarer) {
				const res = await kKari.rpc("reserver_for_kurv", {
					p_kurv_id: kurvId,
					p_parti_id: parti[t.nokkel],
					p_mengde: t.kurvMengde,
				});
				if (res.error)
					throw new Error(
						`reserver_for_kurv ${t.nokkel}: ${res.error.message}`,
					);
			}
			return kurvId;
		}

		/** beginOrder → vipps/start(rundOpp) → følg redirect → ordre-id. */
		async function betaltFlyt(kurvId, rundOpp) {
			const utkast = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...hentingValg },
				jar,
			);
			if (
				utkast.status !== 200 ||
				!utkast.json ||
				utkast.json.status !== "utkast_klart"
			) {
				throw new Error(
					`beginOrder: ${utkast.status} ${JSON.stringify(utkast.json || {}).slice(0, 300)}`,
				);
			}
			const start = await postJson(
				base,
				"/api/vipps/start",
				{ kurv_id: kurvId, rund_opp: rundOpp, ...hentingValg },
				jar,
			);
			if (start.status !== 200 || !start.json || !start.json.videre_url) {
				throw new Error(
					`/api/vipps/start: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 300)}`,
				);
			}
			const retur = await hentRedirect(
				new URL(start.json.videre_url, base).href,
				jar,
			);
			const m = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			if (retur.status !== 303 || !m)
				throw new Error(
					`retur-landing: ${retur.status} ${retur.location} (forventet 303 → ordre)`,
				);
			return { ordreId: m[1], utkast: utkast.json, amount: start.json.amount };
		}

		async function dbTilstand(ordreId) {
			const ordre = await klient.query(
				`select id, status, belop_brutto::text, avrunding_til_stiftelse::text,
				        leveringsgebyr::text from public.ordre where id = $1`,
				[ordreId],
			);
			const betaling = await klient.query(
				`select belop::text, take_rate::text, spread::text,
				        avrunding_til_stiftelse::text, metode, status
				   from public.betaling where ordre_id = $1`,
				[ordreId],
			);
			const epost = await klient.query(
				`select mottaker, emne, innhold_tekst, innhold_html
				   from public.epost_utboks
				  where ordre_id = $1 and type = 'ordrebekreftelse'`,
				[ordreId],
			);
			return {
				ordre: ordre.rows[0] || null,
				betaling: betaling.rows[0] || null,
				epost: epost.rows[0] || null,
			};
		}

		// ================== FLYT A: UTEN opt-in (rund_opp=false) ==================
		const kurvA = await leggIKurvOgReserver();

		// (i)-delen på rå /checkout-HTML: ingen forhåndsavkrysset rund-opp-
		// kontroll i utgangs-markupen (betal-steget er klient-steg — kontrollen
		// skal ikke finnes avkrysset NOEN steder i serverens svar).
		let kasseHtml = null;
		{
			const kasse = await hentMedJar(base, "/checkout", jar);
			kasseHtml = kasse.body || "";
			if (kasse.status !== 200)
				logg("i", false, "/checkout svarer 200", `status=${kasse.status}`);
		}

		const flytA = await betaltFlyt(kurvA, false);
		const tA = await dbTilstand(flytA.ordreId);
		console.log(`[E3] flyt A (UTEN opt-in) rå DB-rader:
  ordre    = ${JSON.stringify(tA.ordre)}
  betaling = ${JSON.stringify(tA.betaling)}`);

		// ================== FLYT B: MED aktivt opt-in (rund_opp=true) ==================
		const kurvB = await leggIKurvOgReserver();
		const flytB = await betaltFlyt(kurvB, true);
		const tB = await dbTilstand(flytB.ordreId);
		console.log(`[E3] flyt B (MED opt-in) rå DB-rader:
  ordre    = ${JSON.stringify(tB.ordre)}
  betaling = ${JSON.stringify(tB.betaling)}`);

		// ================== (i) markup: aldri checked i utgangs-markup ==================
		{
			const feil = [];
			const rendret = rendreFraKilden({
				utkast: flytB.utkast.utkast,
				leveringsvalg: "henting",
				leveringssted: `${TESTMERKE}Hentested`,
				avrunding_ore: fasit.avrundOre,
			});
			if (rendret.feil) {
				feil.push(rendret.feil);
			} else {
				const inputFalse = (rendret.rundOppFalse.match(
					/<input\b[^>]*data-rund-opp[^>]*>/,
				) || [null])[0];
				const inputTrue = (rendret.rundOppTrue.match(
					/<input\b[^>]*data-rund-opp[^>]*>/,
				) || [null])[0];
				if (!inputFalse)
					feil.push("RundOppValg(false): input[data-rund-opp] mangler");
				else {
					console.log(`[i-utdrag] utgangs-markup (init false): ${inputFalse}`);
					if (/\schecked(=|\s|\/|>)/.test(inputFalse))
						feil.push(
							`utgangs-markupen er FORHÅNDSAVKRYSSET: ${inputFalse} — mfl. § 11 (4)`,
						);
					if (/defaultChecked/i.test(inputFalse))
						feil.push("utgangs-markupen bruker defaultChecked");
				}
				if (!inputTrue || !/\schecked(=|\s|\/|>)/.test(inputTrue))
					feil.push(
						"RundOppValg(true) mangler checked — kontrollen reflekterer ikke aktivt valg",
					);
				// Kontrollteksten følger vilkår § 10.
				if (!norm(synligTekst(rendret.rundOppFalse)).includes("uavkortet til"))
					feil.push("kontrollteksten mangler «uavkortet til» (vilkår § 10)");
				// §16-blokken: uten valg ingen linje; med valg egen linje + total.
				if (/data-avrunding-linje/.test(rendret.seksjonUtenAvrunding || ""))
					feil.push("§16-blokken viser avrundingslinje UTEN valg");
				const medLinje = lesAvrundingsLinje(rendret.seksjonMedAvrunding || "");
				if (!medLinje)
					feil.push("§16-blokken mangler egen avrundingslinje VED valg");
				else if (!norm(medLinje.tekst).includes("Frivillig avrunding"))
					feil.push(
						`§16-linjen «${medLinje.tekst}» mangler «Frivillig avrunding»`,
					);
				for (const [navn, html] of [
					["uten avrunding", rendret.seksjonUtenAvrunding],
					["med avrunding", rendret.seksjonMedAvrunding],
				]) {
					const strukturFeil = sjekkSeksjonsStruktur(html || "");
					if (strukturFeil.length)
						feil.push(`§16-struktur (${navn}): ${strukturFeil.join("; ")}`);
				}
			}
			// Rå server-HTML: ingen avkrysset rund-opp-kontroll noe sted.
			const kasseInputs = (kasseHtml || "").match(
				/<input\b[^>]*data-rund-opp[^>]*>/g,
			);
			for (const tag of kasseInputs || []) {
				if (/\schecked(=|\s|\/|>)/.test(tag))
					feil.push(`rå /checkout-HTML har forhåndsavkrysset kontroll: ${tag}`);
			}
			console.log(
				`[i] rå /checkout-HTML: ${(kasseInputs || []).length} rund-opp-kontroll(er) i server-svaret, ingen avkrysset`,
			);
			logg(
				"i",
				feil.length === 0,
				"utgangs-markup UTEN checked (TS-kilde-render + rå HTML); aktivt valg gir checked + egen §16-linje; §16-strukturen består",
				feil.length === 0
					? `init-render uten checked-attributt; valgt-render med checked; §16-linje «Frivillig avrunding — uavkortet til stiftelsen ${formatKronerOre(fasit.avrundOre).replace(/\s/g, " ")}» kun ved valg`
					: feil.join(" | "),
			);
		}

		// ================== (ii) UTEN opt-in: 0 i begge rader, ingen linje ==================
		{
			const feil = [];
			if (!tA.ordre || tA.ordre.status !== "betalt")
				feil.push(`ordre A status=${(tA.ordre || {}).status} != betalt`);
			if (!tA.betaling) feil.push("betaling-rad A mangler");
			if (tA.ordre && tekstTilOre(tA.ordre.avrunding_til_stiftelse) !== 0)
				feil.push(
					`ordre.avrunding_til_stiftelse=${tA.ordre.avrunding_til_stiftelse} != 0`,
				);
			if (tA.betaling && tekstTilOre(tA.betaling.avrunding_til_stiftelse) !== 0)
				feil.push(
					`betaling.avrunding_til_stiftelse=${tA.betaling.avrunding_til_stiftelse} != 0`,
				);
			if (tA.ordre && tekstTilOre(tA.ordre.belop_brutto) !== fasit.utenOre)
				feil.push(
					`belop_brutto=${tA.ordre.belop_brutto} != eksakt varesum ${fasit.utenOre} øre (ingen stille avrunding)`,
				);
			if (flytA.amount && flytA.amount.value !== fasit.utenOre)
				feil.push(
					`autorisert beløp ${flytA.amount.value} øre != ${fasit.utenOre} øre`,
				);
			const sideA = await hentMedJar(base, `/ordre/${flytA.ordreId}`, jar);
			if (sideA.status !== 200) feil.push(`/ordre/A → status=${sideA.status}`);
			if (/data-avrunding-linje/.test(sideA.body))
				feil.push("/ordre/A viser avrundingslinje UTEN opt-in");
			if (/Frivillig avrunding/.test(sideA.body))
				feil.push("/ordre/A nevner avrunding UTEN opt-in");
			logg(
				"ii",
				feil.length === 0,
				"E3: flyt UTEN opt-in → avrunding 0 i ordre+betaling, eksakt varesum betalt, ingen avrundingslinje på /ordre/[id]",
				feil.length === 0
					? `avrunding 0,00 i begge rader (rå rader over); betalt ${tA.ordre.belop_brutto} kr == varesummen med øre-desimal; /ordre/${flytA.ordreId} uten avrundingslinje`
					: feil.join(" | "),
			);
		}

		// ================== (iii) MED opt-in: > 0 + egen linje på begge flater ==================
		{
			const feil = [];
			if (!tB.ordre || tB.ordre.status !== "betalt")
				feil.push(`ordre B status=${(tB.ordre || {}).status} != betalt`);
			const avrundOrdre = tB.ordre
				? tekstTilOre(tB.ordre.avrunding_til_stiftelse)
				: -1;
			const avrundBetaling = tB.betaling
				? tekstTilOre(tB.betaling.avrunding_til_stiftelse)
				: -1;
			if (avrundOrdre !== fasit.avrundOre)
				feil.push(
					`ordre.avrunding=${tB.ordre && tB.ordre.avrunding_til_stiftelse} != ${fasit.avrundOre} øre`,
				);
			if (avrundBetaling !== fasit.avrundOre)
				feil.push(
					`betaling.avrunding=${tB.betaling && tB.betaling.avrunding_til_stiftelse} != ${fasit.avrundOre} øre`,
				);
			if (tB.ordre && tekstTilOre(tB.ordre.belop_brutto) !== fasit.medOre)
				feil.push(
					`belop_brutto=${tB.ordre.belop_brutto} != ${fasit.medOre} øre`,
				);
			if (flytB.amount && flytB.amount.value !== fasit.medOre)
				feil.push(
					`autorisert beløp ${flytB.amount.value} øre != ${fasit.medOre} øre`,
				);
			// Samme Intl-streng som siden rendrer (kronerDesimal) — eksakt match.
			const belopTekst = krDesimal.format(fasit.avrundOre / 100);
			const sideB = await hentMedJar(base, `/ordre/${flytB.ordreId}`, jar);
			const returB = await hentMedJar(
				base,
				`/checkout/retur?ordre=${flytB.ordreId}`,
				jar,
			);
			for (const [navn, side] of [
				["/ordre/[id]", sideB],
				["/checkout/retur", returB],
			]) {
				if (side.status !== 200) {
					feil.push(`${navn} → status=${side.status}`);
					continue;
				}
				const linje = lesAvrundingsLinje(side.body);
				if (!linje) {
					feil.push(
						`${navn}: EGEN avrundingslinje (data-avrunding-linje) mangler`,
					);
					continue;
				}
				console.log(`[iii-utdrag] ${navn}: «${linje.tekst}»`);
				if (!linje.tekst.includes("Frivillig avrunding"))
					feil.push(`${navn}: linjen mangler «Frivillig avrunding»`);
				// norm() på BEGGE sider: Intl bruker no-break space, HTML-en kan
				// normalisere — \s+ fanger begge likt (T37-prinsippet).
				if (!norm(linje.tekst).includes(norm(belopTekst)))
					feil.push(
						`${navn}: linjen «${linje.tekst}» mangler beløpet ${belopTekst}`,
					);
			}
			logg(
				"iii",
				feil.length === 0,
				"E3: aktivt opt-in → ceil-differansen i ordre+betaling og EGEN linje i rå HTML på /ordre/[id] og /checkout/retur",
				feil.length === 0
					? `avrunding ${tB.ordre.avrunding_til_stiftelse} kr (${fasit.avrundOre} øre) i begge rader; egen linje med beløp på begge flater (utdrag over)`
					: feil.join(" | "),
			);
		}

		// ================== (iv) adskillelse: aldri Kortreist-inntekt ==================
		{
			const feil = [];
			for (const [navn, t] of [
				["flyt A", tA],
				["flyt B", tB],
			]) {
				if (!t.betaling) {
					feil.push(`${navn}: betaling-rad mangler`);
					continue;
				}
				const take = tekstTilOre(t.betaling.take_rate);
				const spread = tekstTilOre(t.betaling.spread);
				if (take !== fasit.takeOre)
					feil.push(
						`${navn}: take_rate=${t.betaling.take_rate} != re-regnet ${fasit.takeOre} øre`,
					);
				if (spread !== fasit.spreadOre)
					feil.push(
						`${navn}: spread=${t.betaling.spread} != re-regnet ${fasit.spreadOre} øre`,
					);
			}
			// Inntekten er IDENTISK med og uten avrunding — differansen mellom
			// flytene ligger nøyaktig og kun i avrunding_til_stiftelse.
			if (tA.betaling && tB.betaling) {
				if (tA.betaling.take_rate !== tB.betaling.take_rate)
					feil.push("take_rate endres av avrundingen");
				if (tA.betaling.spread !== tB.betaling.spread)
					feil.push("spread endres av avrundingen");
				const diff =
					tekstTilOre(tB.betaling.belop) - tekstTilOre(tA.betaling.belop);
				if (diff !== fasit.avrundOre)
					feil.push(
						`beløpsdifferansen ${diff} øre != avrundingen ${fasit.avrundOre} øre`,
					);
				console.log(
					`[E3] adskillelse: take_rate A=${tA.betaling.take_rate} B=${tB.betaling.take_rate} (re-regnet ${fasit.takeOre} øre); spread A=${tA.betaling.spread} B=${tB.betaling.spread} (re-regnet ${fasit.spreadOre} øre); belop-diff ${diff} øre == avrunding_til_stiftelse ${fasit.avrundOre} øre`,
				);
			}
			logg(
				"iv",
				feil.length === 0,
				"E3: take_rate/spread re-regnet uavhengig — identiske i begge flyter; avrundingen ligger KUN i avrunding_til_stiftelse (§14-R6: depot, ikke Kortreist-inntekt)",
				feil.length === 0
					? `inntekt ${fasit.takeOre}+${fasit.spreadOre} øre upåvirket av avrundingen (tall over)`
					: feil.join(" | "),
			);
		}

		// ================== (v) e-postbekreftelsen følger valget ==================
		{
			const feil = [];
			const EPOST_LINJE = "Frivillig avrunding — går uavkortet til stiftelsen";
			if (!tA.epost) feil.push("flyt A: epost_utboks-rad mangler");
			else {
				if (tA.epost.innhold_tekst.includes(EPOST_LINJE))
					feil.push("flyt A (uten opt-in): e-posten har avrundingslinje");
				if (tA.epost.innhold_html.includes(EPOST_LINJE))
					feil.push("flyt A: html-delen har avrundingslinje");
			}
			if (!tB.epost) feil.push("flyt B: epost_utboks-rad mangler");
			else {
				const forventetLinje = `${EPOST_LINJE}: ${formatKronerOre(fasit.avrundOre)}`;
				const tekstLinje = (tB.epost.innhold_tekst.split("\n") || []).find(
					(l) => l.includes(EPOST_LINJE),
				);
				if (!tekstLinje)
					feil.push("flyt B: tekst-delen mangler avrundingslinjen");
				else {
					console.log(
						`[v-utdrag] epost_utboks (flyt B): «${tekstLinje.trim()}»`,
					);
					if (norm(tekstLinje) !== norm(forventetLinje))
						feil.push(
							`flyt B: «${tekstLinje.trim()}» != forventet «${forventetLinje}»`,
						);
				}
				if (!tB.epost.innhold_html.includes(EPOST_LINJE))
					feil.push("flyt B: html-delen mangler avrundingslinjen");
				if (!tB.epost.innhold_html.includes(formatKronerOre(fasit.avrundOre)))
					feil.push("flyt B: html-delen mangler avrundingsbeløpet");
				if (tB.epost.mottaker !== KARI)
					feil.push(`flyt B: mottaker=${tB.epost.mottaker} != ${KARI}`);
			}
			logg(
				"v",
				feil.length === 0,
				"E3: epost_utboks-raden speiler valget — egen linje med eksakt beløp KUN ved opt-in",
				feil.length === 0
					? `flyt A uten linje; flyt B med «${EPOST_LINJE}: ${formatKronerOre(fasit.avrundOre)}» i tekst+html (utdrag over)`
					: feil.join(" | "),
			);
		}
	} catch (e) {
		console.error(`[verify-WEB-T39] flyt-feil: ${e.stack || e}`);
		for (const k of ["i", "ii", "iii", "iv", "v"]) krav[k] = false;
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
		// (r) opprydding: testordre/kurver/varer bort, baseline gjenopprettet.
		try {
			await ryddTestdata();
			const etter = await radtall();
			const avvik = Object.entries(baseline)
				.filter(([k, v]) => etter[k] !== v)
				.map(([k, v]) => `${k}: ${etter[k]} != baseline ${v}`);
			logg(
				"r",
				avvik.length === 0,
				"opprydding i finally — radtall tilbake til baseline (130 produkter)",
				avvik.length === 0
					? `parti/produkt/produsent/ordre/kurv == baseline (${baseline.produkt} produkter)`
					: avvik.join(" | "),
			);
		} catch (e) {
			logg("r", false, "opprydding i finally", String(e.message || e));
		}
		try {
			await klient.end();
		} catch {
			// allerede lukket
		}
	}

	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T39] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T39] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
