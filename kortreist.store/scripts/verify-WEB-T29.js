#!/usr/bin/env node
/**
 * verify-WEB-T29.js — selv-verifisering for WEB-T29 (seed re-klynget til ETT
 * nedslagsfelt Larvik/iVekst i delt supabase/seed.sql; web-mock-skallet
 * apps/web/src/lib/data.ts pensjonert — kanon §18.5, byggespec §10,
 * funcspec §4.1b).
 *
 * Evidensklasser i loggen (krav fra forhåndsgaten): STATISK = fil-/grep-
 * evidens mot repoet; RUNTIME = live lokal DB (pg) eller SSR-curl mot bygget
 * next-server. Ingen mock-evidens regnes som runtime.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mock pensjonert: apps/web/src/lib/data.ts finnes IKKE;
 *       INGEN import av "@/lib/data" i apps/web/src; katalog-/kjøpsflatene
 *       (app/butikk, app/vare, app/produsent, app/sok, app/velg-sted,
 *       app/sporing, kurv/, checkout/) importerer IKKE @kortreist/core/web/
 *       data — mock kan ikke være katalog-/handelskilde.
 *  (s2) STATISK  delt seed.sql er re-klynget: nedslagsfelt-INSERT med verdier
 *       identisk med LARVIK_FELT_SEED (felt-seed.ts transpileres og leses —
 *       verdiene dupliseres ALDRI her, jf. T25/T26-mønsteret), inkl.
 *       senterpunkt-EWKT og radius_km; HVER produsent-insert har sted +
 *       nedslagsfelt_id (= feltets id) + lokasjon_geo; HVER produsent har
 *       hentested-UPDATE for partiene sine (lokalt REKO-/iVekst-punkt).
 *  (a) RUNTIME  live DB: alle seed-produsenter byTilFelt(sted) → Larvik-
 *       feltet (id-match mot DB-raden); INGEN seed-produsent utenfor feltet
 *       (nedslagsfelt_id == Larvik for ALLE, ingen null-FK); hver produsents
 *       lokasjon_geo ligger geometrisk i feltet (punktIFelt, form 2);
 *       DB-felt-raden == LARVIK_FELT_SEED felt for felt INKL. senterpunkt
 *       (parset av den ene EWKB-parseren) og radius_km — sterkere sync-sjekk
 *       enn T25 (som sammenligner de 5 administrative feltene).
 *  (b) RUNTIME  avstand kjøper (Larvik sentrum = feltets senterpunkt) →
 *       HVERT seed-hentested < feltradius (haversine, core avstandKm);
 *       alle avstander dokumenteres i loggen; ingen parti uten hentested/geo.
 *  (c) RUNTIME  katalog med felt=Larvik viser ALLE seed-varer: next build +
 *       start (eller VERIFY_WEB_URL), POST by=Larvik → kr_region-cookie
 *       (T26-mekanismen) → /butikk-SSR (rå curl med jar, uten JS) over ALLE
 *       paginerte sider dekker HVERT pakket parti i anon-RLS-settet.
 *  (d) RUNTIME  app+web identisk katalog fra delt seed: produsentnavn-settet
 *       i /butikk-SSR == produsent_katalog-settet i live DB (samme delte
 *       view/DB begge kanaler leser, §18.5/0023) == produsent-settet i
 *       seed.sql; alle produsenter har region fra feltet (view-join 0023).
 *
 * Dokumenterte avhengigheter (INFO, ikke krav her):
 *  - «Kjøper UTENFOR feltet ser ingen» er felt-FILTRERINGEN i /butikk —
 *    T27 (Z-sporet). T29 leverer datagrunnlaget (alle i ett felt).
 *  - Koordinat-/punktkilde: web-mockens Larvik-klynge (packages/core/web/
 *    data.ts) + spec/04-seed-varer.md (Huseby Gård, 3280 Tjølling) — ingen
 *    web-oppslag. Radius-avledning dokumentert i felt-seed.ts.
 *
 * DB-tilkobling: KUN env LOKAL_DB_URL eller gitignored .env.local —
 * fail-fast hvis mangler; verdien logges aldri (T34-mønster).
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T29.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start — serveren må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB_SRC = path.join(ROT, "apps", "web", "src");
const SEED_SQL = path.join(ROT, "supabase", "seed.sql");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "verify-web-t29-"));

const krav = { s1: true, s2: true, a: true, b: true, c: true, d: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}
function info(tekst) {
	console.log(`[INFO] ${tekst}`);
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
		"[verify-WEB-T29] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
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

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
// curl — rå HTTP uten JS-kjøring (T26/T28-mønster), med cookie-jar.
// ------------------------------------------------------------------
function curl(url, ekstraArgs = []) {
	const args = ["-s", "-S", "--max-time", "30", ...ekstraArgs];
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0,
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function postForm(url, felter, jar) {
	const args = ["-X", "POST"];
	for (const [navn, verdi] of Object.entries(felter)) {
		args.push("--data-urlencode", `${navn}=${verdi}`);
	}
	if (jar) args.push("-c", jar, "-b", jar);
	args.push("-D", "-");
	return curl(url, args);
}

function getMedJar(url, jar) {
	return curl(url, jar ? ["-b", jar, "-c", jar] : []);
}

function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&nbsp;/g, " ");
}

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

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4890) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4810–4890"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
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

/** Fjern kommentarer fra TS/TSX før import-grep (T23/T26-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

function alleKildefiler(katalog) {
	const ut = [];
	if (!fs.existsSync(katalog)) return ut;
	for (const fil of fs.readdirSync(katalog, { withFileTypes: true })) {
		const sti = path.join(katalog, fil.name);
		if (fil.isDirectory()) ut.push(...alleKildefiler(sti));
		else if (/\.(ts|tsx)$/.test(fil.name)) ut.push(sti);
	}
	return ut;
}

// ------------------------------------------------------------------
// Core geo-modulen lastes via transpilering (T25-mønster) — byTilFelt,
// punktIFelt, avstandKm, lokasjonTilLatLon og LARVIK_FELT_SEED leses fra
// core, ALDRI duplisert her. Transpileres INN i packages/core (som T25)
// slik at @supabase/supabase-js resolves fra core sine node_modules;
// katalogen slettes i opprydding.
// ------------------------------------------------------------------
const CORE = path.join(ROT, "packages", "core");
const CORE_TMP = path.join(CORE, ".tmp-verify-web-t29");
function lastGeoModul() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	const filer = [
		"domene.ts",
		"web/db.ts",
		"geo/avstand.ts",
		"geo/felt-seed.ts",
		"geo/nedslagsfelt.ts",
		"geo/index.ts",
	];
	for (const fil of filer) {
		const kilde = fs.readFileSync(path.join(CORE, fil), "utf8");
		const ut = ts.transpileModule(kilde, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2020,
				esModuleInterop: true,
			},
			fileName: fil,
		}).outputText;
		const mål = path.join(CORE_TMP, fil.replace(/\.ts$/, ".js"));
		fs.mkdirSync(path.dirname(mål), { recursive: true });
		fs.writeFileSync(mål, ut);
	}
	return require(path.join(CORE_TMP, "geo", "index.js"));
}

/** EWKT 'SRID=4326;POINT(lon lat)' → {lat, lon} (kun for seed-konstanten). */
function ewktTilLatLon(ewkt) {
	const m = /^SRID=4326;POINT\(([-\d.]+) ([-\d.]+)\)$/.exec(String(ewkt));
	return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

const sqlApostrof = (s) => s.replace(/''/g, "'");

// ------------------------------------------------------------------
// (s1) STATISK: mock pensjonert
// ------------------------------------------------------------------
function sjekkS1() {
	const feil = [];
	const skall = path.join(WEB_SRC, "lib", "data.ts");
	if (fs.existsSync(skall))
		feil.push("apps/web/src/lib/data.ts finnes fortsatt (skal være slettet)");

	const importAvSkall = /from\s+["']@\/lib\/data["']/;
	const importAvCoreMock = /from\s+["']@kortreist\/core\/web\/data["']/;
	let mockImports = 0;
	for (const fil of alleKildefiler(WEB_SRC)) {
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (importAvSkall.test(kode))
			feil.push(`${path.relative(ROT, fil)} importerer fortsatt @/lib/data`);
		if (importAvCoreMock.test(kode)) mockImports++;
	}

	// Katalog-/kjøpsflater: mock er ALDRI katalogkilde (forhåndsgatens krav).
	const handelsflater = [
		path.join(WEB_SRC, "app", "butikk"),
		path.join(WEB_SRC, "app", "vare"),
		path.join(WEB_SRC, "app", "produsent"),
		path.join(WEB_SRC, "app", "sok"),
		path.join(WEB_SRC, "app", "velg-sted"),
		path.join(WEB_SRC, "app", "sporing"),
		path.join(WEB_SRC, "kurv"),
		path.join(WEB_SRC, "app", "checkout"),
	];
	for (const flate of handelsflater) {
		for (const fil of alleKildefiler(flate)) {
			const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
			if (importAvCoreMock.test(kode) || importAvSkall.test(kode))
				feil.push(
					`${path.relative(ROT, fil)} (katalog-/kjøpsflate) importerer mock-data`,
				);
		}
	}
	logg(
		"s1",
		feil.length === 0,
		"mock pensjonert: data.ts slettet; ingen @/lib/data-import; katalog-/kjøpsflater uten mock-import",
		feil.length === 0
			? `skallet borte; 0 @/lib/data-imports i apps/web/src; 0 mock-imports i handelsflatene (${mockImports} gjenværende core-mock-imports er ikke-katalogflater eid av B/Z-sporene: forside/sitemap/llms.txt/baerekraft)`
			: feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// (s2) STATISK: seed.sql re-klynget, identisk med felt-seed.ts
// ------------------------------------------------------------------
function sjekkS2(SEED) {
	const feil = [];
	const sql = fs.readFileSync(SEED_SQL, "utf8");

	// Felt-insert == LARVIK_FELT_SEED (eneste kilde: felt-seed.ts).
	const feltM = sql.match(
		/insert into public\.nedslagsfelt \(\s*id, navn, kopano_partner, region, kommuner, postnr_prefiks,\s*senterpunkt, radius_km\s*\) values \(\s*'([0-9a-f-]{36})',\s*'([^']*(?:''[^']*)*)',\s*(?:'([^']*(?:''[^']*)*)'|null),\s*(?:'([^']*(?:''[^']*)*)'|null),\s*array\[([^\]]*)\]::text\[\],\s*array\[([^\]]*)\]::text\[\],\s*(?:'([^']+)'::geography|null),\s*([\d.]+|null)\s*\)/,
	);
	let feltId = null;
	if (!feltM) {
		feil.push("fant ingen nedslagsfelt-INSERT i seed.sql");
	} else {
		feltId = feltM[1];
		const lesArr = (s) =>
			(s.match(/'[^']*(?:''[^']*)*'/g) || []).map((v) =>
				sqlApostrof(v.slice(1, -1)),
			);
		if (sqlApostrof(feltM[2]) !== SEED.navn)
			feil.push(`felt-navn ${feltM[2]} != ${SEED.navn}`);
		if ((feltM[3] ?? null) !== SEED.kopano_partner)
			feil.push(`kopano_partner ${feltM[3]} != ${SEED.kopano_partner}`);
		if ((feltM[4] ?? null) !== SEED.region)
			feil.push(`region ${feltM[4]} != ${SEED.region}`);
		if (JSON.stringify(lesArr(feltM[5])) !== JSON.stringify(SEED.kommuner))
			feil.push(`kommuner ${feltM[5]}`);
		if (
			JSON.stringify(lesArr(feltM[6])) !== JSON.stringify(SEED.postnr_prefiks)
		)
			feil.push(`postnr_prefiks ${feltM[6]}`);
		if ((feltM[7] ?? null) !== SEED.senterpunkt)
			feil.push(`senterpunkt ${feltM[7]} != ${SEED.senterpunkt}`);
		if (Number(feltM[8]) !== SEED.radius_km)
			feil.push(`radius_km ${feltM[8]} != ${SEED.radius_km}`);
	}

	// Hver produsent-insert: sted + nedslagsfelt_id (= feltets id) + lokasjon_geo.
	const prodRe =
		/insert into public\.produsent \([\s\S]*?\) values \(\s*'([0-9a-f-]{36})',\s*\(select id from public\.bruker[^)]*\),\s*'([^']*(?:''[^']*)*)',[\s\S]*?'aktiv',\s*'([^']*(?:''[^']*)*)',\s*'([0-9a-f-]{36})',\s*st_setsrid\(st_makepoint\(([-\d.]+), ([-\d.]+)\), 4326\)::geography\s*\);/g;
	const produsenter = [];
	for (const m of sql.matchAll(prodRe)) {
		produsenter.push({
			id: m[1],
			navn: sqlApostrof(m[2]),
			sted: sqlApostrof(m[3]),
			feltId: m[4],
			lon: Number(m[5]),
			lat: Number(m[6]),
		});
	}
	const antallInserts = (sql.match(/insert into public\.produsent \(/g) || [])
		.length;
	if (produsenter.length === 0)
		feil.push("ingen produsent-insert med sted/nedslagsfelt_id/lokasjon_geo");
	if (produsenter.length !== antallInserts)
		feil.push(
			`${antallInserts - produsenter.length} av ${antallInserts} produsent-inserts mangler sted/nedslagsfelt_id/lokasjon_geo`,
		);
	for (const p of produsenter) {
		if (feltId && p.feltId !== feltId)
			feil.push(`«${p.navn}»: nedslagsfelt_id != Larvik-feltets id`);
		if (!p.sted) feil.push(`«${p.navn}»: tomt sted`);
	}

	// Hver produsent: hentested-UPDATE for partiene (REKO-/iVekst-punkt).
	const hentRe =
		/update public\.parti p\s*set hentested = '([^']*(?:''[^']*)*)',\s*lokasjon_geo = st_setsrid\(st_makepoint\(([-\d.]+), ([-\d.]+)\), 4326\)::geography\s*from public\.produkt k\s*where k\.id = p\.produkt_id and k\.produsent_id = '([0-9a-f-]{36})';/g;
	const hentesteder = new Map();
	for (const m of sql.matchAll(hentRe)) {
		hentesteder.set(m[4], {
			hentested: sqlApostrof(m[1]),
			lon: Number(m[2]),
			lat: Number(m[3]),
		});
	}
	for (const p of produsenter) {
		if (!hentesteder.has(p.id))
			feil.push(`«${p.navn}»: mangler hentested-UPDATE for partiene`);
	}

	logg(
		"s2",
		feil.length === 0,
		"seed.sql: felt-INSERT == LARVIK_FELT_SEED (inkl. senterpunkt/radius); alle produsenter med sted/nedslagsfelt_id/lokasjon_geo + hentested-UPDATE",
		feil.length === 0
			? `felt «${SEED.navn}» (${SEED.senterpunkt}, ${SEED.radius_km} km); ${produsenter.length}/${antallInserts} produsenter re-klynget: ${produsenter.map((p) => `${p.navn}→${p.sted}`).join(", ")}; ${hentesteder.size} hentested-UPDATEs`
			: feil.join(" | "),
	);
	return { produsenter, feltId };
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	const geo = lastGeoModul();
	const SEED = geo.LARVIK_FELT_SEED;

	sjekkS1();
	const { produsenter: seedProdusenter } = sjekkS2(SEED);

	info(
		"koordinat-/punktkilde: web-mockens Larvik-klynge (packages/core/web/data.ts) + spec/04-seed-varer.md (Huseby Gård, 3280 Tjølling); radius-avledning dokumentert i packages/core/geo/felt-seed.ts (maks punktavstand Hvarnes 30,11 km → 35 km)",
	);

	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	let dbProdusenter;
	let larvik;
	try {
		// ----------------------------------------------------------
		// (a) RUNTIME: felt-plassering i live DB + felt-seed-sync
		// ----------------------------------------------------------
		const aFeil = [];
		const felter = (
			await klient.query("select * from public.nedslagsfelt order by navn")
		).rows;
		larvik = felter.find((f) => f.navn === SEED.navn);
		if (!larvik)
			throw new Error("Larvik-feltet er ikke seedet (kjør db reset)");

		dbProdusenter = (
			await klient.query(
				`select id, navn, sted, nedslagsfelt_id, lokasjon_geo,
				        st_x(lokasjon_geo::geometry) as lon, st_y(lokasjon_geo::geometry) as lat
				   from public.produsent order by navn`,
			)
		).rows;
		if (dbProdusenter.length === 0) aFeil.push("0 produsenter i DB");

		for (const p of dbProdusenter) {
			const treff = geo.byTilFelt(p.sted ?? "", felter);
			if (!treff || treff.id !== larvik.id)
				aFeil.push(
					`«${p.navn}» (sted=${p.sted}): byTilFelt → ${treff ? treff.navn : null} (forventet Larvik)`,
				);
			if (p.nedslagsfelt_id !== larvik.id)
				aFeil.push(`«${p.navn}»: nedslagsfelt_id != Larvik (utenfor feltet)`);
			if (!geo.punktIFelt(Number(p.lat), Number(p.lon), larvik))
				aFeil.push(
					`«${p.navn}» (${p.lat}, ${p.lon}): geometrisk UTENFOR feltet (form 2)`,
				);
		}
		const utenfor = (
			await klient.query(
				"select count(*)::int as n from public.produsent where nedslagsfelt_id is distinct from $1",
				[larvik.id],
			)
		).rows[0].n;
		if (utenfor !== 0)
			aFeil.push(`${utenfor} produsent(er) utenfor feltet (SQL)`);

		// Felt-seed-sync: DB-rad == LARVIK_FELT_SEED inkl. senterpunkt/radius.
		const likeArr = (x, y) =>
			Array.isArray(x) &&
			x.length === y.length &&
			x.every((v, i) => v === y[i]);
		if (larvik.kopano_partner !== SEED.kopano_partner)
			aFeil.push(`sync: kopano_partner=${larvik.kopano_partner}`);
		if (larvik.region !== SEED.region)
			aFeil.push(`sync: region=${larvik.region}`);
		if (!likeArr(larvik.kommuner, SEED.kommuner))
			aFeil.push(`sync: kommuner=${JSON.stringify(larvik.kommuner)}`);
		if (!likeArr(larvik.postnr_prefiks, SEED.postnr_prefiks))
			aFeil.push(
				`sync: postnr_prefiks=${JSON.stringify(larvik.postnr_prefiks)}`,
			);
		if (Number(larvik.radius_km) !== SEED.radius_km)
			aFeil.push(`sync: radius_km=${larvik.radius_km} != ${SEED.radius_km}`);
		const senterDb = geo.senterpunktFor(larvik); // den ENE EWKB-parseren
		const senterSeed = ewktTilLatLon(SEED.senterpunkt);
		if (
			!senterDb ||
			!senterSeed ||
			Math.abs(senterDb.lat - senterSeed.lat) > 1e-9 ||
			Math.abs(senterDb.lon - senterSeed.lon) > 1e-9
		)
			aFeil.push(
				`sync: senterpunkt DB=${JSON.stringify(senterDb)} != seed=${JSON.stringify(senterSeed)}`,
			);
		// Seed.sql-produsentene (s2) finnes alle i DB med samme felt.
		for (const sp of seedProdusenter) {
			const db = dbProdusenter.find((p) => p.id === sp.id);
			if (!db) aFeil.push(`seed-produsent «${sp.navn}» mangler i DB (reseed?)`);
			else if (db.sted !== sp.sted)
				aFeil.push(`«${sp.navn}»: DB-sted=${db.sted} != seed-sted=${sp.sted}`);
		}
		logg(
			"a",
			aFeil.length === 0,
			"alle seed-produsenter i Larvik-feltet (byTilFelt + FK + punktIFelt); DB-felt-rad == felt-seed.ts inkl. senterpunkt/radius",
			aFeil.length === 0
				? `${dbProdusenter.length}/${dbProdusenter.length} produsenter: byTilFelt(sted)→Larvik, nedslagsfelt_id=Larvik, punktIFelt=innenfor; 0 utenfor feltet; senterpunkt (${senterDb.lat}, ${senterDb.lon}) + radius ${larvik.radius_km} km == LARVIK_FELT_SEED`
				: aFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (b) RUNTIME: avstand kjøper (Larvik sentrum) → hentested < radius
		// ----------------------------------------------------------
		const bFeil = [];
		const senter = geo.senterpunktFor(larvik);
		const hentestederDb = (
			await klient.query(
				`select hentested, count(*)::int as n,
				        min(st_x(lokasjon_geo::geometry)) as lon,
				        min(st_y(lokasjon_geo::geometry)) as lat,
				        max(st_x(lokasjon_geo::geometry)) as lon2,
				        max(st_y(lokasjon_geo::geometry)) as lat2
				   from public.parti group by hentested order by hentested`,
			)
		).rows;
		const utenGeo = (
			await klient.query(
				"select count(*)::int as n from public.parti where hentested is null or lokasjon_geo is null",
			)
		).rows[0].n;
		if (utenGeo !== 0)
			bFeil.push(`${utenGeo} parti(er) uten hentested/lokasjon_geo`);
		const avstander = [];
		for (const h of hentestederDb) {
			if (!h.hentested) {
				bFeil.push("parti-gruppe uten hentested-navn");
				continue;
			}
			if (h.lon !== h.lon2 || h.lat !== h.lat2)
				bFeil.push(`«${h.hentested}»: sprikende koordinater i gruppen`);
			const km = geo.avstandKm(
				senter.lat,
				senter.lon,
				Number(h.lat),
				Number(h.lon),
			);
			avstander.push(`${h.hentested} ${km.toFixed(2)} km (${h.n} partier)`);
			if (!(km < Number(larvik.radius_km)))
				bFeil.push(
					`«${h.hentested}»: ${km.toFixed(2)} km >= feltradius ${larvik.radius_km} km`,
				);
		}
		logg(
			"b",
			bFeil.length === 0,
			"avstand kjøper (Larvik sentrum = feltets senterpunkt) → hvert hentested < feltradius",
			bFeil.length === 0
				? `${hentestederDb.length} hentesteder, alle < ${larvik.radius_km} km: ${avstander.join("; ")}`
				: bFeil.join(" | "),
		);
	} finally {
		await klient.end();
	}

	// ----------------------------------------------------------
	// anon-katalogsettet (RLS — det web/app-kanalene faktisk ser)
	// ----------------------------------------------------------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		throw new Error(
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
	}
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [partiRes, viewRes] = await Promise.all([
		sb.from("parti").select("id, produkt_id, status").eq("status", "pakket"),
		sb
			.from("produsent_katalog")
			.select("id, navn, sted, region, nedslagsfelt_id"),
	]);
	if (partiRes.error) throw new Error(`anon parti: ${partiRes.error.message}`);
	if (viewRes.error)
		throw new Error(`anon produsent_katalog: ${viewRes.error.message}`);
	const anonPartier = partiRes.data || [];
	const viewProdusenter = viewRes.data || [];
	if (anonPartier.length === 0)
		throw new Error("anon-katalogen er tom (0 pakkede partier — reseed?)");

	// ----------------------------------------------------------
	// web-server: gjenbruk (VERIFY_WEB_URL) eller build+start (T26-mønster)
	// ----------------------------------------------------------
	let webProsess = null;
	try {
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0)
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
			info("next build exit 0 (med pensjonert data.ts-skall)");
			const port = await ledigPort(4810);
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
			const frist = Date.now() + 120 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = curl(`${basisUrl}/butikk`);
				if (r.ok && r.status === 200) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		// ----------------------------------------------------------
		// (c) RUNTIME: felt=Larvik (kr_region, T26) → /butikk dekker ALLE
		// pakkede partier over paginerte sider
		// ----------------------------------------------------------
		const cFeil = [];
		const jar = path.join(TMP, "jar-larvik.txt");
		const velg = postForm(`${basisUrl}/velg-sted/velg`, { by: "Larvik" }, jar);
		if (velg.status !== 303)
			cFeil.push(`POST by=Larvik → HTTP ${velg.status} (forventet 303)`);
		if (!(velg.body.match(/^set-cookie:.*kr_region=/gim) || []).length)
			cFeil.push("ingen Set-Cookie kr_region (T26-mekanismen)");

		const sider = [];
		let res = getMedJar(`${basisUrl}/butikk`, jar);
		if (res.status !== 200) cFeil.push(`/butikk → HTTP ${res.status}`);
		let html = normaliserHtml(res.body);
		sider.push(html);
		let neste = finnRelNext(res.body);
		let sideTeller = 1;
		while (neste && sideTeller < 30) {
			sideTeller++;
			res = getMedJar(new URL(neste, basisUrl).href, jar);
			if (res.status !== 200) {
				cFeil.push(`paginering ${neste} → HTTP ${res.status}`);
				break;
			}
			html = normaliserHtml(res.body);
			sider.push(html);
			neste = finnRelNext(res.body);
		}
		const altHtml = sider.join("\n");
		if (!altHtml.includes("Din region: Larvik"))
			cFeil.push("badge «Din region: Larvik» mangler i /butikk-SSR med cookie");

		const setteParti = new Set();
		let kortTeller = 0;
		for (const side of sider) {
			for (const kort of lesVarekort(side)) {
				kortTeller++;
				const m = kort.match(/\/vare\/([0-9a-f-]{36})/);
				if (m) setteParti.add(m[1]);
			}
		}
		const manglendeParti = anonPartier.filter((t) => !setteParti.has(t.id));
		if (manglendeParti.length > 0)
			cFeil.push(
				`${manglendeParti.length}/${anonPartier.length} pakkede partier mangler i katalogen (først: ${manglendeParti
					.slice(0, 3)
					.map((t) => t.id.slice(0, 8))
					.join(", ")})`,
			);
		logg(
			"c",
			cFeil.length === 0,
			"katalog med felt=Larvik (kr_region-cookie) viser ALLE seed-varer over paginerte sider (SSR-curl uten JS)",
			cFeil.length === 0
				? `303 + kr_region-cookie; «Din region: Larvik» i SSR; ${setteParti.size}/${anonPartier.length} pakkede partier dekket over ${sideTeller} sider (${kortTeller} varekort)`
				: cFeil.join(" | "),
		);
		info(
			"«kjøper UTENFOR feltet ser ingen» er felt-FILTRERINGEN i /butikk — T27 (Z-sporet); T29 leverer datagrunnlaget (alle produsenter i ett felt)",
		);

		// ----------------------------------------------------------
		// (d) RUNTIME: app+web samme produsenter fra delt seed
		// ----------------------------------------------------------
		const dFeil = [];
		const viewNavn = viewProdusenter
			.map((p) => p.navn)
			.filter(Boolean)
			.sort();
		const seedNavn = seedProdusenter.map((p) => p.navn).sort();
		if (JSON.stringify(viewNavn) !== JSON.stringify(seedNavn))
			dFeil.push(
				`produsent_katalog (DB) ${JSON.stringify(viewNavn)} != seed.sql ${JSON.stringify(seedNavn)}`,
			);
		for (const p of viewProdusenter) {
			if (!altHtml.includes(p.navn))
				dFeil.push(`«${p.navn}» mangler i /butikk-SSR`);
			if (p.region !== SEED.region)
				dFeil.push(
					`«${p.navn}»: view-region=${p.region} != ${SEED.region} (felt-avledning 0023)`,
				);
			if (!p.nedslagsfelt_id)
				dFeil.push(`«${p.navn}»: null nedslagsfelt_id i view`);
		}
		if (!altHtml.includes(SEED.region))
			dFeil.push(`region «${SEED.region}» rendres ikke i katalogen`);
		logg(
			"d",
			dFeil.length === 0,
			"app+web identisk katalog: produsent_katalog (delt DB-kilde, 0023/§18.5) == seed.sql == /butikk-SSR; region fra feltet",
			dFeil.length === 0
				? `${viewProdusenter.length} produsenter identiske i alle tre kilder (${viewNavn.join(", ")}); alle med region ${SEED.region} + felt-FK i viewet; alle navn i SSR-HTML`
				: dFeil.join(" | "),
		);
	} finally {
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
}

(async () => {
	let uventet = null;
	try {
		await hoved();
	} catch (feil) {
		uventet = feil;
	} finally {
		fs.rmSync(TMP, { recursive: true, force: true });
		fs.rmSync(CORE_TMP, { recursive: true, force: true });
	}
	if (uventet) {
		console.error("verify-WEB-T29: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T29 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
