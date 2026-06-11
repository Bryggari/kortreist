#!/usr/bin/env node
/**
 * verify-WEB-T17.js — selv-verifisering for WEB-T17 (portal: varer/restparti
 * + ordrer + oppgjør; funcspec §3.4, kanon §3 Ordrelinje/§14-R3, §4 Hendelse
 * A, §14-R4 bilag per selger-av-rekord). Kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Ingen nøkler/tokens/passord i output.
 * Auth-/cookie-/token- og testdata-mønsteret er gjenbrukt fra
 * verify-WEB-T14/T16.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  gating: uinnlogget GET /portal/varer + /portal/ordrer +
 *      /portal/oppgjor → 3xx /login; uinnlogget POST ./varer/restparti
 *      (gyldige felter) → 303 /login; innlogget forbruker (kari) får
 *      «Ingen tilgang» på alle tre — uten restparti-skjema, ordrelinjer
 *      eller bilag-id-er i script-strippet SSR-HTML.
 *  (b) RUNTIME  «legg ut restparti raskt» publiserer via pakk→signer-veien:
 *      ole (Huseby Gård) ser skjemaet (action=/portal/varer/restparti) og
 *      egne varer (testprodukt + eget testparti-merke, ALDRI fisk sitt);
 *      POST (mengde med norsk komma) → 303 ?publisert=<parti_id>; databasen
 *      har KLASSE 2-parti (2_ukurant, status pakket, kr-<32hex>) MED alle
 *      Hendelse A-artefaktene (sporingspost sekvens 1, merking, HACCP,
 *      salgsbilag-MAL er_mal=true/utsteder produsent/mva 0.15) — beviset på
 *      at restparti gikk gjennom den atomiske pakk→signer-veien, ikke en
 *      egen insert; count-delta nøyaktig +1 per artefakt-tabell;
 *      bekreftelsen viser «Restparti publisert» + Klasse 2 + sporings-id og
 *      partiet står i varelisten. Negativer uten residue: kari POST-er oles
 *      produkt → feil=eier; ole POST-er negativ mengde → feil=verdier;
 *      counts uendret.
 *  (c) RUNTIME  RLS-isolasjon i mikset ordre (§14-R3): én ordre fra kari med
 *      én linje til ole og én til fisk. /portal/ordrer for ole viser KUN
 *      egen linje (eget testparti-merke + egen «Din andel»-sum) og ALDRI
 *      fisk sitt merke/navn — symmetrisk for fisk. PostgREST (web-tokens +
 *      anon-nøkkel): ole → kun egen linje (1 av 2), fisk → kun sin (1 av 2),
 *      kari (ordre-eier) → begge (kontroll), anonym → 0.
 *  (d) RUNTIME  oppgjør lister egne bilag: /portal/oppgjor for ole viser
 *      eget endelige salgsbilag (bilag-id i HTML) + oppgjørs-sum fra KUN
 *      egen linje, og ALDRI fisk sitt bilag — symmetrisk for fisk.
 *      Dokument-seksjonen samler restpartiets sporings-id med bilag-mal.
 *      PostgREST: ole → kun eget bilag (1 av 2), fisk → kun sitt, kari
 *      (ordre-eier) → begge (kontroll), anonym → 0.
 *  (r) RUNTIME  opprydding: testdata (VERIFY-T17-% + deterministiske id-er)
 *      slettes pre- og post-kjøring; counts tilbake til baseline — DB i
 *      seed-tilstand.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T17.js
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

const PRODUSENT_A = "ole@bonde.no"; // Huseby Gård (seed)
const PRODUSENT_B = "fisk@seed.kortreist.test"; // Berg Fiskemottak (seed)
const FORBRUKER = "kari@kunde.no"; // kun forbruker-rolle (seed)
const PRODUKT_NAVN = "VERIFY-T17-Restgulrot"; // LIKE 'VERIFY-T17-%' i opprydding
const SPORINGS_REGEX = /^kr-[0-9a-f]{32}$/;
const START_FRIST_MS = 90 * 1000;

// Deterministiske test-id-er (gyldige uuid-er, kun hex) → idempotent
// pre-/post-opprydding (mønster fra verify-WEB-T14).
const T = {
	produkt: "7e571700-0000-4000-8000-00000000a001",
	partiA: "7e571700-0000-4000-8000-00000000a101",
	partiB: "7e571700-0000-4000-8000-00000000b101",
	kurv: "7e571700-0000-4000-8000-00000000c001",
	ordre: "7e571700-0000-4000-8000-00000000d001",
	linjeA: "7e571700-0000-4000-8000-00000000e001",
	linjeB: "7e571700-0000-4000-8000-00000000e002",
	bilagA: "7e571700-0000-4000-8000-00000000f001",
	bilagB: "7e571700-0000-4000-8000-00000000f002",
};
const SPOR_A = "VERIFY-T17-PARTI-A";
const SPOR_B = "VERIFY-T17-PARTI-B";

// Mikset ordre: én linje per produsent (§14-R3-case, samme tall som T14).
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
		"[verify-WEB-T17] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

// ------------------------------------------------------------------
// Cookie-jar + token (gjenbrukt fra verify-WEB-T04/T14/T16)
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
	// felter: array av [navn, verdi]-par eller objekt.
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

/** Strip <script>…</script> + React-tekstnode-kommentarer (<!-- -->) —
 *  det som er igjen er ren SSR-HTML med sammenhengende tekst. */
function utenScript(html) {
	return html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<!--[\s\S]*?-->/g, "");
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
		[
			["epost", epost],
			["passord", TEST_PASSORD],
		],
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

/** Lokasjon → pathname+query relativt base (Location kan være absolutt). */
function relativLokasjon(location, base) {
	const u = new URL(location, base);
	return u.pathname + u.search;
}

function datoOmDager(dager) {
	const d = new Date();
	d.setDate(d.getDate() + dager);
	return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------
// Testdata via LOKAL_DB_URL (postgres er tabelleier → forbi RLS; KUN for
// setup/teardown/assertions — selve flyten kjører gjennom webserveren)
// ------------------------------------------------------------------
const COUNT_TABELLER = [
	"parti",
	"sporingspost",
	"haccp",
	"salgsbilag",
	"ordre",
	"ordrelinje",
	"kurv",
	"produkt",
];

async function tellAlt(pg) {
	const r = await pg.query(
		"select " +
			COUNT_TABELLER.map(
				(t) => `(select count(*) from public.${t})::int as ${t}`,
			).join(", "),
	);
	return r.rows[0];
}

function likeCounts(a, b) {
	return COUNT_TABELLER.every((t) => a[t] === b[t]);
}

function visCounts(c) {
	return COUNT_TABELLER.map((t) => `${t}=${c[t]}`).join(" ");
}

/** Artefakt-delsett (samme fire tabeller som Hendelse A skriver til). */
function artefaktDelta(før, etter) {
	return {
		parti: etter.parti - før.parti,
		sporingspost: etter.sporingspost - før.sporingspost,
		haccp: etter.haccp - før.haccp,
		salgsbilag: etter.salgsbilag - før.salgsbilag,
	};
}

async function ryddTestdata(pg) {
	// Rekkefølge styrt av FK-er (0001/0004): ordre-cascade sletter
	// ordrelinjer + endelige bilag; sporingspost er RESTRICT på parti og
	// slettes før partiene; parti-cascade sletter haccp + bilag-mal;
	// produktet (VERIFY-T17-%) til slutt (parti.produkt_id er RESTRICT).
	await pg.query("delete from public.ordre where id = $1", [T.ordre]);
	await pg.query("delete from public.kurv where id = $1", [T.kurv]);
	await pg.query(
		`delete from public.sporingspost where parti_id in (
		   select pa.id from public.parti pa
		   left join public.produkt pr on pr.id = pa.produkt_id
		   where pa.sporings_id like 'VERIFY-T17-%' or pr.navn like 'VERIFY-T17-%')`,
	);
	await pg.query(
		`delete from public.parti
		  where sporings_id like 'VERIFY-T17-%'
		     or produkt_id in (select id from public.produkt where navn like 'VERIFY-T17-%')`,
	);
	await pg.query(`delete from public.produkt where navn like 'VERIFY-T17-%'`);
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
	const produktB = await produktFor(prodB.id);

	// Testprodukt hos ole — restparti-POST-en i (b) bruker dette, og
	// LIKE 'VERIFY-T17-%' gjør oppryddingen idempotent.
	await pg.query(
		`insert into public.produkt (id, produsent_id, navn, kategori, enhet)
		 values ($1, $2, $3, 'gronnsaker', 'kg')`,
		[T.produkt, prodA.id, PRODUKT_NAVN],
	);

	// IKKE-offentlige testpartier (mengde 0 → utenfor katalog-policy 0006).
	const partiSql = `insert into public.parti
		(id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
		 sporings_id, status, pris_grunnlag)
		values ($1, $2, '1_kurant', 0, 'produsent', $3, 'pakket', $4)`;
	await pg.query(partiSql, [T.partiA, T.produkt, SPOR_A, LINJE_A.enhetspris]);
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
		(id, ordre_id, ordrelinje_id, utsteder, er_mal, linjer)
		values ($1, $2, $3, 'produsent', false, $4::jsonb)`;
	await pg.query(bilagSql, [
		T.bilagA,
		T.ordre,
		T.linjeA,
		JSON.stringify([
			{ linjetype: "vare", mva_sats: 0.15, mengde: LINJE_A.mengde },
		]),
	]);
	await pg.query(bilagSql, [
		T.bilagB,
		T.ordre,
		T.linjeB,
		JSON.stringify([
			{ linjetype: "vare", mva_sats: 0.15, mengde: LINJE_B.mengde },
		]),
	]);

	return { prodA, prodB, produktB };
}

/** Hendelse A-artefaktene for ett parti (postgres-rolle, kun assertions). */
async function artefakterForParti(pg, partiId) {
	const parti = await pg.query(
		`select pa.id, pa.status, pa.kvalitetsklasse,
		        pa.mengde_tilgjengelig::text as mengde,
		        pa.pris_grunnlag::text as pris,
		        pa.sporings_id, pa.holdbarhet::text as holdbarhet,
		        pa.merking_navn, pa.merking_produsent,
		        pr.navn as produkt_navn, pr.produsent_id
		   from public.parti pa
		   join public.produkt pr on pr.id = pa.produkt_id
		  where pa.id = $1`,
		[partiId],
	);
	const spor = await pg.query(
		`select id, sekvens, hendelse, qr_ref from public.sporingspost
		  where parti_id = $1 order by sekvens`,
		[partiId],
	);
	const haccp = await pg.query(
		`select id, temp_sone, signatur from public.haccp where parti_id = $1`,
		[partiId],
	);
	const bilag = await pg.query(
		`select id, utsteder, er_mal, linjer from public.salgsbilag
		  where parti_id = $1`,
		[partiId],
	);
	return {
		parti: parti.rows[0] ?? null,
		sporingsposter: spor.rows,
		haccp: haccp.rows,
		bilag: bilag.rows,
	};
}

// ------------------------------------------------------------------
// Hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const krav = { a: true, b: true, c: true, d: true, r: true };
	const feilAlle = () => {
		for (const k of Object.keys(krav)) krav[k] = false;
	};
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
		feilAlle();
		oppsummerOgAvslutt(krav);
		return;
	}
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg("RUNTIME", false, "lokal stack", "fant ikke anon-nøkkel i status");
		feilAlle();
		oppsummerOgAvslutt(krav);
		return;
	}
	const dbUrl = lesDbUrl();

	// ---------- DB + pre-opprydding (selvhelende) + baseline + testdata ----------
	let baseline = null;
	let navnA = "";
	let navnB = "";
	let produktNavnB = "";
	try {
		const { Client } = require("pg");
		pg = new Client({ connectionString: dbUrl });
		await pg.connect();
		await ryddTestdata(pg); // selvhelende ved tidligere avbrutt kjøring
		baseline = await tellAlt(pg);
		const { prodA, prodB, produktB } = await settOppTestdata(pg);
		navnA = prodA.navn;
		navnB = prodB.navn;
		produktNavnB = produktB.navn;
		logg(
			"RUNTIME",
			true,
			"testdata satt opp",
			`baseline ${visCounts(baseline)}; testprodukt «${PRODUKT_NAVN}» hos ${navnA}; ` +
				`mikset ordre (betalt) med én linje til ${navnA} og én til ${navnB}; ett endelig bilag per linje`,
		);
	} catch (e) {
		logg("RUNTIME", false, "testdata satt opp", String(e.message || e));
		if (pg) await pg.end().catch(() => {});
		feilAlle();
		oppsummerOgAvslutt(krav);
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
		await ryddOgAvslutt(pg, baseline, null, krav, true);
		return;
	}
	logg(
		"RUNTIME",
		true,
		"next build",
		"exit 0 (env fra lokal `supabase status`)",
	);

	const port = await ledigPort(4810, 4899);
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
		await ryddOgAvslutt(pg, baseline, webProsess, krav, true);
		return;
	}

	try {
		const holdbarhet = datoOmDager(14);
		const restpartiFelter = (produktId, mengdeStr) => [
			["produkt_id", produktId],
			["mengde", mengdeStr],
			["pris", "19.9"],
			["holdbarhet", holdbarhet],
			["temp_sone", "kjøl"],
		];

		// ---------- (a) gating ----------
		for (const sti of ["/portal/varer", "/portal/ordrer", "/portal/oppgjor"]) {
			const r = await hentMedJar(base, sti, null);
			const ok =
				r.status >= 300 &&
				r.status < 400 &&
				/\/login(\?|$)/.test(new URL(r.location, base).pathname);
			if (
				!logg(
					"RUNTIME",
					ok,
					`(a) uinnlogget GET ${sti} → redirect /login`,
					`status=${r.status}, Location=${r.location || "(mangler)"}`,
				)
			)
				krav.a = false;
		}
		{
			const post = await postSkjema(
				base,
				"/portal/varer/restparti",
				restpartiFelter("00000000-0000-4000-8000-000000000000", "1"),
				null,
			);
			const ok =
				post.status === 303 &&
				/\/login(\?|$)/.test(new URL(post.location, base).pathname);
			if (
				!logg(
					"RUNTIME",
					ok,
					"(a) uinnlogget POST ./varer/restparti → 303 /login",
					`status=${post.status}, Location=${post.location || "(mangler)"}`,
				)
			)
				krav.a = false;
		}

		const kari = await loggInn(base, FORBRUKER, "kari");
		{
			const sjekker = [
				{
					sti: "/portal/varer",
					lekkasje: [
						['action="/portal/varer/restparti"', "restparti-skjemaet"],
						['name="mengde"', "skjemafelter"],
						[SPOR_A, `${navnA}-testpartiet`],
					],
				},
				{
					sti: "/portal/ordrer",
					lekkasje: [
						["Din andel", "ordrelinje-innhold"],
						[SPOR_A, "ole-testpartiet"],
						[SPOR_B, "fisk-testpartiet"],
					],
				},
				{
					sti: "/portal/oppgjor",
					lekkasje: [
						[T.bilagA, "oles bilag-id"],
						[T.bilagB, "fisks bilag-id"],
						["Netto til deg", "oppgjørs-innhold"],
					],
				},
			];
			for (const { sti, lekkasje } of sjekker) {
				const r = await hentMedJar(base, sti, kari.jar);
				const ssr = utenScript(r.html);
				const feil = [];
				if (r.status !== 200) feil.push(`status=${r.status}`);
				if (!ssr.includes("Ingen tilgang"))
					feil.push("mangler «Ingen tilgang»");
				for (const [merke, hva] of lekkasje) {
					if (ssr.includes(merke)) feil.push(`LEKKASJE: ${hva} i HTML`);
				}
				if (
					!logg(
						"RUNTIME",
						feil.length === 0,
						`(a) innlogget forbruker (kari) avvises på ${sti}`,
						feil.length
							? feil.join(" | ")
							: "200 med «Ingen tilgang», ingen portaldata",
					)
				)
					krav.a = false;
			}
		}

		// ---------- (b) «legg ut restparti raskt» via pakk→signer ----------
		const ole = await loggInn(base, PRODUSENT_A, "ole");
		const fisk = await loggInn(base, PRODUSENT_B, "fisk");
		logg(
			"RUNTIME",
			true,
			"web-login for ole/fisk (produsenter) og kari (forbruker)",
			"303 uten feilkode; sesjonscookies satt (tokens logges aldri)",
		);
		{
			const r = await hentMedJar(base, "/portal/varer", ole.jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("Legg ut restparti"))
				feil.push("mangler «Legg ut restparti»-knappen/overskriften");
			if (!ssr.includes('action="/portal/varer/restparti"'))
				feil.push("mangler restparti-skjemaets action");
			if (!ssr.includes(PRODUKT_NAVN))
				feil.push("testproduktet vises ikke i produktvalget");
			if (!ssr.includes(SPOR_A))
				feil.push("eget testparti-merke mangler i varelisten");
			if (ssr.includes(SPOR_B))
				feil.push(`LEKKASJE: ${navnB} sitt testparti i HTML`);
			if (ssr.includes(navnB)) feil.push(`LEKKASJE: «${navnB}» i HTML`);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) /portal/varer viser restparti-skjema + KUN egne varer",
					feil.length
						? feil.join(" | ")
						: `200 med skjema (action=/portal/varer/restparti), «${PRODUKT_NAVN}» og ${SPOR_A}; ingen spor av ${navnB}`,
				)
			)
				krav.b = false;
		}

		let restPartiId = null;
		let restSporingsId = null;
		{
			const før = await tellAlt(pg);
			const r = await postSkjema(
				base,
				"/portal/varer/restparti",
				restpartiFelter(T.produkt, "7,5"), // norsk komma — normaliseres i ruta
				ole.jar,
			);
			const feil = [];
			const lok = r.status === 303 ? relativLokasjon(r.location, base) : "";
			const m = lok.match(/^\/portal\/varer\?publisert=([0-9a-f-]{36})$/i);
			if (r.status !== 303 || !m) {
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 → /portal/varer?publisert=<uuid>)`,
				);
			} else {
				restPartiId = m[1];
				const a = await artefakterForParti(pg, restPartiId);
				if (!a.parti) feil.push("parti-raden finnes ikke");
				else {
					if (a.parti.kvalitetsklasse !== "2_ukurant")
						feil.push(
							`klasse=${a.parti.kvalitetsklasse} (restparti SKAL være 2_ukurant)`,
						);
					if (a.parti.status !== "pakket")
						feil.push(`status=${a.parti.status}`);
					if (Number(a.parti.mengde) !== 7.5)
						feil.push(`mengde=${a.parti.mengde} (komma-normalisering feilet?)`);
					if (Number(a.parti.pris) !== 19.9) feil.push(`pris=${a.parti.pris}`);
					if (a.parti.holdbarhet !== holdbarhet)
						feil.push(`holdbarhet=${a.parti.holdbarhet}`);
					if (!SPORINGS_REGEX.test(a.parti.sporings_id))
						feil.push(
							`sporings_id «${a.parti.sporings_id}» matcher ikke kr-<32hex>`,
						);
					restSporingsId = a.parti.sporings_id;
					if (a.parti.produkt_navn !== PRODUKT_NAVN)
						feil.push(`produkt=${a.parti.produkt_navn}`);
					if (a.parti.merking_navn !== PRODUKT_NAVN)
						feil.push(`merking_navn=${a.parti.merking_navn}`);
					if (a.parti.merking_produsent !== navnA)
						feil.push(`merking_produsent=${a.parti.merking_produsent}`);
				}
				if (a.sporingsposter.length !== 1) {
					feil.push(`${a.sporingsposter.length} sporingsposter (forventet 1)`);
				} else {
					const s = a.sporingsposter[0];
					if (Number(s.sekvens) !== 1) feil.push(`sekvens=${s.sekvens}`);
					if (s.hendelse !== "pakket") feil.push(`hendelse=${s.hendelse}`);
					if (s.qr_ref !== restSporingsId)
						feil.push(`qr_ref=${s.qr_ref} ≠ sporings_id`);
				}
				if (a.haccp.length !== 1) {
					feil.push(`${a.haccp.length} HACCP-poster (forventet 1)`);
				} else if (a.haccp[0].temp_sone !== "kjøl") {
					feil.push(`temp_sone=${a.haccp[0].temp_sone}`);
				}
				if (a.bilag.length !== 1) {
					feil.push(`${a.bilag.length} salgsbilag (forventet 1 mal)`);
				} else {
					const b = a.bilag[0];
					if (b.er_mal !== true) feil.push("salgsbilag er ikke mal");
					if (b.utsteder !== "produsent") feil.push(`utsteder=${b.utsteder}`);
					const linje = Array.isArray(b.linjer) ? b.linjer[0] : null;
					if (!linje || Number(linje.mva_sats) !== 0.15)
						feil.push(`mva_sats=${linje ? linje.mva_sats : "(mangler)"}`);
				}
				const delta = artefaktDelta(før, await tellAlt(pg));
				if (
					delta.parti !== 1 ||
					delta.sporingspost !== 1 ||
					delta.haccp !== 1 ||
					delta.salgsbilag !== 1
				)
					feil.push(
						`count-delta parti=${delta.parti} sporingspost=${delta.sporingspost} haccp=${delta.haccp} salgsbilag=${delta.salgsbilag} (forventet +1 overalt)`,
					);
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) restparti-POST oppretter KLASSE 2-parti via pakk→signer (alle artefakter)",
					feil.length
						? feil.join(" | ")
						: `303 → ?publisert=…; parti 2_ukurant/pakket (7,5 kg à 19.90) + sporingspost(seq 1) + HACCP(kjøl) + bilag-mal(mva 0.15) i DB; delta +1 per tabell; sporings_id=${restSporingsId}`,
				)
			)
				krav.b = false;
		}
		{
			const feil = [];
			if (!restPartiId) {
				feil.push("ingen publisert-id fra POST-steget");
			} else {
				const r = await hentMedJar(
					base,
					`/portal/varer?publisert=${restPartiId}`,
					ole.jar,
				);
				const ssr = utenScript(r.html);
				if (r.status !== 200) feil.push(`status=${r.status}`);
				if (!ssr.includes("Restparti publisert"))
					feil.push("mangler «Restparti publisert»-bekreftelsen");
				if (!ssr.includes("Klasse 2"))
					feil.push("mangler Klasse 2-merket i bekreftelsen");
				const forekomster = restSporingsId
					? ssr.split(restSporingsId).length - 1
					: 0;
				if (forekomster < 2)
					feil.push(
						`sporings-id-en vises ${forekomster} gang(er) (forventet ≥2: bekreftelse + vareliste)`,
					);
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) bekreftelsen leser partiet tilbake under eier-RLS + viser det i varelisten",
					feil.length
						? feil.join(" | ")
						: "200 med «Restparti publisert», Klasse 2 og sporings-id i både bekreftelse og vareliste",
				)
			)
				krav.b = false;
		}
		{
			// Negativer uten residue: feil eier + ugyldige verdier.
			const før = await tellAlt(pg);
			const feil = [];
			const r1 = await postSkjema(
				base,
				"/portal/varer/restparti",
				restpartiFelter(T.produkt, "1"),
				kari.jar,
			);
			if (r1.status !== 303 || !r1.location.includes("feil=eier"))
				feil.push(
					`kari-POST: status=${r1.status}, Location=${r1.location} (forventet 303 med feil=eier)`,
				);
			const r2 = await postSkjema(
				base,
				"/portal/varer/restparti",
				restpartiFelter(T.produkt, "-3"),
				ole.jar,
			);
			if (r2.status !== 303 || !r2.location.includes("feil=verdier"))
				feil.push(
					`negativ mengde: status=${r2.status}, Location=${r2.location} (forventet 303 med feil=verdier)`,
				);
			const etter = await tellAlt(pg);
			if (!likeCounts(før, etter))
				feil.push(
					`RESIDUE etter avviste forsøk: før ${visCounts(før)} → etter ${visCounts(etter)}`,
				);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) avviste restparti-forsøk (feil eier / ugyldige verdier) persisterer ingenting",
					feil.length
						? feil.join(" | ")
						: "kari → feil=eier, negativ mengde → feil=verdier; counts uendret",
				)
			)
				krav.b = false;
		}

		// ---------- (c) /portal/ordrer: KUN egne linjer i mikset ordre ----------
		const bruttoA = krDesimal.format(LINJE_A.mengde * LINJE_A.enhetspris);
		const bruttoB = krDesimal.format(LINJE_B.mengde * LINJE_B.enhetspris);
		const sjekkOrdrer = async (etikett, jar, egen, andres) => {
			const r = await hentMedJar(base, "/portal/ordrer", jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("Dine ordrer")) feil.push("mangler «Dine ordrer»");
			if (!ssr.includes(T.ordre)) feil.push("den miksede ordren vises ikke");
			if (!ssr.includes(egen.spor))
				feil.push(`mangler eget linjemerke ${egen.spor}`);
			if (!ssr.includes("Din andel")) feil.push("mangler «Din andel»");
			if (!ssr.includes(egen.belop))
				feil.push(`mangler egen andel «${egen.belop}»`);
			if (ssr.includes(andres.spor))
				feil.push(`LEKKASJE: ${andres.spor} (andres linje) i HTML`);
			if (ssr.includes(andres.navn))
				feil.push(`LEKKASJE: produsentnavn «${andres.navn}» i HTML`);
			if (ssr.includes(andres.belop))
				feil.push(`LEKKASJE: andres linjebeløp «${andres.belop}» i HTML`);
			return logg(
				"RUNTIME",
				feil.length === 0,
				`(c) /portal/ordrer for ${etikett} viser KUN egne linjer (§14-R3)`,
				feil.length
					? feil.join(" | ")
					: `mikset ordre ${T.ordre.slice(-4)} med ${egen.spor} og «Din andel» ${egen.belop}; ingen spor av ${andres.navn}/${andres.spor}/${andres.belop}`,
			);
		};
		if (
			!(await sjekkOrdrer(
				`ole (${navnA})`,
				ole.jar,
				{ spor: SPOR_A, belop: bruttoA },
				{ spor: SPOR_B, navn: navnB, belop: bruttoB },
			))
		)
			krav.c = false;
		if (
			!(await sjekkOrdrer(
				`fisk (${navnB})`,
				fisk.jar,
				{ spor: SPOR_B, belop: bruttoB },
				{ spor: SPOR_A, navn: navnA, belop: bruttoA },
			))
		)
			krav.c = false;
		{
			// RLS direkte (PostgREST med webets egne sesjonstokens + anon-nøkkel).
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
					`kari (ordre-eier) ser ${kariLinjer.length} linjer (forventet begge — kontroll)`,
				);
			const anonLinjer = await linjer(klientAnon, "anon");
			if (anonLinjer.length !== 0)
				feil.push(`anonym klient ser ${anonLinjer.length} ordrelinjer`);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) RLS: produsent leser KUN egne ordrelinjer i den miksede ordren",
					feil.length
						? feil.slice(0, 6).join(" | ")
						: `ole → kun ${T.linjeA.slice(-4)}, fisk → kun ${T.linjeB.slice(-4)}, kari (forbruker/eier) → begge, anonym → 0 — med access-token fra webets egne sesjonscookies`,
				)
			)
				krav.c = false;
		}

		// ---------- (d) /portal/oppgjor: egne bilag + dokumenter ----------
		const nettoA = krDesimal.format(
			LINJE_A.mengde * LINJE_A.enhetspris - LINJE_A.takeRate,
		);
		const nettoB = krDesimal.format(
			LINJE_B.mengde * LINJE_B.enhetspris - LINJE_B.takeRate,
		);
		const sjekkOppgjor = async (etikett, jar, egen, andres, ekstraEgne) => {
			const r = await hentMedJar(base, "/portal/oppgjor", jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("Oppgjør og dokumenter"))
				feil.push("mangler «Oppgjør og dokumenter»");
			if (!ssr.includes(egen.bilag))
				feil.push(`mangler eget endelige bilag ${egen.bilag.slice(-8)}`);
			for (const belop of egen.belop) {
				if (!ssr.includes(belop))
					feil.push(`mangler forventet oppgjørsbeløp «${belop}»`);
			}
			for (const merke of ekstraEgne) {
				if (!ssr.includes(merke))
					feil.push(`mangler eget dokument-merke ${merke}`);
			}
			if (ssr.includes(andres.bilag))
				feil.push(`LEKKASJE: andres bilag-id ${andres.bilag.slice(-8)} i HTML`);
			if (ssr.includes(andres.spor))
				feil.push(`LEKKASJE: ${andres.spor} (andres parti) i HTML`);
			if (ssr.includes(andres.navn))
				feil.push(`LEKKASJE: produsentnavn «${andres.navn}» i HTML`);
			return logg(
				"RUNTIME",
				feil.length === 0,
				`(d) /portal/oppgjor for ${etikett} lister KUN egne bilag/dokumenter`,
				feil.length
					? feil.join(" | ")
					: `eget bilag ${egen.bilag.slice(-4)} + beløp (${egen.belop.join(", ")}) + dokumenter (${ekstraEgne.length} merker); ingen spor av ${andres.navn}`,
			);
		};
		if (
			!(await sjekkOppgjor(
				`ole (${navnA})`,
				ole.jar,
				{ bilag: T.bilagA, belop: [bruttoA, nettoA] },
				{ bilag: T.bilagB, spor: SPOR_B, navn: navnB },
				// Dokument-seksjonen: oles testparti + restpartiet fra (b).
				[SPOR_A, ...(restSporingsId ? [restSporingsId] : [])],
			))
		)
			krav.d = false;
		if (
			!(await sjekkOppgjor(
				`fisk (${navnB})`,
				fisk.jar,
				{ bilag: T.bilagB, belop: [bruttoB, nettoB] },
				{ bilag: T.bilagA, spor: SPOR_A, navn: navnA },
				[SPOR_B],
			))
		)
			krav.d = false;
		{
			const klientOle = lagTokenKlient(apiUrl, anonNøkkel, ole.token);
			const klientFisk = lagTokenKlient(apiUrl, anonNøkkel, fisk.token);
			const klientKari = lagTokenKlient(apiUrl, anonNøkkel, kari.token);
			const klientAnon = lagTokenKlient(apiUrl, anonNøkkel, null);
			const feil = [];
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
					"(d) RLS: produsent leser KUN egne salgsbilag",
					feil.length
						? feil.slice(0, 6).join(" | ")
						: `ole → kun ${T.bilagA.slice(-4)}, fisk → kun ${T.bilagB.slice(-4)}, kari (forbruker/eier) → begge, anonym → 0`,
				)
			)
				krav.d = false;
		}
	} catch (e) {
		logg("RUNTIME", false, "uventet feil i sjekkene", String(e.message || e));
		krav.a = krav.b = krav.c = krav.d = false;
	}

	await ryddOgAvslutt(pg, baseline, webProsess, krav, false);
}

async function ryddOgAvslutt(pg, baseline, webProsess, krav, alleredeFeilet) {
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
			const etter = await tellAlt(pg);
			const rent = baseline ? likeCounts(baseline, etter) : false;
			if (
				!logg(
					"RUNTIME",
					rent,
					"(r) opprydding av testdata",
					rent
						? `ordre+kurv+testpartier+restparti+testprodukt slettet; counts tilbake til baseline (${visCounts(etter)}) — DB i seed-tilstand`
						: `counts ${visCounts(etter)} ≠ baseline ${baseline ? visCounts(baseline) : "(ukjent)"} — sjekk manuelt (VERIFY-T17-%)`,
				)
			)
				krav.r = false;
		} catch (e) {
			logg(
				"RUNTIME",
				false,
				"(r) opprydding av testdata",
				String(e.message || e),
			);
			krav.r = false;
		}
		await pg.end().catch(() => {});
	}
	if (alleredeFeilet) {
		for (const k of Object.keys(krav)) if (k !== "r") krav[k] = false;
	}
	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T17 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
