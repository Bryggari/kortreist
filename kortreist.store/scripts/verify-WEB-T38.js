#!/usr/bin/env node
/**
 * verify-WEB-T38.js — selv-verifisering for WEB-T38 (klasse-2-aksept per
 * vare i kjøpsflyt; juridisk funn #17 / notat N2).
 *
 * Rettsgrunnlag (forbrukerkjøpsloven LOV-2002-06-21-34 — lovtekst LEST fra
 * kanonisk speil av lovdata.no/pro, canonical hash
 * sha256:bfe902da7c2978587ba104a521c95602acbe33f5f74fa2605d3bed2628621ace):
 *   § 15 (2)  tingen skal svare til de alminnelige kravene i tredje/fjerde
 *             ledd «med mindre forbrukeren ved inngåelsen av avtalen ble
 *             spesielt opplyst om at en bestemt egenskap ved tingen ville
 *             avvike fra disse kravene, og uttrykkelig og særskilt
 *             aksepterte dette avviket»;
 *   § 16 (1) a  ellers foreligger mangel — generelle vilkår er ikke nok
 *             (N2 pkt. 3): avviket vises og aksepteres PER VARE, og
 *             aksepten logges på ordrelinjen (0031) som bevis.
 *
 * Avviksklassene er kanonisk B/E (0009 Del D + core kanoniskKlasse);
 * A/1_kurant er ordinær vare med UENDRET kjøpsflyt. Avvikstekst-kilden er
 * parti.rescue_story, ellers core AVVIK_KLASSEBESKRIVELSE (avviksTekst).
 *
 * Alt måles på RÅ HTML (uten JS-kjøring) og faktiske Postgres-rader; ALLE
 * tekst-fasiter kommer fra core-funksjonene kjørt fra TS-kilden på samme
 * DB-rader (T35/T40-mønsteret — logikken dupliseres aldri her).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  core eksporterer erAvviksklasse/avviksTekst/
 *        AVVIK_KLASSEBESKRIVELSE; lesemodellen bærer rescue_story;
 *        CheckoutLinje bærer avvik/kvalitetsklasse; vare-siden rendrer
 *        data-avvik FØR kjøpshandlingen; CheckoutSkjema har aksept-
 *        kontrollen (checkbox, data-avvik-aksept, ALDRI defaultChecked,
 *        ≥44px-rad) og sender aksepterte_avvik i begge steg; lib/ordre
 *        validerer + avviser (avvik_ikke_akseptert); /api/vipps/start
 *        håndhever + persisterer kurv.avvik_aksept; 0031 har begge
 *        kolonnene + RPC-insert med avvik_akseptert og UENDRET
 *        0007-signatur (mobil-kanalen) uten hard håndheving i RPC.
 *  (i)   PRODUKTSIDE  E-testvare (rescue_story) viser det KONKRETE avviket
 *        (eksakt DB-tekst) i rå curl-HTML FØR kjøpsmarkøren; B-testvare
 *        (rescue_story null) viser klassebeskrivelsen (core-fasit);
 *        A-testvare har INGEN data-avvik-blokk.
 *  (ii)  KASSE  kurv med E+B+A: /checkout-HTML har aksept-kontroll
 *        (checkbox + avvikstekst) i E- og B-linjens segment, INGEN i
 *        A-linjens; INGEN kontroll er forhåndsavkrysset i rå HTML; felt-
 *        taket (≤8 synlige skjemafelt, T11) holder fortsatt.
 *  (iii) BEGINORDER  POST /api/ordre UTEN aksept → 409 avvik_ikke_akseptert
 *        med konkrete mangler (responsen printes); med KUN E akseptert →
 *        fortsatt 409 (B mangler); med BEGGE → 200 utkast_klart som ekkoer
 *        server-bekreftet aksepterte_avvik.
 *  (iv)  ORDRELINJE-LOGG  /api/vipps/start UTEN aksept → 409 (responsen
 *        printes); MED aksept → betalt ordre (T12-flyten); ordrelinje-
 *        radene i Postgres: E- og B-linjen bærer avvik_akseptert jsonb med
 *        akseptert_tid (ISO i test-vinduet) + avvik == core-fasit +
 *        kvalitetsklasse; A-linje og tjenestelinjer null. Radene printes.
 *  (v)   KLASSE-A UENDRET  kurv med KUN A-vare: /checkout-HTML har ingen
 *        aksept-kontroll, og beginOrder UTEN aksepterte_avvik → utkast_klart.
 *  (r)   OPPRYDDING  testordre/kurver/varer slettet i finally; produkt/
 *        parti/produsent + ordre/kurv tilbake til baseline (seed: 130).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Testbruker: kari@kunde.no med LOKAL_TEST_PASSORD (lokal fixture) — ev.
 * KORTREIST_TEST_PASSORD i env overstyrer. Credentials logges aldri.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T38.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB og ha T38-koden.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const TESTMERKE = "VERIFY-T38-";
const FELT_TAK = 8; // hardt tak (§8.1: 7–8 felt) — aksept-kontrollen må ikke velte det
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
		"[verify-WEB-T38] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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
// HTTP-hjelpere (T35/T12-mønsteret): curl for anon-HTML, fetch+jar for sesjon.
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

/** Produktsidens avviksblokk: posisjon, kanonisk klasse og synlig tekst. */
function lesAvviksBlokk(html) {
	const attr = html.match(/data-avvik="([^"]*)"/);
	if (!attr) return null;
	const start = attr.index;
	const sluttRel = html.slice(start).indexOf("</div>");
	const blokk = html.slice(
		start,
		sluttRel === -1 ? start + 3000 : start + sluttRel,
	);
	const tekst = blokk
		.replace(/^[^>]*>/, "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, "")
		.replace(/\s+/g, " ")
		.trim();
	return { posisjon: start, klasse: attr[1], tekst };
}

/** Kjøpsmarkør (T40-mønsteret): første kjøpshandling i HTML-strengen. */
function kjopsMarkorPosisjon(html) {
	const kandidater = ["Hurtigkjøp med", "Legg i kurv", ">Utsolgt<"];
	const treff = kandidater
		.map((k) => ({ k, i: html.indexOf(k) }))
		.filter((t) => t.i !== -1);
	if (treff.length === 0) return null;
	treff.sort((x, y) => x.i - y.i);
	return treff[0];
}

/** <main>-utsnitt (T11-mønsteret). */
function mainUtsnitt(html) {
	const start = html.indexOf("<main");
	const slutt = html.indexOf("</main>");
	if (start === -1 || slutt === -1) return null;
	return html.slice(start, slutt);
}

/** Synlige skjemafelt i HTML-utsnitt (input/select/textarea minus hidden) —
 *  NØYAKTIG samme telling som verify-WEB-T11 (felt-taket). */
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

/** Kassens per-linje-segment for et produktnavn: aksept-kontrollen
 *  (input[data-avvik-aksept]), forhåndsavkryssing og synlig avvikstekst. */
function lesKasseAvvik(html, produktNavn) {
	const segmenter = html.split("<li");
	for (const seg of segmenter) {
		if (!seg.includes(produktNavn)) continue;
		const inputM = seg.match(/<input\b[^>]*data-avvik-aksept[^>]*>/);
		const blokkM = seg.match(/data-avvik-linje="([^"]+)"/);
		let tekst = null;
		if (blokkM) {
			const fra = seg.indexOf(blokkM[0]);
			const til = seg.indexOf("</label>", fra);
			tekst = seg
				.slice(fra, til === -1 ? fra + 3000 : til)
				.replace(/<!--[\s\S]*?-->/g, "")
				.replace(/<[^>]+>/g, " ")
				.replace(/\s+/g, " ")
				.trim();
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

// ------------------------------------------------------------------
// Core fra TS-kilden (T35/T40-mønster): avviksTekst/erAvviksklasse kjøres på
// DB-radene — fasiten er ALLTID core selv, aldri en replika her.
// ------------------------------------------------------------------
function kjørCoreAvvik(rader) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t38-"));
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
	const domeneSti = path
		.join(ROT, "packages", "core", "domene.ts")
		.replace(/\\/g, "/");
	const harness = `
import {
  AVVIK_KLASSEBESKRIVELSE,
  avviksTekst,
  erAvviksklasse,
  kanoniskKlasse,
  klasseEtikett,
} from ${JSON.stringify(domeneSti)};
const rader = JSON.parse(process.env.T38_RADER || "[]");
const ut = {
  beskrivelse: AVVIK_KLASSEBESKRIVELSE,
  // Retningstest av reglene (klasse → aksept-krav):
  funksjon: {
    a_er_avvik: erAvviksklasse("A"),
    kurant_er_avvik: erAvviksklasse("1_kurant"),
    b_er_avvik: erAvviksklasse("B"),
    e_er_avvik: erAvviksklasse("E"),
    ukurant_er_avvik: erAvviksklasse("2_ukurant"),
    a_tekst: avviksTekst({ kvalitetsklasse: "A", rescue_story: "skal ignoreres" }),
    b_uten_story: avviksTekst({ kvalitetsklasse: "B", rescue_story: null }),
    e_med_story: avviksTekst({ kvalitetsklasse: "E", rescue_story: "konkret grunn" }),
  },
  // Rad-form for de innsendte parti-radene (fasit mot HTML + ordrelinje):
  rader: rader.map((r) => ({
    id: r.id,
    kanonisk: kanoniskKlasse(r.kvalitetsklasse),
    etikett: klasseEtikett(r.kvalitetsklasse),
    avvik: avviksTekst({
      kvalitetsklasse: r.kvalitetsklasse,
      rescue_story: r.rescue_story,
    }),
  })),
};
console.log("__T38__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T38_RADER: JSON.stringify(rader) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T38__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `core-avviksregler kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return { data: JSON.parse(m[1]) };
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

	const domene = les("packages/core/domene.ts");
	if (!domene) feil.push("packages/core/domene.ts mangler");
	else {
		const kode = utenKommentarer(domene);
		for (const navn of [
			"export function erAvviksklasse",
			"export const AVVIK_KLASSEBESKRIVELSE",
			"export function avviksTekst",
			"export type AvvikAksept",
		]) {
			if (!kode.includes(navn)) feil.push(`domene.ts: mangler «${navn}»`);
		}
		if (!/rescue_story\?:\s*PartiRad\["rescue_story"\]/.test(kode))
			feil.push("domene.ts: Parti-typen bærer ikke rescue_story");
	}

	const lesemodell = les("packages/core/lesemodell.ts");
	if (!lesemodell) feil.push("packages/core/lesemodell.ts mangler");
	else if (!/rescue_story:\s*r\.rescue_story/.test(utenKommentarer(lesemodell)))
		feil.push("lesemodell.ts: tilParti mapper ikke rescue_story");

	const ordre = les("packages/core/ordre.ts");
	if (!ordre) feil.push("packages/core/ordre.ts mangler");
	else {
		const kode = utenKommentarer(ordre);
		if (!/avvik\?:\s*string\s*\|\s*null/.test(kode))
			feil.push("ordre.ts: CheckoutLinje bærer ikke avvik");
		if (!/kvalitetsklasse\?:\s*Kvalitetsklasse/.test(kode))
			feil.push("ordre.ts: CheckoutLinje bærer ikke kvalitetsklasse");
		if (!/avvik:\s*avviksTekst\(/.test(kode))
			feil.push("ordre.ts: tilCheckoutLinjer avleder ikke avvik i core");
	}

	const side = les("apps/web/src/app/vare/[parti_id]/page.tsx");
	if (!side) feil.push("vare/[parti_id]/page.tsx mangler");
	else {
		const kode = utenKommentarer(side);
		if (!/avviksTekst\(/.test(kode))
			feil.push("vare-siden avleder ikke avviket via core avviksTekst");
		const blokk = kode.indexOf("data-avvik");
		const vipps = kode.indexOf("<VippsExpress");
		const kurv = kode.indexOf("<LeggIKurv");
		if (blokk === -1) feil.push("vare-siden mangler data-avvik-blokken");
		if (blokk !== -1 && vipps !== -1 && blokk > vipps)
			feil.push("kilden: avviksblokken står ETTER VippsExpress");
		if (blokk !== -1 && kurv !== -1 && blokk > kurv)
			feil.push("kilden: avviksblokken står ETTER LeggIKurv");
	}

	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (!skjema) feil.push("CheckoutSkjema.tsx mangler");
	else {
		const kode = utenKommentarer(skjema);
		if (!/data-avvik-aksept/.test(kode))
			feil.push("CheckoutSkjema: aksept-kontrollen mangler data-avvik-aksept");
		if (!/type="checkbox"[\s\S]{0,400}data-avvik-aksept/.test(kode))
			feil.push("CheckoutSkjema: aksept-kontrollen er ikke en checkbox");
		if (/defaultChecked/.test(kode))
			feil.push("CheckoutSkjema: defaultChecked funnet (forhåndsavkryssing)");
		if (!/min-h-\[44px\][^"]*"[\s\S]{0,600}data-avvik-aksept/.test(kode))
			feil.push("CheckoutSkjema: aksept-raden mangler ≥44px touch-mål");
		const sendinger = (kode.match(/aksepterte_avvik/g) || []).length;
		if (sendinger < 2)
			feil.push(
				`CheckoutSkjema: aksepterte_avvik i ${sendinger} av ≥2 kall (beginOrder + vipps/start)`,
			);
		if (!/data-avvik-akseptert/.test(kode))
			feil.push(
				"CheckoutSkjema: betalingssteget viser ikke det aksepterte avviket",
			);
	}

	const libOrdre = les("apps/web/src/lib/ordre.ts");
	if (!libOrdre) feil.push("web lib/ordre.ts mangler");
	else {
		const kode = utenKommentarer(libOrdre);
		if (!/aksepterte_avvik:\s*z\.array\(z\.uuid\(\)\)/.test(kode))
			feil.push("lib/ordre: zod-skjemaet validerer ikke aksepterte_avvik");
		if (!/"avvik_ikke_akseptert"/.test(kode))
			feil.push("lib/ordre: beginOrder mangler avvik_ikke_akseptert-status");
	}

	const apiOrdre = les("apps/web/src/app/api/ordre/route.ts");
	if (!apiOrdre) feil.push("api/ordre/route.ts mangler");
	else if (!/case "avvik_ikke_akseptert"/.test(utenKommentarer(apiOrdre)))
		feil.push("api/ordre: håndterer ikke avvik_ikke_akseptert (409)");

	const vippsStart = les("apps/web/src/app/api/vipps/start/route.ts");
	if (!vippsStart) feil.push("api/vipps/start/route.ts mangler");
	else {
		const kode = utenKommentarer(vippsStart);
		if (!/aksepterte_avvik:\s*z\.array\(z\.uuid\(\)\)/.test(kode))
			feil.push("vipps/start: StartSkjema validerer ikke aksepterte_avvik");
		if (!/avvik_ikke_akseptert/.test(kode))
			feil.push("vipps/start: håndhever ikke aksept før betaling");
		if (!/avvik_aksept:\s*avvikAksept/.test(kode))
			feil.push("vipps/start: persisterer ikke kurv.avvik_aksept");
	}

	const migrasjon = les("supabase/migrations/0031_ordrelinje_avvik_aksept.sql");
	if (!migrasjon) feil.push("0031_ordrelinje_avvik_aksept.sql mangler");
	else {
		const kode = utenKommentarer(migrasjon);
		if (
			!/alter table public\.kurv\s+add column if not exists avvik_aksept jsonb/.test(
				kode,
			)
		)
			feil.push("0031: mangler kurv.avvik_aksept-kolonnen");
		if (
			!/alter table public\.ordrelinje\s+add column if not exists avvik_akseptert jsonb/.test(
				kode,
			)
		)
			feil.push("0031: mangler ordrelinje.avvik_akseptert-kolonnen");
		// RPC-signaturen skal være UENDRET fra 0007 (mobil-kanalen).
		const sig = kode.match(
			/create or replace function public\.ordre_betalt_hendelse_b\(([\s\S]*?)\)\s*returns json/,
		);
		if (!sig) feil.push("0031: redefinerer ikke ordre_betalt_hendelse_b");
		else {
			const params = sig[1].replace(/\s+/g, " ").trim();
			const forventet =
				"p_kurv_id uuid, p_vipps_ref text, p_leveringsgebyr numeric default 49.00, p_avrund_oppover boolean default true, p_provisjonsats numeric default 0.10";
			if (params !== forventet)
				feil.push(
					`0031: RPC-signatur endret («${params}» != 0007-signaturen) — bryter mobil-kanalen`,
				);
		}
		if (
			!/insert into public\.ordrelinje \([\s\S]*?avvik_akseptert[\s\S]*?\)/.test(
				kode,
			)
		)
			feil.push("0031: vare-insert logger ikke avvik_akseptert");
		if (!/kvalitetsklasse in \('B', 'E', '2_ukurant'\)/.test(kode))
			feil.push("0031: avviksklasse-betingelsen (B/E/2_ukurant) mangler");
		if (/raise exception[^;]*avvik/i.test(kode))
			feil.push(
				"0031: RPC-en håndhever aksept hardt — bryter mobil-kanalens bakoverkompatibilitet",
			);
	}

	logg(
		"s",
		feil.length === 0,
		"core-eksporter + avviksblokk FØR kjøp + aksept-kontroll (checkbox, aldri forhåndsavkrysset, 44px) + håndheving i beginOrder/vipps-start + 0031 (kolonner/RPC uendret signatur, logging uten RPC-håndheving)",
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

	// kurv-tellingen holder åpne TOMME kurver utenfor: i den delte lokale
	// stacken skaper parallelle spor (mobil-løpet, T40-presedens) transiente
	// tomme kurver for testbrukeren mellom baseline-snapshotet og oppryddingen
	// — de bærer ingen testdata og er ikke denne kjøringens ansvar. Egne
	// lekkasjer fanges fortsatt: alle kurver MED linjer (og bestilte) telles,
	// og ryddTestdata sletter alle kurver som refererer testpartiene.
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

	// Pre-/post-rydding (T35-mønsteret): testordre → testkurver → testvarer.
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
			`[verify-WEB-T38] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Testdata: egen produsent + tre varer som dekker regelen:
		//   E = klasse E MED rescue_story (det konkrete avviket fra DB)
		//   B = klasse B UTEN rescue_story (klassebeskrivelse-fallback)
		//   A = klasse A (ordinær — INGEN avviksblokk/aksept, uendret flyt)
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
				[brukerId, `${TESTMERKE}Avviksgården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		const RESCUE_E =
			"Krokete og ujevn størrelse etter sen høsting — fullt spiselig.";
		const testvarer = [
			{
				nokkel: "E",
				navn: `${TESTMERKE}reddet-gulrot`,
				kvalitetsklasse: "E",
				rescue_story: RESCUE_E,
			},
			{
				nokkel: "B",
				navn: `${TESTMERKE}ukurant-eple`,
				kvalitetsklasse: "B",
				rescue_story: null,
			},
			{
				nokkel: "A",
				navn: `${TESTMERKE}prima-paere`,
				kvalitetsklasse: "A",
				rescue_story: null,
			},
		];
		const parti = {};
		for (const t of testvarer) {
			const produkt = (
				await klient.query(
					`insert into public.produkt
					   (produsent_id, navn, kategori, enhet, allergener)
					 values ($1, $2, 'gronnsaker', 'stk', $3) returning id`,
					[produsent.id, t.navn, ["ingen"]],
				)
			).rows[0];
			t.produktId = produkt.id;
			const rad = (
				await klient.query(
					`insert into public.parti
					   (produkt_id, kvalitetsklasse, rescue_story, mengde_tilgjengelig,
					    selger_av_rekord, sporings_id, status, pris_grunnlag, hentested)
					 values ($1, $2, $3, 8, 'produsent', $4, 'pakket', 10, $5)
					 returning id, kvalitetsklasse, rescue_story`,
					[
						produkt.id,
						t.kvalitetsklasse,
						t.rescue_story,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						`${TESTMERKE}Hentested`,
					],
				)
			).rows[0];
			parti[t.nokkel] = rad.id;
			t.dbKlasse = rad.kvalitetsklasse;
			t.dbRescue = rad.rescue_story;
		}
		console.log(
			`[setup] ${TESTMERKE}Avviksgården med 3 pakkede partier: E (rescue_story), B (uten story), A (ordinær)`,
		);

		// ----------------------------------------------------------
		// Core-fasit fra TS-kilden (avviksTekst på de FAKTISKE DB-radene).
		// ----------------------------------------------------------
		const dbRader = (
			await klient.query(
				`select id, kvalitetsklasse, rescue_story from public.parti
				  where sporings_id like $1`,
				[`${TESTMERKE}%`],
			)
		).rows;
		const coreRes = kjørCoreAvvik(dbRader);
		if (coreRes.feil) {
			logg(
				"i",
				false,
				"core-avviksregler kjørbare fra TS-kilden",
				coreRes.feil,
			);
			throw new Error("uten core-fasit kan ingen runtime-krav måles");
		}
		const core = coreRes.data;
		const corePerParti = new Map(core.rader.map((r) => [r.id, r]));
		const fasit = {};
		for (const t of testvarer)
			fasit[t.nokkel] = corePerParti.get(parti[t.nokkel]);

		// Retningstest av core-reglene (klasse → aksept-krav):
		{
			const f = core.funksjon;
			const feil = [];
			if (f.a_er_avvik !== false)
				feil.push(`erAvviksklasse("A")=${f.a_er_avvik}`);
			if (f.kurant_er_avvik !== false)
				feil.push(`erAvviksklasse("1_kurant")=${f.kurant_er_avvik}`);
			if (f.b_er_avvik !== true)
				feil.push(`erAvviksklasse("B")=${f.b_er_avvik}`);
			if (f.e_er_avvik !== true)
				feil.push(`erAvviksklasse("E")=${f.e_er_avvik}`);
			if (f.ukurant_er_avvik !== true)
				feil.push(`erAvviksklasse("2_ukurant")=${f.ukurant_er_avvik}`);
			if (f.a_tekst !== null)
				feil.push(`avviksTekst(A)=${JSON.stringify(f.a_tekst)} != null`);
			if (f.b_uten_story !== core.beskrivelse.B)
				feil.push("avviksTekst(B uten story) != AVVIK_KLASSEBESKRIVELSE.B");
			if (f.e_med_story !== "konkret grunn")
				feil.push("avviksTekst(E med story) != rescue_story");
			if (feil.length > 0)
				logg("i", false, "core-reglenes retningstest", feil.join(" | "));
		}
		// Fasit-forventninger for testvarene:
		if (
			fasit.E.avvik !== RESCUE_E ||
			fasit.B.avvik !== core.beskrivelse.B ||
			fasit.A.avvik !== null
		) {
			logg(
				"i",
				false,
				"fasit-avledning",
				`E=${JSON.stringify(fasit.E.avvik)} B=${JSON.stringify(fasit.B.avvik)} A=${JSON.stringify(fasit.A.avvik)}`,
			);
		}

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T35/T40-mønster).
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
			const port = await ledigPort(4520, 4590);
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
		// (i) Produktsidene: rå curl-HTML for E, B og A.
		// ----------------------------------------------------------
		{
			const feil = [];
			const målt = {};
			for (const t of testvarer) {
				const res = curl(`${base}/vare/${parti[t.nokkel]}`);
				if (!res.ok) {
					feil.push(`/vare/${parti[t.nokkel]} → status=${res.status}`);
					continue;
				}
				målt[t.nokkel] = {
					blokk: lesAvviksBlokk(res.body),
					kjop: kjopsMarkorPosisjon(res.body),
				};
			}
			const sjekkAvvikSide = (nokkel) => {
				const m = målt[nokkel];
				const f = fasit[nokkel];
				if (!m) return;
				if (!m.blokk) {
					feil.push(`${nokkel}: data-avvik-blokken mangler på produktsiden`);
					return;
				}
				if (m.blokk.klasse !== f.kanonisk)
					feil.push(`${nokkel}: data-avvik=${m.blokk.klasse} != ${f.kanonisk}`);
				if (!m.blokk.tekst.includes(f.avvik))
					feil.push(
						`${nokkel}: HTML-teksten «${m.blokk.tekst.slice(0, 90)}…» mangler det konkrete avviket «${f.avvik.slice(0, 60)}»`,
					);
				if (!m.blokk.tekst.includes(f.etikett))
					feil.push(`${nokkel}: klasse-etiketten «${f.etikett}» mangler`);
				if (!m.kjop) feil.push(`${nokkel}: ingen kjøpsmarkør i HTML`);
				if (m.blokk && m.kjop && !(m.blokk.posisjon < m.kjop.i))
					feil.push(
						`${nokkel}: avviksblokken (pos ${m.blokk.posisjon}) står ETTER kjøpsmarkøren «${m.kjop.k}» (pos ${m.kjop.i}) — § 15 (2) krever opplysning før avtale`,
					);
			};
			sjekkAvvikSide("E");
			sjekkAvvikSide("B");
			if (målt.A && målt.A.blokk)
				feil.push(
					`A: ordinær klasse A har data-avvik-blokk («${målt.A.blokk.tekst.slice(0, 60)}») — skal ikke merkes`,
				);
			logg(
				"i",
				feil.length === 0,
				"produktside (rå curl-HTML): konkret avvik for E (rescue_story) og B (klassebeskrivelse) FØR kjøpsmarkør; A umerket",
				feil.length === 0
					? `E: «${målt.E.blokk.tekst.slice(0, 80)}…» (pos ${målt.E.blokk.posisjon} < kjøp ${målt.E.kjop.i}); B: «${målt.B.blokk.tekst.slice(0, 70)}…»; A: ingen blokk`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// Innlogget kasse-flyt: login → kurv med E+B+A.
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
		for (const t of testvarer) {
			const r = await kKari.rpc("legg_i_kurv", {
				p_parti_id: parti[t.nokkel],
				p_mengde: 1,
			});
			if (r.error)
				throw new Error(`legg_i_kurv ${t.nokkel}: ${r.error.message}`);
			kurvId = (r.data && r.data.kurv_id) || kurvId;
		}
		if (!kurvId) throw new Error("legg_i_kurv ga ingen kurv_id");

		// ----------------------------------------------------------
		// (ii) Kassen: aksept-kontroll per avvikslinje, aldri forhåndsavkrysset,
		// felt-taket holder.
		// ----------------------------------------------------------
		{
			const feil = [];
			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`/checkout → status=${kasse.status}`);
			const E = lesKasseAvvik(kasse.body, testvarer[0].navn);
			const B = lesKasseAvvik(kasse.body, testvarer[1].navn);
			const A = lesKasseAvvik(kasse.body, testvarer[2].navn);
			for (const [nokkel, m] of [
				["E", E],
				["B", B],
			]) {
				const f = fasit[nokkel];
				if (!m) {
					feil.push(`${nokkel}: linjen mangler i /checkout-HTML`);
					continue;
				}
				if (!m.harKontroll)
					feil.push(`${nokkel}: aksept-kontrollen (checkbox) mangler i linjen`);
				if (m.forhandsavkrysset === true)
					feil.push(
						`${nokkel}: aksept-kontrollen er FORHÅNDSAVKRYSSET i rå HTML (${m.inputTag}) — § 15 (2) krever uttrykkelig aksept`,
					);
				if (m.partiIdILinje !== parti[nokkel])
					feil.push(
						`${nokkel}: data-avvik-linje=${m.partiIdILinje} != parti ${parti[nokkel]}`,
					);
				if (!m.tekst || !m.tekst.includes(f.avvik))
					feil.push(
						`${nokkel}: avviksteksten i kassen («${(m.tekst || "").slice(0, 80)}») mangler core-fasiten`,
					);
			}
			if (!A) feil.push("A: linjen mangler i /checkout-HTML");
			else if (A.harKontroll)
				feil.push(
					"A: ordinær klasse A har aksept-kontroll — flyten skal være uendret",
				);
			// Ikke forhåndsavkrysset GLOBALT: ingen avvik-checkbox med checked.
			const alleAvvikInputs =
				kasse.body.match(/<input\b[^>]*data-avvik-aksept[^>]*>/g) || [];
			if (alleAvvikInputs.length !== 2)
				feil.push(
					`${alleAvvikInputs.length} aksept-kontroller i HTML != 2 (E+B)`,
				);
			for (const tag of alleAvvikInputs) {
				if (/\schecked(=|\s|\/|>)/.test(tag))
					feil.push(`forhåndsavkrysset kontroll i rå HTML: ${tag}`);
			}
			// Felt-taket (T11-tellingen) holder med aksept-kontrollene:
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
				"ii",
				feil.length === 0,
				"kassen: aksept-kontroll m/ konkret avvik per E- og B-linje, ingen for A, ingen forhåndsavkrysset, felt-tak holder",
				feil.length === 0
					? `E: «${E.tekst.slice(0, 70)}…»; B: «${B.tekst.slice(0, 60)}…»; A: ingen kontroll; ${felter}/${FELT_TAK} felt`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (iii) beginOrder: uten aksept → 409; delvis → 409; med alle → 200.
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
		{
			const feil = [];
			const uten = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg },
				jar,
			);
			console.log(
				`[iii] beginOrder UTEN aksept → ${uten.status}: ${JSON.stringify(uten.json)}`,
			);
			if (uten.status !== 409)
				feil.push(`uten aksept: status=${uten.status} != 409`);
			if (!uten.json || uten.json.status !== "avvik_ikke_akseptert")
				feil.push(`uten aksept: status-felt=${uten.json && uten.json.status}`);
			const manglerIds = ((uten.json && uten.json.mangler) || []).map(
				(m) => m.parti_id,
			);
			if (!manglerIds.includes(parti.E) || !manglerIds.includes(parti.B))
				feil.push(`mangler-listen ${JSON.stringify(manglerIds)} != [E, B]`);
			if (manglerIds.includes(parti.A))
				feil.push("klasse A-linjen kreves akseptert — skal ikke skje");
			const manglerTekster = ((uten.json && uten.json.mangler) || []).map(
				(m) => m.avvik,
			);
			if (
				!manglerTekster.includes(fasit.E.avvik) ||
				!manglerTekster.includes(fasit.B.avvik)
			)
				feil.push("mangler-listen bærer ikke de konkrete avvikstekstene");

			const delvis = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg, aksepterte_avvik: [parti.E] },
				jar,
			);
			console.log(
				`[iii] beginOrder med KUN E akseptert → ${delvis.status}: ${JSON.stringify(delvis.json && delvis.json.mangler)}`,
			);
			if (delvis.status !== 409)
				feil.push(`delvis aksept: status=${delvis.status} != 409`);
			const delvisIds = ((delvis.json && delvis.json.mangler) || []).map(
				(m) => m.parti_id,
			);
			if (!(delvisIds.length === 1 && delvisIds[0] === parti.B))
				feil.push(`delvis aksept: mangler=${JSON.stringify(delvisIds)} != [B]`);

			const med = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...ordreValg, aksepterte_avvik: [parti.E, parti.B] },
				jar,
			);
			if (med.status !== 200 || !med.json || med.json.status !== "utkast_klart")
				feil.push(
					`med aksept: ${med.status} ${JSON.stringify(med.json || {}).slice(0, 200)}`,
				);
			else {
				const ekko = med.json.aksepterte_avvik || [];
				if (
					!(
						ekko.length === 2 &&
						ekko.includes(parti.E) &&
						ekko.includes(parti.B)
					)
				)
					feil.push(`utkast_klart ekkoer ${JSON.stringify(ekko)} != [E, B]`);
				const varelinjer = (med.json.utkast.linjer || []).filter(
					(l) => l.linjetype === "vare",
				);
				if (varelinjer.length !== 3)
					feil.push(`${varelinjer.length} varelinjer i utkastet != 3`);
			}
			logg(
				"iii",
				feil.length === 0,
				"beginOrder: avvist uten aksept (409 m/ konkrete mangler), avvist ved delvis aksept, utkast_klart med uttrykkelig aksept for begge",
				feil.length === 0
					? "uten → 409 avvik_ikke_akseptert [E,B]; kun E → 409 [B]; begge → 200 utkast_klart (responser printet over)"
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (iv) vipps/start uten aksept → 409; med → betalt ordre → ordrelinje-
		// raden bærer logget aksept (tidsstempel + avvikstekst).
		// ----------------------------------------------------------
		{
			const feil = [];
			for (const t of testvarer) {
				const res = await kKari.rpc("reserver_for_kurv", {
					p_kurv_id: kurvId,
					p_parti_id: parti[t.nokkel],
					p_mengde: 1,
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
				`[iv] vipps/start UTEN aksept → ${utenStart.status}: ${JSON.stringify(utenStart.json)}`,
			);
			if (utenStart.status !== 409)
				feil.push(`vipps/start uten aksept: status=${utenStart.status} != 409`);
			if (!utenStart.json || utenStart.json.status !== "avvik_ikke_akseptert")
				feil.push("vipps/start uten aksept: mangler avvik_ikke_akseptert");

			const førAksept = Date.now();
			const start = await postJson(
				base,
				"/api/vipps/start",
				{
					kurv_id: kurvId,
					rund_opp: true,
					aksepterte_avvik: [parti.E, parti.B],
					...ordreValg,
				},
				jar,
			);
			if (start.status !== 200 || !start.json || !start.json.videre_url)
				throw new Error(
					`/api/vipps/start med aksept: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 300)}`,
				);
			const etterAksept = Date.now();

			// kurv.avvik_aksept er persistert FØR betaling (RPC-ens kilde):
			const kurvRad = await klient.query(
				"select avvik_aksept from public.kurv where id = $1",
				[kurvId],
			);
			const aksept = kurvRad.rows[0] && kurvRad.rows[0].avvik_aksept;
			if (!aksept || !aksept[parti.E] || !aksept[parti.B])
				feil.push(
					`kurv.avvik_aksept mangler E/B-oppføringer: ${JSON.stringify(aksept)}`,
				);
			if (aksept && aksept[parti.A])
				feil.push("kurv.avvik_aksept har oppføring for klasse A");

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

			const ordrelinjer = await klient.query(
				`select ol.id, ol.linjetype, ol.avvik_akseptert, pr.navn as produkt_navn,
				        pa.kvalitetsklasse, o.status as ordre_status
				   from public.ordrelinje ol
				   join public.ordre o on o.id = ol.ordre_id
				   left join public.parti pa on pa.id = ol.parti_id
				   left join public.produkt pr on pr.id = pa.produkt_id
				  where ol.ordre_id = $1
				  order by ol.linjetype, pr.navn`,
				[ordreId],
			);
			console.log(`[iv] rå ordrelinje-rader for betalt ordre ${ordreId}:`);
			for (const rad of ordrelinjer.rows) {
				console.log(
					`    ${JSON.stringify({ id: rad.id, linjetype: rad.linjetype, produkt: rad.produkt_navn, kvalitetsklasse: rad.kvalitetsklasse, avvik_akseptert: rad.avvik_akseptert, ordre_status: rad.ordre_status })}`,
				);
			}
			const rader = ordrelinjer.rows;
			if (rader.length === 0 || rader[0].ordre_status !== "betalt")
				feil.push(
					`ordre.status=${rader[0] && rader[0].ordre_status} != betalt`,
				);
			for (const nokkel of ["E", "B"]) {
				const t = testvarer.find((x) => x.nokkel === nokkel);
				const rad = rader.find((r) => r.produkt_navn === t.navn);
				if (!rad) {
					feil.push(`${nokkel}: ingen ordrelinje-rad`);
					continue;
				}
				const logget = rad.avvik_akseptert;
				if (!logget) {
					feil.push(`${nokkel}: ordrelinje.avvik_akseptert er null`);
					continue;
				}
				if (logget.avvik !== fasit[nokkel].avvik)
					feil.push(
						`${nokkel}: logget avvik «${logget.avvik}» != core-fasit «${fasit[nokkel].avvik}»`,
					);
				if (logget.kvalitetsklasse !== t.dbKlasse)
					feil.push(
						`${nokkel}: logget kvalitetsklasse=${logget.kvalitetsklasse} != ${t.dbKlasse}`,
					);
				const tid = Date.parse(logget.akseptert_tid);
				if (!Number.isFinite(tid))
					feil.push(
						`${nokkel}: akseptert_tid «${logget.akseptert_tid}» er ikke ISO-tid`,
					);
				else if (tid < førAksept - 5000 || tid > etterAksept + 5000)
					feil.push(
						`${nokkel}: akseptert_tid ${logget.akseptert_tid} utenfor aksept-vinduet`,
					);
			}
			const aRad = rader.find((r) => r.produkt_navn === testvarer[2].navn);
			if (!aRad) feil.push("A: ingen ordrelinje-rad");
			else if (aRad.avvik_akseptert !== null)
				feil.push(
					`A: ordrelinje.avvik_akseptert=${JSON.stringify(aRad.avvik_akseptert)} != null (klasse A uendret)`,
				);
			for (const rad of rader.filter((r) => r.linjetype !== "vare")) {
				if (rad.avvik_akseptert !== null)
					feil.push(`tjenestelinje ${rad.linjetype}: avvik_akseptert != null`);
			}
			logg(
				"iv",
				feil.length === 0,
				"betalt ordre (T12-flyten): vipps/start avvist uten aksept; E-/B-ordrelinjene bærer logget aksept (akseptert_tid + avvikstekst + klasse); A- og tjenestelinjer null",
				feil.length === 0
					? `${rader.filter((r) => r.linjetype === "vare").length} varelinjer + ${rader.filter((r) => r.linjetype !== "vare").length} tjenestelinjer (rå rader over)`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (v) Klasse A alene: ingen aksept-kontroll, beginOrder uten aksept OK.
		// ----------------------------------------------------------
		{
			const feil = [];
			await ryddKurver(kKari);
			const r = await kKari.rpc("legg_i_kurv", {
				p_parti_id: parti.A,
				p_mengde: 1,
			});
			if (r.error)
				throw new Error(`legg_i_kurv A (runde 2): ${r.error.message}`);
			const kasse = await hentMedJar(base, "/checkout", jar);
			if (kasse.status !== 200) feil.push(`/checkout → status=${kasse.status}`);
			if (/data-avvik-aksept/.test(kasse.body))
				feil.push("kassen viser aksept-kontroll for ren klasse A-kurv");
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
					`beginOrder klasse A uten aksept: ${utkast.status} ${JSON.stringify(utkast.json || {}).slice(0, 200)}`,
				);
			else if ((utkast.json.aksepterte_avvik || []).length !== 0)
				feil.push("klasse A-utkastet ekkoer aksepterte_avvik != []");
			logg(
				"v",
				feil.length === 0,
				"klasse A-vare: ingen aksept-kontroll i kassen, beginOrder uten aksepterte_avvik → utkast_klart (flyt uendret)",
				feil.length === 0
					? "ren A-kurv → 200 utkast_klart uten aksept"
					: feil.join(" | "),
			);
			await ryddKurver(kKari);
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
		console.error("verify-WEB-T38: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T38 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
