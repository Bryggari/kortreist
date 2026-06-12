#!/usr/bin/env node
/**
 * verify-WEB-T37.js — selv-verifisering for WEB-T37 (terskel-bekreftelse for
 * uvanlige mengder, logget; juridisk funn #16 / notat N3).
 *
 * Rettsgrunnlag (ehandelsloven LOV-2003-05-23-35 — lovtekst LEST fra
 * kanonisk speil av lovdata.no/pro, canonical hash
 * sha256:c0ed35f3f013532c56a1af8a6178caa2302e9f8c995274d5d0e58495f58894e5):
 *   § 11 (1) d  tjenesteyteren skal før elektronisk bestilling opplyse om
 *               «de tekniske midlene til å finne og rette inntastingsfeil
 *               før bestilling er foretatt»;
 *   § 11 (3)    «Tjenesteyteren skal tilrettelegge den elektroniske
 *               avtaleinngåelsen slik at inntastingsfeil på en enkel måte
 *               kan oppdages og rettes før avtalen inngås.»
 * Vilkår § 6: «For uvanlig store mengder ber vi deg bekrefte særskilt før
 * kjøpet gjennomføres («Du bestiller 50 kg gulrot — bekreft»). Denne
 * bekreftelsen lagres som en del av avtalen.» N3 pkt. 2: bekreftelsen er
 * BINDINGS-BEVIS (dokumentert informert binding) — ikke samtykke-banner,
 * ikke salgsblokkering. Terskelen er konfigurerbar i @kortreist/core
 * (UVANLIG_MENGDE_TERSKEL + UVANLIG_TOTAL_TERSKEL_INKL_MVA).
 *
 * Alt måles på RÅ HTML (uten JS-kjøring) og faktiske Postgres-rader; ALLE
 * tekst-/krav-fasiter kommer fra core-funksjonene kjørt fra TS-kilden på
 * samme DB-rader (T35/T38-mønsteret — terskelregelen dupliseres aldri her).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  core ordre.ts eksporterer terskel-regelen m/ §11-anker;
 *        lib/ordre validerer terskel-feltene + avviser
 *        (terskel_ikke_bekreftet); api/ordre svarer 409; vipps/start
 *        håndhever + persisterer kurv.terskel_bekreftelse; CheckoutSkjema
 *        har kontrollen (checkbox, data-terskel-bekreft/-total, ALDRI
 *        defaultChecked, ≥44px, role=alert, fokus til kontrollen) og sender
 *        feltene i begge steg; 0033 har alle tre kolonnene + RPC-insert/
 *        -update med terskel-logging og UENDRET 0007-signatur uten hard
 *        håndheving i RPC (mobil-bakoverkompat).
 *  (i)   KASSE  kurv med 12 kg (over kg-terskel 10) + 2 stk (under):
 *        /checkout-HTML har bekreftelses-kontroll i 12 kg-linjens segment
 *        med core-fasit-teksten (faktisk mengde + varenavn), IKKE
 *        forhåndsavkrysset; under-linjen har INGEN kontroll; total-kurv
 *        (9 × 600 kr ≥ 5000 inkl. mva, under stk-terskel) har KUN
 *        total-kontrollen med core-fasit-teksten; felt-taket (≤8) holder.
 *  (ii)  HÅNDHEVING  beginOrder UTEN bekreftelse → 409
 *        terskel_ikke_bekreftet med konkrete mangler (responsen printes);
 *        MED → 200 utkast_klart som ekkoer server-bekreftet
 *        terskel_bekreftelse; vipps/start UTEN → 409 (printes), MED → 200.
 *        Samme for total-terskelen.
 *  (iii) ORDRE-LOGG  betalt ordre (T12-flyten) bærer logget bekreftelse i
 *        Postgres: ordre.terskel_bekreftelse (linjer m/ bekreftet_tid i
 *        test-vinduet + mengde + enhet + produkt_navn) og
 *        ordrelinje.terskel_bekreftet for over-linjen; under-/tjenestelinjer
 *        null. Total-ordren logger total m/ varesum. Radene printes.
 *  (iv)  UNDER TERSKEL  kurv under alle terskler: /checkout-HTML har INGEN
 *        terskel-kontroll, og beginOrder UTEN terskel-felter → 200
 *        utkast_klart (flyten HELT uendret).
 *  (v)   §16-STRUKTUR BESTÅR  BestillingsSeksjon rendret fra TS-kilden med
 *        ekte ordreutkast: INGENTING mellom opplysningsblokken og «Bestill
 *        med betalingsplikt»-knappen, ingen terskel-markup og 0 skjemafelt
 *        i seksjonen (T36-regresjonen).
 *  (r)   OPPRYDDING  testordre/kurver/varer slettet i finally; produkt/
 *        parti/produsent + ordre/kurv tilbake til baseline (seed: 130).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Testbruker: kari@kunde.no med LOKAL_TEST_PASSORD (lokal fixture) — ev.
 * KORTREIST_TEST_PASSORD i env overstyrer. Credentials logges aldri.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T37.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB og ha T37-koden.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const TESTMERKE = "VERIFY-T37-";
const FELT_TAK = 8; // hardt tak (§8.1: 7–8 felt) — terskel-kontrollen må ikke velte det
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

/** Whitespace-normalisering for HTML-tekstsammenligning (nb-NO-beløp bruker
 *  no-break space — \s+ fanger begge sider likt). */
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
		"[verify-WEB-T37] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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
// HTTP-hjelpere (T35/T38-mønsteret): curl for anon-HTML, fetch+jar for sesjon.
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

async function hentRedirect(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

/** Ledig port testet med WILDCARD-binding (samme som `next start`):
 *  en fremmed server med dual-stack *:PORT gjør 127.0.0.1-testen falskt
 *  positiv — da dør vår server stille på EADDRINUSE og målingen treffer
 *  feil server (delt-tre-lærdommen fra T36 — fiksen kopiert derfra). */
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
// HTML-lesere — alt i RÅ HTML-strengen (aldri JS-kjøring).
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

/** Kassens per-linje-segment for et produktnavn: terskel-kontrollen
 *  (input[data-terskel-bekreft]), forhåndsavkryssing og synlig tekst. */
function lesKasseTerskel(html, produktNavn) {
	const segmenter = html.split("<li");
	for (const seg of segmenter) {
		if (!seg.includes(produktNavn)) continue;
		const inputM = seg.match(/<input\b[^>]*data-terskel-bekreft[^>]*>/);
		const blokkM = seg.match(/data-terskel-linje="([^"]+)"/);
		let tekst = null;
		if (blokkM) {
			const fra = seg.indexOf(blokkM[0]);
			const til = seg.indexOf("</label>", fra);
			tekst = synligTekst(seg.slice(fra, til === -1 ? fra + 3000 : til));
		}
		return {
			harKontroll: !!inputM,
			inputTag: inputM ? inputM[0] : null,
			forhandsavkrysset: inputM ? /\schecked(=|\s|\/|>)/.test(inputM[0]) : null,
			partiIdILinje: blokkM ? blokkM[1] : null,
			tekst,
		};
	}
	return null;
}

/** Total-kontrollen i kassen (utenfor linjelisten). */
function lesKasseTotal(html) {
	const blokkM = html.match(/data-terskel-total-blokk/);
	if (!blokkM) return null;
	const fra = blokkM.index;
	const til = html.indexOf("</label>", fra);
	const inputM = html
		.slice(fra, til === -1 ? fra + 3000 : til)
		.match(/<input\b[^>]*data-terskel-total[^>]*>/);
	return {
		harKontroll: !!inputM,
		inputTag: inputM ? inputM[0] : null,
		forhandsavkrysset: inputM ? /\schecked(=|\s|\/|>)/.test(inputM[0]) : null,
		tekst: synligTekst(html.slice(fra, til === -1 ? fra + 3000 : til)),
	};
}

// ------------------------------------------------------------------
// Core fra TS-kilden (T35/T38-mønster): terskelKravFor & co. kjøres på
// DB-radene — fasiten er ALLTID core selv, aldri en replika her.
// ------------------------------------------------------------------
function kjørCoreTerskel(scenarier) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t37-"));
	const hook = path.join(dir, "hook.mjs");
	const boot = path.join(dir, "boot.mjs");
	fs.writeFileSync(
		hook,
		`export async function resolve(specifier, context, nextResolve) {
  try { return await nextResolve(specifier, context); }
  catch (feil) {
    if (/^\\.{1,2}\\//.test(specifier) && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    throw feil;
  }
}
`,
	);
	fs.writeFileSync(
		boot,
		`import { register } from "node:module";
register(new URL("./hook.mjs", import.meta.url));
`,
	);
	const ordreSti = path
		.join(ROT, "packages", "core", "ordre.ts")
		.replace(/\\/g, "/");
	const harness = `
import {
  erUvanligMengde,
  terskelKravFor,
  utkastFraCheckoutLinjer,
  UVANLIG_MENGDE_TERSKEL,
  UVANLIG_TOTAL_TERSKEL_INKL_MVA,
  uvanligMengdeTekst,
  uvanligTotalTekst,
} from ${JSON.stringify(ordreSti)};
const scenarier = JSON.parse(process.env.T37_SCENARIER || "{}");
const ut = {
  terskler: UVANLIG_MENGDE_TERSKEL,
  total_terskel: UVANLIG_TOTAL_TERSKEL_INKL_MVA,
  // Retningstest av regelen (mengde/enhet → krav):
  funksjon: {
    kg_paa_terskel: erUvanligMengde("kg", UVANLIG_MENGDE_TERSKEL.kg),
    kg_under: erUvanligMengde("kg", UVANLIG_MENGDE_TERSKEL.kg - 0.001),
    stk_paa_terskel: erUvanligMengde("stk", UVANLIG_MENGDE_TERSKEL.stk),
    stk_under: erUvanligMengde("stk", UVANLIG_MENGDE_TERSKEL.stk - 1),
    ukjent_enhet: erUvanligMengde("favn", 9999),
    vilkaar_eksempel: uvanligMengdeTekst("gulrot", 50, "kg"),
    total_eksempel: uvanligTotalTekst(6210),
  },
  scenarier: {},
};
for (const [navn, rader] of Object.entries(scenarier)) {
  const linjer = rader.map((r) => ({
    parti_id: r.parti_id,
    produkt_navn: r.produkt_navn,
    enhet: r.enhet,
    produsent_id: r.parti_id,
    produsent_navn: "fasit",
    produsent_sted: "fasit",
    mengde: Number(r.mengde),
    pris_grunnlag: Number(r.pris_grunnlag),
    selger_av_rekord: r.selger_av_rekord,
    hentested: "",
    hentested_lat: 0,
    hentested_lon: 0,
  }));
  const utkast = utkastFraCheckoutLinjer(linjer, "henting");
  ut.scenarier[navn] = {
    sum_varer_inkl_mva: utkast.sum_varer_inkl_mva,
    krav: terskelKravFor(linjer, utkast.sum_varer_inkl_mva),
  };
}
console.log("__T37__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T37_SCENARIER: JSON.stringify(scenarier) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T37__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `core-terskelregler kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return { data: JSON.parse(m[1]) };
}

// ------------------------------------------------------------------
// Rendret §16-seksjon fra TS-KILDEN (T36-mønsteret): transpiler-hook
// (typescript) + node ESM-loader, BestillingsSeksjon rendres med
// renderToStaticMarkup og EKTE ordreutkast (API-svar). Komponentens egen
// markup er fasiten — aldri en replika i verify.
// ------------------------------------------------------------------
function rendreBestillingsSeksjon(props) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t37-jsx-"));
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
const { BestillingsSeksjon } = await import(${JSON.stringify(skjemaSti)});

const input = JSON.parse(process.env.T37_PROPS || "{}");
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
console.log("__T37JSX__" + JSON.stringify({ html }));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T37_PROPS: JSON.stringify(props) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T37JSX__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `BestillingsSeksjon kunne ikke rendres fra TS-kilden: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return JSON.parse(m[1]);
}

/** §16-strukturanalyse (T36-fasiten): ingenting mellom opplysningsblokken og
 *  knappen, alt i samme seksjon, ingen terskel-markup, 0 skjemafelt. */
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

	const knappM = html.match(/<button\b[^>]*data-bestillingsknapp[^>]*>/);
	if (!knappM) {
		ut.feil.push("knappen [data-bestillingsknapp] mangler i rendret DOM");
		return ut;
	}
	const knappSlutt = html.indexOf("</button>", knappM.index);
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

	// T37-scopet: terskel-kontrollen skal stå UTENFOR §16-strukturen.
	if (/data-terskel/.test(html))
		ut.feil.push(
			"terskel-markup (data-terskel*) inne i §16-seksjonen — kontrollen skal stå utenfor (T38-presedens)",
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

	const coreOrdre = les("packages/core/ordre.ts");
	if (!coreOrdre) feil.push("packages/core/ordre.ts mangler");
	else {
		const kode = utenKommentarer(coreOrdre);
		for (const navn of [
			"export const UVANLIG_MENGDE_TERSKEL",
			"export const UVANLIG_TOTAL_TERSKEL_INKL_MVA",
			"export function erUvanligMengde",
			"export function uvanligMengdeTekst",
			"export function uvanligTotalTekst",
			"export function terskelKravFor",
			"export type TerskelKrav",
		]) {
			if (!kode.includes(navn)) feil.push(`core/ordre.ts: mangler «${navn}»`);
		}
		// Kildeanker i doc-kommentaren (rå fil MED kommentarer):
		if (!coreOrdre.includes("LOV-2003-05-23-35") || !coreOrdre.includes("§ 11"))
			feil.push("core/ordre.ts: mangler ehandelsloven §11-kildeanker");
	}

	const libOrdre = les("apps/web/src/lib/ordre.ts");
	if (!libOrdre) feil.push("web lib/ordre.ts mangler");
	else {
		const kode = utenKommentarer(libOrdre);
		if (!/terskel_bekreftede_linjer:\s*z\.array\(z\.uuid\(\)\)/.test(kode))
			feil.push("lib/ordre: zod validerer ikke terskel_bekreftede_linjer");
		if (!/terskel_total_bekreftet:\s*z\.boolean\(\)/.test(kode))
			feil.push("lib/ordre: zod validerer ikke terskel_total_bekreftet");
		if (!/"terskel_ikke_bekreftet"/.test(kode))
			feil.push("lib/ordre: beginOrder mangler terskel_ikke_bekreftet-status");
		if (!/terskelKravFor\(/.test(kode))
			feil.push("lib/ordre: beginOrder bruker ikke core terskelKravFor");
	}

	const apiOrdre = les("apps/web/src/app/api/ordre/route.ts");
	if (!apiOrdre) feil.push("api/ordre/route.ts mangler");
	else if (!/case "terskel_ikke_bekreftet"/.test(utenKommentarer(apiOrdre)))
		feil.push("api/ordre: håndterer ikke terskel_ikke_bekreftet (409)");

	const vippsStart = les("apps/web/src/app/api/vipps/start/route.ts");
	if (!vippsStart) feil.push("api/vipps/start/route.ts mangler");
	else {
		const kode = utenKommentarer(vippsStart);
		if (!/terskel_bekreftede_linjer:\s*z\.array\(z\.uuid\(\)\)/.test(kode))
			feil.push(
				"vipps/start: StartSkjema validerer ikke terskel_bekreftede_linjer",
			);
		if (!/terskel_ikke_bekreftet/.test(kode))
			feil.push("vipps/start: håndhever ikke terskel-bekreftelse før betaling");
		if (!/terskel_bekreftelse:\s*terskelBekreftelse/.test(kode))
			feil.push("vipps/start: persisterer ikke kurv.terskel_bekreftelse");
	}

	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (!skjema) feil.push("CheckoutSkjema.tsx mangler");
	else {
		const kode = utenKommentarer(skjema);
		if (!/data-terskel-bekreft/.test(kode))
			feil.push("CheckoutSkjema: kontrollen mangler data-terskel-bekreft");
		if (!/type="checkbox"[\s\S]{0,400}data-terskel-bekreft/.test(kode))
			feil.push("CheckoutSkjema: terskel-kontrollen er ikke en checkbox");
		if (!/data-terskel-total/.test(kode))
			feil.push("CheckoutSkjema: total-kontrollen mangler data-terskel-total");
		if (/defaultChecked/.test(kode))
			feil.push("CheckoutSkjema: defaultChecked funnet (forhåndsavkryssing)");
		if (!/min-h-\[44px\][^"]*"[\s\S]{0,600}data-terskel-bekreft/.test(kode))
			feil.push("CheckoutSkjema: terskel-raden mangler ≥44px touch-mål");
		if (!/terskelFeil/.test(kode) || !/role="alert"/.test(kode))
			feil.push("CheckoutSkjema: blokkerings-feilen mangler role=alert");
		if (
			!/data-terskel-bekreft\]:not\(:checked\)/.test(kode) ||
			!/\?\.focus\(\)/.test(kode)
		)
			feil.push(
				"CheckoutSkjema: fokus flyttes ikke til første umarkerte kontroll",
			);
		const sendinger = (kode.match(/terskel_bekreftede_linjer/g) || []).length;
		if (sendinger < 2)
			feil.push(
				`CheckoutSkjema: terskel_bekreftede_linjer i ${sendinger} av ≥2 kall (beginOrder + vipps/start)`,
			);
	}

	const migrasjon = les("supabase/migrations/0033_terskel_bekreftelse.sql");
	if (!migrasjon) feil.push("0033_terskel_bekreftelse.sql mangler");
	else {
		const kode = utenKommentarer(migrasjon);
		if (
			!/alter table public\.kurv\s+add column if not exists terskel_bekreftelse jsonb/.test(
				kode,
			)
		)
			feil.push("0033: mangler kurv.terskel_bekreftelse-kolonnen");
		if (
			!/alter table public\.ordre\s+add column if not exists terskel_bekreftelse jsonb/.test(
				kode,
			)
		)
			feil.push("0033: mangler ordre.terskel_bekreftelse-kolonnen");
		if (
			!/alter table public\.ordrelinje\s+add column if not exists terskel_bekreftet jsonb/.test(
				kode,
			)
		)
			feil.push("0033: mangler ordrelinje.terskel_bekreftet-kolonnen");
		// RPC-signaturen skal være UENDRET fra 0007 (mobil-kanalen).
		const sig = kode.match(
			/create or replace function public\.ordre_betalt_hendelse_b\(([\s\S]*?)\)\s*returns json/,
		);
		if (!sig) feil.push("0033: redefinerer ikke ordre_betalt_hendelse_b");
		else {
			const params = sig[1].replace(/\s+/g, " ").trim();
			const forventet =
				"p_kurv_id uuid, p_vipps_ref text, p_leveringsgebyr numeric default 49.00, p_avrund_oppover boolean default true, p_provisjonsats numeric default 0.10";
			if (params !== forventet)
				feil.push(
					`0033: RPC-signatur endret («${params}» != 0007-signaturen) — bryter mobil-kanalen`,
				);
		}
		if (
			!/insert into public\.ordrelinje \([\s\S]*?terskel_bekreftet[\s\S]*?\)/.test(
				kode,
			)
		)
			feil.push("0033: vare-insert logger ikke terskel_bekreftet");
		if (
			!/update public\.ordre\s+set [\s\S]*?terskel_bekreftelse = v_kurv\.terskel_bekreftelse/.test(
				kode,
			)
		)
			feil.push("0033: ordre-update logger ikke terskel_bekreftelse");
		if (/raise exception[^;]*terskel/i.test(kode))
			feil.push(
				"0033: RPC-en håndhever terskel hardt — bryter mobil-kanalens bakoverkompatibilitet",
			);
	}

	logg(
		"s",
		feil.length === 0,
		"core-terskelregel m/ §11-anker + zod/409 i beginOrder/api/ordre/vipps-start + kurv-persistens + kontroll (checkbox, aldri forhåndsavkrysset, 44px, alert, fokus) + 0033 (3 kolonner/RPC-logging uendret signatur uten RPC-håndheving)",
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

	// kurv-tellingen holder åpne TOMME kurver utenfor (delt lokal stack,
	// T38/T40-presedens): parallelle spor skaper transiente tomme kurver.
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

	// Pre-/post-rydding (T35/T38-mønsteret): testordre → testkurver → testvarer.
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
			`[verify-WEB-T37] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Testdata: egen produsent + tre KLASSE A-varer (ingen avviks-
		// interferens fra T38) som dekker terskelregelen:
		//   K = kg-vare, 60 kr  → kurv-mengde 12 ≥ kg-terskel 10 (per linje)
		//   S = stk-vare, 10 kr → kurv-mengde 2 (under alt)
		//   D = stk-vare, 600 kr → kurv-mengde 9 < stk-terskel 20, men
		//       varesum 9×600×1,15 = 6 210 ≥ total-terskel 5 000 (kun total)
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
				[brukerId, `${TESTMERKE}Terskelgården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		const testvarer = [
			{
				nokkel: "K",
				navn: `${TESTMERKE}gulrot-i-bulk`,
				enhet: "kg",
				pris: 60,
				kurvMengde: 12,
				tilgjengelig: 25,
			},
			{
				nokkel: "S",
				navn: `${TESTMERKE}vanlig-eple`,
				enhet: "stk",
				pris: 10,
				kurvMengde: 2,
				tilgjengelig: 25,
			},
			{
				nokkel: "D",
				navn: `${TESTMERKE}dyr-skinke`,
				enhet: "stk",
				pris: 600,
				kurvMengde: 9,
				tilgjengelig: 20,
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
					    selger_av_rekord, sporings_id, status, pris_grunnlag, hentested)
					 values ($1, 'A', $2, 'produsent', $3, 'pakket', $4, $5)
					 returning id, pris_grunnlag`,
					[
						produkt.id,
						t.tilgjengelig,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						t.pris,
						`${TESTMERKE}Hentested`,
					],
				)
			).rows[0];
			parti[t.nokkel] = rad.id;
			t.dbPris = Number(rad.pris_grunnlag);
		}
		console.log(
			`[setup] ${TESTMERKE}Terskelgården med 3 pakkede A-partier: K (12 av 25 kg à 60 kr), S (2 stk à 10 kr), D (9 stk à 600 kr)`,
		);

		// ----------------------------------------------------------
		// Core-fasit fra TS-kilden (terskelKravFor på de FAKTISKE DB-radene
		// i de tre kurv-scenariene).
		// ----------------------------------------------------------
		const lagRad = (t) => ({
			parti_id: parti[t.nokkel],
			produkt_navn: t.navn,
			enhet: t.enhet,
			mengde: t.kurvMengde,
			pris_grunnlag: t.dbPris,
			selger_av_rekord: "produsent",
		});
		const [K, S, D] = testvarer;
		const coreRes = kjørCoreTerskel({
			over: [lagRad(K), lagRad(S)],
			total: [lagRad(D)],
			under: [{ ...lagRad(K), mengde: 2 }, lagRad(S)],
		});
		if (coreRes.feil) {
			logg(
				"i",
				false,
				"core-terskelregler kjørbare fra TS-kilden",
				coreRes.feil,
			);
			throw new Error("uten core-fasit kan ingen runtime-krav måles");
		}
		const core = coreRes.data;
		console.log(
			`[fasit] terskler=${JSON.stringify(core.terskler)} total=${core.total_terskel}; ` +
				`over: ${core.scenarier.over.krav.linjer.length} linjekrav, total=${JSON.stringify(core.scenarier.over.krav.total)}; ` +
				`total-scenario: ${core.scenarier.total.krav.linjer.length} linjekrav, varesum=${core.scenarier.total.sum_varer_inkl_mva}; ` +
				`under: ${core.scenarier.under.krav.linjer.length} linjekrav, total=${JSON.stringify(core.scenarier.under.krav.total)}`,
		);
		// Retningstest av core-regelen + scenario-formene:
		{
			const f = core.funksjon;
			const feil = [];
			if (f.kg_paa_terskel !== true)
				feil.push(`erUvanligMengde(kg, terskel)=${f.kg_paa_terskel}`);
			if (f.kg_under !== false)
				feil.push(`erUvanligMengde(kg, under)=${f.kg_under}`);
			if (f.stk_paa_terskel !== true)
				feil.push(`erUvanligMengde(stk, terskel)=${f.stk_paa_terskel}`);
			if (f.stk_under !== false)
				feil.push(`erUvanligMengde(stk, under)=${f.stk_under}`);
			if (f.ukjent_enhet !== false)
				feil.push("ukjent enhet klassifiseres som uvanlig (gjettet regel)");
			// Vilkår § 6-eksempelet: «Du bestiller 50 kg gulrot — bekreft».
			if (!/^Du bestiller 50 kg gulrot — bekreft/.test(f.vilkaar_eksempel))
				feil.push(
					`uvanligMengdeTekst(50 kg gulrot)=«${f.vilkaar_eksempel}» følger ikke vilkår §6-formen`,
				);
			const over = core.scenarier.over.krav;
			if (
				over.linjer.length !== 1 ||
				over.linjer[0].parti_id !== parti.K ||
				over.linjer[0].mengde !== 12 ||
				over.linjer[0].enhet !== "kg" ||
				over.total !== null
			)
				feil.push(
					`over-scenarioet gir ikke [K 12 kg]+total=null: ${JSON.stringify(over)}`,
				);
			const tot = core.scenarier.total.krav;
			if (
				tot.linjer.length !== 0 ||
				tot.total === null ||
				!(tot.total.varesum_inkl_mva >= core.total_terskel)
			)
				feil.push(
					`total-scenarioet gir ikke []+total≥${core.total_terskel}: ${JSON.stringify(tot)}`,
				);
			const und = core.scenarier.under.krav;
			if (und.linjer.length !== 0 || und.total !== null)
				feil.push(`under-scenarioet er ikke tomt: ${JSON.stringify(und)}`);
			if (feil.length > 0)
				logg("i", false, "core-reglenes retningstest", feil.join(" | "));
		}
		const fasitK = core.scenarier.over.krav.linjer[0];
		const fasitTotal = core.scenarier.total.krav.total;

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T35/T38-mønster,
		// T36-portfiksen: wildcard-bind + egen-prosess-død-abort).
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
			const port = await ledigPort(4710, 4790);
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
		// Innlogget kasse-flyt: login → kurv K(12 kg) + S(2 stk).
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

		let kurvId = null;
		for (const t of [K, S]) {
			const r = await kKari.rpc("legg_i_kurv", {
				p_parti_id: parti[t.nokkel],
				p_mengde: t.kurvMengde,
			});
			if (r.error)
				throw new Error(`legg_i_kurv ${t.nokkel}: ${r.error.message}`);
			kurvId = (r.data && r.data.kurv_id) || kurvId;
		}
		if (!kurvId) throw new Error("legg_i_kurv ga ingen kurv_id");

		// ----------------------------------------------------------
		// (i) Kassen over terskel: kontroll m/ core-fasit-tekst i K-linjen
		// (ikke forhåndsavkrysset), ingen i S-linjen, ingen total-kontroll,
		// felt-taket holder.
		// ----------------------------------------------------------
		{
			const feil = [];
			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`/checkout → status=${kasse.status}`);
			const mK = lesKasseTerskel(kasse.body, K.navn);
			const mS = lesKasseTerskel(kasse.body, S.navn);
			if (!mK) feil.push("K: linjen mangler i /checkout-HTML");
			else {
				if (!mK.harKontroll)
					feil.push("K: terskel-kontrollen (checkbox) mangler i linjen");
				if (mK.forhandsavkrysset === true)
					feil.push(
						`K: kontrollen er FORHÅNDSAVKRYSSET i rå HTML (${mK.inputTag}) — § 11 krever at kjøperen selv retter/bekrefter`,
					);
				if (mK.partiIdILinje !== parti.K)
					feil.push(
						`K: data-terskel-linje=${mK.partiIdILinje} != parti ${parti.K}`,
					);
				if (!mK.tekst || !norm(mK.tekst).includes(norm(fasitK.tekst)))
					feil.push(
						`K: kassen viser «${(mK.tekst || "").slice(0, 90)}» — mangler core-fasiten «${fasitK.tekst}» (faktisk mengde + varenavn)`,
					);
			}
			if (!mS) feil.push("S: linjen mangler i /checkout-HTML");
			else if (mS.harKontroll)
				feil.push(
					"S: under-terskel-linjen har terskel-kontroll — flyten skal være uendret",
				);
			if (lesKasseTotal(kasse.body))
				feil.push(
					"over-kurven (varesum < 5000) har total-kontroll — skal ikke utløses",
				);
			const alleTerskelInputs =
				kasse.body.match(/<input\b[^>]*data-terskel-bekreft[^>]*>/g) || [];
			if (alleTerskelInputs.length !== 1)
				feil.push(
					`${alleTerskelInputs.length} terskel-kontroller i HTML != 1 (kun K)`,
				);
			for (const tag of alleTerskelInputs) {
				if (/\schecked(=|\s|\/|>)/.test(tag))
					feil.push(`forhåndsavkrysset kontroll i rå HTML: ${tag}`);
			}
			const main = mainUtsnitt(
				kasse.body.replace(/<script[\s\S]*?<\/script>/gi, ""),
			);
			const felter = main ? tellFelter(main) : -1;
			if (felter === -1) feil.push("<main>-utsnitt ikke funnet");
			else if (felter > FELT_TAK)
				feil.push(
					`${felter} synlige skjemafelt > tak ${FELT_TAK} (T11-regresjon)`,
				);
			logg(
				"i",
				feil.length === 0,
				"kassen over terskel: kontroll m/ faktisk mengde+varenavn (core-fasit) i K-linjen, aldri forhåndsavkrysset, ingen for under-linjen, felt-tak holder",
				feil.length === 0
					? `K: «${mK.tekst.slice(0, 90)}»; S: ingen kontroll; ${tellFelter(mainUtsnitt(kasse.body.replace(/<script[\s\S]*?<\/script>/gi, "")))}/${FELT_TAK} felt`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (ii) Håndheving per linje: beginOrder/vipps-start uten bekreftelse
		// → 409 (responser printes); med → OK.
		// ----------------------------------------------------------
		const kontakt = {
			navn: "Kari Verifikasjon",
			epost: KARI,
			telefon: "99887766",
		};
		const ordreValg = {
			leveringsvalg: "henting",
			hentested: `${TESTMERKE}Hentested`,
			hente_slot: morgendagensSlotId(),
		};
		let utkastKlart = null;
		{
			const feil = [];
			const uten = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg },
				jar,
			);
			console.log(
				`[ii] beginOrder UTEN bekreftelse → ${uten.status}: ${JSON.stringify(uten.json)}`,
			);
			if (uten.status !== 409)
				feil.push(`uten bekreftelse: status=${uten.status} != 409`);
			if (!uten.json || uten.json.status !== "terskel_ikke_bekreftet")
				feil.push(
					`uten bekreftelse: status-felt=${uten.json && uten.json.status}`,
				);
			const mangler = (uten.json && uten.json.mangler) || {};
			const manglerLinjer = mangler.linjer || [];
			if (
				manglerLinjer.length !== 1 ||
				manglerLinjer[0].parti_id !== parti.K ||
				manglerLinjer[0].mengde !== 12 ||
				manglerLinjer[0].tekst !== fasitK.tekst
			)
				feil.push(
					`mangler.linjer=${JSON.stringify(manglerLinjer)} != [K 12 kg m/ core-fasit-tekst]`,
				);
			if (mangler.total !== null && mangler.total !== undefined)
				feil.push(`mangler.total=${JSON.stringify(mangler.total)} != null`);

			const med = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg, terskel_bekreftede_linjer: [parti.K] },
				jar,
			);
			if (med.status !== 200 || !med.json || med.json.status !== "utkast_klart")
				feil.push(
					`med bekreftelse: ${med.status} ${JSON.stringify(med.json || {}).slice(0, 200)}`,
				);
			else {
				utkastKlart = med.json;
				const ekko = med.json.terskel_bekreftelse;
				if (
					!ekko ||
					!Array.isArray(ekko.linjer) ||
					ekko.linjer.length !== 1 ||
					ekko.linjer[0] !== parti.K ||
					ekko.total !== false
				)
					feil.push(
						`utkast_klart ekkoer terskel_bekreftelse=${JSON.stringify(ekko)} != {linjer:[K], total:false}`,
					);
			}

			// vipps/start håndhever det samme FØR betaling:
			for (const t of [K, S]) {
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
			const utenStart = await postJson(
				base,
				"/api/vipps/start",
				{ kurv_id: kurvId, rund_opp: true, ...ordreValg },
				jar,
			);
			console.log(
				`[ii] vipps/start UTEN bekreftelse → ${utenStart.status}: ${JSON.stringify(utenStart.json)}`,
			);
			if (utenStart.status !== 409)
				feil.push(
					`vipps/start uten bekreftelse: status=${utenStart.status} != 409`,
				);
			if (!utenStart.json || utenStart.json.status !== "terskel_ikke_bekreftet")
				feil.push(
					"vipps/start uten bekreftelse: mangler terskel_ikke_bekreftet",
				);
			logg(
				"ii",
				feil.length === 0,
				"per-linje-håndheving: beginOrder og vipps/start avvist uten bekreftelse (409 m/ konkrete server-avledede mangler), utkast_klart med",
				feil.length === 0
					? "uten → 409 terskel_ikke_bekreftet [K 12 kg]; med → 200 utkast_klart m/ ekko (responser printet over)"
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (iii) Betalt ordre bærer logget bekreftelse i Postgres (per linje).
		// ----------------------------------------------------------
		{
			const feil = [];
			const førBekreft = Date.now();
			const start = await postJson(
				base,
				"/api/vipps/start",
				{
					kurv_id: kurvId,
					rund_opp: true,
					terskel_bekreftede_linjer: [parti.K],
					...ordreValg,
				},
				jar,
			);
			if (start.status !== 200 || !start.json || !start.json.videre_url)
				throw new Error(
					`/api/vipps/start med bekreftelse: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 300)}`,
				);
			const etterBekreft = Date.now();

			// kurv.terskel_bekreftelse er persistert FØR betaling (RPC-ens kilde):
			const kurvRad = await klient.query(
				"select terskel_bekreftelse from public.kurv where id = $1",
				[kurvId],
			);
			const påKurv = kurvRad.rows[0] && kurvRad.rows[0].terskel_bekreftelse;
			if (!påKurv || !påKurv.linjer || !påKurv.linjer[parti.K])
				feil.push(
					`kurv.terskel_bekreftelse mangler K-oppføring: ${JSON.stringify(påKurv)}`,
				);

			const retur = await hentRedirect(
				new URL(start.json.videre_url, base).href,
				jar,
			);
			const ordreIdM = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			const ordreId = ordreIdM ? ordreIdM[1] : null;
			if (retur.status !== 303 || !ordreId)
				throw new Error(
					`vipps-retur: status=${retur.status} location=${retur.location}`,
				);

			const ordreRad = await klient.query(
				"select id, status, terskel_bekreftelse from public.ordre where id = $1",
				[ordreId],
			);
			console.log(
				`[iii] rå ordre-rad: ${JSON.stringify(ordreRad.rows[0] || null)}`,
			);
			const ordre = ordreRad.rows[0];
			if (!ordre || ordre.status !== "betalt")
				feil.push(`ordre.status=${ordre && ordre.status} != betalt`);
			const logget = ordre && ordre.terskel_bekreftelse;
			const loggetK = logget && logget.linjer && logget.linjer[parti.K];
			if (!loggetK) feil.push("ordre.terskel_bekreftelse mangler K-linjen");
			else {
				if (loggetK.mengde !== 12 || loggetK.enhet !== "kg")
					feil.push(
						`logget mengde/enhet=${loggetK.mengde} ${loggetK.enhet} != 12 kg (DB-kurven)`,
					);
				if (loggetK.produkt_navn !== K.navn)
					feil.push(`logget produkt_navn=${loggetK.produkt_navn} != ${K.navn}`);
				const tid = Date.parse(loggetK.bekreftet_tid);
				if (!Number.isFinite(tid))
					feil.push(`bekreftet_tid «${loggetK.bekreftet_tid}» er ikke ISO-tid`);
				else if (tid < førBekreft - 5000 || tid > etterBekreft + 5000)
					feil.push(
						`bekreftet_tid ${loggetK.bekreftet_tid} utenfor bekreftelses-vinduet`,
					);
			}
			if (logget && logget.total !== null)
				feil.push(
					`ordre.terskel_bekreftelse.total=${JSON.stringify(logget.total)} != null`,
				);

			const ordrelinjer = await klient.query(
				`select ol.id, ol.linjetype, ol.terskel_bekreftet, pr.navn as produkt_navn
				   from public.ordrelinje ol
				   left join public.parti pa on pa.id = ol.parti_id
				   left join public.produkt pr on pr.id = pa.produkt_id
				  where ol.ordre_id = $1
				  order by ol.linjetype, pr.navn`,
				[ordreId],
			);
			console.log(`[iii] rå ordrelinje-rader for betalt ordre ${ordreId}:`);
			for (const rad of ordrelinjer.rows)
				console.log(`    ${JSON.stringify(rad)}`);
			const radK = ordrelinjer.rows.find((r) => r.produkt_navn === K.navn);
			const radS = ordrelinjer.rows.find((r) => r.produkt_navn === S.navn);
			if (!radK || !radK.terskel_bekreftet)
				feil.push("K-ordrelinjen bærer ikke terskel_bekreftet");
			else if (
				radK.terskel_bekreftet.mengde !== 12 ||
				radK.terskel_bekreftet.enhet !== "kg" ||
				!radK.terskel_bekreftet.bekreftet_tid
			)
				feil.push(
					`K-ordrelinjens terskel_bekreftet=${JSON.stringify(radK.terskel_bekreftet)} mangler mengde/enhet/tid`,
				);
			if (!radS) feil.push("S: ingen ordrelinje-rad");
			else if (radS.terskel_bekreftet !== null)
				feil.push(
					`S (under terskel): terskel_bekreftet=${JSON.stringify(radS.terskel_bekreftet)} != null`,
				);
			for (const rad of ordrelinjer.rows.filter(
				(r) => r.linjetype !== "vare",
			)) {
				if (rad.terskel_bekreftet !== null)
					feil.push(
						`tjenestelinje ${rad.linjetype}: terskel_bekreftet != null`,
					);
			}
			logg(
				"iii",
				feil.length === 0,
				"betalt ordre bærer logget bekreftelse i Postgres: ordre.terskel_bekreftelse + K-ordrelinjens terskel_bekreftet (bekreftet_tid i vinduet + mengde/enhet/varenavn); under-/tjenestelinjer null",
				feil.length === 0
					? "rå ordre- og ordrelinje-rader printet over"
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (ii/iii forts.) Total-terskelen: kurv D (9 × 600 kr) → kun total-
		// kontroll, 409 uten total-bekreftelse, betalt ordre logger total.
		// ----------------------------------------------------------
		{
			const feil = [];
			await ryddKurver(kKari);
			const r = await kKari.rpc("legg_i_kurv", {
				p_parti_id: parti.D,
				p_mengde: D.kurvMengde,
			});
			if (r.error) throw new Error(`legg_i_kurv D: ${r.error.message}`);
			const kurvId2 = r.data && r.data.kurv_id;
			if (!kurvId2) throw new Error("legg_i_kurv D ga ingen kurv_id");

			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`/checkout → status=${kasse.status}`);
			const mD = lesKasseTerskel(kasse.body, D.navn);
			if (mD && mD.harKontroll)
				feil.push(
					"D (under stk-terskel): per-linje-kontroll skal ikke utløses",
				);
			const total = lesKasseTotal(kasse.body);
			if (!total || !total.harKontroll)
				feil.push("total-kontrollen (data-terskel-total) mangler i kassen");
			else {
				if (total.forhandsavkrysset === true)
					feil.push(`total-kontrollen er FORHÅNDSAVKRYSSET: ${total.inputTag}`);
				if (!norm(total.tekst).includes(norm(fasitTotal.tekst)))
					feil.push(
						`total-teksten «${(total.tekst || "").slice(0, 90)}» mangler core-fasiten «${fasitTotal.tekst}»`,
					);
			}

			const uten = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg },
				jar,
			);
			console.log(
				`[ii] beginOrder total UTEN bekreftelse → ${uten.status}: ${JSON.stringify(uten.json)}`,
			);
			if (
				uten.status !== 409 ||
				!uten.json ||
				uten.json.status !== "terskel_ikke_bekreftet"
			)
				feil.push(
					`total uten bekreftelse: ${uten.status} != 409 terskel_ikke_bekreftet`,
				);
			const mangler = (uten.json && uten.json.mangler) || {};
			if ((mangler.linjer || []).length !== 0)
				feil.push(
					`total-scenarioet melder linjekrav: ${JSON.stringify(mangler.linjer)}`,
				);
			if (!mangler.total || mangler.total.tekst !== fasitTotal.tekst)
				feil.push(
					`mangler.total=${JSON.stringify(mangler.total)} != core-fasit «${fasitTotal.tekst}»`,
				);

			const med = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg, terskel_total_bekreftet: true },
				jar,
			);
			if (med.status !== 200 || !med.json || med.json.status !== "utkast_klart")
				feil.push(`total med bekreftelse: ${med.status} != 200 utkast_klart`);
			else if (med.json.terskel_bekreftelse.total !== true)
				feil.push("utkast_klart ekkoer ikke total=true");

			const resv = await kKari.rpc("reserver_for_kurv", {
				p_kurv_id: kurvId2,
				p_parti_id: parti.D,
				p_mengde: D.kurvMengde,
			});
			if (resv.error)
				throw new Error(`reserver_for_kurv D: ${resv.error.message}`);
			const utenStart = await postJson(
				base,
				"/api/vipps/start",
				{ kurv_id: kurvId2, rund_opp: true, ...ordreValg },
				jar,
			);
			console.log(
				`[ii] vipps/start total UTEN bekreftelse → ${utenStart.status}: ${JSON.stringify(utenStart.json)}`,
			);
			if (utenStart.status !== 409)
				feil.push(`vipps/start total uten: ${utenStart.status} != 409`);
			const start = await postJson(
				base,
				"/api/vipps/start",
				{
					kurv_id: kurvId2,
					rund_opp: true,
					terskel_total_bekreftet: true,
					...ordreValg,
				},
				jar,
			);
			if (start.status !== 200 || !start.json || !start.json.videre_url)
				throw new Error(
					`vipps/start total med bekreftelse: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 300)}`,
				);
			const retur = await hentRedirect(
				new URL(start.json.videre_url, base).href,
				jar,
			);
			const ordreIdM = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			if (retur.status !== 303 || !ordreIdM)
				throw new Error(`vipps-retur total: ${retur.status} ${retur.location}`);
			const ordreRad = await klient.query(
				"select status, terskel_bekreftelse from public.ordre where id = $1",
				[ordreIdM[1]],
			);
			console.log(
				`[iii] rå total-ordre-rad: ${JSON.stringify(ordreRad.rows[0] || null)}`,
			);
			const o = ordreRad.rows[0];
			const loggetTotal =
				o && o.terskel_bekreftelse && o.terskel_bekreftelse.total;
			if (!o || o.status !== "betalt") feil.push("total-ordren er ikke betalt");
			if (!loggetTotal)
				feil.push("total-ordren bærer ikke terskel_bekreftelse.total");
			else {
				if (
					Math.abs(
						Number(loggetTotal.varesum_inkl_mva) -
							Number(fasitTotal.varesum_inkl_mva),
					) > 0.005
				)
					feil.push(
						`logget varesum=${loggetTotal.varesum_inkl_mva} != core-fasit ${fasitTotal.varesum_inkl_mva}`,
					);
				if (!Number.isFinite(Date.parse(loggetTotal.bekreftet_tid)))
					feil.push(
						`total bekreftet_tid «${loggetTotal.bekreftet_tid}» er ikke ISO-tid`,
					);
			}
			if (
				o &&
				o.terskel_bekreftelse &&
				Object.keys(o.terskel_bekreftelse.linjer || {}).length !== 0
			)
				feil.push("total-ordren logger linje-bekreftelser som ikke fantes");
			logg(
				"ii",
				feil.length === 0,
				"total-terskelen: kun total-kontroll i kassen (core-fasit-tekst, aldri forhåndsavkrysset), 409 uten total-bekreftelse i begge API-er, betalt ordre logger total m/ varesum + tidsstempel",
				feil.length === 0
					? `total-ordre betalt m/ varesum ${fasitTotal.varesum_inkl_mva} (rader printet over)`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (iv) Under terskel: ingen kontroll, beginOrder uten terskel-felter
		// → utkast_klart (flyt HELT uendret).
		// ----------------------------------------------------------
		{
			const feil = [];
			await ryddKurver(kKari);
			for (const [nokkel, mengde] of [
				["K", 2],
				["S", 2],
			]) {
				const r = await kKari.rpc("legg_i_kurv", {
					p_parti_id: parti[nokkel],
					p_mengde: mengde,
				});
				if (r.error)
					throw new Error(`legg_i_kurv ${nokkel} (under): ${r.error.message}`);
			}
			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`/checkout → status=${kasse.status}`);
			if (/data-terskel/.test(kasse.body))
				feil.push("kassen viser terskel-markup for under-terskel-kurv");
			const utkast = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg },
				jar,
			);
			if (
				utkast.status !== 200 ||
				!utkast.json ||
				utkast.json.status !== "utkast_klart"
			)
				feil.push(
					`beginOrder under terskel uten terskel-felter: ${utkast.status} ${JSON.stringify(utkast.json || {}).slice(0, 200)}`,
				);
			else {
				const ekko = utkast.json.terskel_bekreftelse;
				if (!ekko || ekko.linjer.length !== 0 || ekko.total !== false)
					feil.push(
						`under-terskel-utkastet ekkoer ${JSON.stringify(ekko)} != tomt`,
					);
			}
			logg(
				"iv",
				feil.length === 0,
				"under terskel: ingen kontroll i kassen, beginOrder uten terskel-felter → utkast_klart (flyt uendret)",
				feil.length === 0
					? "2 kg + 2 stk → 200 utkast_klart uten ekstra steg"
					: feil.join(" | "),
			);
			await ryddKurver(kKari);
		}

		// ----------------------------------------------------------
		// (v) §16-strukturen består: BestillingsSeksjon fra TS-kilden med det
		// EKTE ordreutkastet fra (ii) — ingenting mellom blokk og knapp,
		// ingen terskel-markup, 0 felt.
		// ----------------------------------------------------------
		{
			const feil = [];
			if (!utkastKlart) {
				feil.push("ingen utkast_klart-respons fra (ii) å rendre med");
			} else {
				const rendret = rendreBestillingsSeksjon({
					utkast: utkastKlart.utkast,
					leveringsvalg: "henting",
					leveringssted: `${TESTMERKE}Hentested`,
					avvik_entries: [],
				});
				if (rendret.feil) feil.push(rendret.feil);
				else {
					const analyse = analyserSeksjon(rendret.html);
					feil.push(...analyse.feil);
					if (
						analyse.knappTekst &&
						!analyse.knappTekst.includes("Bestill med betalingsplikt")
					)
						feil.push(
							`knappeteksten «${analyse.knappTekst}» mangler betalingsplikt-merkingen`,
						);
				}
			}
			logg(
				"v",
				feil.length === 0,
				"§16-strukturen består (T36): opplysningsblokk → knapp uten noe imellom, ingen terskel-markup i seksjonen, 0 skjemafelt",
				feil.length === 0
					? "rendret fra TS-kilden med ekte ordreutkast"
					: feil.join(" | "),
			);
		}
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
		// (r) opprydding: testordre/kurver/varer slettes; tall == baseline.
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
		console.error("verify-WEB-T37: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T37 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
