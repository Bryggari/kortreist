#!/usr/bin/env node
/**
 * verify-WEB-T24.js — selv-verifisering for WEB-T24 (regnskapseksport nivå 1:
 * CSV + SAF-T Financial + EHF for B2B fra /portal/oppgjor/eksport).
 * Evidenskrav E3 (finansdata): RÅ DB-fasit (sum per linjetype/mva-sats, telt
 * direkte i Postgres via LOKAL_DB_URL) og filenes faktiske innhold logges
 * side om side. Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri
 * hosted. Nøkler hentes runtime fra `supabase status`; ingen nøkler logges.
 *
 * Krav (ordre WEB-T24 — exit 0 KUN hvis alle passerer):
 *  (s)    STATISK  mapping/generatorer bor i packages/core/regnskapseksport.ts
 *         (kildeforankret: Skatteetatens SAF-T 1.30 + standard mva-koder
 *         3/31/1, Peppol BIS Billing 3.0) og eksporterer byggBilagsgrunnlag/
 *         tilCsv/tilSafT/tilEhf/CSV_KOLONNER; API-ruta har sammeOpphav + zod
 *         + cookie-bundet anon-klient (aldri service-role); eksportsiden er
 *         Server Component under portal-vakten uten mutasjon; /portal/oppgjor
 *         lenker til eksportsiden.
 *  (i)    RUNTIME  SUM: betalt mikset ordre (varelinjer fra TO produsenter)
 *         skapes via T12-flyten + en B2B-fixture; produsent A laster ned CSV
 *         — vare-radenes id-SETT == SQL-settet av A sine varelinjer i
 *         perioden, og netto-/mva-/bruttosummer == SQL-summene (begge tall
 *         logges).
 *  (ii)   RUNTIME  MVA-SPLITT: vare-rader 15 % (SAF-T-kode 31 på agent),
 *         provisjons-rader (take-rate, tjeneste) 25 % (kode 1) — beløpene ==
 *         SQL-fasit per sats.
 *  (iii)  RUNTIME  SELGER-AV-REKORD: agent/prinsipal-merking per rad ==
 *         ordrelinje.selger_av_rekord i DB, ordrett.
 *  (iv)   RUNTIME  RLS: A sin fil inneholder INGEN av produsent B sine
 *         ordrelinje-id-er (og B sin fil ingen av A sine, men B ser egne);
 *         uinnlogget → 401; innlogget ikke-produsent → 403; andres
 *         produsent-id → 404; SAF-T-salgssummen == KUN A-agent-netto.
 *  (v)    RUNTIME  SKJEMA: CSV-header == avtalt skjema (CSV_KOLONNER);
 *         SAF-T og EHF er velformet XML (xmllint) med elementene forankret i
 *         spesifikasjonene (AuditFile/Header/MasterFiles/GeneralLedgerEntries
 *         + balansert debet/kredit; Invoice med eksakt CustomizationID/
 *         ProfileID, UNCL5305-kategori S og LegalMonetaryTotal == DB-sum).
 *         Eksportsiden svarer 200 for produsent med nedlastingsvalg, og
 *         uinnlogget redirectes til /login.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T24.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const {
	LOKAL_API_URL,
	LOKAL_TEST_PASSORD,
} = require("./lokal-forsokspersoner");
const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const KARI = "kari@kunde.no"; // forbruker (kjøper + ikke-produsent-negativ)
const PROD_A = "ole@bonde.no"; // produsent A (Huseby Gård)
const PROD_A_AUTH = "5eed0001-0000-4000-8000-000000000001";
const PROD_B = "fisk@seed.kortreist.test"; // produsent B (Berg Fiskemottak)
const PROD_B_AUTH = "5eed0002-0000-4000-8000-000000000002";
const START_FRIST_MS = 90 * 1000;

/** Avtalt CSV-skjema (kontrakten — speiler CSV_KOLONNER i core). */
const AVTALT_CSV_HEADER =
	"bilagsdato;ordre_id;ordre_status;ordre_type;kilde_ordrelinje_id;linjetype;" +
	"selger_av_rekord;rolle;beskrivelse;sporings_id;mengde;enhet;netto_belop;" +
	"mva_prosent;saft_mva_kode;mva_belop;brutto_belop;konto;kontonavn;" +
	"take_rate_belop;spread_belop";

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
		timeout: 60 * 1000,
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

// ------------------------------------------------------------------
// Cookie-jar + HTTP (mønster fra verify-WEB-T21)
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
		// ikke-JSON — håndteres av kaller
	}
	return { status: res.status, json };
}

async function hent(base, sti, jar) {
	const res = await fetch(base + sti, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return {
		status: res.status,
		location: res.headers.get("location") || "",
		contentType: res.headers.get("content-type") || "",
		disposition: res.headers.get("content-disposition") || "",
		body: await res.text(),
	};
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

// ------------------------------------------------------------------
// Postgres direkte (LOKAL_DB_URL) — E3-fasit utenfor RLS. Logges aldri.
// ------------------------------------------------------------------
async function lagPgKlient() {
	let url = null;
	try {
		const env = fs.readFileSync(path.join(ROT, ".env.local"), "utf8");
		const m = env.match(/^LOKAL_DB_URL=(.+)$/m);
		if (m) url = m[1].trim();
	} catch {
		// .env.local mangler — prøv supabase status
	}
	if (!url) {
		const status = hentSupabaseStatus();
		url = (status && status.DB_URL) || null;
	}
	if (!url)
		throw new Error(
			"LOKAL_DB_URL mangler (og supabase status ga ingen DB_URL)",
		);
	const vert = new URL(url).hostname;
	if (vert !== "127.0.0.1" && vert !== "localhost") {
		throw new Error("LOKAL_DB_URL peker ikke på lokal stack — avbryter");
	}
	const { Client } = require("pg");
	const klient = new Client({ connectionString: url });
	await klient.connect();
	return klient;
}

// ------------------------------------------------------------------
// CSV/beløpshjelpere
// ------------------------------------------------------------------
/** «179,00» / «179.00» → heltallsøre. Tomt felt → null. */
function tilOre(tekst) {
	if (tekst === "" || tekst === null || tekst === undefined) return null;
	return Math.round(Number(String(tekst).replace(",", ".")) * 100);
}

/** Semikolon-CSV-linje → felter (håndterer "..." med doblede anførselstegn). */
function parseCsvLinje(linje) {
	const felter = [];
	let cur = "";
	let inQ = false;
	for (let i = 0; i < linje.length; i++) {
		const c = linje[i];
		if (inQ) {
			if (c === '"') {
				if (linje[i + 1] === '"') {
					cur += '"';
					i++;
				} else inQ = false;
			} else cur += c;
		} else if (c === '"' && cur === "") inQ = true;
		else if (c === ";") {
			felter.push(cur);
			cur = "";
		} else cur += c;
	}
	felter.push(cur);
	return felter;
}

function parseCsv(tekst) {
	const linjer = tekst
		.replace(/\r\n/g, "\n")
		.split("\n")
		.filter((l) => l !== "");
	const header = linjer[0];
	const kolonner = parseCsvLinje(header);
	const rader = linjer.slice(1).map((l) => {
		const felter = parseCsvLinje(l);
		const rad = {};
		kolonner.forEach((k, idx) => {
			rad[k] = felter[idx] ?? "";
		});
		return rad;
	});
	return { header, kolonner, rader };
}

/** Velformethetssjekk med xmllint (etablert verktøypraksis, jf. curl). */
function xmlVelformet(xml, navn) {
	const fil = path.join(os.tmpdir(), `verify-t24-${navn}-${process.pid}.xml`);
	fs.writeFileSync(fil, xml);
	const r = spawnSync("xmllint", ["--noout", fil], { encoding: "utf8" });
	fs.unlinkSync(fil);
	if (r.error)
		return { ok: false, feil: `xmllint utilgjengelig: ${r.error.message}` };
	return { ok: r.status === 0, feil: (r.stderr || "").slice(0, 300) };
}

const øreTilKr = (øre) => `${(øre / 100).toFixed(2)} kr`;

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const les = (rel) => {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			return null;
		}
		return fs.readFileSync(sti, "utf8");
	};
	const utenKommentarer = (kilde) =>
		(kilde || "")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("\n")
			.map((l) => l.replace(/(^|\s)\/\/.*$/, "$1"))
			.join("\n");

	// Core-modulen: mapping + generatorer + kildeforankring.
	const core = les("packages/core/regnskapseksport.ts");
	if (core) {
		for (const eksport of [
			"byggBilagsgrunnlag",
			"tilCsv",
			"tilSafT",
			"tilEhf",
			"ehfKlareBilag",
			"CSV_KOLONNER",
		]) {
			if (!new RegExp(`export (function|const) ${eksport}`).test(core))
				feil.push(`core/regnskapseksport.ts eksporterer ikke ${eksport}`);
		}
		if (!/"0\.150":\s*"31"/.test(core) || !/"0\.250":\s*"3"/.test(core))
			feil.push(
				"mva-kodemapping 0.150→31 / 0.250→3 (Skatteetatens standardkoder) mangler",
			);
		if (!/github\.com\/Skatteetaten\/saf-t/i.test(core))
			feil.push("kildeforankring til Skatteetatens SAF-T-repo mangler");
		if (!/docs\.peppol\.eu\/poacc\/billing\/3\.0/.test(core))
			feil.push("kildeforankring til Peppol BIS Billing 3.0 mangler");
		if (!/urn:StandardAuditFile-Taxation-Financial:NO/.test(core))
			feil.push("SAF-T-namespace mangler i generatoren");
		if (!/from\s+["']@supabase|from\s+["']next/.test(core)) {
			// ren modul: ingen DB-/web-avhengigheter — dette er ønsket fravær
		} else
			feil.push("core/regnskapseksport.ts importerer DB/web (skal være ren)");
	}

	// API-ruta: opphav + zod + anon-klient, aldri service-role.
	const rute = les("apps/web/src/app/api/eksport/[format]/route.ts");
	if (rute) {
		if (!/sammeOpphav/.test(rute))
			feil.push("api-ruta mangler samme-opphavsvernet");
		if (!/QuerySkjema|z\.object/.test(rute))
			feil.push("api-ruta validerer ikke query med zod");
		if (!/lagSupabaseServerKlient/.test(rute))
			feil.push("api-ruta bruker ikke den cookie-bundne anon-klienten");
		if (/service_role|SERVICE_ROLE/i.test(rute))
			feil.push("api-ruta refererer service-role (R-W1)");
		if (!/content-disposition/i.test(rute))
			feil.push("api-ruta setter ikke Content-Disposition");
	}

	// Eksportsiden: vakt + Server Component uten mutasjon.
	const side = les("apps/web/src/app/portal/oppgjor/eksport/page.tsx");
	if (side) {
		const kode = utenKommentarer(side);
		if (/^\s*"use client"/m.test(side))
			feil.push("eksportsiden er klientkomponent (skal være SSR)");
		if (!/hentPortalIdentitet/.test(side))
			feil.push("eksportsiden kjører ikke portal-vakten");
		if (!/erProdusent/.test(side))
			feil.push("eksportsiden sjekker ikke produsentrollen");
		if (/\.(update|insert|upsert|delete|rpc)\(/.test(kode))
			feil.push("eksportsiden muterer tilstand — skal kun lese");
		if (
			!/\/api\/eksport\/csv/.test(side) ||
			!/\/api\/eksport\/saft/.test(side) ||
			!/\/api\/eksport\/ehf/.test(side)
		)
			feil.push("eksportsiden mangler nedlastingslenker for csv/saft/ehf");
	}

	// /portal/oppgjor lenker til eksportsiden.
	const oppgjor = les("apps/web/src/app/portal/oppgjor/page.tsx");
	if (oppgjor && !/\/portal\/oppgjor\/eksport/.test(oppgjor))
		feil.push("/portal/oppgjor lenker ikke til /portal/oppgjor/eksport");

	return logg(
		"STATISK",
		feil.length === 0,
		"(s) core-mapping kildeforankret (SAF-T 1.30-koder 31/3/1, BIS 3.0), API-rute med opphav+zod+anon, SSR-side under vakt, oppgjør-lenke",
		feil.length
			? feil.join(" | ")
			: "regnskapseksport.ts er ren og kildeforankret; rute/side følger T14-/T11-mønstrene",
	);
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s: true, i: true, ii: true, iii: true, iv: true, v: true };
	let webProsess = null;
	let pg = null;
	const b2bFixture = { ordreId: null }; // ryddes alltid i finally

	krav.s = sjekkStatisk();

	const status = hentSupabaseStatus();
	const apiUrl = status && (status.API_URL || "");
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (apiUrl !== LOKAL_API_URL || !anonNøkkel) {
		logg(
			"RUNTIME",
			false,
			"lokal stack",
			`API_URL=${apiUrl || "(mangler)"} != ${LOKAL_API_URL} — start med \`pnpm db:start\``,
		);
		oppsummerOgAvslutt({
			...krav,
			i: false,
			ii: false,
			iii: false,
			iv: false,
			v: false,
		});
		return;
	}

	try {
		pg = await lagPgKlient();

		// ---------- web-server: gjenbruk eller build+start ----------
		let base = process.env.VERIFY_WEB_URL || null;
		const webEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
		};
		if (!base) {
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
				oppsummerOgAvslutt({
					...krav,
					i: false,
					ii: false,
					iii: false,
					iv: false,
					v: false,
				});
				return;
			}
			const port = await ledigPort(4410, 4499);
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
		}
		const frist = Date.now() + START_FRIST_MS;
		let oppe = false;
		while (Date.now() < frist) {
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
		if (!oppe) {
			logg("RUNTIME", false, "next start", "serveren svarte ikke i tide");
			oppsummerOgAvslutt({
				...krav,
				i: false,
				ii: false,
				iii: false,
				iv: false,
				v: false,
			});
			return;
		}

		// ---------- login-hjelper ----------
		async function loggInn(epost) {
			const jar = new CookieJar();
			const inn = await postSkjema(
				base,
				"/api/auth/innlogging",
				{ epost, passord: PASSORD },
				jar,
			);
			if (
				inn.status !== 303 ||
				inn.location.includes("feil=") ||
				!hentAccessToken(jar)
			) {
				throw new Error(
					`web-login ${epost}: status=${inn.status} ${inn.location}`,
				);
			}
			return jar;
		}

		// ---------- partier: P1 fra produsent A, P2 fra produsent B ----------
		const partiRes = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris, pa.hentested, pa.sporings_id,
			        pa.selger_av_rekord,
			        pr.navn as produkt_navn, ps.id as produsent_id, ps.navn as produsent_navn,
			        b.auth_user_id,
			        (pa.mengde_tilgjengelig - pa.mengde_reservert)::float as ledig
			   from public.parti pa
			   join public.produkt pr on pr.id = pa.produkt_id
			   join public.produsent ps on ps.id = pr.produsent_id
			   join public.bruker b on b.id = ps.bruker_id
			  where pa.status = 'pakket' and pa.pris_grunnlag is not null and pa.pris_grunnlag > 0
			    and b.auth_user_id in ($1, $2)
			  order by pr.navn, pa.id`,
			[PROD_A_AUTH, PROD_B_AUTH],
		);
		// Foretrekk agent-partier (selger_av_rekord='produsent') for P1 så
		// T12-flyten også produserer take-rate på A sin linje.
		const kandidaterA = partiRes.rows.filter(
			(r) => r.auth_user_id === PROD_A_AUTH && r.ledig >= 2,
		);
		const P1 =
			kandidaterA.find((r) => r.selger_av_rekord === "produsent") ||
			kandidaterA[0];
		const P2 = partiRes.rows.find(
			(r) => r.auth_user_id === PROD_B_AUTH && r.ledig >= 1,
		);
		if (!P1 || !P2) {
			throw new Error(
				"fant ikke pakkede partier hos både Huseby Gård (A) og Berg Fiskemottak (B) — er DB seedet?",
			);
		}
		// hentested der NULL (kassen krever det) — idempotent, som T21.
		await pg.query(
			`update public.parti pa set hentested = 'Gårdsbutikken, ' || ps.navn
			   from public.produkt pr join public.produsent ps on ps.id = pr.produsent_id
			  where pr.id = pa.produkt_id and pa.id = any($1::uuid[]) and pa.hentested is null`,
			[[P1.id, P2.id]],
		);
		P1.hentested = (
			await pg.query(`select hentested from public.parti where id = $1`, [
				P1.id,
			])
		).rows[0].hentested;

		// ---------- betalt mikset B2C-ordre via T12-flyten (A×2 + B×1) ----------
		const kariJar = await loggInn(KARI);
		const tokenKari = hentAccessToken(kariJar);
		const { createClient } = require("@supabase/supabase-js");
		const kKari = createClient(apiUrl, anonNøkkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
			global: { headers: { Authorization: `Bearer ${tokenKari}` } },
		});
		await kKari.rpc("frigjor_utlopte_reservasjoner");
		// Pre-opprydding: tøm Karis åpne kurver (rester fra andre verify-løp
		// ville ellers blitt med i ordren og forstyrre reservasjonene).
		{
			const åpne = await kKari
				.from("kurv")
				.select("id, linjer")
				.eq("status", "åpen");
			for (const rad of åpne.data || []) {
				for (const linje of rad.linjer || []) {
					await kKari.rpc("fjern_fra_kurv", {
						p_kurv_id: rad.id,
						p_parti_id: linje.parti_id,
					});
				}
				await kKari.from("kurv").delete().eq("id", rad.id);
			}
		}
		const r1 = await kKari.rpc("legg_i_kurv", {
			p_parti_id: P1.id,
			p_mengde: 2,
		});
		const r2 = await kKari.rpc("legg_i_kurv", {
			p_parti_id: P2.id,
			p_mengde: 1,
		});
		const kurvId = r1.data && r1.data.kurv_id;
		if (r1.error || r2.error || !kurvId) {
			throw new Error(
				`legg_i_kurv: ${String((r1.error || r2.error || {}).message || "uten kurv_id")}`,
			);
		}
		for (const [partiId, mengde] of [
			[P1.id, 2],
			[P2.id, 1],
		]) {
			const res = await kKari.rpc("reserver_for_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: partiId,
				p_mengde: mengde,
			});
			if (res.error) throw new Error(`reserver_for_kurv: ${res.error.message}`);
		}
		const d = new Date();
		d.setDate(d.getDate() + 1);
		const slot = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}/16-18`;
		const hentingValg = {
			leveringsvalg: "henting",
			hentested: P1.hentested,
			hente_slot: slot,
		};
		const utkast = await postJson(
			base,
			"/api/ordre",
			{
				navn: "Kari Verifikasjon",
				epost: KARI,
				telefon: "99887766",
				...hentingValg,
			},
			kariJar,
		);
		if (
			utkast.status !== 200 ||
			!utkast.json ||
			utkast.json.status !== "utkast_klart"
		) {
			throw new Error(
				`beginOrder: ${utkast.status} ${JSON.stringify(utkast.json || {}).slice(0, 200)}`,
			);
		}
		const start = await postJson(
			base,
			"/api/vipps/start",
			{ kurv_id: kurvId, rund_opp: true, ...hentingValg },
			kariJar,
		);
		if (start.status !== 200 || !start.json || !start.json.videre_url) {
			throw new Error(
				`/api/vipps/start: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 200)}`,
			);
		}
		const returRes = await fetch(new URL(start.json.videre_url, base).href, {
			headers: { cookie: kariJar.header() },
			redirect: "manual",
			signal: AbortSignal.timeout(30000),
		});
		const returLoc = returRes.headers.get("location") || "";
		const mOrdre = returLoc.match(/[?&]ordre=([0-9a-f-]{36})/i);
		const b2cOrdreId = mOrdre ? mOrdre[1] : null;
		if (returRes.status !== 303 || !b2cOrdreId)
			throw new Error(`vipps-retur: ${returRes.status} ${returLoc}`);

		// ---------- B2B-fixture direkte i Postgres (lov i verify, aldri i ----------
		// sidekoden): betalt b2b-ordre med agent-linje fra A, agent-linje fra B
		// og en kortreist-leveringslinje — EHF- og RLS-beviset.
		const b2bIns = await pg.query(
			`insert into public.ordre (kurv_id, b2b_avtale_id, type, status, belop_brutto)
			 values (null, gen_random_uuid(), 'b2b', 'betalt', 0) returning id, b2b_avtale_id`,
		);
		b2bFixture.ordreId = b2bIns.rows[0].id;
		const b2bLinjer = await pg.query(
			`insert into public.ordrelinje
			   (ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats, take_rate_belop)
			 values
			   ($1, $2, $3, 4, (select pris_grunnlag from public.parti where id = $2), 'vare', 'produsent', 0.150,
			      round((select pris_grunnlag from public.parti where id = $2) * 4 * 0.10, 2)),
			   ($1, $4, $5, 2, (select pris_grunnlag from public.parti where id = $4), 'vare', 'produsent', 0.150,
			      round((select pris_grunnlag from public.parti where id = $4) * 2 * 0.10, 2)),
			   ($1, null, null, 1, 49.00, 'levering', 'kortreist', 0.250, null)
			 returning id, produsent_id`,
			[b2bFixture.ordreId, P1.id, P1.produsent_id, P2.id, P2.produsent_id],
		);

		// ---------- periode + RÅ SQL-FASIT (E3) ----------
		const fraD = new Date(Date.now() - 7 * 86400000);
		const tilD = new Date(Date.now() + 86400000);
		const iso = (x) => x.toISOString().slice(0, 10);
		const FRA = iso(fraD);
		const TIL = iso(tilD);
		// Speiler kodens beregning: netto = round(enhetspris × eff. mengde, 2);
		// mva = round(netto × sats, 2); take proporsjonalt ved delrefusjon.
		const fasitSql = `
			select ol.id, ol.ordre_id, o.type as ordre_type, ol.selger_av_rekord, ol.mva_sats::text,
			       round(ol.enhetspris * greatest(ol.mengde - ol.refundert_mengde, 0), 2)::text as netto,
			       round(round(ol.enhetspris * greatest(ol.mengde - ol.refundert_mengde, 0), 2) * ol.mva_sats, 2)::text as mva,
			       case when ol.refundert_mengde = 0 then ol.take_rate_belop
			            when ol.mengde > 0 then round(ol.take_rate_belop * (greatest(ol.mengde - ol.refundert_mengde, 0) / ol.mengde), 2)
			            else 0 end::text as take_eff
			  from public.ordrelinje ol
			  join public.ordre o on o.id = ol.ordre_id
			 where ol.produsent_id = $1 and ol.linjetype = 'vare'
			   and o.status in ('betalt','plukket','levert','bekreftet')
			   and o.opprettet >= $2::timestamptz and o.opprettet < ($3::date + 1)::timestamptz
			 order by o.opprettet, ol.id`;
		const fasitA = (await pg.query(fasitSql, [P1.produsent_id, FRA, TIL])).rows;
		const fasitB = (await pg.query(fasitSql, [P2.produsent_id, FRA, TIL])).rows;

		const sumØre = (rader, felt, filter) =>
			rader
				.filter(filter || (() => true))
				.reduce((s, r) => s + (tilOre(r[felt]) || 0), 0);
		const fasit = {
			antall: fasitA.length,
			nettoØre: sumØre(fasitA, "netto"),
			mvaØre: sumØre(fasitA, "mva"),
			agentNettoØre: sumØre(
				fasitA,
				"netto",
				(r) => r.selger_av_rekord === "produsent",
			),
			prinsipalNettoØre: sumØre(
				fasitA,
				"netto",
				(r) => r.selger_av_rekord === "kortreist",
			),
			takeØre: sumØre(
				fasitA,
				"take_eff",
				(r) => r.selger_av_rekord === "produsent",
			),
		};
		fasit.takeMvaØre = fasitA
			.filter(
				(r) => r.selger_av_rekord === "produsent" && tilOre(r.take_eff) > 0,
			)
			.reduce(
				(s, r) => s + Math.floor((tilOre(r.take_eff) * 250 + 500) / 1000),
				0,
			);
		const ordrerMedAgent = new Set(
			fasitA
				.filter((r) => r.selger_av_rekord === "produsent")
				.map((r) => r.ordre_id),
		).size;
		console.log(`[E3] RÅ DB-FASIT (Postgres, produsent A=${P1.produsent_navn}, periode ${FRA}..${TIL}):
  varelinjer: ${fasit.antall} (linjetype=vare, ordre.status betalt+)
  sum netto (vare, 15 %): ${øreTilKr(fasit.nettoØre)}  |  sum mva 15 %: ${øreTilKr(fasit.mvaØre)}
  derav agent (selger_av_rekord=produsent): ${øreTilKr(fasit.agentNettoØre)}  |  prinsipal (kortreist): ${øreTilKr(fasit.prinsipalNettoØre)}
  take-rate-grunnlag (tjeneste 25 %): ${øreTilKr(fasit.takeØre)}  |  mva 25 %: ${øreTilKr(fasit.takeMvaØre)}
  ordrer med agent-linjer: ${ordrerMedAgent}  |  B2B-fixture-ordre: ${b2bFixture.ordreId}
  produsent B (${P2.produsent_navn}) har ${fasitB.length} varelinjer i samme periode (RLS-kontroll)`);

		// ---------- (i)+(ii)+(iii) CSV som produsent A ----------
		const oleJar = await loggInn(PROD_A);
		const qs = `fra=${FRA}&til=${TIL}`;
		const csvRes = await hent(base, `/api/eksport/csv?${qs}`, oleJar);
		{
			const f = [];
			if (csvRes.status !== 200) f.push(`GET csv → ${csvRes.status} != 200`);
			if (!/text\/csv/.test(csvRes.contentType))
				f.push(`content-type=${csvRes.contentType}`);
			if (!/attachment; filename=/.test(csvRes.disposition))
				f.push("mangler attachment-Content-Disposition");
			const csv = parseCsv(csvRes.body);
			if (csv.header !== AVTALT_CSV_HEADER) {
				f.push(
					`CSV-header avviker fra avtalt skjema:\n  fil:    ${csv.header}\n  avtalt: ${AVTALT_CSV_HEADER}`,
				);
			}
			const vareRader = csv.rader.filter((r) => r.linjetype === "vare");
			const provRader = csv.rader.filter((r) => r.linjetype === "provisjon");

			// (i) SUM + id-sett == SQL-fasit (vis begge tall).
			const filNetto = vareRader.reduce((s, r) => s + tilOre(r.netto_belop), 0);
			const filMva = vareRader.reduce((s, r) => s + tilOre(r.mva_belop), 0);
			const filBrutto = vareRader.reduce(
				(s, r) => s + tilOre(r.brutto_belop),
				0,
			);
			console.log(
				`[E3] FILENS TALL (csv, produsent A): ${vareRader.length} vare-rader, netto ${øreTilKr(filNetto)}, mva ${øreTilKr(filMva)}, brutto ${øreTilKr(filBrutto)}; ${provRader.length} provisjon-rader, netto ${øreTilKr(provRader.reduce((s, r) => s + tilOre(r.netto_belop), 0))}, mva ${øreTilKr(provRader.reduce((s, r) => s + tilOre(r.mva_belop), 0))}`,
			);
			const filIdSett = new Set(vareRader.map((r) => r.kilde_ordrelinje_id));
			const dbIdSett = new Set(fasitA.map((r) => r.id));
			for (const id of dbIdSett)
				if (!filIdSett.has(id))
					f.push(`DB-linje ${id.slice(0, 8)}… mangler i CSV`);
			for (const id of filIdSett)
				if (!dbIdSett.has(id))
					f.push(`CSV-linje ${id.slice(0, 8)}… finnes ikke i DB-fasit`);
			if (filNetto !== fasit.nettoØre)
				f.push(
					`netto: fil ${øreTilKr(filNetto)} != SQL ${øreTilKr(fasit.nettoØre)}`,
				);
			if (filMva !== fasit.mvaØre)
				f.push(`mva: fil ${øreTilKr(filMva)} != SQL ${øreTilKr(fasit.mvaØre)}`);
			if (filBrutto !== fasit.nettoØre + fasit.mvaØre)
				f.push("brutto != netto+mva");
			krav.i =
				logg(
					"RUNTIME",
					f.length === 0,
					"(i) E3 SUM: CSV == SQL-sum av A sine ordrelinjer i perioden (id-sett + beløp)",
					f.length
						? f.slice(0, 6).join(" | ")
						: `${vareRader.length}/${fasit.antall} varelinjer; fil netto ${øreTilKr(filNetto)} == SQL ${øreTilKr(fasit.nettoØre)}; mva ${øreTilKr(filMva)} == SQL ${øreTilKr(fasit.mvaØre)}`,
				) && krav.i;

			// (ii) MVA-SPLITT 15/25 per linjetype + standardkoder.
			const f2 = [];
			for (const r of vareRader) {
				if (r.mva_prosent !== "15")
					f2.push(
						`vare-rad ${r.kilde_ordrelinje_id.slice(0, 8)}…: mva ${r.mva_prosent} != 15`,
					);
				const forventetKode = r.rolle === "agent" ? "31" : "";
				if (r.saft_mva_kode !== forventetKode)
					f2.push(
						`vare-rad ${r.kilde_ordrelinje_id.slice(0, 8)}…: saft-kode «${r.saft_mva_kode}» != «${forventetKode}»`,
					);
			}
			for (const r of provRader) {
				if (r.mva_prosent !== "25")
					f2.push(`provisjon-rad: mva ${r.mva_prosent} != 25`);
				if (r.saft_mva_kode !== "1")
					f2.push(
						`provisjon-rad: saft-kode ${r.saft_mva_kode} != 1 (inngående)`,
					);
			}
			const filTake = provRader.reduce((s, r) => s + tilOre(r.netto_belop), 0);
			const filTakeMva = provRader.reduce((s, r) => s + tilOre(r.mva_belop), 0);
			if (filTake !== fasit.takeØre)
				f2.push(
					`provisjonsgrunnlag: fil ${øreTilKr(filTake)} != SQL take-sum ${øreTilKr(fasit.takeØre)}`,
				);
			if (filTakeMva !== fasit.takeMvaØre)
				f2.push(
					`provisjons-mva: fil ${øreTilKr(filTakeMva)} != SQL ${øreTilKr(fasit.takeMvaØre)}`,
				);
			krav.ii =
				logg(
					"RUNTIME",
					f2.length === 0,
					"(ii) E3 MVA-SPLITT: vare 15 % (kode 31 på agent) / tjeneste 25 % (kode 1) == SQL per sats",
					f2.length
						? f2.slice(0, 6).join(" | ")
						: `15 %: ${øreTilKr(filMva)} på ${vareRader.length} vare-rader; 25 %: ${øreTilKr(filTakeMva)} på ${provRader.length} provisjon-rader (take ${øreTilKr(filTake)})`,
				) && krav.ii;

			// (iii) selger_av_rekord-merking ordrett fra DB.
			const f3 = [];
			const dbSelger = new Map(fasitA.map((r) => [r.id, r.selger_av_rekord]));
			for (const r of vareRader) {
				const db = dbSelger.get(r.kilde_ordrelinje_id);
				if (r.selger_av_rekord !== db)
					f3.push(
						`${r.kilde_ordrelinje_id.slice(0, 8)}…: fil=${r.selger_av_rekord} != DB=${db}`,
					);
				const forventetRolle = db === "produsent" ? "agent" : "prinsipal";
				if (r.rolle !== forventetRolle)
					f3.push(
						`${r.kilde_ordrelinje_id.slice(0, 8)}…: rolle=${r.rolle} != ${forventetRolle}`,
					);
			}
			for (const r of provRader) {
				if (r.selger_av_rekord !== "kortreist" || r.rolle !== "prinsipal")
					f3.push(
						"provisjon-rad er ikke merket kortreist/prinsipal (0007: provisjonslinjen selges av Kortreist)",
					);
			}
			const antallAgent = vareRader.filter((r) => r.rolle === "agent").length;
			const antallPrinsipal = vareRader.length - antallAgent;
			krav.iii =
				logg(
					"RUNTIME",
					f3.length === 0,
					"(iii) E3 SELGER-AV-REKORD: agent-/prinsipal-merking per rad == DB ordrett",
					f3.length
						? f3.slice(0, 6).join(" | ")
						: `${antallAgent} agent- og ${antallPrinsipal} prinsipal-varelinjer matcher DB; provisjon merket kortreist/prinsipal`,
				) && krav.iii;

			// (iv-del-1) RLS i A sin fil: ingen av B sine linje-id-er.
			const f4 = [];
			const bIder = fasitB.map((r) => r.id);
			const lekkasje = bIder.filter((id) => csvRes.body.includes(id));
			console.log(
				`[E3] RLS: B har ${bIder.length} varelinjer i perioden; A sin CSV inneholder ${lekkasje.length} av dem (forventet 0)`,
			);
			if (lekkasje.length > 0)
				f4.push(
					`A sin CSV lekker B-linjer: ${lekkasje.map((i) => i.slice(0, 8)).join(",")}`,
				);

			// (iv-del-2) andre vei: B ser egne, ingen av A sine.
			const fiskJar = await loggInn(PROD_B);
			const csvB = await hent(base, `/api/eksport/csv?${qs}`, fiskJar);
			if (csvB.status !== 200) f4.push(`B sin csv → ${csvB.status} != 200`);
			const aIder = fasitA.map((r) => r.id);
			const lekkasjeB = aIder.filter((id) => csvB.body.includes(id));
			if (lekkasjeB.length > 0)
				f4.push(
					`B sin CSV lekker A-linjer: ${lekkasjeB.map((i) => i.slice(0, 8)).join(",")}`,
				);
			const bEgneIFil = bIder.filter((id) => csvB.body.includes(id));
			if (bEgneIFil.length !== bIder.length)
				f4.push(
					`B ser ${bEgneIFil.length}/${bIder.length} av egne linjer (kontroll mot «alltid tom»)`,
				);

			// (iv-del-3) tilgangs-negativer.
			const anon = await hent(base, `/api/eksport/csv?${qs}`, null);
			if (anon.status !== 401)
				f4.push(`uinnlogget csv → ${anon.status} != 401`);
			const kariCsv = await hent(base, `/api/eksport/csv?${qs}`, kariJar);
			if (kariCsv.status !== 403)
				f4.push(`forbruker (kari) csv → ${kariCsv.status} != 403`);
			const fremmed = await hent(
				base,
				`/api/eksport/csv?${qs}&produsent=${P2.produsent_id}`,
				oleJar,
			);
			if (fremmed.status !== 404)
				f4.push(`A med B sin produsent-id → ${fremmed.status} != 404`);
			const ugyldig = await hent(
				base,
				`/api/eksport/csv?fra=2026-13-40&til=${TIL}`,
				oleJar,
			);
			if (ugyldig.status !== 400)
				f4.push(`ugyldig dato → ${ugyldig.status} != 400`);
			const ukjentFmt = await hent(
				base,
				`/api/eksport/tripletex?${qs}`,
				oleJar,
			);
			if (ukjentFmt.status !== 404)
				f4.push(`ukjent format → ${ukjentFmt.status} != 404`);
			console.log(
				`[E3] tilgang: uinnlogget=${anon.status}, forbruker=${kariCsv.status}, fremmed produsent-id=${fremmed.status}, ugyldig dato=${ugyldig.status}, ukjent format=${ukjentFmt.status}`,
			);
			krav.iv =
				logg(
					"RUNTIME",
					f4.length === 0,
					"(iv) E3 RLS: A↔B isolert begge veier; uinnlogget 401, ikke-produsent 403, fremmed produsent-id 404",
					f4.length
						? f4.slice(0, 6).join(" | ")
						: `0/${bIder.length} B-linjer hos A og 0/${aIder.length} A-linjer hos B; B ser ${bIder.length}/${bIder.length} egne; 401/403/404/400 som forventet`,
				) && krav.iv;
		}

		// ---------- (v) SAF-T + EHF + side ----------
		{
			const f5 = [];
			const qs = `fra=${FRA}&til=${TIL}`;
			// SAF-T
			const saft = await hent(base, `/api/eksport/saft?${qs}`, oleJar);
			if (saft.status !== 200) f5.push(`GET saft → ${saft.status} != 200`);
			if (!/application\/xml/.test(saft.contentType))
				f5.push(`saft content-type=${saft.contentType}`);
			const vf = xmlVelformet(saft.body, "saft");
			if (!vf.ok) f5.push(`SAF-T ikke velformet: ${vf.feil}`);
			if (
				!saft.body.includes(
					'<AuditFile xmlns="urn:StandardAuditFile-Taxation-Financial:NO">',
				)
			)
				f5.push("SAF-T mangler AuditFile-rot med forankret namespace");
			for (const el of [
				"<Header>",
				"<MasterFiles>",
				"<GeneralLedgerEntries>",
				"<TaxAccountingBasis>A</TaxAccountingBasis>",
				`<SelectionStartDate>${FRA}</SelectionStartDate>`,
				`<SelectionEndDate>${TIL}</SelectionEndDate>`,
				"<AuditFileVersion>1.30</AuditFileVersion>",
				"<AuditFileCountry>NO</AuditFileCountry>",
			]) {
				if (!saft.body.includes(el)) f5.push(`SAF-T mangler ${el}`);
			}
			const totDebet = saft.body.match(/<TotalDebit>([\d.]+)<\/TotalDebit>/);
			const totKredit = saft.body.match(/<TotalCredit>([\d.]+)<\/TotalCredit>/);
			if (!totDebet || !totKredit || totDebet[1] !== totKredit[1])
				f5.push(
					`SAF-T ubalansert: TotalDebit=${totDebet && totDebet[1]} != TotalCredit=${totKredit && totKredit[1]}`,
				);
			const antallEntries = saft.body.match(
				/<NumberOfEntries>(\d+)<\/NumberOfEntries>/,
			);
			if (!antallEntries || Number(antallEntries[1]) !== ordrerMedAgent)
				f5.push(
					`NumberOfEntries=${antallEntries && antallEntries[1]} != ordrer med agent-linjer i SQL=${ordrerMedAgent}`,
				);
			// 3000-salgssummen == KUN A-agent-netto (RLS-/§7-beviset i SAF-T).
			let salgssumØre = 0;
			const trxRe =
				/<AccountID>3000<\/AccountID>[\s\S]*?<CreditAmount>\s*<Amount>([\d.]+)<\/Amount>/g;
			let m;
			while ((m = trxRe.exec(saft.body)) !== null)
				salgssumØre += Math.round(Number(m[1]) * 100);
			console.log(
				`[E3] SAF-T: TotalDebit=${totDebet && totDebet[1]} TotalCredit=${totKredit && totKredit[1]}; konto 3000-kredit ${øreTilKr(salgssumØre)} vs SQL agent-netto ${øreTilKr(fasit.agentNettoØre)}; NumberOfEntries=${antallEntries && antallEntries[1]}`,
			);
			if (salgssumØre !== fasit.agentNettoØre)
				f5.push(
					`SAF-T 3000-kredit ${øreTilKr(salgssumØre)} != SQL agent-netto ${øreTilKr(fasit.agentNettoØre)}`,
				);
			if (fasit.agentNettoØre > 0) {
				if (!/<TaxCode>31<\/TaxCode>/.test(saft.body))
					f5.push("SAF-T mangler utgående mva-kode 31 (15 %)");
				if (fasit.takeØre > 0 && !/<TaxCode>1<\/TaxCode>/.test(saft.body))
					f5.push("SAF-T mangler inngående mva-kode 1 (provisjon)");
			}

			// EHF for B2B-fixturen.
			const ehf = await hent(
				base,
				`/api/eksport/ehf?${qs}&ordre=${b2bFixture.ordreId}`,
				oleJar,
			);
			if (ehf.status !== 200) f5.push(`GET ehf → ${ehf.status} != 200`);
			const vfE = xmlVelformet(ehf.body, "ehf");
			if (!vfE.ok) f5.push(`EHF ikke velformet: ${vfE.feil}`);
			if (
				!ehf.body.includes(
					"<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>",
				)
			)
				f5.push("EHF mangler eksakt CustomizationID (PEPPOL-EN16931-R004)");
			if (
				!ehf.body.includes(
					"<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>",
				)
			)
				f5.push("EHF mangler eksakt ProfileID (PEPPOL-EN16931-R007)");
			if (
				!ehf.body.includes(
					'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"',
				)
			)
				f5.push("EHF mangler UBL Invoice-2-namespace");
			if (!/<cbc:InvoiceTypeCode>380<\/cbc:InvoiceTypeCode>/.test(ehf.body))
				f5.push("EHF mangler InvoiceTypeCode 380");
			if (
				!/<cbc:ID>S<\/cbc:ID>\s*<cbc:Percent>15<\/cbc:Percent>/.test(
					ehf.body.replace(/\n\s*/g, ""),
				) &&
				!/<cbc:ID>S<\/cbc:ID>[\s\S]{0,40}<cbc:Percent>15<\/cbc:Percent>/.test(
					ehf.body,
				)
			)
				f5.push("EHF mangler mva-kategori S med Percent 15 (UNCL5305)");
			// Beløp: kun A sin agent-linje i fixturen (4 × P1-pris).
			const b2bFasit = (
				await pg.query(
					`select round(enhetspris * mengde, 2)::text as netto,
				        round(round(enhetspris * mengde, 2) * mva_sats, 2)::text as mva, id
				   from public.ordrelinje
				  where ordre_id = $1 and produsent_id = $2 and linjetype = 'vare'`,
					[b2bFixture.ordreId, P1.produsent_id],
				)
			).rows;
			const b2bNetto = sumØre(b2bFasit, "netto");
			const b2bMva = sumØre(b2bFasit, "mva");
			const lineExt = ehf.body.match(
				/<cbc:LineExtensionAmount currencyID="NOK">([\d.]+)<\/cbc:LineExtensionAmount>/,
			);
			const payable = ehf.body.match(
				/<cbc:PayableAmount currencyID="NOK">([\d.]+)<\/cbc:PayableAmount>/,
			);
			console.log(
				`[E3] EHF (B2B-ordre ${String(b2bFixture.ordreId).slice(0, 8)}…): LineExtensionAmount=${lineExt && lineExt[1]} vs SQL A-agent-netto ${øreTilKr(b2bNetto)}; PayableAmount=${payable && payable[1]} vs SQL brutto ${øreTilKr(b2bNetto + b2bMva)}`,
			);
			if (!lineExt || Math.round(Number(lineExt[1]) * 100) !== b2bNetto)
				f5.push(
					`EHF LineExtensionAmount ${lineExt && lineExt[1]} != SQL ${øreTilKr(b2bNetto)}`,
				);
			if (
				!payable ||
				Math.round(Number(payable[1]) * 100) !== b2bNetto + b2bMva
			)
				f5.push(
					`EHF PayableAmount ${payable && payable[1]} != SQL ${øreTilKr(b2bNetto + b2bMva)}`,
				);
			const antallInvoiceLines = (ehf.body.match(/<cac:InvoiceLine>/g) || [])
				.length;
			if (antallInvoiceLines !== b2bFasit.length)
				f5.push(
					`EHF har ${antallInvoiceLines} InvoiceLine != ${b2bFasit.length} A-agent-linjer (B sin linje skal IKKE være med)`,
				);
			const bLinjeIder = b2bLinjer.rows
				.filter((r) => r.produsent_id === P2.produsent_id)
				.map((r) => r.id);
			if (bLinjeIder.some((id) => ehf.body.includes(id)))
				f5.push("EHF lekker B sin B2B-linje");
			// EHF uten B2B i perioden → ærlig 404 (mot et vindu uten ordrer).
			const tomEhf = await hent(
				base,
				`/api/eksport/ehf?fra=2020-01-01&til=2020-01-31`,
				oleJar,
			);
			if (tomEhf.status !== 404)
				f5.push(`ehf uten B2B-ordrer → ${tomEhf.status} != 404`);

			// Eksportsiden under vakt.
			const side = await hent(
				base,
				`/portal/oppgjor/eksport?fra=${FRA}&til=${TIL}`,
				oleJar,
			);
			if (side.status !== 200)
				f5.push(`GET /portal/oppgjor/eksport (A) → ${side.status} != 200`);
			for (const tekst of [
				"Regnskapseksport",
				"Last ned CSV",
				"Last ned SAF-T",
				"EHF",
			]) {
				if (!side.body.includes(tekst))
					f5.push(`eksportsiden mangler «${tekst}»`);
			}
			const sideAnon = await hent(base, `/portal/oppgjor/eksport`, null);
			if (
				![303, 307, 308].includes(sideAnon.status) ||
				!sideAnon.location.includes("/login")
			)
				f5.push(
					`uinnlogget side → ${sideAnon.status} ${sideAnon.location} (forventet redirect /login)`,
				);
			const oppgjorSide = await hent(base, `/portal/oppgjor`, oleJar);
			if (!oppgjorSide.body.includes("/portal/oppgjor/eksport"))
				f5.push("/portal/oppgjor mangler lenken til eksportsiden");

			krav.v =
				logg(
					"RUNTIME",
					f5.length === 0,
					"(v) E3 SKJEMA: CSV-header == avtalt skjema; SAF-T/EHF velformet med forankrede elementer og DB-beløp; side under vakt",
					f5.length
						? f5.slice(0, 8).join(" | ")
						: `SAF-T balansert (${totDebet && totDebet[1]}) med 3000-kredit == agent-netto; EHF ${antallInvoiceLines} linje(r) == DB, eksakte BIS 3.0-identifikatorer; side 200 m/ nedlastinger, uinnlogget → /login`,
				) && krav.v;
		}
	} catch (e) {
		console.error(`[verify-WEB-T24] flyt-feil: ${e.stack || e}`);
		krav.i = false;
		krav.ii = false;
		krav.iii = false;
		krav.iv = false;
		krav.v = false;
	} finally {
		// Rydd B2B-fixturen — alltid, også ved feil.
		if (pg && b2bFixture.ordreId) {
			try {
				await pg.query(`delete from public.ordrelinje where ordre_id = $1`, [
					b2bFixture.ordreId,
				]);
				await pg.query(`delete from public.ordre where id = $1`, [
					b2bFixture.ordreId,
				]);
			} catch (e) {
				console.error(
					`[verify-WEB-T24] ADVARSEL: klarte ikke rydde B2B-fixturen: ${e.message}`,
				);
			}
		}
		if (pg) {
			try {
				await pg.end();
			} catch {
				// allerede lukket
			}
		}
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
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T24] ${alle.length - feilet.length}/${alle.length} krav oppfylt${feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T24] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
