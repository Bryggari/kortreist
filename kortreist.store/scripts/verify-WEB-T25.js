#!/usr/bin/env node
/**
 * verify-WEB-T25.js — selv-verifisering for WEB-T25 (nedslagsfelt-modell i
 * @kortreist/core/geo: core-logikk OPPÅ DB-hjemmet 0016/T31, kanon §18.3).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  geo-filene finnes; package.json eksponerer "./geo";
 *               logikk-filene har INGEN hardkodet felt-/kommunedata («Larvik»
 *               kun i felt-seed.ts); ingen egen EWKB-parser i geo —
 *               lat/lon-avledningen er re-eksport av den ENE parseren
 *               (lokasjonTilLatLon, core/web/db.ts).
 *  (a) RUNTIME  byTilFelt("Larvik") → Larvik-feltet LEST fra
 *               `nedslagsfelt`-tabellen (id-match mot DB-raden, ikke
 *               hardkodet); postnr-form ("3280" via prefiks "32") og
 *               normalisering ("  LARVIK ") treffer samme felt; DB-raden er
 *               konsistent med felt-seed.ts (LARVIK_FELT_SEED).
 *  (b) RUNTIME  by/postnr utenfor felt → null (eller annet felt — aldri
 *               Larvik); by i ANNET felt → det feltet.
 *  (c) RUNTIME  produsenterIFelt(Larvik) filtrerer via
 *               produsent.nedslagsfelt_id og er NØYAKTIG settet SQL gir for
 *               samme FK (⊆ feltets produsenter; null-FK aldri med).
 *  (d) RUNTIME  regionFor utledes av feltet (FK → nedslagsfelt.region) og er
 *               identisk med produsent_katalog-viewets region (0023);
 *               produsent uten felt → null; produsent har INGEN egen
 *               region-kolonne (information_schema).
 *  (e) RUNTIME  lat/lon + hentested_lat/lon avledes av lokasjon_geo:
 *               hex-EWKB fra produsent- OG parti-rad parses til eksakt
 *               ST_X/ST_Y-verdiene; INGEN lat/lon-kolonner finnes i skjemaet.
 *  (f) RUNTIME  avstandKm mot kjente punkt innenfor ±1 km av fasit:
 *               2 lukket-form-referanser (utregning i kommentar under) og
 *               2 vilkårlige punkt mot PostGIS ST_Distance(…, false) på
 *               samme sfære (lokal DB — ingen web). punktIFelt/senterpunktFor
 *               følger geometrisk grense (form 2).
 *  (g) RUNTIME  modulen er importerbar fra BÅDE apps/web og apps/mobil:
 *               require.resolve fra begge app-katalogene → core/geo/index.ts,
 *               og `tsc --noEmit` med hver apps egen tsconfig på en
 *               midlertidig importfil passerer.
 *  (r) RUNTIME  opprydding: all testdata skrives i ÉN transaksjon som
 *               RULLES TILBAKE — radtall per tabell er identisk før/etter
 *               (seed-tilstanden urørt).
 *
 * Avstands-fasit (lukket form, ingen web-oppslag):
 *   På sfæren med R = 6371.0088 km (IUGG-middelradius — samme som PostGIS
 *   ST_Distance(…, use_spheroid:=false)) er buen for 1° langs ekvator og 1°
 *   langs en meridian eksakt R·π/180 = 6371.0088·0.017453292519943295
 *   = 111.19507973… km. Haversine reduserer til nøyaktig dette uttrykket for
 *   begge parene ((0,0)→(0,1): Δφ=0; (59,10)→(60,10): Δλ=0).
 *
 * DB-tilkobling: kun fra env (LOKAL_DB_URL), ev. lastet fra gitignored
 * .env.local — ingen tilkoblingsstreng i kildekode, verdien logges aldri
 * (T34-mønster). Kjøres fra monorepo-rot: node scripts/verify-WEB-T25.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const GEO = path.join(CORE, "geo");
const TMP = path.join(CORE, ".tmp-verify-web-t25");
const APP_WEB = path.join(ROT, "apps", "web");
const APP_MOBIL = path.join(ROT, "apps", "mobil");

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
		"[verify-WEB-T25] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}
const DB_URL = lesDbUrl();

const krav = {
	s: true,
	a: true,
	b: true,
	c: true,
	d: true,
	e: true,
	f: true,
	g: true,
	r: true,
};
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 5 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const likeArr = (a, b) =>
	Array.isArray(a) &&
	Array.isArray(b) &&
	a.length === b.length &&
	a.every((v, i) => v === b[i]);

// ---------- transpiler core-TS → CJS i temp-katalog og last geo-modulen ----------
// (Node kan ikke require'e .ts direkte; typescript-pakka fra rot-node_modules
// transpilerer akkurat kjeden geo → web/db → domene. Type-importer elides;
// @supabase/supabase-js resolves fra packages/core/node_modules.)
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
		const mål = path.join(TMP, fil.replace(/\.ts$/, ".js"));
		fs.mkdirSync(path.dirname(mål), { recursive: true });
		fs.writeFileSync(mål, ut);
	}
	return require(path.join(TMP, "geo", "index.js"));
}

// ---------- midlertidig import-/typesjekk-fil for (g) ----------
const TSJEKK_NAVN = "verify-web-t25.tmp.ts";
const TSJEKK_TSCONFIG = "tsconfig.verify-web-t25.tmp.json";
const TSJEKK_KILDE = `// ${TSJEKK_NAVN} — midlertidig import-/typesjekk for WEB-T25
// (opprettes og slettes av scripts/verify-WEB-T25.js).
import {
	avstandKm,
	byTilFelt,
	JORDRADIUS_KM,
	LARVIK_FELT_SEED,
	lokasjonTilLatLon,
	type Nedslagsfelt,
	type ProdusentIFeltRef,
	produsenterIFelt,
	punktIFelt,
	regionFor,
	senterpunktFor,
} from "@kortreist/core/geo";

const felter: Nedslagsfelt[] = [];
const treff: Nedslagsfelt | null = byTilFelt(LARVIK_FELT_SEED.navn, felter);
const produsenter: ProdusentIFeltRef[] = [{ nedslagsfelt_id: null }];
const iFelt: ProdusentIFeltRef[] = produsenterIFelt({ id: "" }, produsenter);
const region: string | null = regionFor({ nedslagsfelt_id: null }, felter);
const km: number = avstandKm(0, 0, 0, 1) + JORDRADIUS_KM;
const punkt: { lat: number; lon: number } | null = lokasjonTilLatLon(null);
const inne: boolean = punktIFelt(0, 0, { senterpunkt: null, radius_km: null });
const senter = senterpunktFor({ senterpunkt: null });
export { treff, iFelt, region, km, punkt, inne, senter };
`;

function tsImportSjekk(appNavn, appKatalog) {
	const filSti = path.join(appKatalog, TSJEKK_NAVN);
	const cfgSti = path.join(appKatalog, TSJEKK_TSCONFIG);
	try {
		fs.writeFileSync(filSti, TSJEKK_KILDE);
		fs.writeFileSync(
			cfgSti,
			JSON.stringify(
				{
					extends: "./tsconfig.json",
					include: [TSJEKK_NAVN],
					compilerOptions: { noEmit: true, incremental: false },
				},
				null,
				"\t",
			),
		);
		const r = kjør(
			["pnpm", "--dir", appKatalog, "exec", "tsc", "-p", TSJEKK_TSCONFIG],
			{ timeout: 4 * 60 * 1000 },
		);
		return {
			ok: r.kode === 0,
			detalj:
				r.kode === 0
					? `tsc --noEmit (egen tsconfig) exit 0 i apps/${appNavn}`
					: `tsc exit ${r.kode} i apps/${appNavn}: ${r.ut.slice(-600)}`,
		};
	} finally {
		fs.rmSync(filSti, { force: true });
		fs.rmSync(cfgSti, { force: true });
	}
}

// ---------- hovedløp ----------
async function hoved() {
	// ============================================================
	// (s) statiske krav
	// ============================================================
	const sFeil = [];
	for (const fil of [
		"avstand.ts",
		"felt-seed.ts",
		"index.ts",
		"nedslagsfelt.ts",
	]) {
		if (!fs.existsSync(path.join(GEO, fil)))
			sFeil.push(`packages/core/geo/${fil} mangler`);
	}
	const pkg = JSON.parse(
		fs.readFileSync(path.join(CORE, "package.json"), "utf8"),
	);
	if ((pkg.exports || {})["./geo"] !== "./geo/index.ts")
		sFeil.push(
			`exports["./geo"]=${JSON.stringify((pkg.exports || {})["./geo"])}`,
		);
	// Ingen hardkodet felt-data i LOGIKK-filene (felt-seed.ts er seed-kilden).
	// Hardkodede DATA er strengliteraler — identifikatoren LARVIK_FELT_SEED
	// (re-eksport av seed-konstanten) er ikke data:
	for (const fil of ["avstand.ts", "nedslagsfelt.ts", "index.ts"]) {
		const kilde = fs.readFileSync(path.join(GEO, fil), "utf8");
		if (/["'`](larvik|ivekst|vestfold)["'`]/i.test(kilde))
			sFeil.push(`${fil} inneholder hardkodet felt-data (strengliteral)`);
		if (/DataView|getFloat64/.test(kilde))
			sFeil.push(`${fil} reimplementerer EWKB-parseren (skal være én kopi)`);
	}
	const nedslagsKilde = fs.readFileSync(
		path.join(GEO, "nedslagsfelt.ts"),
		"utf8",
	);
	const indexKilde = fs.readFileSync(path.join(GEO, "index.ts"), "utf8");
	if (
		!/import \{ lokasjonTilLatLon \} from "\.\.\/web\/db"/.test(nedslagsKilde)
	)
		sFeil.push("nedslagsfelt.ts gjenbruker ikke lokasjonTilLatLon (../web/db)");
	if (!/export \{ lokasjonTilLatLon \} from "\.\.\/web\/db"/.test(indexKilde))
		sFeil.push("index.ts re-eksporterer ikke lokasjonTilLatLon (../web/db)");
	logg(
		"s",
		sFeil.length === 0,
		"geo-filer + exports + ingen hardkode/parser-duplikat",
		sFeil.length === 0
			? 'geo/{avstand,felt-seed,index,nedslagsfelt}.ts finnes; exports["./geo"]; felt-data kun i felt-seed.ts; lat/lon-avledning = re-eksport av den ene parseren'
			: sFeil.join(" | "),
	);

	// ============================================================
	// Last modulen (runtime) — felles for (a)–(f)
	// ============================================================
	const geo = lastGeoModul();
	for (const fn of [
		"avstandKm",
		"byTilFelt",
		"produsenterIFelt",
		"regionFor",
		"punktIFelt",
		"senterpunktFor",
		"lokasjonTilLatLon",
	]) {
		if (typeof geo[fn] !== "function")
			throw new Error(`geo-modulen mangler funksjonen ${fn}`);
	}
	const SEED = geo.LARVIK_FELT_SEED;

	// ============================================================
	// DB-fase: ÉN transaksjon, ROLLBACK til slutt (r). Testdata får
	// VERIFY-T25-prefiks; Larvik-feltet leses fra DB hvis det alt er seedet
	// (post-T29), ellers settes det inn fra felt-seed i samme tx.
	// ============================================================
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	const TABELLER = ["nedslagsfelt", "produsent", "produkt", "parti"];
	const radtall = async () => {
		const ut = {};
		for (const t of TABELLER) {
			ut[t] = (
				await klient.query(`select count(*)::int as n from public."${t}"`)
			).rows[0].n;
		}
		return ut;
	};

	let data;
	const før = await radtall();
	try {
		await klient.query("begin");

		// Larvik-felt: fra DB-seed hvis raden finnes, ellers fra felt-seed.ts.
		let larvik = (
			await klient.query(`select * from public.nedslagsfelt where navn = $1`, [
				SEED.navn,
			])
		).rows[0];
		const larvikKilde = larvik
			? "DB-seed (raden fantes)"
			: "felt-seed.ts (innsatt i test-tx)";
		if (!larvik) {
			larvik = (
				await klient.query(
					`insert into public.nedslagsfelt
					   (navn, kopano_partner, region, kommuner, postnr_prefiks)
					 values ($1, $2, $3, $4, $5) returning *`,
					[
						SEED.navn,
						SEED.kopano_partner,
						SEED.region,
						SEED.kommuner,
						SEED.postnr_prefiks,
					],
				)
			).rows[0];
		}

		const annetFelt = (
			await klient.query(
				`insert into public.nedslagsfelt
				   (navn, kopano_partner, region, kommuner, postnr_prefiks)
				 values ('VERIFY-T25-Annetfelt', null, 'VERIFY-T25-Region',
				         '{VERIFY-T25-Kommune}', '{99}') returning *`,
			)
		).rows[0];

		const brukerRad = (
			await klient.query(
				`select id from public.bruker order by opprettet limit 1`,
			)
		).rows[0];
		if (!brukerRad)
			throw new Error(
				"ingen bruker-rader i DB (seed forventet — kjør db reset)",
			);

		// Binær-eksakte koordinater (vilkårlige testverdier, IKKE påstått
		// stedsdata): roundtrip DB → hex-EWKB → parser blir da eksakt.
		const prodA = (
			await klient.query(
				`insert into public.produsent (bruker_id, navn, nedslagsfelt_id, sted, lokasjon_geo)
				 values ($1, 'VERIFY-T25-Gård-A', $2, 'VERIFY-T25-Sted',
				         st_setsrid(st_makepoint(10.25, 59.125), 4326)::geography)
				 returning id, lokasjon_geo,
				   st_x(lokasjon_geo::geometry) as x, st_y(lokasjon_geo::geometry) as y`,
				[brukerRad.id, larvik.id],
			)
		).rows[0];
		const prodB = (
			await klient.query(
				`insert into public.produsent (bruker_id, navn, nedslagsfelt_id)
				 values ($1, 'VERIFY-T25-Gård-B', $2) returning id`,
				[brukerRad.id, annetFelt.id],
			)
		).rows[0];

		const produkt = (
			await klient.query(
				`insert into public.produkt (produsent_id, navn, kategori, enhet)
				 values ($1, 'VERIFY-T25-Vare', 'gronnsaker', 'kg') returning id`,
				[prodA.id],
			)
		).rows[0];
		const parti = (
			await klient.query(
				`insert into public.parti
				   (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
				    pris_grunnlag, sporings_id, hentested, lokasjon_geo)
				 values ($1, 'A', 5, 'produsent', 10, 'VERIFY-T25-S1',
				         'VERIFY-T25-Hentested',
				         st_setsrid(st_makepoint(9.875, 59.0625), 4326)::geography)
				 returning id, lokasjon_geo,
				   st_x(lokasjon_geo::geometry) as x, st_y(lokasjon_geo::geometry) as y`,
				[produkt.id],
			)
		).rows[0];

		const felter = (
			await klient.query(`select * from public.nedslagsfelt order by navn`)
		).rows;
		const produsenter = (
			await klient.query(
				`select id, navn, nedslagsfelt_id from public.produsent order by navn`,
			)
		).rows;
		const sqlIFelt = (
			await klient.query(
				`select id from public.produsent where nedslagsfelt_id = $1 order by id`,
				[larvik.id],
			)
		).rows.map((r) => r.id);
		const viewRegion = (
			await klient.query(
				`select region from public.produsent_katalog where id = $1`,
				[prodA.id],
			)
		).rows[0];

		const latlonKolonner = (
			await klient.query(
				`select table_name, column_name from information_schema.columns
				 where table_schema = 'public'
				   and lower(column_name) in
				     ('lat','lon','latitude','longitude','hentested_lat','hentested_lon')`,
			)
		).rows;
		const regionKolonner = (
			await klient.query(
				`select table_name from information_schema.columns
				 where table_schema = 'public' and column_name = 'region'`,
			)
		).rows.map((r) => r.table_name);

		// PostGIS-fasit på samme sfære som haversine (use_spheroid := false):
		const pgAvstand = (
			await klient.query(
				`select st_distance(
				   st_setsrid(st_makepoint(10.03, 59.05), 4326)::geography,
				   st_setsrid(st_makepoint(10.41, 59.27), 4326)::geography,
				   false) / 1000.0 as km`,
			)
		).rows[0].km;
		const senterHex = (
			await klient.query(
				`select st_setsrid(st_makepoint(10.0, 59.0), 4326)::geography as g`,
			)
		).rows[0].g;

		data = {
			larvik,
			larvikKilde,
			annetFelt,
			prodA,
			prodB,
			parti,
			felter,
			produsenter,
			sqlIFelt,
			viewRegion,
			latlonKolonner,
			regionKolonner,
			pgAvstand,
			senterHex,
		};
	} finally {
		await klient.query("rollback").catch(() => {});
	}
	const etter = await radtall();
	await klient.end();

	// ---------- (r) rollback-evidens: seed-tilstand urørt ----------
	const rOk = TABELLER.every((t) => før[t] === etter[t]);
	logg(
		"r",
		rOk,
		"all testdata i én transaksjon, rullet tilbake — radtall uendret",
		TABELLER.map((t) => `${t}=${før[t]}→${etter[t]}`).join(", "),
	);

	const {
		larvik,
		larvikKilde,
		annetFelt,
		prodA,
		prodB,
		parti,
		felter,
		produsenter,
		sqlIFelt,
		viewRegion,
		latlonKolonner,
		regionKolonner,
		pgAvstand,
		senterHex,
	} = data;

	// ---------- (a) byTilFelt → Larvik-feltet fra tabellen + seed-konsistens ----------
	const aFeil = [];
	const vedNavn = geo.byTilFelt("Larvik", felter);
	if (!vedNavn || vedNavn.id !== larvik.id)
		aFeil.push(`byTilFelt("Larvik") ga ${vedNavn ? vedNavn.navn : null}`);
	const vedPostnr = geo.byTilFelt("3280", felter);
	if (!vedPostnr || vedPostnr.id !== larvik.id)
		aFeil.push(`byTilFelt("3280") ga ${vedPostnr ? vedPostnr.navn : null}`);
	const vedNormalisering = geo.byTilFelt("  LARVIK ", felter);
	if (!vedNormalisering || vedNormalisering.id !== larvik.id)
		aFeil.push(
			`byTilFelt("  LARVIK ") ga ${vedNormalisering && vedNormalisering.navn}`,
		);
	if (larvik.navn !== SEED.navn) aFeil.push(`navn=${larvik.navn}`);
	if (larvik.kopano_partner !== SEED.kopano_partner)
		aFeil.push(`kopano_partner=${larvik.kopano_partner}`);
	if (larvik.region !== SEED.region) aFeil.push(`region=${larvik.region}`);
	if (!likeArr(larvik.kommuner, SEED.kommuner))
		aFeil.push(`kommuner=${JSON.stringify(larvik.kommuner)}`);
	if (!likeArr(larvik.postnr_prefiks, SEED.postnr_prefiks))
		aFeil.push(`postnr_prefiks=${JSON.stringify(larvik.postnr_prefiks)}`);
	logg(
		"a",
		aFeil.length === 0,
		"byTilFelt(by|postnr) → Larvik-feltet lest fra nedslagsfelt-tabellen",
		aFeil.length === 0
			? `id ${larvik.id.slice(0, 8)}… via navn, postnr-prefiks og normalisering; felt-kilde: ${larvikKilde}; DB-rad == LARVIK_FELT_SEED (navn/partner/region/kommuner/prefiks)`
			: aFeil.join(" | "),
	);

	// ---------- (b) utenfor felt → null; annet felt → ikke Larvik ----------
	const bFeil = [];
	const ukjentBy = geo.byTilFelt("VERIFY-T25-UkjentBy", felter);
	if (ukjentBy !== null) bFeil.push(`ukjent by ga ${ukjentBy.navn}`);
	const ukjentPostnr = geo.byTilFelt("0150", felter);
	if (ukjentPostnr !== null && ukjentPostnr.id === larvik.id)
		bFeil.push("postnr 0150 traff Larvik");
	const annenBy = geo.byTilFelt("VERIFY-T25-Kommune", felter);
	if (!annenBy || annenBy.id !== annetFelt.id || annenBy.id === larvik.id)
		bFeil.push(`VERIFY-T25-Kommune ga ${annenBy && annenBy.navn}`);
	const tomInput = geo.byTilFelt("   ", felter);
	if (tomInput !== null) bFeil.push("tom input ga felt");
	logg(
		"b",
		bFeil.length === 0,
		"by utenfor felt → null; by i annet felt → det feltet (aldri Larvik)",
		bFeil.length === 0
			? `VERIFY-T25-UkjentBy → null; 0150 → null; VERIFY-T25-Kommune → ${annenBy.navn}; tom input → null`
			: bFeil.join(" | "),
	);

	// ---------- (c) produsenterIFelt == SQL-settet for samme FK ----------
	const mine = geo.produsenterIFelt(larvik, produsenter);
	const mineIder = mine.map((p) => p.id).sort();
	const cFkOk = mine.every((p) => p.nedslagsfelt_id === larvik.id);
	const cSettOk = likeArr(mineIder, [...sqlIFelt].sort());
	const cInkluderer =
		mineIder.includes(prodA.id) && !mineIder.includes(prodB.id);
	logg(
		"c",
		cFkOk && cSettOk && cInkluderer,
		"produsenterIFelt(Larvik) filtrerer via produsent.nedslagsfelt_id",
		cFkOk && cSettOk && cInkluderer
			? `${mine.length}/${produsenter.length} produsenter (== SQL where nedslagsfelt_id=Larvik); Gård-A med, Gård-B (annet felt) og null-FK utenfor`
			: `fkOk=${cFkOk} settOk=${cSettOk} (core=${JSON.stringify(mineIder)} sql=${JSON.stringify(sqlIFelt)}) inkluderer=${cInkluderer}`,
	);

	// ---------- (d) regionFor utledet av feltet == viewets region ----------
	const prodARad = produsenter.find((p) => p.id === prodA.id);
	const prodBRad = produsenter.find((p) => p.id === prodB.id);
	const utenFelt = produsenter.find((p) => p.nedslagsfelt_id === null);
	const dFeil = [];
	const regionA = geo.regionFor(prodARad, felter);
	if (regionA !== SEED.region) dFeil.push(`regionFor(A)=${regionA}`);
	if (!viewRegion || regionA !== viewRegion.region)
		dFeil.push(
			`core=${regionA} != view=${viewRegion && viewRegion.region} (0023-paritet)`,
		);
	if (geo.regionFor(prodBRad, felter) !== "VERIFY-T25-Region")
		dFeil.push("regionFor(B) feil");
	if (utenFelt && geo.regionFor(utenFelt, felter) !== null)
		dFeil.push("produsent uten felt ga region");
	if (regionKolonner.includes("produsent"))
		dFeil.push("produsent har egen region-kolonne");
	if (!regionKolonner.includes("nedslagsfelt"))
		dFeil.push("region-kolonnen mangler på nedslagsfelt");
	logg(
		"d",
		dFeil.length === 0,
		"regionFor utledet fra feltet (ikke egen kolonne) == produsent_katalog-viewet",
		dFeil.length === 0
			? `regionFor(Gård-A)=${regionA} == view-region; uten felt → null; region-kolonne finnes KUN på nedslagsfelt (information_schema: ${regionKolonner.join(",")})`
			: dFeil.join(" | "),
	);

	// ---------- (e) lat/lon avledet av lokasjon_geo — ingen egne kolonner ----------
	const eFeil = [];
	const punktProd = geo.lokasjonTilLatLon(prodA.lokasjon_geo);
	if (
		!punktProd ||
		Math.abs(punktProd.lat - prodA.y) > 1e-12 ||
		Math.abs(punktProd.lon - prodA.x) > 1e-12 ||
		punktProd.lat !== 59.125 ||
		punktProd.lon !== 10.25
	)
		eFeil.push(
			`produsent: parser=${JSON.stringify(punktProd)} ST_X/Y=(${prodA.x},${prodA.y})`,
		);
	const punktParti = geo.lokasjonTilLatLon(parti.lokasjon_geo);
	if (
		!punktParti ||
		Math.abs(punktParti.lat - parti.y) > 1e-12 ||
		Math.abs(punktParti.lon - parti.x) > 1e-12 ||
		punktParti.lat !== 59.0625 ||
		punktParti.lon !== 9.875
	)
		eFeil.push(
			`parti/hentested: parser=${JSON.stringify(punktParti)} ST_X/Y=(${parti.x},${parti.y})`,
		);
	if (latlonKolonner.length !== 0)
		eFeil.push(
			`lat/lon-kolonner finnes: ${JSON.stringify(latlonKolonner)} (skal avledes, aldri lagres)`,
		);
	logg(
		"e",
		eFeil.length === 0,
		"lat/lon + hentested_lat/lon avledet fra lokasjon_geo (hex-EWKB == ST_X/ST_Y)",
		eFeil.length === 0
			? `produsent (10.25, 59.125) og parti (9.875, 59.0625) parses eksakt; 0 lat/lon-kolonner i public-skjemaet`
			: eFeil.join(" | "),
	);

	// ---------- (f) avstandKm ±1 km mot fasit + punktIFelt ----------
	const fFeil = [];
	const GRADBUE_KM = geo.JORDRADIUS_KM * (Math.PI / 180); // = 111.19507973… (se header)
	const ekvator = geo.avstandKm(0, 0, 0, 1);
	if (Math.abs(ekvator - GRADBUE_KM) > 1e-6)
		fFeil.push(`ekvator 1°: ${ekvator} != ${GRADBUE_KM}`);
	const meridian = geo.avstandKm(59, 10, 60, 10);
	if (Math.abs(meridian - GRADBUE_KM) > 1e-6)
		fFeil.push(`meridian 1°: ${meridian} != ${GRADBUE_KM}`);
	const haversinePar = geo.avstandKm(59.05, 10.03, 59.27, 10.41);
	const pgDelta = Math.abs(haversinePar - pgAvstand);
	if (pgDelta > 1.0)
		fFeil.push(
			`mot PostGIS-sfære: ${haversinePar} vs ${pgAvstand} (Δ ${pgDelta} km)`,
		);
	// Geometrisk grense (form 2): senterpunkt (10, 59) + radius 150 km.
	const geomFelt = { senterpunkt: senterHex, radius_km: 150 };
	const senter = geo.senterpunktFor(geomFelt);
	if (!senter || senter.lat !== 59 || senter.lon !== 10)
		fFeil.push(`senterpunktFor ga ${JSON.stringify(senter)}`);
	if (geo.punktIFelt(60, 10, geomFelt) !== true)
		fFeil.push("punkt 111 km unna falt utenfor radius 150");
	if (geo.punktIFelt(61, 10, geomFelt) !== false)
		fFeil.push("punkt 222 km unna kom innenfor radius 150");
	if (geo.punktIFelt(59, 10, { senterpunkt: null, radius_km: null }) !== false)
		fFeil.push("felt uten geometrisk grense ga treff");
	logg(
		"f",
		fFeil.length === 0,
		"avstandKm innenfor ±1 km av fasit (lukket form + PostGIS-sfære) + punktIFelt",
		fFeil.length === 0
			? `1°-buer == R·π/180 == ${GRADBUE_KM.toFixed(5)} km (Δ<1e-6); vilkårlig par ${haversinePar.toFixed(3)} km vs ST_Distance(sfære) ${Number(pgAvstand).toFixed(3)} km (Δ ${pgDelta.toExponential(2)} km); form 2-grense skiller 111/222 km mot radius 150`
			: fFeil.join(" | "),
	);

	// ---------- (g) importerbar fra apps/web OG apps/mobil ----------
	const gFeil = [];
	const fasitSti = fs.realpathSync(path.join(GEO, "index.ts"));
	for (const [navn, katalog] of [
		["web", APP_WEB],
		["mobil", APP_MOBIL],
	]) {
		try {
			const løst = fs.realpathSync(
				require.resolve("@kortreist/core/geo", { paths: [katalog] }),
			);
			if (løst !== fasitSti) gFeil.push(`apps/${navn}: resolve ga ${løst}`);
		} catch (feil) {
			gFeil.push(`apps/${navn}: resolve feilet: ${feil.message}`);
		}
	}
	for (const [navn, katalog] of [
		["web", APP_WEB],
		["mobil", APP_MOBIL],
	]) {
		const r = tsImportSjekk(navn, katalog);
		if (!r.ok) gFeil.push(r.detalj);
	}
	logg(
		"g",
		gFeil.length === 0,
		"@kortreist/core/geo importerbar fra både apps/web og apps/mobil",
		gFeil.length === 0
			? "require.resolve fra begge apper → packages/core/geo/index.ts; tsc --noEmit med hver apps egen tsconfig exit 0"
			: gFeil.join(" | "),
	);
}

function avslutt() {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T25 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

(async () => {
	let uventet = null;
	try {
		await hoved();
	} catch (feil) {
		uventet = feil;
	} finally {
		// Opprydding FØR exit (process.exit avbryter ellers .finally-kjeder).
		fs.rmSync(TMP, { recursive: true, force: true });
	}
	if (uventet) {
		console.error("Uventet feil i verify:", uventet);
		process.exit(1);
	}
	avslutt();
})();
