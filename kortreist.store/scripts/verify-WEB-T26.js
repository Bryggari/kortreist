#!/usr/bin/env node
/**
 * verify-WEB-T26.js — selv-verifisering for WEB-T26 (by-onboarding +
 * region-velger + header-badge; funcspec §3.0, byggespec §10).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  region-cookie.ts (server-les via CookieLager + klient-les via
 *      document.cookie + zod-validert verdi), RegionVelger.tsx (ren HTML-form
 *      POST → /velg-sted/velg, native label/input/knapp), velg-sted/page.tsx,
 *      velg-sted/velg/route.ts (zod + sammeOpphav-CSRF + core byTilFelt —
 *      INGEN egen felt-matching i flaten), Header.tsx (badge → /velg-sted),
 *      layout.tsx (server-lest cookie → Header-prop).
 *  (a) RUNTIME  uten cookie → /butikk ber om by: header-CTA «Velg sted» med
 *      lenke til /velg-sted står i SSR-HTML-en (curl uten JS), og badgen
 *      «Din region: …» finnes IKKE. MERK (scope-dokumentasjon, jf. ordren):
 *      T26 eier BY-FANGSTEN, ikke katalog-filtreringen (T27). «/butikk ber
 *      om by» er headerens oppfordring — headeren rendres på alle sider,
 *      også /butikk.
 *  (b) RUNTIME  POST by=Larvik (form, cookie-jar) → 303 + kr_region-cookie
 *      satt (Path=/, SameSite=Lax, IKKE HttpOnly — klient-lesbar per ordre)
 *      → SSR-HTML (rå curl med jar, uten JS) viser «Din region: Larvik» på
 *      /, /butikk og /om (badge på alle sider).
 *  (c) RUNTIME  bytte felt: POST by=VERIFY-T26-Sted med samme jar → badgen
 *      viser «Din region: VERIFY-T26-Testfelt» (oppdatert, ikke Larvik);
 *      postnr-form: POST by=3280 (prefiks 32) → Larvik igjen.
 *  (d) RUNTIME  ukjent by → 303 med feil=ukjent, INGEN cookie satt, og
 *      /velg-sted viser role="alert" med ærlig melding + konkret råd;
 *      tom by → feil=validering; kryss-opphavs-POST (Origin-mismatch) → 403.
 *  (e) WCAG     tastaturnavigerbart + target ≥24px: badge er native <a href>
 *      og skjemaet native <input>/<button type=submit> i SSR-HTML-en (ingen
 *      tabindex-overstyring), med min-h-11/min-h-[44px]-klasser (44px ≥ 24px,
 *      design-kanon §7).
 *  (r) OPPRYDDING  testfelt-radene (Larvik fra LARVIK_FELT_SEED hvis den
 *      måtte settes inn, + VERIFY-T26-Testfelt) slettes; radtall i
 *      nedslagsfelt er identisk før/etter (seed-tilstand urørt).
 *
 * Testdata: `supabase/seed.sql` seeder i dag INGEN nedslagsfelt-rad (T29 er
 * en senere task). Scriptet setter derfor selv inn Larvik-raden fra
 * LARVIK_FELT_SEED (packages/core/geo/felt-seed.ts — transpilert og lest,
 * ingen duplikat av verdiene her) + et VERIFY-T26-testfelt FØR testene
 * (committed — den kjørende serveren må se radene), og sletter dem i
 * finally. Finnes Larvik-raden alt (post-T29) brukes DB-raden og slettes
 * IKKE.
 *
 * DB-tilkobling: kun fra env (LOKAL_DB_URL), ev. lastet fra gitignored
 * .env.local — ingen tilkoblingsstreng i kildekode, verdien logges aldri
 * (T34-mønster). Kjøres fra monorepo-rot: node scripts/verify-WEB-T26.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start — serveren må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web", "src");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "verify-web-t26-"));

const krav = { s: true, a: true, b: true, c: true, d: true, e: true, r: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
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
		"[verify-WEB-T26] Mangler LOKAL_DB_URL (env eller .env.local). " +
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
// curl — rå HTTP uten JS-kjøring (T19/T23-mønster), med cookie-jar.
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

/** POST som vanlig HTML-form (application/x-www-form-urlencoded). */
function postForm(url, felter, jar, ekstraArgs = []) {
	const args = ["-X", "POST"];
	for (const [navn, verdi] of Object.entries(felter)) {
		args.push("--data-urlencode", `${navn}=${verdi}`);
	}
	if (jar) args.push("-c", jar, "-b", jar);
	// -D - : response-headere først i body (Set-Cookie-/Location-evidens).
	args.push("-D", "-", ...ekstraArgs);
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
		.replace(/ /g, " ");
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4990) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4900–4990"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

async function hentSupabaseStatus() {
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

/** Fjern kommentarer fra TS/TSX før grep (T23-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

/**
 * LARVIK_FELT_SEED leses fra packages/core/geo/felt-seed.ts (transpilert med
 * repoets typescript — T25-mønster). Verdiene dupliseres ALDRI her: core-
 * konstanten er eneste kilde, så seed og test ikke kan drifte hver sin vei.
 */
function lastFeltSeed() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	const kilde = fs.readFileSync(
		path.join(ROT, "packages", "core", "geo", "felt-seed.ts"),
		"utf8",
	);
	const ut = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
		},
		fileName: "felt-seed.ts",
	}).outputText;
	const mål = path.join(TMP, "felt-seed.js");
	fs.writeFileSync(mål, ut);
	return require(mål).LARVIK_FELT_SEED;
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const cookieSti = path.join(WEB, "lib", "region-cookie.ts");
	if (!fs.existsSync(cookieSti)) {
		feil.push("lib/region-cookie.ts mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(cookieSti, "utf8"));
		if (!/REGION_COOKIE_NAVN/.test(kode))
			feil.push("region-cookie: mangler REGION_COOKIE_NAVN");
		if (!/CookieLager/.test(kode))
			feil.push("region-cookie: mangler server-les (CookieLager-inngang)");
		if (!/document\.cookie/.test(kode))
			feil.push("region-cookie: mangler klient-les (document.cookie)");
		if (!/from "zod"/.test(kode))
			feil.push("region-cookie: cookie-verdien valideres ikke med zod");
		if (!/httpOnly:\s*false/.test(kode))
			feil.push("region-cookie: ikke klient-lesbar (httpOnly må være false)");
		if (/from "next\/headers"/.test(kode))
			feil.push(
				"region-cookie: runtime-import av next/headers (skal være type-only for klient-import)",
			);
	}

	const ruteSti = path.join(WEB, "app", "velg-sted", "velg", "route.ts");
	if (!fs.existsSync(ruteSti)) {
		feil.push("app/velg-sted/velg/route.ts mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(ruteSti, "utf8"));
		if (!/from "zod"/.test(kode))
			feil.push("route: validerer ikke med zod (Regel 16)");
		if (!/sammeOpphav/.test(kode)) feil.push("route: mangler CSRF-vern");
		if (!/byTilFelt/.test(kode) || !/@kortreist\/core\/geo/.test(kode))
			feil.push("route: bruker ikke core byTilFelt (@kortreist/core/geo)");
		if (/kommuner|postnr_prefiks|startsWith\(/.test(kode))
			feil.push("route: egen felt-matching i flaten (skal KUN bruke core)");
	}

	const velgerSti = path.join(WEB, "components", "RegionVelger.tsx");
	if (!fs.existsSync(velgerSti)) {
		feil.push("components/RegionVelger.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(velgerSti, "utf8"));
		if (!/method="post"/.test(kode) || !/action="\/velg-sted\/velg"/.test(kode))
			feil.push("RegionVelger: ikke ren HTML-form mot /velg-sted/velg");
		if (!/htmlFor="by"/.test(kode) || !/name="by"/.test(kode))
			feil.push("RegionVelger: mangler label/input-kobling (htmlFor/name=by)");
		if (!/role="alert"/.test(kode))
			feil.push("RegionVelger: feilmelding mangler role=alert");
		if (/"use client"/.test(kode))
			feil.push("RegionVelger: unødig klient-komponent (skal virke uten JS)");
		if (/tabIndex=\{?-1/.test(kode))
			feil.push("RegionVelger: tabIndex=-1 (bryter tastaturnavigasjon)");
	}

	const sideSti = path.join(WEB, "app", "velg-sted", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("app/velg-sted/page.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(sideSti, "utf8"));
		if (!/RegionVelger/.test(kode))
			feil.push("velg-sted/page: rendrer ikke RegionVelger");
		if (!/from\s+"@kortreist\/core\/web\/db"/.test(kode))
			feil.push("velg-sted/page: leser ikke felt via core-db-adapteret");
	}

	const headerSti = path.join(WEB, "components", "Header.tsx");
	const headerKode = fs.existsSync(headerSti)
		? utenKommentarer(fs.readFileSync(headerSti, "utf8"))
		: "";
	if (!headerKode) {
		feil.push("components/Header.tsx mangler");
	} else {
		if (!/href="\/velg-sted"/.test(headerKode))
			feil.push("Header: badge lenker ikke til /velg-sted");
		if (!/Din region: /.test(headerKode))
			feil.push("Header: mangler «Din region: …»-badge");
		if (!/Velg sted/.test(headerKode))
			feil.push("Header: mangler «Velg sted»-oppfordring uten valg");
		if (/tabIndex=\{?-1/.test(headerKode))
			feil.push("Header: tabIndex=-1 (bryter tastaturnavigasjon)");
	}

	const layoutKode = utenKommentarer(
		fs.readFileSync(path.join(WEB, "app", "layout.tsx"), "utf8"),
	);
	if (
		!/lesRegionValg/.test(layoutKode) ||
		!/await cookies\(\)/.test(layoutKode)
	)
		feil.push("layout: leser ikke region-cookien server-side");
	if (!/regionValg=\{regionValg\}/.test(layoutKode))
		feil.push("layout: sender ikke valget til Header");

	logg(
		"s",
		feil.length === 0,
		"region-cookie (server+klient, zod) + PRG-rute (CSRF, core byTilFelt) + RegionVelger (no-JS-form) + Header-badge + layout-plumbing",
		feil.length === 0
			? "alle statiske krav OK — ingen felt-matching utenfor core"
			: feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	sjekkStatisk();

	const SEED = lastFeltSeed();
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	const antallFelt = async () =>
		(await klient.query("select count(*)::int as n from public.nedslagsfelt"))
			.rows[0].n;

	const baseline = await antallFelt();
	const opprettedeIder = [];
	let webProsess = null;

	try {
		// ----------------------------------------------------------
		// Testdata (committed — serveren må se radene; slettes i finally).
		// Larvik fra LARVIK_FELT_SEED hvis raden ikke alt er seedet (T29).
		// ----------------------------------------------------------
		let larvik = (
			await klient.query("select * from public.nedslagsfelt where navn = $1", [
				SEED.navn,
			])
		).rows[0];
		const larvikKilde = larvik
			? "DB-seed (raden fantes — slettes ikke)"
			: "felt-seed.ts (innsatt av verify, slettes i finally)";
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
			opprettedeIder.push(larvik.id);
		}
		const testfelt = (
			await klient.query(
				`insert into public.nedslagsfelt
				   (navn, kopano_partner, region, kommuner, postnr_prefiks)
				 values ('VERIFY-T26-Testfelt', null, 'VERIFY-T26-Region',
				         '{VERIFY-T26-Sted}', '{98}') returning *`,
			)
		).rows[0];
		opprettedeIder.push(testfelt.id);
		console.log(
			`[setup] Larvik-felt: ${larvikKilde}; testfelt VERIFY-T26-Testfelt innsatt (kommune VERIFY-T26-Sted)`,
		);

		// ----------------------------------------------------------
		// Server: build + start (T23-mønster), eller VERIFY_WEB_URL.
		// ----------------------------------------------------------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const status = await hentSupabaseStatus();
			const webEnv = {};
			if (
				status &&
				status.API_URL &&
				(status.ANON_KEY || status.PUBLISHABLE_KEY)
			) {
				webEnv.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
				webEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY =
					status.ANON_KEY || status.PUBLISHABLE_KEY;
			}
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
			}
			const port = await ledigPort(4900);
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
				const r = curl(`${basisUrl}/velg-sted`);
				if (r.ok && r.status === 200) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		const jarLarvik = path.join(TMP, "jar-larvik.txt");
		const jarUkjent = path.join(TMP, "jar-ukjent.txt");
		const jarPostnr = path.join(TMP, "jar-postnr.txt");

		// ----------------------------------------------------------
		// (a) uten cookie → /butikk ber om by (header-CTA, curl uten JS)
		// ----------------------------------------------------------
		const aFeil = [];
		const butikkUten = curl(`${basisUrl}/butikk`);
		if (butikkUten.status !== 200) {
			aFeil.push(`/butikk → HTTP ${butikkUten.status}`);
		} else {
			const html = normaliserHtml(butikkUten.body);
			if (!html.includes('href="/velg-sted"'))
				aFeil.push("ingen lenke til /velg-sted i /butikk-HTML uten cookie");
			if (!html.includes("Velg sted"))
				aFeil.push("ingen «Velg sted»-oppfordring i /butikk-HTML uten cookie");
			if (html.includes("Din region:"))
				aFeil.push("«Din region:» vises UTEN cookie (badge skal kreve valg)");
		}
		logg(
			"a",
			aFeil.length === 0,
			"uten cookie ber /butikk om by — «Velg sted»-CTA i header-SSR (curl uten JS)",
			aFeil.length === 0
				? "header-CTA «Velg sted» → /velg-sted i servert HTML; ingen badge uten valg. Scope: T26 eier by-fangsten (header på alle sider, også /butikk); katalog-filtreringen er T27"
				: aFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (b) by=Larvik → cookie → badge «Din region: Larvik» på alle sider
		// ----------------------------------------------------------
		const bFeil = [];
		const velg = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "Larvik" },
			jarLarvik,
		);
		if (velg.status !== 303) bFeil.push(`POST by=Larvik → HTTP ${velg.status}`);
		const setCookie = (velg.body.match(/^set-cookie:.*$/gim) || []).find((l) =>
			l.includes("kr_region="),
		);
		if (!setCookie) {
			bFeil.push("ingen Set-Cookie kr_region i svaret");
		} else {
			if (!/path=\//i.test(setCookie)) bFeil.push("cookie mangler Path=/");
			if (!/samesite=lax/i.test(setCookie))
				bFeil.push("cookie mangler SameSite=Lax");
			if (/httponly/i.test(setCookie))
				bFeil.push("cookie er HttpOnly (skal være klient-lesbar per ordre)");
			if (!/max-age=\d+/i.test(setCookie))
				bFeil.push("cookie mangler Max-Age (skal persisteres)");
		}
		if (!/location:.*\/velg-sted\?ok=1/im.test(velg.body))
			bFeil.push("303 redirecter ikke til /velg-sted?ok=1 (PRG)");
		for (const sti of ["/", "/butikk", "/om"]) {
			const side = getMedJar(`${basisUrl}${sti}`, jarLarvik);
			if (side.status !== 200) {
				bFeil.push(`${sti} → HTTP ${side.status}`);
			} else if (!normaliserHtml(side.body).includes("Din region: Larvik")) {
				bFeil.push(`«Din region: Larvik» mangler i SSR-HTML på ${sti}`);
			}
		}
		logg(
			"b",
			bFeil.length === 0,
			"POST by=Larvik → kr_region-cookie (Lax, ikke HttpOnly) → SSR-badge «Din region: Larvik» uten JS",
			bFeil.length === 0
				? "303 → /velg-sted?ok=1; Set-Cookie kr_region Path=/ SameSite=Lax Max-Age; badge i rå curl-HTML på /, /butikk og /om"
				: bFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (c) bytte felt oppdaterer badge + postnr-form via core
		// ----------------------------------------------------------
		const cFeil = [];
		const bytte = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "VERIFY-T26-Sted" },
			jarLarvik,
		);
		if (bytte.status !== 303)
			cFeil.push(`POST by=VERIFY-T26-Sted → HTTP ${bytte.status}`);
		const etterBytte = getMedJar(`${basisUrl}/`, jarLarvik);
		const bytteHtml = normaliserHtml(etterBytte.body);
		if (!bytteHtml.includes("Din region: VERIFY-T26-Testfelt"))
			cFeil.push("badge viser ikke VERIFY-T26-Testfelt etter bytte");
		if (bytteHtml.includes("Din region: Larvik"))
			cFeil.push("badge viser fortsatt Larvik etter bytte");
		const postnr = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "3280" },
			jarPostnr,
		);
		if (postnr.status !== 303)
			cFeil.push(`POST by=3280 → HTTP ${postnr.status}`);
		const etterPostnr = getMedJar(`${basisUrl}/`, jarPostnr);
		if (!normaliserHtml(etterPostnr.body).includes("Din region: Larvik"))
			cFeil.push("postnr 3280 (prefiks 32) ga ikke Larvik-badge");
		logg(
			"c",
			cFeil.length === 0,
			"bytte felt oppdaterer badge; postnr-form løses via core byTilFelt",
			cFeil.length === 0
				? "VERIFY-T26-Sted → «Din region: VERIFY-T26-Testfelt» (Larvik borte); 3280 → «Din region: Larvik»"
				: cFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (d) ukjent by → ærlig feil uten cookie; validering; CSRF
		// ----------------------------------------------------------
		const dFeil = [];
		const ukjent = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "VERIFY-T26-UkjentBy" },
			jarUkjent,
		);
		if (ukjent.status !== 303)
			dFeil.push(`POST ukjent by → HTTP ${ukjent.status}`);
		if (!/location:.*feil=ukjent/im.test(ukjent.body))
			dFeil.push("ukjent by redirecter ikke med feil=ukjent");
		if ((ukjent.body.match(/^set-cookie:.*kr_region=/gim) || []).length > 0)
			dFeil.push("ukjent by satte LIKEVEL kr_region-cookie");
		const jarInnhold = fs.existsSync(jarUkjent)
			? fs.readFileSync(jarUkjent, "utf8")
			: "";
		if (jarInnhold.includes("kr_region"))
			dFeil.push("cookie-jar fikk kr_region etter ukjent by");
		const feilside = getMedJar(
			`${basisUrl}/velg-sted?feil=ukjent&by=VERIFY-T26-UkjentBy`,
			jarUkjent,
		);
		const feilHtml = normaliserHtml(feilside.body);
		if (!/role="alert"/.test(feilHtml))
			dFeil.push("feilside mangler role=alert");
		if (!feilHtml.includes("Vi har ikke kommet til"))
			dFeil.push("feilside mangler ærlig «ikke kommet til»-melding");
		if (!feilHtml.includes("Prøv et postnummer"))
			dFeil.push("feilside mangler konkret handlingsråd");
		const butikkUkjent = getMedJar(`${basisUrl}/butikk`, jarUkjent);
		if (normaliserHtml(butikkUkjent.body).includes("Din region:"))
			dFeil.push("badge vises på /butikk uten gyldig valg");
		const tomBy = postForm(`${basisUrl}/velg-sted/velg`, { by: "   " }, null);
		if (!/location:.*feil=validering/im.test(tomBy.body))
			dFeil.push("tom by ga ikke feil=validering (zod)");
		const csrf = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "Larvik" },
			null,
			["-H", "Origin: http://ond.example"],
		);
		if (csrf.status !== 403)
			dFeil.push(`kryss-opphavs-POST → HTTP ${csrf.status} (forventet 403)`);
		logg(
			"d",
			dFeil.length === 0,
			"ukjent by → feil=ukjent uten cookie + ærlig melding med råd; tom by → validering; Origin-mismatch → 403",
			dFeil.length === 0
				? "ingen kr_region i Set-Cookie/jar; role=alert + «Vi har ikke kommet til …» + postnummer-råd; zod-validering; CSRF-vern aktivt"
				: dFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (e) WCAG: native elementer + target ≥24px i SSR-HTML
		// ----------------------------------------------------------
		const eFeil = [];
		const forside = curl(`${basisUrl}/`);
		const forsideHtml = normaliserHtml(forside.body);
		const badgeTag = (forsideHtml.match(/<a\s[^>]*>/g) || []).find((tag) =>
			tag.includes('href="/velg-sted"'),
		);
		if (!badgeTag) {
			eFeil.push("badge er ikke en native <a href> (tastatur-fokuserbar)");
		} else {
			if (/tabindex/i.test(badgeTag))
				eFeil.push(`badge overstyrer tabindex: ${badgeTag}`);
			if (!badgeTag.includes("min-h-11"))
				eFeil.push("badge mangler min-h-11 (44px-target, ≥24px-krav)");
		}
		const velgSide = curl(`${basisUrl}/velg-sted`);
		const velgHtml = normaliserHtml(velgSide.body);
		const inputTag = (velgHtml.match(/<input[^>]*>/g) || []).find((tag) =>
			tag.includes('name="by"'),
		);
		if (!inputTag) {
			eFeil.push("by-input ikke i SSR-HTML");
		} else {
			if (!/type="text"/.test(inputTag))
				eFeil.push("by-input er ikke type=text");
			if (!inputTag.includes("min-h-11"))
				eFeil.push("by-input mangler min-h-11 (44px-target)");
			if (/tabindex/i.test(inputTag))
				eFeil.push(`by-input overstyrer tabindex: ${inputTag}`);
		}
		if (!/<label[^>]*for="by"/.test(velgHtml))
			eFeil.push("label for=by mangler i SSR-HTML (skjermleser-kobling)");
		const knappTag = (velgHtml.match(/<button[^>]*>/g) || []).find((tag) =>
			/type="submit"/.test(tag),
		);
		if (!knappTag) {
			eFeil.push("submit er ikke native <button type=submit>");
		} else if (!knappTag.includes("min-h-[44px]")) {
			eFeil.push("submit-knapp mangler min-h-[44px] (Knapp-kanon)");
		}
		logg(
			"e",
			eFeil.length === 0,
			"tastaturnavigerbart (native a/label/input/button, ingen tabindex-overstyring) + target ≥24px (min-h 44px)",
			eFeil.length === 0
				? "badge=<a href> min-h-11; input min-h-11 med label for=by; submit=<button> min-h-[44px] — alle i rå SSR-HTML"
				: eFeil.join(" | "),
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
		// (r) opprydding: slett radene VI opprettet; radtall == baseline.
		try {
			if (opprettedeIder.length > 0) {
				await klient.query(
					"delete from public.nedslagsfelt where id = any($1::uuid[])",
					[opprettedeIder],
				);
			}
			const etter = await antallFelt();
			logg(
				"r",
				etter === baseline,
				"testfelt-rader slettet — nedslagsfelt-radtall tilbake til baseline",
				`baseline=${baseline} → etter=${etter} (slettet ${opprettedeIder.length} rad(er) verify selv opprettet)`,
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
	} finally {
		fs.rmSync(TMP, { recursive: true, force: true });
	}
	if (uventet) {
		console.error("verify-WEB-T26: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T26 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
