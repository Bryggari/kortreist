#!/usr/bin/env node
/**
 * verify-WEB-T14.js — selv-verifisering for WEB-T14 (bondeportal: rolle-gating
 * + dashboard som KUN viser egne data, kanon §2 / §14-R3). Kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Ingen nøkler/tokens/passord
 * i output. Auth-mønsteret (cookie-jar, web-login, token fra sesjonscookie)
 * er gjenbrukt fra verify-WEB-T04.js.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  ikke-innlogget → redirect til /login: GET /portal (og nestet
 *      /portal/parti/ny) uten cookies svarer 3xx med Location → /login.
 *  (b) RUNTIME  forbruker-rolle avvises: kari@kunde.no (kun forbruker) logger
 *      inn via webets egen login-flyt; GET /portal gir «Ingen tilgang» i
 *      script-strippet SSR-HTML og INGEN portaldata (ingen «Aktive partier»,
 *      ingen produsentnavn, ingen test-sporings-id-er). Samme for nestet
 *      /portal/parti/ny (layout-vakten dekker hele subtreet for innlogget
 *      ikke-produsent — ikke bare uinnlogget).
 *  (c) RUNTIME  produsent ser KUN egne partier/ordrelinjer:
 *      Testdata settes opp via LOKAL_DB_URL (én mikset ordre fra kari med én
 *      linje til Huseby Gård (ole@bonde.no) og én til Berg Fiskemottak
 *      (fisk@seed.kortreist.test), ett endelig salgsbilag (er_mal=false) per
 *      produsent-linje, pluss ett IKKE-offentlig testparti per produsent —
 *      mengde 0 → utenfor katalog-policyen (0006)).
 *      - Dashboard-HTML: ole ser eget testparti-merke, egen ordrelinje-sum,
 *        eget oppgjør (brutto/netto fra KUN egen linje) og «1 endelig
 *        salgsbilag.» (RLS-count) — og ALDRI fisk sitt testparti-merke eller
 *        «Berg Fiskemottak». Symmetrisk for fisk (beviser at scopingen ikke
 *        er hardkodet).
 *      - RLS (PostgREST med access-token fra webets egne sesjonscookies +
 *        anon-nøkkel): ole leser ordrelinjene i den miksede ordren → KUN egen
 *        linje (1 av 2); fisk → KUN sin (1 av 2); kari (forbruker/ordre-eier)
 *        ser begge (2 — kontroll: linjene finnes, §14-R3 andre halvdel);
 *        kryss-lesing av det andre testpartiet → 0 rader; eier → 1 rad;
 *        anonym → 0 rader. Salgsbilag: ole/fisk ser KUN bilaget for egen
 *        linje (1 av 2), kari (ordre-eier) begge, anonym 0.
 *      Testdata slettes alltid (pre- og post-opprydding på deterministiske
 *      id-er + sporings-merke VERIFY-T14-%); DB tilbake til seed-tilstand.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T14.js
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

// Testbruker-passord: env-overstyring (gitignored .env/.env.local) foran
// lokal-fixturen — verdien logges ALDRI.
const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const PRODUSENT_A = "ole@bonde.no"; // Huseby Gård
const PRODUSENT_B = "fisk@seed.kortreist.test"; // Berg Fiskemottak
const FORBRUKER = "kari@kunde.no"; // kun forbruker-rolle
const START_FRIST_MS = 90 * 1000;

// Deterministiske test-id-er (gyldige uuid-er, kun hex) → idempotent
// pre-/post-opprydding uten LIKE-søk på id.
const T = {
	partiA: "7e571400-0000-4000-8000-00000000a001",
	partiB: "7e571400-0000-4000-8000-00000000b001",
	kurv: "7e571400-0000-4000-8000-00000000c001",
	ordre: "7e571400-0000-4000-8000-00000000d001",
	linjeA: "7e571400-0000-4000-8000-00000000e001",
	linjeB: "7e571400-0000-4000-8000-00000000e002",
	bilagA: "7e571400-0000-4000-8000-00000000f001",
	bilagB: "7e571400-0000-4000-8000-00000000f002",
};
const SPOR_A = "VERIFY-T14-PARTI-A";
const SPOR_B = "VERIFY-T14-PARTI-B";

// Forventet oppgjør for ole fra KUN egen linje (2 × 100, take-rate 10):
const LINJE_A = { mengde: 2, enhetspris: 100, takeRate: 10 };
const LINJE_B = { mengde: 1, enhetspris: 50, takeRate: 5 };

// Samme formatering som packages/core/web/format.ts (kronerDesimal) — kjører
// på samme Node/ICU som serveren, så strengene er identiske.
const krDesimal = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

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

// ------------------------------------------------------------------
// Lokal stack + DB-URL (kun env/.env.local — aldri hardkodet, aldri logget)
// ------------------------------------------------------------------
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
		"[verify-WEB-T14] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

// ------------------------------------------------------------------
// Cookie-jar + token-uthenting (gjenbrukt fra verify-WEB-T04.js)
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
		// base64url inneholder ikke %-sekvenser — behold rå verdi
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
		body: new URLSearchParams(felter),
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

async function hentMedJar(base, sti, jar) {
	const res = await fetch(base + sti, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return {
		status: res.status,
		location: res.headers.get("location") || "",
		html: await res.text(),
	};
}

/** Strip <script>…</script> — det som er igjen er ren SSR-HTML. */
function utenScript(html) {
	return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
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

async function loggInn(base, epost, etikett) {
	const jar = new CookieJar();
	const r = await postSkjema(
		base,
		"/api/auth/innlogging",
		{ epost, passord: TEST_PASSORD },
		jar,
	);
	if (r.status !== 303 || r.location.includes("feil=")) {
		throw new Error(
			`${etikett}: web-login feilet (status=${r.status} location=${r.location})`,
		);
	}
	const token = hentAccessToken(jar);
	if (!token) throw new Error(`${etikett}: fant ikke access-token i cookies`);
	return { jar, token };
}

function lagTokenKlient(apiUrl, anonNøkkel, accessToken) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
		global: accessToken
			? { headers: { Authorization: `Bearer ${accessToken}` } }
			: {},
	});
}

// ------------------------------------------------------------------
// Testdata via LOKAL_DB_URL (postgres er tabelleier → forbi RLS; KUN for
// setup/teardown — selve RLS-assertions går via PostgREST med web-tokens)
// ------------------------------------------------------------------
async function ryddTestdata(pg) {
	// ordre-cascade sletter ordrelinjene; partier til slutt (FK fra linjer).
	await pg.query("delete from public.ordre where id = $1", [T.ordre]);
	await pg.query("delete from public.kurv where id = $1", [T.kurv]);
	await pg.query("delete from public.parti where sporings_id like $1", [
		"VERIFY-T14-%",
	]);
}

async function settOppTestdata(pg) {
	const en = async (sql, params, hva) => {
		const r = await pg.query(sql, params);
		if (r.rows.length !== 1) throw new Error(`fant ikke ${hva}`);
		return r.rows[0];
	};
	const brukerFor = (epost) =>
		en(
			`select b.id from public.bruker b
			  join auth.users u on u.id = b.auth_user_id
			 where u.email = $1`,
			[epost],
			`bruker ${epost}`,
		);
	const produsentFor = (brukerId) =>
		en(
			"select id, navn from public.produsent where bruker_id = $1 order by navn limit 1",
			[brukerId],
			`produsent for bruker ${brukerId}`,
		);
	const produktFor = (produsentId) =>
		en(
			"select id, navn from public.produkt where produsent_id = $1 order by navn limit 1",
			[produsentId],
			`produkt for produsent ${produsentId}`,
		);

	const brukerA = await brukerFor(PRODUSENT_A);
	const brukerB = await brukerFor(PRODUSENT_B);
	const brukerK = await brukerFor(FORBRUKER);
	const prodA = await produsentFor(brukerA.id);
	const prodB = await produsentFor(brukerB.id);
	const produktA = await produktFor(prodA.id);
	const produktB = await produktFor(prodB.id);

	// IKKE-offentlige testpartier (mengde 0 → utenfor katalog-policy 0006,
	// status pakket → «aktivt» på eierens dashboard).
	const partiSql = `insert into public.parti
		(id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
		 sporings_id, status, pris_grunnlag)
		values ($1, $2, '1_kurant', 0, 'produsent', $3, 'pakket', $4)`;
	await pg.query(partiSql, [T.partiA, produktA.id, SPOR_A, LINJE_A.enhetspris]);
	await pg.query(partiSql, [T.partiB, produktB.id, SPOR_B, LINJE_B.enhetspris]);

	// Mikset ordre fra kari (forbruker): én linje per produsent (§14-R3-case).
	await pg.query(
		`insert into public.kurv (id, forbruker_id, status) values ($1, $2, 'bestilt')`,
		[T.kurv, brukerK.id],
	);
	await pg.query(
		`insert into public.ordre (id, kurv_id, type, status, belop_brutto)
		 values ($1, $2, 'b2c', 'betalt', $3)`,
		[
			T.ordre,
			T.kurv,
			LINJE_A.mengde * LINJE_A.enhetspris + LINJE_B.mengde * LINJE_B.enhetspris,
		],
	);
	const linjeSql = `insert into public.ordrelinje
		(id, ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype,
		 selger_av_rekord, mva_sats, take_rate_belop)
		values ($1, $2, $3, $4, $5, $6, 'vare', 'produsent', 0.150, $7)`;
	await pg.query(linjeSql, [
		T.linjeA,
		T.ordre,
		T.partiA,
		prodA.id,
		LINJE_A.mengde,
		LINJE_A.enhetspris,
		LINJE_A.takeRate,
	]);
	await pg.query(linjeSql, [
		T.linjeB,
		T.ordre,
		T.partiB,
		prodB.id,
		LINJE_B.mengde,
		LINJE_B.enhetspris,
		LINJE_B.takeRate,
	]);

	// Endelige salgsbilag (er_mal=false) — ett per produsent-linje (Hendelse B,
	// §14-R4). RLS: salgsbilag_select_produsent via egen ordrelinje.
	const bilagSql = `insert into public.salgsbilag
		(id, ordre_id, ordrelinje_id, utsteder, er_mal)
		values ($1, $2, $3, 'produsent', false)`;
	await pg.query(bilagSql, [T.bilagA, T.ordre, T.linjeA]);
	await pg.query(bilagSql, [T.bilagB, T.ordre, T.linjeB]);

	return { prodA, prodB };
}

async function hoved() {
	const krav = { a: true, b: true, c: true };
	let webProsess = null;
	let pg = null;

	// ---------- lokal stack + nøkler (logges aldri) ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && (status.API_URL || "");
	if (apiUrl !== LOKAL_API_URL) {
		logg(
			"RUNTIME",
			false,
			"lokal stack",
			`API_URL=${apiUrl || "(mangler)"} != ${LOKAL_API_URL} — start lokal stack med \`pnpm db:start\``,
		);
		oppsummerOgAvslutt({ a: false, b: false, c: false });
		return;
	}
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg("RUNTIME", false, "lokal stack", "fant ikke anon-nøkkel i status");
		oppsummerOgAvslutt({ a: false, b: false, c: false });
		return;
	}
	const dbUrl = lesDbUrl();

	// ---------- testdata (pre-opprydding → setup) ----------
	let navnA = "";
	let navnB = "";
	try {
		const { Client } = require("pg");
		pg = new Client({ connectionString: dbUrl });
		await pg.connect();
		await ryddTestdata(pg); // selvhelende ved tidligere avbrutt kjøring
		const { prodA, prodB } = await settOppTestdata(pg);
		navnA = prodA.navn;
		navnB = prodB.navn;
		logg(
			"RUNTIME",
			true,
			"testdata satt opp",
			`mikset ordre (betalt) med én linje til ${navnA} og én til ${navnB}; ett ikke-offentlig testparti per produsent (mengde 0)`,
		);
	} catch (e) {
		logg("RUNTIME", false, "testdata satt opp", String(e.message || e));
		if (pg) await pg.end().catch(() => {});
		oppsummerOgAvslutt({ a: false, b: false, c: false });
		return;
	}

	// ---------- bygg + start web-serveren ----------
	const webEnv = {
		NEXT_PUBLIC_SUPABASE_URL: apiUrl,
		NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
	};
	const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
	if (bygg.kode !== 0) {
		logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
		await ryddOgAvslutt(pg, null, { a: false, b: false, c: false });
		return;
	}
	logg(
		"RUNTIME",
		true,
		"next build",
		"exit 0 (env fra lokal `supabase status`)",
	);

	const port = await ledigPort(4510, 4599);
	const base = `http://127.0.0.1:${port}`;
	const nextBin = path.join(ROT, "node_modules", "next", "dist", "bin", "next");
	let serverLogg = "";
	webProsess = spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
		cwd: WEB,
		env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
		detached: true,
		stdio: ["ignore", "pipe", "pipe"],
	});
	webProsess.stdout.on("data", (d) => (serverLogg += d));
	webProsess.stderr.on("data", (d) => (serverLogg += d));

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
			// serveren booter
		}
		await pause(1500);
	}
	if (!oppe) {
		logg(
			"RUNTIME",
			false,
			"next start",
			`serveren svarte ikke innen ${START_FRIST_MS / 1000}s; logg: ${serverLogg.slice(-1500)}`,
		);
		await ryddOgAvslutt(pg, webProsess, { a: false, b: false, c: false });
		return;
	}

	try {
		// ---------- (a) ikke-innlogget → redirect /login ----------
		for (const sti of ["/portal", "/portal/parti/ny"]) {
			const r = await hentMedJar(base, sti, null);
			const ok =
				r.status >= 300 &&
				r.status < 400 &&
				/\/login(\?|$)/.test(new URL(r.location, base).pathname + "");
			if (
				!logg(
					"RUNTIME",
					ok,
					`(a) uinnlogget GET ${sti} → redirect /login`,
					ok
						? `status=${r.status}, Location=${r.location}`
						: `status=${r.status}, Location=${r.location || "(mangler)"}`,
				)
			)
				krav.a = false;
		}

		// ---------- innlogginger (ekte web-login-flyt) ----------
		const ole = await loggInn(base, PRODUSENT_A, "ole");
		const fisk = await loggInn(base, PRODUSENT_B, "fisk");
		const kari = await loggInn(base, FORBRUKER, "kari");
		logg(
			"RUNTIME",
			true,
			"web-login for produsent A/B + forbruker",
			"303 uten feilkode; sesjonscookies satt (tokens logges aldri)",
		);

		// ---------- (b) forbruker-rolle → ingen tilgang ----------
		{
			const r = await hentMedJar(base, "/portal", kari.jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status} (forventet 200)`);
			if (!ssr.includes("Ingen tilgang"))
				feil.push("mangler «Ingen tilgang» i SSR-HTML");
			if (ssr.includes("Aktive partier"))
				feil.push("LEKKASJE: dashboard-seksjonen «Aktive partier» rendres");
			for (const [navn, merke] of [
				[`${navnA}-testparti`, SPOR_A],
				[`${navnB}-testparti`, SPOR_B],
				[navnA, navnA],
				[navnB, navnB],
			]) {
				if (ssr.includes(merke)) feil.push(`LEKKASJE: ${navn} i HTML`);
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) forbruker (kari) avvises uten portaldata",
					feil.length
						? feil.join(" | ")
						: "200 med «Ingen tilgang»; ingen dashboard-seksjoner, produsentnavn eller test-sporings-id-er i script-strippet SSR-HTML",
				)
			)
				krav.b = false;

			// Nestet /portal/*-rute: layout-vakten dekker hele subtreet — også
			// for INNLOGGET ikke-produsent (ikke bare uinnlogget som i (a)).
			const rNestet = await hentMedJar(base, "/portal/parti/ny", kari.jar);
			const ssrNestet = utenScript(rNestet.html);
			const feilNestet = [];
			if (rNestet.status !== 200)
				feilNestet.push(`status=${rNestet.status} (forventet 200)`);
			if (!ssrNestet.includes("Ingen tilgang"))
				feilNestet.push("mangler «Ingen tilgang» i SSR-HTML");
			// Unikt sideinnholds-merke (IKKE «Registrer parti» — den teksten står
			// også i den globale footeren på alle sider).
			if (ssrNestet.includes("Tilbake til portalen"))
				feilNestet.push(
					"LEKKASJE: pakk→signer-sidens innhold («Tilbake til portalen») rendres",
				);
			if (ssrNestet.includes("Aktive partier"))
				feilNestet.push("LEKKASJE: dashboard-innhold rendres");
			if (
				!logg(
					"RUNTIME",
					feilNestet.length === 0,
					"(b) forbruker avvises også på nestet /portal/parti/ny",
					feilNestet.length
						? feilNestet.join(" | ")
						: "200 med «Ingen tilgang»; verken pakk→signer-innhold eller dashboard i script-strippet SSR-HTML",
				)
			)
				krav.b = false;
		}

		// ---------- (c1) dashboard-HTML: kun egne data ----------
		const sjekkDashboard = async (etikett, jar, egen, andres) => {
			const r = await hentMedJar(base, "/portal", jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes(egen.navn))
				feil.push(`mangler eget produsentnavn «${egen.navn}»`);
			if (!ssr.includes(egen.spor))
				feil.push(`mangler eget testparti-merke ${egen.spor}`);
			for (const streng of egen.belop) {
				if (!ssr.includes(streng))
					feil.push(`mangler forventet beløp «${streng}» (egen linje)`);
			}
			if (!ssr.includes("1 endelig salgsbilag."))
				feil.push(
					"mangler «1 endelig salgsbilag.» (RLS-count av eget endelige bilag)",
				);
			if (ssr.includes(andres.spor))
				feil.push(`LEKKASJE: ${andres.spor} (andres testparti) i HTML`);
			if (ssr.includes(andres.navn))
				feil.push(`LEKKASJE: produsentnavn «${andres.navn}» i HTML`);
			if (ssr.includes("Ingen tilgang"))
				feil.push("«Ingen tilgang» rendres for produsent");
			return logg(
				"RUNTIME",
				feil.length === 0,
				`(c) dashboard for ${etikett} viser KUN egne data`,
				feil.length
					? feil.join(" | ")
					: `eget navn + ${egen.spor} + egne beløp (${egen.belop.join(", ")}) + «1 endelig salgsbilag.» i SSR-HTML; ingen spor av ${andres.navn}/${andres.spor}`,
			);
		};

		const bruttoA = krDesimal.format(LINJE_A.mengde * LINJE_A.enhetspris);
		const nettoA = krDesimal.format(
			LINJE_A.mengde * LINJE_A.enhetspris - LINJE_A.takeRate,
		);
		const bruttoB = krDesimal.format(LINJE_B.mengde * LINJE_B.enhetspris);
		const nettoB = krDesimal.format(
			LINJE_B.mengde * LINJE_B.enhetspris - LINJE_B.takeRate,
		);
		if (
			!(await sjekkDashboard(
				`ole (${navnA})`,
				ole.jar,
				{ navn: navnA, spor: SPOR_A, belop: [bruttoA, nettoA] },
				{ navn: navnB, spor: SPOR_B },
			))
		)
			krav.c = false;
		if (
			!(await sjekkDashboard(
				`fisk (${navnB})`,
				fisk.jar,
				{ navn: navnB, spor: SPOR_B, belop: [bruttoB, nettoB] },
				{ navn: navnA, spor: SPOR_A },
			))
		)
			krav.c = false;

		// ---------- (c2) RLS via PostgREST med web-sesjonstokens ----------
		{
			const klientOle = lagTokenKlient(apiUrl, anonNøkkel, ole.token);
			const klientFisk = lagTokenKlient(apiUrl, anonNøkkel, fisk.token);
			const klientKari = lagTokenKlient(apiUrl, anonNøkkel, kari.token);
			const klientAnon = lagTokenKlient(apiUrl, anonNøkkel, null);
			const feil = [];

			const linjer = async (klient, etikett) => {
				const r = await klient
					.from("ordrelinje")
					.select("id")
					.eq("ordre_id", T.ordre);
				if (r.error) {
					feil.push(
						`${etikett}: ordrelinje-spørring feilet: ${r.error.message}`,
					);
					return [];
				}
				return r.data.map((x) => x.id).sort();
			};
			const oleLinjer = await linjer(klientOle, "ole");
			if (oleLinjer.join(",") !== T.linjeA)
				feil.push(
					`ole ser [${oleLinjer.join(",")}] (forventet KUN egen linje ${T.linjeA})`,
				);
			const fiskLinjer = await linjer(klientFisk, "fisk");
			if (fiskLinjer.join(",") !== T.linjeB)
				feil.push(
					`fisk ser [${fiskLinjer.join(",")}] (forventet KUN egen linje ${T.linjeB})`,
				);
			const kariLinjer = await linjer(klientKari, "kari");
			if (kariLinjer.join(",") !== [T.linjeA, T.linjeB].sort().join(","))
				feil.push(
					`kari (ordre-eier) ser ${kariLinjer.length} linjer (forventet begge — kontroll på at linjene finnes)`,
				);

			const partiTeller = async (klient, partiId, etikett) => {
				const r = await klient.from("parti").select("id").eq("id", partiId);
				if (r.error) {
					feil.push(`${etikett}: parti-spørring feilet: ${r.error.message}`);
					return -1;
				}
				return r.data.length;
			};
			if ((await partiTeller(klientOle, T.partiB, "ole→B")) !== 0)
				feil.push("ole kan lese fisk sitt ikke-offentlige testparti");
			if ((await partiTeller(klientFisk, T.partiA, "fisk→A")) !== 0)
				feil.push("fisk kan lese ole sitt ikke-offentlige testparti");
			if ((await partiTeller(klientOle, T.partiA, "ole→A")) !== 1)
				feil.push("ole ser ikke sitt eget testparti (kontroll feilet)");
			if ((await partiTeller(klientFisk, T.partiB, "fisk→B")) !== 1)
				feil.push("fisk ser ikke sitt eget testparti (kontroll feilet)");
			const anonA = await partiTeller(klientAnon, T.partiA, "anon→A");
			const anonB = await partiTeller(klientAnon, T.partiB, "anon→B");
			if (anonA !== 0 || anonB !== 0)
				feil.push(`anonym klient ser testpartier (A=${anonA}, B=${anonB})`);

			// Salgsbilag (kanon §2: produsent ser egne bilag): hver produsent ser
			// KUN bilaget knyttet til egen ordrelinje; kari (ordre-eier) ser begge
			// (kontroll); anonym ser ingen.
			const bilag = async (klient, etikett) => {
				const r = await klient
					.from("salgsbilag")
					.select("id")
					.in("id", [T.bilagA, T.bilagB]);
				if (r.error) {
					feil.push(
						`${etikett}: salgsbilag-spørring feilet: ${r.error.message}`,
					);
					return [];
				}
				return r.data.map((x) => x.id).sort();
			};
			const oleBilag = await bilag(klientOle, "ole");
			if (oleBilag.join(",") !== T.bilagA)
				feil.push(
					`ole ser salgsbilag [${oleBilag.join(",")}] (forventet KUN eget ${T.bilagA})`,
				);
			const fiskBilag = await bilag(klientFisk, "fisk");
			if (fiskBilag.join(",") !== T.bilagB)
				feil.push(
					`fisk ser salgsbilag [${fiskBilag.join(",")}] (forventet KUN eget ${T.bilagB})`,
				);
			const kariBilag = await bilag(klientKari, "kari");
			if (kariBilag.join(",") !== [T.bilagA, T.bilagB].sort().join(","))
				feil.push(
					`kari (ordre-eier) ser ${kariBilag.length} salgsbilag (forventet begge — kontroll)`,
				);
			const anonBilag = await bilag(klientAnon, "anon");
			if (anonBilag.length !== 0)
				feil.push(`anonym klient ser ${anonBilag.length} salgsbilag`);

			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) RLS: produsent leser KUN egne ordrelinjer/partier/salgsbilag",
					feil.length
						? feil.slice(0, 6).join(" | ")
						: `mikset ordre: ole → kun ${T.linjeA.slice(-4)}, fisk → kun ${T.linjeB.slice(-4)}, kari (forbruker/eier) → begge; kryss-parti 0 rader begge veier, eier 1 rad, anonym 0; salgsbilag: ole → kun ${T.bilagA.slice(-4)}, fisk → kun ${T.bilagB.slice(-4)}, kari → begge, anonym 0 — alt med access-token fra webets egne sesjonscookies + anon-nøkkel`,
				)
			)
				krav.c = false;
		}
	} catch (e) {
		logg("RUNTIME", false, "uventet feil i sjekkene", String(e.message || e));
		krav.a = krav.b = krav.c = false;
	}

	await ryddOgAvslutt(pg, webProsess, krav);
}

async function ryddOgAvslutt(pg, webProsess, krav) {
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
	if (pg) {
		try {
			await ryddTestdata(pg);
			const rest = await pg.query(
				"select (select count(*) from public.ordre where id = $1)::int +" +
					" (select count(*) from public.kurv where id = $2)::int +" +
					" (select count(*) from public.salgsbilag where id in ($3, $4))::int +" +
					" (select count(*) from public.parti where sporings_id like 'VERIFY-T14-%')::int as n",
				[T.ordre, T.kurv, T.bilagA, T.bilagB],
			);
			logg(
				"RUNTIME",
				rest.rows[0].n === 0,
				"opprydding av testdata",
				rest.rows[0].n === 0
					? "ordre+kurv+testpartier slettet — DB tilbake til seed-tilstand"
					: `${rest.rows[0].n} testrader gjenstår — sjekk manuelt (VERIFY-T14-%)`,
			);
		} catch (e) {
			logg("RUNTIME", false, "opprydding av testdata", String(e.message || e));
		}
		await pg.end().catch(() => {});
	}
	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T14 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
