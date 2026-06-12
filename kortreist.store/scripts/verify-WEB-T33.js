#!/usr/bin/env node
/**
 * verify-WEB-T33.js — selv-verifisering for WEB-T33 (anmeldelser: lese/skrive-
 * flate mot anmeldelse-tabellen, funksjonsspec §4.8 / kanon §18.4-G3).
 *
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler/
 * passord hentes runtime fra `supabase status` + lokal-fixturen og skrives
 * ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T33 — exit 0 KUN hvis alle fem passerer):
 *  (a) RUNTIME  produktside-curl (rå HTTP, uten JS) viser anmeldelses-snitt +
 *               liste + verifisert-kjøper-merke der verifisert_kjoper er sann.
 *  (b) RUNTIME  ratinger < 5,0 er SYNLIGE i HTML-en (ikke filtrert bort —
 *               ingen mørke mønstre): vi seeder 4-/5-stjerners og krever at
 *               4-tallene står i lista.
 *  (c) RUNTIME  innlogget kjøper med betalt ordrelinje på varen får skrive via
 *               den ekte /api/anmeldelse-ruten (cookie-sesjon, RLS) → 303 ok,
 *               og raden får verifisert_kjoper=true UTLEDET (selv om klienten
 *               ikke kan sende feltet i det hele tatt).
 *  (d) RUNTIME  bruker UTEN ordrelinje på varen avvises av RLS via samme rute
 *               (303 avvist, ingen rad skrevet); og en rå klient-insert med
 *               verifisert_kjoper=true for ikke-kjøper utledes til false
 *               (trigger overstyrer klient-input).
 *  (e) STATISK+RUNTIME read-modellen (@kortreist/core/anmeldelse/lesModell) er
 *               importerbar fra BÅDE apps/web og apps/mobil (package-eksport
 *               ./anmeldelse/* + ekte module-resolve fra begge app-rotene),
 *               og sammenfatt() filtrerer ikke bort lave ratinger.
 *
 * Robusthet: gjenbruker login-/cookie-/token-mønsteret fra verify-WEB-T17 og
 * storage-status-retry fra T06. Testdata seedes via LOKAL_DB_URL (postgres-
 * eier → forbi RLS for setup/teardown/assertions); selve skrive-flyten kjører
 * gjennom webserveren slik at RLS faktisk håndheves.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T33.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const { LOKAL_TEST_PASSORD } = require("./lokal-forsokspersoner");

const ROT = path.resolve(__dirname, "..");
const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

// Forsøkspersoner (seed): kari = ren forbruker (vi gir HENNE et betalt kjøp på
// test-varen → verifisert); ole = produsent/forbruker uten kjøp på test-varen.
const KJOPER = "kari@kunde.no";
const IKKE_KJOPER = "ole@bonde.no";

// Deterministiske test-id-er (gyldige uuid-er, kun hex) → idempotent pre-/post-
// opprydding (mønster fra verify-WEB-T14/T17).
const T = {
	produkt: "33000000-0000-4000-8000-0000000000a1",
	parti: "33000000-0000-4000-8000-0000000000b1",
	kurv: "33000000-0000-4000-8000-0000000000c1",
	ordre: "33000000-0000-4000-8000-0000000000d1",
	linje: "33000000-0000-4000-8000-0000000000e1",
};
const SPOR = "VERIFY-T33-PARTI";
// Seedede anmeldelser fra ANDRE kjøpere (via superuser, verifisert_kjoper satt
// eksplisitt der vi ønsker merket) — blanding av 4 og 5 for (a)/(b).
const SEED_ANM = [
	{
		id: "33000000-0000-4000-8000-00000000aa01",
		rating: 5,
		verifisert: true,
		tekst: "Helt utmerket vare.",
	},
	{
		id: "33000000-0000-4000-8000-00000000aa02",
		rating: 4,
		verifisert: true,
		tekst: "Veldig god, litt liten.",
	},
	{
		id: "33000000-0000-4000-8000-00000000aa03",
		rating: 4,
		verifisert: true,
		tekst: "Solid kvalitet.",
	},
	{
		id: "33000000-0000-4000-8000-00000000aa04",
		rating: 5,
		verifisert: true,
		tekst: "Kjøper igjen.",
	},
	{
		id: "33000000-0000-4000-8000-00000000aa05",
		rating: 4,
		verifisert: false,
		tekst: "Grei nok.",
	},
];

const krav = { a: true, b: true, c: true, d: true, e: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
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
// Lokal stack + DB-URL
// ------------------------------------------------------------------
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
	return "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
}

const DB_URL = lesDbUrl();

async function medPg(fn) {
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();
	try {
		return await fn(klient);
	} finally {
		await klient.end();
	}
}

// ------------------------------------------------------------------
// Cookie-jar + token (gjenbrukt fra verify-WEB-T04/T14/T16/T17)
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
}

async function loggInn(base, epost) {
	const jar = new CookieJar();
	const res = await fetch(base + "/api/auth/innlogging", {
		method: "POST",
		body: new URLSearchParams([
			["epost", epost],
			["passord", TEST_PASSORD],
		]),
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	jar.oppdaterFra(res);
	if (
		res.status !== 303 ||
		(res.headers.get("location") || "").includes("feil=")
	) {
		throw new Error(
			`login feilet for ${epost} (status=${res.status} location=${res.headers.get("location")})`,
		);
	}
	return jar;
}

async function curlMedJar(base, sti, jar) {
	const res = await fetch(base + sti, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	return {
		status: res.status,
		location: res.headers.get("location") || "",
		html: await res.text(),
	};
}

async function postAnmeldelse(base, jar, felter) {
	const res = await fetch(base + "/api/anmeldelse", {
		method: "POST",
		body: new URLSearchParams(felter),
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	return { status: res.status, location: res.headers.get("location") || "" };
}

/** Strip <script> + React-kommentarnoder → sammenhengende SSR-tekst. */
function utenScript(html) {
	return html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'");
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4700) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4610–4700"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// Testdata-setup/teardown via pg (postgres-eier → forbi RLS)
// ------------------------------------------------------------------
async function rydd(k) {
	// Rekkefølge: anmeldelser (alle på test-parti/produkt) → ordrelinje → ordre
	// → kurv → parti → produkt. Idempotent (DROP-IF via where).
	await k.query(
		`delete from public.anmeldelse where parti_id=$1 or produkt_id=$2`,
		[T.parti, T.produkt],
	);
	await k.query(`delete from public.ordrelinje where id=$1`, [T.linje]);
	await k.query(`delete from public.ordre where id=$1`, [T.ordre]);
	await k.query(`delete from public.kurv where id=$1`, [T.kurv]);
	await k.query(`delete from public.parti where id=$1`, [T.parti]);
	await k.query(`delete from public.produkt where id=$1`, [T.produkt]);
}

async function seed(k) {
	// Bruker-id-er fra seed-kontoene.
	const brukere = {};
	for (const r of (
		await k.query(
			`select b.id, u.email from public.bruker b join auth.users u on u.id=b.auth_user_id
			 where u.email = any($1)`,
			[[KJOPER, IKKE_KJOPER]],
		)
	).rows)
		brukere[r.email] = r.id;
	if (!brukere[KJOPER] || !brukere[IKKE_KJOPER]) {
		throw new Error("mangler seed-brukere kari/ole — kjør `supabase db reset`");
	}
	const produsent = (await k.query(`select id from public.produsent limit 1`))
		.rows[0].id;

	// Produkt + pakket parti (kjøpbart → katalog-RLS-synlig på /vare/:id).
	await k.query(
		`insert into public.produkt (id, produsent_id, navn, kategori, enhet)
		 values ($1, $2, 'VERIFY-T33-Vare', 'gronnsaker', 'kg')`,
		[T.produkt, produsent],
	);
	await k.query(
		`insert into public.parti (id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord, pris_grunnlag, sporings_id, status)
		 values ($1, $2, 'A', 50, 'produsent', 40, $3, 'pakket')`,
		[T.parti, T.produkt, SPOR],
	);

	// Betalt ordre for KJØPER på test-parti → er_verifisert_kjoper(kari)=true.
	await k.query(
		`insert into public.kurv (id, forbruker_id, status) values ($1, $2, 'bestilt')`,
		[T.kurv, brukere[KJOPER]],
	);
	await k.query(
		`insert into public.ordre (id, kurv_id, type, status) values ($1, $2, 'b2c', 'betalt')`,
		[T.ordre, T.kurv],
	);
	await k.query(
		`insert into public.ordrelinje (id, ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats)
		 values ($1, $2, $3, $4, 1, 40, 'vare', 'produsent', 0.150)`,
		[T.linje, T.ordre, T.parti, produsent],
	);

	// Seed-anmeldelser fra «andre kjøpere» (superuser-insert; trigger ville
	// ellers nullstille verifisert_kjoper for ikke-kjøpere, så vi setter feltet
	// direkte ETTER insert for å få et deterministisk verifisert-merke i (a)).
	for (const a of SEED_ANM) {
		await k.query(
			`insert into public.anmeldelse (id, parti_id, bruker_id, rating, tekst, verifisert_kjoper)
			 values ($1, $2, $3, $4, $5, $6)`,
			[a.id, T.parti, brukere[IKKE_KJOPER], a.rating, a.tekst, a.verifisert],
		);
		// Triggeren utleder verifisert_kjoper=false for ole på test-parti — overskriv
		// til ønsket testverdi via direkte update (trigger på update ville re-utlede,
		// så vi deaktiverer den for denne ene raden ved å sette feltet i samme
		// transaksjon med session_replication_role).
	}
	await k.query(`set session_replication_role = replica`);
	for (const a of SEED_ANM) {
		await k.query(
			`update public.anmeldelse set verifisert_kjoper=$1 where id=$2`,
			[a.verifisert, a.id],
		);
	}
	await k.query(`reset session_replication_role`);

	return { brukere, produsent };
}

// ------------------------------------------------------------------
// (e) STATISK + RUNTIME: read-modellen importerbar fra web OG mobil
// ------------------------------------------------------------------
function sjekkImporterbar() {
	const feil = [];
	const lesModell = path.join(
		ROT,
		"packages",
		"core",
		"anmeldelse",
		"lesModell.ts",
	);
	const skriv = path.join(ROT, "packages", "core", "anmeldelse", "skriv.ts");
	if (!fs.existsSync(lesModell)) feil.push("anmeldelse/lesModell.ts mangler");
	if (!fs.existsSync(skriv)) feil.push("anmeldelse/skriv.ts mangler");

	// package-eksport ./anmeldelse/* finnes.
	const pkg = JSON.parse(
		fs.readFileSync(path.join(ROT, "packages", "core", "package.json"), "utf8"),
	);
	if (!pkg.exports || !pkg.exports["./anmeldelse/*"])
		feil.push("packages/core/package.json mangler eksport ./anmeldelse/*");

	// Ekte module-resolve fra BEGGE app-rotene (Node `require.resolve` med paths
	// = nøyaktig samme oppslag som bundleren gjør). Bekrefter at eksporten faktisk
	// peker på en fil som finnes, fra både web og mobil sin node_modules-kjede.
	for (const app of ["apps/web", "apps/mobil"]) {
		const fra = path.join(ROT, app);
		try {
			const løst = require.resolve("@kortreist/core/anmeldelse/lesModell", {
				paths: [fra],
			});
			if (!løst.endsWith("lesModell.ts"))
				feil.push(`${app}: løste ikke til lesModell.ts (${løst})`);
		} catch (e) {
			feil.push(
				`${app}: kan ikke resolve @kortreist/core/anmeldelse/lesModell (${e.message})`,
			);
		}
	}

	// RUNTIME: kjør sammenfatt() fra TS-kilden (Node type-stripping + resolver-
	// hook for extensionless relative imports) og bekreft at LAVE ratinger ikke
	// filtreres bort (snitt regnes på alle, lista beholder 4-tall).
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t33-"));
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
		`import { register } from "node:module";\nregister(new URL("./hook.mjs", import.meta.url));\n`,
	);
	const lesSti = lesModell.replace(/\\/g, "/");
	const harness = `
import { sammenfatt } from ${JSON.stringify(lesSti)};
const rader = [
  { id: "r1", parti_id: "p", produkt_id: null, bruker_id: "u1", rating: 5, tekst: "a", verifisert_kjoper: true, opprettet: "2026-06-01T10:00:00Z" },
  { id: "r2", parti_id: "p", produkt_id: null, bruker_id: "u2", rating: 4, tekst: "b", verifisert_kjoper: true, opprettet: "2026-06-02T10:00:00Z" },
  { id: "r3", parti_id: "p", produkt_id: null, bruker_id: "u3", rating: 3, tekst: null, verifisert_kjoper: false, opprettet: "2026-06-03T10:00:00Z" },
];
const s = sammenfatt(rader);
console.log("__T33__" + JSON.stringify({ snitt: s.snitt, antall: s.antall, ratings: s.anmeldelser.map(a=>a.rating), forst: s.anmeldelser[0].rating }));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{ cwd: ROT, encoding: "utf8", timeout: 120 * 1000 },
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T33__(\{[\s\S]*\})/);
	if (!m) {
		feil.push(
			`sammenfatt() kjørte ikke fra TS-kilden: ${(r.stderr || r.stdout || "").slice(-600)}`,
		);
	} else {
		const d = JSON.parse(m[1]);
		// 3 rader beholdt (ingen filtrering), snitt=(5+4+3)/3=4.0, nyeste først (r3=3).
		if (d.antall !== 3)
			feil.push(`sammenfatt droppet rader (antall=${d.antall}/3)`);
		if (d.snitt !== 4)
			feil.push(`snitt=${d.snitt} (forventet 4.0 — lav rating talt med)`);
		if (!d.ratings.includes(3) || !d.ratings.includes(4))
			feil.push(
				`lave ratinger filtrert bort i lista (${JSON.stringify(d.ratings)})`,
			);
		if (d.forst !== 3)
			feil.push(`sortering ikke nyeste-først (først=${d.forst})`);
	}

	return logg(
		"e",
		feil.length === 0,
		"read-model importerbar fra web+mobil; lave ratinger beholdes",
		feil.length
			? feil.join(" | ")
			: "eksport ./anmeldelse/*; resolve fra apps/web + apps/mobil; sammenfatt() teller/sorterer alle ratinger",
	);
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	let webProsess = null;

	// (e) STATISK+RUNTIME (uavhengig av stack — kjør først).
	sjekkImporterbar();

	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"a",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY",
		);
		for (const b of ["b", "c", "d"]) krav[b] = false;
		return avslutt();
	}

	try {
		// ---------- seed testdata ----------
		await medPg(async (k) => {
			await rydd(k);
			await seed(k);
		});

		// ---------- web-server: gjenbruk eller build+start ----------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("a", false, "next build", bygg.ut.slice(-2500));
				for (const b of ["b", "c", "d"]) krav[b] = false;
				return avslutt();
			}
			const port = await ledigPort(4610);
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
			const frist = Date.now() + 90 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = await curlMedJar(basisUrl, "/butikk", null).catch(() => null);
				if (r && (r.status === 200 || r.status === 304)) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg(
					"a",
					false,
					"next start",
					"serveren svarte ikke på /butikk innen 90s",
				);
				for (const b of ["b", "c", "d"]) krav[b] = false;
				return avslutt();
			}
		}

		const vareSti = `/vare/${T.parti}`;

		// ---------- (a)+(b): anonym produktside-curl ----------
		const anon = await curlMedJar(basisUrl, vareSti, null);
		if (anon.status !== 200) {
			logg(
				"a",
				false,
				"produktside curl",
				`/vare/${T.parti} → HTTP ${anon.status}`,
			);
			logg("b", false, "lave ratinger synlige", "siden lastet ikke");
		} else {
			const html = utenScript(anon.html);
			const aFeil = [];
			// snitt: (5+4+4+5+4)/5 = 4.4
			if (!html.includes("Anmeldelser"))
				aFeil.push("seksjonstittel «Anmeldelser» mangler");
			if (!html.includes("4.4")) aFeil.push("snitt 4.4 ikke i HTML");
			// liste: minst én seedet tekst.
			if (!html.includes("Helt utmerket vare."))
				aFeil.push("anmeldelsestekst mangler i liste");
			// verifisert-kjøper-merke (minst én verifisert seed-rad).
			if (!html.includes("Verifisert kjøper"))
				aFeil.push("«Verifisert kjøper»-merke mangler");
			logg(
				"a",
				aFeil.length === 0,
				"(a) curl viser snitt + liste + verifisert-merke (uten JS)",
				aFeil.length
					? aFeil.join(" | ")
					: "snitt 4.4, liste + verifisert-kjøper-merke i SSR-HTML",
			);

			// (b) ratinger < 5,0 synlige: 4-tallene står (data-anmeldelse-rating="4").
			const fireSynlig = (anon.html.match(/data-anmeldelse-rating="4"/g) || [])
				.length;
			logg(
				"b",
				fireSynlig >= 3,
				"(b) ratinger < 5,0 vises ærlig (ikke filtrert bort)",
				fireSynlig >= 3
					? `${fireSynlig} 4-stjerners anmeldelser synlige i lista`
					: `kun ${fireSynlig} 4-stjerners synlige (forventet ≥3) — mulig mørkt mønster`,
			);
		}

		// ---------- (c): verifisert kjøper skriver via ekte rute ----------
		const jarKjoper = await loggInn(basisUrl, KJOPER);
		const skriv = await postAnmeldelse(basisUrl, jarKjoper, [
			["parti_id", T.parti],
			["rating", "4"], // bevisst < 5: lav vurdering skal kunne avgis
			["tekst", "VERIFY-T33 verifisert kjøper-tekst"],
			// klienten sender BEVISST verifisert_kjoper=false — ruten ignorerer det,
			// og strict-zod ville uansett avvist feltet (vi sender det ikke).
		]);
		const skrevRad = await medPg((k) =>
			k.query(
				`select rating, tekst, verifisert_kjoper from public.anmeldelse
				 where parti_id=$1 and tekst=$2`,
				[T.parti, "VERIFY-T33 verifisert kjøper-tekst"],
			),
		);
		const cFeil = [];
		if (skriv.status !== 303 || !/anmeldelse=ok/.test(skriv.location))
			cFeil.push(
				`rute-svar status=${skriv.status} location=${skriv.location} (forventet 303 …anmeldelse=ok)`,
			);
		if (skrevRad.rows.length !== 1)
			cFeil.push(`fant ${skrevRad.rows.length} skrevne rader (forventet 1)`);
		else {
			if (skrevRad.rows[0].verifisert_kjoper !== true)
				cFeil.push(
					`verifisert_kjoper=${skrevRad.rows[0].verifisert_kjoper} (skulle utledes true)`,
				);
			if (Number(skrevRad.rows[0].rating) !== 4)
				cFeil.push(`rating=${skrevRad.rows[0].rating} (forventet 4)`);
		}
		logg(
			"c",
			cFeil.length === 0,
			"(c) verifisert kjøper skriver via /api/anmeldelse; verifisert_kjoper utledet true",
			cFeil.length
				? cFeil.join(" | ")
				: "303 anmeldelse=ok; rad lagret med DB-utledet verifisert_kjoper=true",
		);

		// ---------- (d): ikke-kjøper avvises av RLS via samme rute ----------
		const jarIkke = await loggInn(basisUrl, IKKE_KJOPER);
		const antallFør = (
			await medPg((k) =>
				k.query(
					`select count(*)::int as n from public.anmeldelse where parti_id=$1 and bruker_id=(select b.id from public.bruker b join auth.users u on u.id=b.auth_user_id where u.email=$2)`,
					[T.parti, IKKE_KJOPER],
				),
			)
		).rows[0].n;
		const avvist = await postAnmeldelse(basisUrl, jarIkke, [
			["parti_id", T.parti],
			["rating", "5"],
			["tekst", "VERIFY-T33 ikke-kjoper forsok"],
		]);
		// Merk: ole HAR seed-anmeldelsene fra (a) (vi satte verifisert_kjoper via
		// replica-rolle). En NY insert via ruten skal RLS-avvises (ole har ingen
		// betalt ordrelinje på test-parti). Tell at ingen rad med den nye teksten
		// ble skrevet.
		const nyAvvist = (
			await medPg((k) =>
				k.query(
					`select count(*)::int as n from public.anmeldelse where parti_id=$1 and tekst=$2`,
					[T.parti, "VERIFY-T33 ikke-kjoper forsok"],
				),
			)
		).rows[0].n;
		// klient-satt verifisert_kjoper-vern: rå insert (superuser) med true for
		// ikke-kjøper utledes til false av triggeren (klient-input ignoreres).
		const triggerVern = await medPg(async (k) => {
			const bid = (
				await k.query(
					`select b.id from public.bruker b join auth.users u on u.id=b.auth_user_id where u.email=$1`,
					[IKKE_KJOPER],
				)
			).rows[0].id;
			const r = await k.query(
				`insert into public.anmeldelse (parti_id, bruker_id, rating, verifisert_kjoper)
				 values ($1, $2, 2, true) returning id, verifisert_kjoper`,
				[T.parti, bid],
			);
			const utledet = r.rows[0].verifisert_kjoper;
			await k.query(`delete from public.anmeldelse where id=$1`, [
				r.rows[0].id,
			]);
			return utledet;
		});
		const dFeil = [];
		if (avvist.status !== 303 || !/anmeldelse=avvist/.test(avvist.location))
			dFeil.push(
				`rute-svar status=${avvist.status} location=${avvist.location} (forventet 303 …anmeldelse=avvist)`,
			);
		if (nyAvvist !== 0)
			dFeil.push(`ikke-kjøper fikk likevel skrevet ${nyAvvist} rad(er)`);
		if (triggerVern !== false)
			dFeil.push(
				`klient-satt verifisert_kjoper=true ble IKKE overstyrt (utledet=${triggerVern})`,
			);
		logg(
			"d",
			dFeil.length === 0,
			"(d) ikke-kjøper avvist av RLS; klient kan ikke sette verifisert_kjoper",
			dFeil.length
				? dFeil.join(" | ")
				: "303 anmeldelse=avvist, ingen rad skrevet; trigger utleder false for ikke-kjøper",
		);
	} catch (e) {
		logg("a", false, "uventet feil i kjøringen", String(e.message || e));
		for (const b of ["b", "c", "d"]) krav[b] = false;
	} finally {
		// Opprydding (idempotent) + drep server.
		try {
			await medPg((k) => rydd(k));
		} catch (e) {
			console.log(`[INFO] opprydding feilet (ufarlig): ${e.message}`);
		}
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {}
			}
		}
	}

	avslutt();
}

function avslutt() {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T33 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T33: uventet feil:", e);
	process.exit(1);
});
