#!/usr/bin/env node
/**
 * verify-WEB-T35.js — selv-verifisering for WEB-T35 (per-vare angrerett-
 * status + merking; juridisk funn #12 / notat N1).
 *
 * Rettsgrunnlag (angrerettloven LOV-2014-06-20-27 — lovtekst LEST fra
 * kanonisk speil av lovdata.no/pro, canonical hash
 * sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245):
 *   § 8 (1) k   unntak fra angrerett i § 22 SKAL opplyses før avtale-
 *               inngåelse (N1 pkt. 3: per ordrelinje, konservativ linje);
 *   § 22 b      unntak for «levering av varer som forringes eller raskt
 *               går ut på dato» (ferskvareunntaket);
 *   §§ 20–21    hovedregel: 14 dagers angrerett fra varen mottas;
 *   § 7         næringsdrivende har bevisbyrden for at opplysningsplikten
 *               er oppfylt → statusen LOGGES på ordrelinjen (0030).
 *
 * §5-regelen (core/validering.ts angrerettStatus): kategori-default
 * (FERSKVARE_KATEGORIER → unntatt; ellers 14 dager) + per-produkt-override
 * i produkt.juridisk_status jsonb ('angrerett'-nøkkelen, T31). SQL-speilet
 * (0030 angrerett_status_for_produkt) drift-testes her mot TS-kilden.
 *
 * Alt måles på RÅ HTML (uten JS-kjøring) og faktiske Postgres-rader; ALLE
 * fasiter kommer fra core-funksjonene kjørt fra TS-kilden på samme DB-rader
 * (T40-mønsteret — logikken dupliseres aldri her).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  core eksporterer angrerettStatus/FERSKVARE_KATEGORIER/
 *        ANGRERETT_ETIKETT (validering) + ANGRERETT_STATUSER + utkast-felt
 *        (domene/ordre); vare-siden rendrer data-angrerett FØR kjøps-
 *        handlingen; CheckoutSkjema merker per linje i BEGGE steg; 0030 har
 *        kolonnen + CHECK + RPC-insert med angrerett_status og UENDRET
 *        0007-signatur; e-postens AngrerettLinje bærer status.
 *  (c)   DRIFT  SQL-avledningen (0030) == TS-avledningen (validering.ts)
 *        for ALLE produktrader i katalogen + testvarene.
 *  (i)   FERSKVARE  testvare i ferskvare-kategori → «Ingen angrerett —
 *        ferskvare» i rå HTML på produktsiden OG per linje i kassen.
 *  (ii)  LANG HOLDBARHET  honning-testvare → «14 dagers angrerett» begge
 *        steder.
 *  (iii) OVERRIDE  juridisk_status-override snur statusen BEGGE veier
 *        (ferskvare-kategori → 14 dager; honning → unntatt) i HTML + DB.
 *  (iv)  ORDREUTKAST  POST /api/ordre (beginOrder) bærer angrerett per
 *        linje i utkast-JSON == core-fasit.
 *  (v)   ORDRELINJE-LOGG  etter betalt ordre (T12-flyten) bærer ordrelinje-
 *        radene i Postgres logget angrerett_status == fasit per vare;
 *        tjenestelinjer (levering/provisjon) er null. Radene printes.
 *  (vi)  CORE==HTML  TS-kildens avledning + etiketter == HTML-teksten for
 *        alle fire testvarer (produktside og kasse).
 *  (r)   OPPRYDDING  testordre/kurv/varer slettet i finally; produkt/parti/
 *        produsent + ordre/kurv tilbake til baseline (seed: 130 produkter).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Testbruker: kari@kunde.no med LOKAL_TEST_PASSORD (lokal fixture) — ev.
 * KORTREIST_TEST_PASSORD i env overstyrer. Credentials logges aldri.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T35.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB og ha T35-koden.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const TESTMERKE = "VERIFY-T35-";
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const KARI = "kari@kunde.no";
const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const krav = {
	s: true,
	c: true,
	i: true,
	ii: true,
	iii: true,
	iv: true,
	v: true,
	vi: true,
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
		"[verify-WEB-T35] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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
// HTTP-hjelpere (T12-mønsteret): curl for anon-HTML, fetch+jar for sesjon.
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
// HTML-lesere: angrerett-blokken (produktside), per-linje-merket (kasse)
// og kjøpsmarkøren — alt i RÅ HTML-strengen.
// ------------------------------------------------------------------

/** Produktsidens angrerett-blokk: posisjon, status og synlig tekst. */
function lesAngrerettBlokk(html) {
	const attr = html.match(/data-angrerett="([^"]+)"/);
	if (!attr) return null;
	const start = attr.index;
	const sluttRel = html.slice(start).indexOf("</div>");
	const blokk = html.slice(
		start,
		sluttRel === -1 ? start + 2000 : start + sluttRel,
	);
	const tekst = blokk
		.replace(/^[^>]*>/, "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<[^>]+>/g, "")
		.replace(/\s+/g, " ")
		.trim();
	return { posisjon: start, status: attr[1], tekst };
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

/** Kassens per-linje-merke: finn <li>-segmentet med produktnavnet og les
 *  data-angrerett + merketeksten i samme segment. */
function lesKasseLinjeMerke(html, produktNavn) {
	const segmenter = html.split("<li");
	for (const seg of segmenter) {
		if (!seg.includes(produktNavn)) continue;
		const m = seg.match(/data-angrerett="([^"]+)"[^>]*>([^<]*)</);
		if (m) {
			return {
				status: m[1],
				tekst: m[2].replace(/\s+/g, " ").trim(),
			};
		}
		return { status: null, tekst: null };
	}
	return null;
}

// ------------------------------------------------------------------
// Core fra TS-kilden (T40/T06-mønster): kjør angrerettStatus/-ForProdukt og
// hent etikettene — fasiten er ALLTID core selv, aldri en replika her.
// ------------------------------------------------------------------
function kjørCoreAngrerett(rader) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t35-"));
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
	const valideringSti = path
		.join(ROT, "packages", "core", "validering.ts")
		.replace(/\\/g, "/");
	const harness = `
import {
  ANGRERETT_ETIKETT,
  ANGRERETT_FORKLARING,
  angrerettForProdukt,
  angrerettStatus,
  FERSKVARE_KATEGORIER,
} from ${JSON.stringify(valideringSti)};
const rader = JSON.parse(process.env.T35_RADER || "[]");
const ut = {
  etikett: ANGRERETT_ETIKETT,
  forklaring: ANGRERETT_FORKLARING,
  ferskvareKategorier: [...FERSKVARE_KATEGORIER],
  // Retningstest av selve funksjonen (kategori, override):
  funksjon: {
    kjott_default: angrerettStatus("kjott"),
    honning_default: angrerettStatus("honning"),
    kjott_override: angrerettStatus("kjott", "angrerett_14_dager"),
    honning_override: angrerettStatus("honning", "unntatt_ferskvare"),
    ugyldig_override: angrerettStatus("bakst_korn", "tull"),
  },
  // Rad-form for ALLE innsendte produktrader (drift-fasit mot SQL + HTML):
  rader: rader.map((r) => ({
    id: r.id,
    status: angrerettForProdukt({
      kategori: r.kategori,
      juridisk_status: r.juridisk_status,
    }),
  })),
};
console.log("__T35__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: { ...process.env, T35_RADER: JSON.stringify(rader) },
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T35__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `core-angrerettregler kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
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

	const validering = les("packages/core/validering.ts");
	if (!validering) feil.push("packages/core/validering.ts mangler");
	else {
		const kode = utenKommentarer(validering);
		for (const navn of [
			"export function angrerettStatus",
			"export function angrerettForProdukt",
			"export const FERSKVARE_KATEGORIER",
			"export const ANGRERETT_ETIKETT",
		]) {
			if (!kode.includes(navn)) feil.push(`validering.ts: mangler «${navn}»`);
		}
	}

	const domene = les("packages/core/domene.ts");
	if (!domene) feil.push("packages/core/domene.ts mangler");
	else {
		const kode = utenKommentarer(domene);
		if (!kode.includes("export const ANGRERETT_STATUSER"))
			feil.push("domene.ts: mangler ANGRERETT_STATUSER (CHECK-speil 0030)");
		if (!/angrerett:\s*AngrerettStatus\s*\|\s*null/.test(kode))
			feil.push("domene.ts: OrdreLinjeUtkast bærer ikke angrerett-status");
	}

	const ordre = les("packages/core/ordre.ts");
	if (!ordre) feil.push("packages/core/ordre.ts mangler");
	else {
		const kode = utenKommentarer(ordre);
		if (!/angrerett\?:\s*AngrerettStatus/.test(kode))
			feil.push("ordre.ts: CheckoutLinje bærer ikke angrerett");
		if (!/angrerettStatus\(/.test(kode))
			feil.push("ordre.ts: tilCheckoutLinjer avleder ikke status i core");
	}

	const side = les("apps/web/src/app/vare/[parti_id]/page.tsx");
	if (!side) feil.push("vare/[parti_id]/page.tsx mangler");
	else {
		const kode = utenKommentarer(side);
		if (!/angrerettStatus\(/.test(kode))
			feil.push("vare-siden avleder ikke status via core angrerettStatus");
		const blokk = kode.indexOf("data-angrerett");
		const vipps = kode.indexOf("<VippsExpress");
		const kurv = kode.indexOf("<LeggIKurv");
		if (blokk === -1) feil.push("vare-siden mangler data-angrerett-blokken");
		if (blokk !== -1 && vipps !== -1 && blokk > vipps)
			feil.push("kilden: angrerett-blokken står ETTER VippsExpress");
		if (blokk !== -1 && kurv !== -1 && blokk > kurv)
			feil.push("kilden: angrerett-blokken står ETTER LeggIKurv");
	}

	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (!skjema) feil.push("CheckoutSkjema.tsx mangler");
	else {
		const kode = utenKommentarer(skjema);
		const antallMerker = (kode.match(/<AngrerettMerke/g) || []).length;
		if (antallMerker < 2)
			feil.push(
				`CheckoutSkjema: AngrerettMerke i ${antallMerker} av 2 lister («Din ordre» + «Til betaling»-steget)`,
			);
		if (!/data-angrerett/.test(kode))
			feil.push("CheckoutSkjema: merket mangler data-angrerett (måleflate)");
		if (!/ANGRERETT_ETIKETT/.test(kode))
			feil.push("CheckoutSkjema: bruker ikke core ANGRERETT_ETIKETT");
	}

	const migrasjon = les("supabase/migrations/0030_ordrelinje_angrerett.sql");
	if (!migrasjon) feil.push("0030_ordrelinje_angrerett.sql mangler");
	else {
		const kode = utenKommentarer(migrasjon);
		if (!/add column if not exists angrerett_status text/.test(kode))
			feil.push("0030: mangler angrerett_status-kolonnen");
		if (
			!/check \(angrerett_status in \('unntatt_ferskvare', 'angrerett_14_dager'\)\)/.test(
				kode,
			)
		)
			feil.push("0030: mangler CHECK-constrainten");
		if (!/angrerett_status_for_produkt/.test(kode))
			feil.push("0030: mangler SQL-avledningsfunksjonen");
		// RPC-signaturen skal være UENDRET fra 0007 (mobil-kanalen).
		const sig = kode.match(
			/create or replace function public\.ordre_betalt_hendelse_b\(([\s\S]*?)\)\s*returns json/,
		);
		if (!sig) feil.push("0030: redefinerer ikke ordre_betalt_hendelse_b");
		else {
			const params = sig[1].replace(/\s+/g, " ").trim();
			const forventet =
				"p_kurv_id uuid, p_vipps_ref text, p_leveringsgebyr numeric default 49.00, p_avrund_oppover boolean default true, p_provisjonsats numeric default 0.10";
			if (params !== forventet)
				feil.push(
					`0030: RPC-signatur endret («${params}» != 0007-signaturen) — bryter mobil-kanalen`,
				);
		}
		if (
			!/insert into public\.ordrelinje \([\s\S]*?angrerett_status[\s\S]*?\)/.test(
				kode,
			)
		)
			feil.push("0030: vare-insert logger ikke angrerett_status");
	}

	const epost = les("packages/core/epost/ordrebekreftelse.ts");
	if (!epost) feil.push("core/epost/ordrebekreftelse.ts mangler");
	else {
		const kode = utenKommentarer(epost);
		if (
			!/export function angrerettAvsnitt\(\s*linjer: AngrerettLinje\[\]/.test(
				kode,
			)
		)
			feil.push("epost: angrerettAvsnitt-signaturen brutt (T43-regresjon)");
		if (!/angrerett:\s*AngrerettStatus\s*\|\s*null/.test(kode))
			feil.push("epost: AngrerettLinje/OrdrebekreftelseVare bærer ikke status");
		if (!/ANGRERETT_ETIKETT\[/.test(kode))
			feil.push("epost: per-vare-linjene bruker ikke core-etikettene");
	}

	const bekreftelse = les("apps/web/src/lib/ordrebekreftelse.ts");
	if (!bekreftelse) feil.push("web lib/ordrebekreftelse.ts mangler");
	else if (!/angrerett_status/.test(utenKommentarer(bekreftelse)))
		feil.push("web-bekreftelsen leser ikke ordrelinje.angrerett_status");

	logg(
		"s",
		feil.length === 0,
		"core-eksporter + merking i kilde (vare-side FØR kjøp, kasse begge steg) + 0030 (kolonne/CHECK/RPC uendret signatur) + e-postkobling",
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

	const radtall = async () => {
		const r = await klient.query(
			`select (select count(*)::int from public.parti)     as parti,
			        (select count(*)::int from public.produkt)   as produkt,
			        (select count(*)::int from public.produsent) as produsent,
			        (select count(*)::int from public.ordre)     as ordre,
			        (select count(*)::int from public.kurv)      as kurv`,
		);
		return r.rows[0];
	};

	// Pre-/post-rydding: testordre → testkurver → testvarer (FK-rekkefølgen;
	// ordre-delete kaskaderer ordrelinje/betaling/salgsbilag, kurv/parti-
	// delete kaskaderer reservasjon).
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
			`[verify-WEB-T35] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Testdata: egen produsent + fire varer som dekker regelen:
		//   F  = kjott (ferskvare-default)           → unntatt_ferskvare
		//   L  = honning (lang-holdbarhet-default)   → angrerett_14_dager
		//   OF = kjott  + override angrerett_14_dager (snur ferskvare → 14 d)
		//   OL = honning + override unntatt_ferskvare (snur 14 d → ferskvare)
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
				[brukerId, `${TESTMERKE}Angrerettgården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		const testvarer = [
			{
				nokkel: "F",
				navn: `${TESTMERKE}fersk-kjottvare`,
				kategori: "kjott",
				juridisk_status: null,
			},
			{
				nokkel: "L",
				navn: `${TESTMERKE}honning-lang-holdbarhet`,
				kategori: "honning",
				juridisk_status: { geografisk_opphav: "Verifiseringsskogen" },
			},
			{
				nokkel: "OF",
				navn: `${TESTMERKE}kjott-med-override`,
				kategori: "kjott",
				juridisk_status: { angrerett: "angrerett_14_dager" },
			},
			{
				nokkel: "OL",
				navn: `${TESTMERKE}honning-med-override`,
				kategori: "honning",
				juridisk_status: {
					geografisk_opphav: "Verifiseringsskogen",
					angrerett: "unntatt_ferskvare",
				},
			},
		];
		const parti = {};
		for (const t of testvarer) {
			const produkt = (
				await klient.query(
					`insert into public.produkt
					   (produsent_id, navn, kategori, enhet, allergener, juridisk_status)
					 values ($1, $2, $3, 'stk', $4, $5) returning id, kategori, juridisk_status`,
					[
						produsent.id,
						t.navn,
						t.kategori,
						["ingen"],
						t.juridisk_status === null
							? null
							: JSON.stringify(t.juridisk_status),
					],
				)
			).rows[0];
			t.produktId = produkt.id;
			t.dbKategori = produkt.kategori;
			t.dbJuridiskStatus = produkt.juridisk_status;
			parti[t.nokkel] = (
				await klient.query(
					`insert into public.parti
					   (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
					    sporings_id, status, pris_grunnlag, hentested)
					 values ($1, '1_kurant', 5, 'produsent', $2, 'pakket', 10, $3)
					 returning id`,
					[
						produkt.id,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						`${TESTMERKE}Hentested`,
					],
				)
			).rows[0].id;
		}
		console.log(
			`[setup] ${TESTMERKE}Angrerettgården med 4 pakkede partier: F=kjott, L=honning, OF=kjott+override(14d), OL=honning+override(ferskvare)`,
		);

		// ----------------------------------------------------------
		// Core-fasit fra TS-kilden: testvarene + HELE katalogen (drift (c)).
		// ----------------------------------------------------------
		const alleProdukter = (
			await klient.query(
				"select id, kategori, juridisk_status from public.produkt",
			)
		).rows;
		const coreRes = kjørCoreAngrerett(alleProdukter);
		if (coreRes.feil) {
			logg("vi", false, "core-angrerett kjørbar fra TS-kilden", coreRes.feil);
			throw new Error("uten core-fasit kan ingen runtime-krav måles");
		}
		const core = coreRes.data;
		const coreStatusPerId = new Map(core.rader.map((r) => [r.id, r.status]));
		const fasit = {};
		for (const t of testvarer)
			fasit[t.nokkel] = coreStatusPerId.get(t.produktId);

		// Funksjonens retning (kategori, override) — fra TS-kjøringen:
		{
			const f = core.funksjon;
			const feil = [];
			if (f.kjott_default !== "unntatt_ferskvare")
				feil.push(`angrerettStatus("kjott")=${f.kjott_default}`);
			if (f.honning_default !== "angrerett_14_dager")
				feil.push(`angrerettStatus("honning")=${f.honning_default}`);
			if (f.kjott_override !== "angrerett_14_dager")
				feil.push(`override kjott→14d ga ${f.kjott_override}`);
			if (f.honning_override !== "unntatt_ferskvare")
				feil.push(`override honning→ferskvare ga ${f.honning_override}`);
			if (f.ugyldig_override !== "angrerett_14_dager")
				feil.push(
					`ugyldig override skal falle til default, ga ${f.ugyldig_override}`,
				);
			if (feil.length > 0) {
				logg("vi", false, "core-funksjonens retningstest", feil.join(" | "));
			}
		}

		// (c) DRIFT: SQL-avledningen (0030) == TS for ALLE produktrader.
		{
			const sql = await klient.query(
				`select id, public.angrerett_status_for_produkt(kategori, juridisk_status) as status
				   from public.produkt`,
			);
			const avvik = [];
			for (const rad of sql.rows) {
				const ts = coreStatusPerId.get(rad.id);
				if (ts !== rad.status)
					avvik.push(`${rad.id}: SQL=${rad.status} TS=${ts}`);
			}
			logg(
				"c",
				avvik.length === 0 && sql.rows.length === alleProdukter.length,
				`SQL-avledningen (0030) == TS-avledningen (validering.ts) for alle ${sql.rows.length} produktrader`,
				avvik.length === 0
					? `ingen drift (inkl. de 4 testvarene; ferskvare-kategorier i core: ${core.ferskvareKategorier.join(", ")})`
					: avvik.slice(0, 5).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T40/T12-mønster).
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
		// Produktsidene: rå curl-HTML for alle fire testvarer.
		// ----------------------------------------------------------
		const sideMålt = {};
		for (const t of testvarer) {
			const res = curl(`${base}/vare/${parti[t.nokkel]}`);
			sideMålt[t.nokkel] = res.ok
				? {
						blokk: lesAngrerettBlokk(res.body),
						kjop: kjopsMarkorPosisjon(res.body),
					}
				: { feil: `/vare/${parti[t.nokkel]} → status=${res.status}` };
		}

		// ----------------------------------------------------------
		// Innlogget kasse-flyt (T11/T12-mønsteret): login → kurv med alle
		// fire varer → /checkout-HTML → POST /api/ordre → betal → DB-rad.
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

		const kasse = await hentMedJar(base, "/checkout", jar);
		if (kasse.status !== 200)
			throw new Error(`/checkout → status=${kasse.status}`);
		const kasseMålt = {};
		for (const t of testvarer) {
			kasseMålt[t.nokkel] = lesKasseLinjeMerke(kasse.body, t.navn);
		}

		// (iv) ordreutkastet: POST /api/ordre (beginOrder).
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
		const utkastRes = await postJson(
			base,
			"/api/ordre",
			{ ...kontakt, ...ordreValg },
			jar,
		);
		if (
			utkastRes.status !== 200 ||
			!utkastRes.json ||
			utkastRes.json.status !== "utkast_klart"
		) {
			throw new Error(
				`beginOrder: ${utkastRes.status} ${JSON.stringify(utkastRes.json || {}).slice(0, 300)}`,
			);
		}
		const utkastLinjer = utkastRes.json.utkast.linjer || [];
		const utkastPerParti = new Map(utkastLinjer.map((l) => [l.parti_id, l]));

		{
			const feil = [];
			for (const t of testvarer) {
				const linje = utkastPerParti.get(parti[t.nokkel]);
				if (!linje) {
					feil.push(`${t.nokkel}: linjen mangler i utkastet`);
					continue;
				}
				if (linje.angrerett !== fasit[t.nokkel])
					feil.push(
						`${t.nokkel}: utkast.angrerett=${JSON.stringify(linje.angrerett)} != core-fasit ${fasit[t.nokkel]}`,
					);
			}
			logg(
				"iv",
				feil.length === 0,
				"ordreutkast-JSON (beginOrder/§7-kontrakten) bærer angrerett per linje == core-fasit",
				feil.length === 0
					? testvarer
							.map(
								(t) =>
									`${t.nokkel}=${utkastPerParti.get(parti[t.nokkel]).angrerett}`,
							)
							.join(", ")
					: feil.join(" | "),
			);
		}

		// (v) betalt ordre → ordrelinje-raden i Postgres bærer logget status.
		for (const t of testvarer) {
			const res = await kKari.rpc("reserver_for_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: parti[t.nokkel],
				p_mengde: 1,
			});
			if (res.error)
				throw new Error(`reserver_for_kurv ${t.nokkel}: ${res.error.message}`);
		}
		const start = await postJson(
			base,
			"/api/vipps/start",
			{ kurv_id: kurvId, rund_opp: true, ...ordreValg },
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
		const ordreIdM = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
		const ordreId = ordreIdM ? ordreIdM[1] : null;
		if (retur.status !== 303 || !ordreId) {
			throw new Error(
				`vipps-retur: status=${retur.status} location=${retur.location}`,
			);
		}

		const ordrelinjer = await klient.query(
			`select ol.id, ol.linjetype, ol.angrerett_status, pr.navn as produkt_navn,
			        o.status as ordre_status
			   from public.ordrelinje ol
			   join public.ordre o on o.id = ol.ordre_id
			   left join public.parti pa on pa.id = ol.parti_id
			   left join public.produkt pr on pr.id = pa.produkt_id
			  where ol.ordre_id = $1
			  order by ol.linjetype, pr.navn`,
			[ordreId],
		);
		console.log(`[v] rå ordrelinje-rader for betalt ordre ${ordreId}:`);
		for (const rad of ordrelinjer.rows) {
			console.log(
				`    ${JSON.stringify({ id: rad.id, linjetype: rad.linjetype, produkt: rad.produkt_navn, angrerett_status: rad.angrerett_status, ordre_status: rad.ordre_status })}`,
			);
		}
		{
			const feil = [];
			const rader = ordrelinjer.rows;
			if (rader.length === 0 || rader[0].ordre_status !== "betalt")
				feil.push(`ordre.status=${rader[0]?.ordre_status} != betalt`);
			for (const t of testvarer) {
				const rad = rader.find((r) => r.produkt_navn === t.navn);
				if (!rad) {
					feil.push(`${t.nokkel}: ingen ordrelinje-rad`);
					continue;
				}
				if (rad.angrerett_status !== fasit[t.nokkel])
					feil.push(
						`${t.nokkel}: ordrelinje.angrerett_status=${rad.angrerett_status} != core-fasit ${fasit[t.nokkel]}`,
					);
			}
			for (const rad of rader.filter((r) => r.linjetype !== "vare")) {
				if (rad.angrerett_status !== null)
					feil.push(
						`tjenestelinje ${rad.linjetype}: angrerett_status=${rad.angrerett_status} != null`,
					);
			}
			logg(
				"v",
				feil.length === 0,
				"betalt ordre (T12-flyten): ordrelinje-radene bærer logget angrerett_status == core-fasit; tjenestelinjer null",
				feil.length === 0
					? `${rader.filter((r) => r.linjetype === "vare").length} varelinjer + ${rader.filter((r) => r.linjetype !== "vare").length} tjenestelinjer (rå rader over)`
					: feil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (i)/(ii)/(iii)/(vi): HTML mot core-fasit per testvare.
		// ----------------------------------------------------------
		const sjekkVare = (nokkel, forventetStatus) => {
			const feil = [];
			const side = sideMålt[nokkel];
			const etikett = core.etikett[forventetStatus];
			if (side.feil) feil.push(side.feil);
			else {
				if (!side.blokk)
					feil.push("produktside: data-angrerett-blokken mangler");
				else {
					if (side.blokk.status !== forventetStatus)
						feil.push(
							`produktside: status=${side.blokk.status} != ${forventetStatus}`,
						);
					if (!side.blokk.tekst.includes(etikett))
						feil.push(
							`produktside: teksten «${side.blokk.tekst.slice(0, 80)}…» mangler etiketten «${etikett}»`,
						);
				}
				if (!side.kjop) feil.push("produktside: ingen kjøpsmarkør i HTML");
				if (side.blokk && side.kjop && !(side.blokk.posisjon < side.kjop.i))
					feil.push(
						`produktside: merket (pos ${side.blokk.posisjon}) står ETTER kjøpsmarkøren «${side.kjop.k}» (pos ${side.kjop.i}) — bryter § 8 (1) k`,
					);
			}
			const kasseLinje = kasseMålt[nokkel];
			if (!kasseLinje) feil.push("kasse: fant ikke linjen i /checkout-HTML");
			else {
				if (kasseLinje.status !== forventetStatus)
					feil.push(
						`kasse: data-angrerett=${kasseLinje.status} != ${forventetStatus}`,
					);
				if (kasseLinje.tekst !== etikett)
					feil.push(
						`kasse: tekst «${kasseLinje.tekst}» != etikett «${etikett}»`,
					);
			}
			return feil;
		};

		{
			const feil = sjekkVare("F", "unntatt_ferskvare");
			logg(
				"i",
				feil.length === 0 && fasit.F === "unntatt_ferskvare",
				`ferskvare-kategori (kjott): «${core.etikett.unntatt_ferskvare}» på produktside FØR kjøp + per linje i kassen`,
				feil.length === 0
					? `side: «${sideMålt.F.blokk.tekst.slice(0, 70)}…» (pos ${sideMålt.F.blokk.posisjon} < kjøp ${sideMålt.F.kjop.i}); kasse: «${kasseMålt.F.tekst}»`
					: feil.join(" | "),
			);
		}
		{
			const feil = sjekkVare("L", "angrerett_14_dager");
			logg(
				"ii",
				feil.length === 0 && fasit.L === "angrerett_14_dager",
				`lang holdbarhet (honning): «${core.etikett.angrerett_14_dager}» på produktside + per linje i kassen`,
				feil.length === 0
					? `side: «${sideMålt.L.blokk.tekst.slice(0, 70)}…»; kasse: «${kasseMålt.L.tekst}»`
					: feil.join(" | "),
			);
		}
		{
			const feilOF = sjekkVare("OF", "angrerett_14_dager");
			const feilOL = sjekkVare("OL", "unntatt_ferskvare");
			// Overriden snur mot kategori-defaulten — bevist i DB-raden også:
			const dbOF = await klient.query(
				"select juridisk_status->>'angrerett' as o from public.produkt where id = $1",
				[testvarer.find((t) => t.nokkel === "OF").produktId],
			);
			const dbOL = await klient.query(
				"select juridisk_status->>'angrerett' as o from public.produkt where id = $1",
				[testvarer.find((t) => t.nokkel === "OL").produktId],
			);
			const feil = [
				...feilOF.map((f) => `OF: ${f}`),
				...feilOL.map((f) => `OL: ${f}`),
			];
			if (dbOF.rows[0].o !== "angrerett_14_dager")
				feil.push(`OF: jsonb-override i DB er ${dbOF.rows[0].o}`);
			if (dbOL.rows[0].o !== "unntatt_ferskvare")
				feil.push(`OL: jsonb-override i DB er ${dbOL.rows[0].o}`);
			logg(
				"iii",
				feil.length === 0,
				"juridisk_status-override snur statusen BEGGE veier (kjott→14 dager, honning→ferskvare) i HTML, utkast og DB",
				feil.length === 0
					? `OF(kjott+override): side=${sideMålt.OF.blokk.status}, kasse=${kasseMålt.OF.status}; OL(honning+override): side=${sideMålt.OL.blokk.status}, kasse=${kasseMålt.OL.status}`
					: feil.join(" | "),
			);
		}
		{
			// (vi) core-avledning fra TS-kilden == HTML for ALLE testvarene —
			// status OG etikett-tekst, på begge flater.
			const feil = [];
			for (const t of testvarer) {
				const forventet = fasit[t.nokkel];
				const etikett = core.etikett[forventet];
				const side = sideMålt[t.nokkel];
				if (
					!side.blokk ||
					side.blokk.status !== forventet ||
					!side.blokk.tekst.includes(etikett)
				)
					feil.push(
						`${t.nokkel}: produktside != core (${forventet}/«${etikett}»)`,
					);
				const kasseLinje = kasseMålt[t.nokkel];
				if (
					!kasseLinje ||
					kasseLinje.status !== forventet ||
					kasseLinje.tekst !== etikett
				)
					feil.push(`${t.nokkel}: kasse != core`);
				// …og forklaringen på produktsiden er core-teksten (én kilde):
				if (
					side.blokk &&
					!side.blokk.tekst.includes(core.forklaring[forventet].slice(0, 40))
				)
					feil.push(`${t.nokkel}: produktside mangler core-forklaringen`);
			}
			logg(
				"vi",
				feil.length === 0,
				"core-avledning kjørt fra TS-kilden på DB-radene == HTML (status + etikett + forklaring) for alle 4 testvarer",
				feil.length === 0
					? testvarer.map((t) => `${t.nokkel}=${fasit[t.nokkel]}`).join(", ")
					: feil.join(" | "),
			);
		}

		// Rydd kjøperens kurv-tilstand før opprydding (testkurven er bestilt).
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
		console.error("verify-WEB-T35: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T35 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
