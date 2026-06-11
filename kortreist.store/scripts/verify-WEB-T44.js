#!/usr/bin/env node
/**
 * verify-WEB-T44.js — selv-verifisering for WEB-T44 (nedslagsfelt-cookie:
 * klassifisering + samtykke i /velg-sted-flyten; ekomloven § 3-15,
 * BESLUTNINGSLISTE #5/#10, personvern §7).
 *
 * Beslutningen som bevises: kr_region er klassifisert som funksjonell
 * preferansekapsel — IKKE entydig «strengt nødvendig» (§ 3-15 andre ledd b)
 * — og behandles som samtykkepliktig: samtykket innhentes ved informert,
 * aktiv innsending av stedvalg-skjemaet (infotekst om hva/formål/hvem/
 * levetid/trekking FØR submit), og trekkes like lett («Fjern stedsvalg»).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  anonym browsing setter INGEN kapsler: curl -D - mot ALLE
 *      statiske page-ruter utledet fra apps/web/src/app (komplett offentlig
 *      ruteliste — dynamiske [param]-ruter hoppes over og logges; de dekkes
 *      av setter-skannen i (e)) → ingen Set-Cookie-header på noen rute
 *      (fravær logges per rute). Kjerne-rutene /, /butikk, /sok, /vilkar,
 *      /personvern, /velg-sted skal i tillegg svare 200 (browsing er ikke
 *      betinget av valg).
 *  (b) RUNTIME  samtykkemekanismen står i skjemaet: /velg-sted-HTML har
 *      infoteksten (kr_region, innhold, formål, levetid «inntil ett år»,
 *      trekking, lenke til /personvern) INNE i form-blokken FØR
 *      submit-knappen, koblet med aria-describedby; ingenting er
 *      forhåndsavkrysset (ingen checked-attributt). Gyldig POST by=Larvik →
 *      303 + NØYAKTIG én Set-Cookie (kr_region, Max-Age=1 år, ikke
 *      HttpOnly) → badge «Din region: Larvik» i SSR-HTML. Ukjent by →
 *      feil=ukjent UTEN Set-Cookie. Kryss-opphavs-POST → 403 uten cookie.
 *  (c) RUNTIME  tilbaketrekking like lett som avgivelse: POST fjern=1 →
 *      303 til ?fjernet=1 + Set-Cookie kr_region med Max-Age=0 (sletting)
 *      og INGEN andre kapsler; jar-en mister kr_region; /velg-sted viser
 *      «Stedsvalget er fjernet»; badge borte på forsiden.
 *  (d) TEKST    personvern §7 samsvarer med faktisk oppførsel og er
 *      identisk i leveransefil og web-side: nøkkelformuleringene (navn,
 *      innhold, formål, levetid, samtykkegrunnlag, fjernemåte,
 *      innloggingskapsler) finnes BÅDE i juridisk/leveranser/personvern.md
 *      §7 OG i rå /personvern-HTML; §7-påstandene er de samme som (a)–(c)
 *      beviste (settes først ved aktivt valg; slettes med ett trykk).
 *  (e) STATISK  klassifiseringsdokumentasjonen med kildeanker + lesedato
 *      står i lib/region-cookie.ts; samtykketeksten + fjern-form i
 *      RegionVelger.tsx; fjern-gren (zod + maxAge 0) i velg/route.ts;
 *      fjernet-bekreftelse i velg-sted/page.tsx. I tillegg: skann av ALLE
 *      cookie-settere i apps/web/src (cookies().set / .cookies.set /
 *      cookieStore-/lager-.set / rå Set-Cookie-headere) mot en eksplisitt
 *      allowlist — kr_region-samtykkeruten + auth-sesjon (kun ved aktiv
 *      innlogging/refresh, strengt nødvendig etter § 3-15 andre ledd b).
 *      Ukjente settere = FAIL, så «ingen andre kapsler» gjelder hele appen,
 *      også ruter crawlen ikke når.
 *  (r) OPPRYDDING  testrader verify selv opprettet slettes; radtall i
 *      nedslagsfelt tilbake til baseline.
 *
 * Testdata: Larvik-raden fra LARVIK_FELT_SEED (packages/core/geo/
 * felt-seed.ts) settes inn hvis den ikke finnes (T26-mønster), slettes i
 * finally. DB-tilkobling kun fra env LOKAL_DB_URL / .env.local — aldri
 * hardkodet, aldri logget. Kjøres fra monorepo-rot:
 *   node scripts/verify-WEB-T44.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web", "src");
const JURIDISK = path.resolve(ROT, "..", "juridisk", "leveranser");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "verify-web-t44-"));

const krav = { a: true, b: true, c: true, d: true, e: true, r: true };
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
		"[verify-WEB-T44] Mangler LOKAL_DB_URL (env eller .env.local). " +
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
// curl — rå HTTP uten JS (T26-mønster). -D - gir headere i body for
// Set-Cookie-evidens også på GET.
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

function getMedHeadere(url, jar) {
	const args = ["-D", "-"];
	if (jar) args.push("-b", jar, "-c", jar);
	return curl(url, args);
}

function postForm(url, felter, jar, ekstraArgs = []) {
	const args = ["-X", "POST"];
	for (const [navn, verdi] of Object.entries(felter)) {
		args.push("--data-urlencode", `${navn}=${verdi}`);
	}
	if (jar) args.push("-c", jar, "-b", jar);
	args.push("-D", "-", ...ekstraArgs);
	return curl(url, args);
}

function setCookieLinjer(body) {
	return body.match(/^set-cookie:.*$/gim) || [];
}

function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&nbsp;/g, " ");
}

/** Tekstinnhold uten markup — for §7-frasesammenlikning md ↔ HTML. */
function bareTekst(html) {
	return normaliserHtml(html)
		.replace(/<[^>]+>/g, "")
		.replace(/\s+/g, " ");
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

function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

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

/**
 * Komplett liste over statiske page-ruter utledet fra app-katalogen
 * (route-grupper «(…)» strippes; dynamiske «[param]»-ruter returneres
 * separat for logging — de kan ikke GET-es uten data, og dekkes av
 * setter-skannen i (e)).
 */
function statiskeRuter() {
	const appDir = path.join(WEB, "app");
	const ruter = [];
	const dynamiske = [];
	const gå = (dir, segmenter, harDynamisk) => {
		const navnliste = fs.readdirSync(dir);
		if (navnliste.includes("page.tsx")) {
			const rute = "/" + segmenter.join("/");
			if (harDynamisk) dynamiske.push(rute);
			else ruter.push(rute);
		}
		for (const navn of navnliste) {
			const sti = path.join(dir, navn);
			if (!fs.statSync(sti).isDirectory()) continue;
			if (navn === "api") continue; // route-handlere, ikke sider
			const erGruppe = navn.startsWith("(") && navn.endsWith(")");
			const erDynamisk = navn.startsWith("[");
			gå(
				sti,
				erGruppe ? segmenter : [...segmenter, navn],
				harDynamisk || erDynamisk,
			);
		}
	};
	gå(appDir, [], false);
	return {
		ruter: [...new Set(ruter)].sort(),
		dynamiske: [...new Set(dynamiske)].sort(),
	};
}

/**
 * Allowlist for cookie-settere i apps/web/src (relativ sti → begrunnelse).
 * Alt utenfor lista er FAIL: «ingen andre kapsler» skal gjelde hele appen.
 */
const SETTER_TILLATT = new Map([
	[
		path.join("app", "velg-sted", "velg", "route.ts"),
		"kr_region — settes/slettes KUN her, etter samtykkehandlingen (WEB-T44)",
	],
	[
		path.join("lib", "supabase-ssr.ts"),
		"auth-sesjon (@supabase/ssr setAll) — kun ved aktiv innlogging; strengt nødvendig (§ 3-15 andre ledd b)",
	],
	[
		"proxy.ts",
		"auth-sesjons-refresh på navigasjon — skriver kun når sesjon alt finnes (ingen kapsel for anonyme)",
	],
]);

const SETTER_MØNSTRE = [
	/cookies\(\)\s*\)?\s*\.set\(/, // (await cookies()).set(…)
	/\.cookies\.set\(/, // request/svar.cookies.set(…)
	/\b(cookieStore|lager)\.set\(/, // CookieLager-parameteren
	/["'`]set-cookie["'`]/i, // rå Set-Cookie-header
];

/** Finn alle cookie-settere i web-koden → [{fil, mønster}]. */
function finnCookieSettere() {
	const funn = [];
	const gå = (dir) => {
		for (const navn of fs.readdirSync(dir)) {
			const sti = path.join(dir, navn);
			if (fs.statSync(sti).isDirectory()) gå(sti);
			else if (/\.(ts|tsx)$/.test(navn)) {
				const kode = utenKommentarer(fs.readFileSync(sti, "utf8"));
				for (const mønster of SETTER_MØNSTRE) {
					if (mønster.test(kode)) {
						funn.push({
							fil: path.relative(WEB, sti),
							mønster: String(mønster),
						});
						break;
					}
				}
			}
		}
	};
	gå(WEB);
	return funn;
}

// §7-nøkkelformuleringer som skal stå BÅDE i leveransefilen og i web-HTML
// (markup-frie fraser — «identisk innhold»-kravet i ordren).
const P7_FRASER = [
	"kr_region",
	"settes først når du aktivt lagrer et stedsvalg",
	"området du valgte (navn og intern id)",
	"utelukkende til å vise varer og produsenter fra ditt nedslagsfelt",
	"leses bare av kortreist.store og deles ikke med noen",
	"Levetid: inntil 1 år",
	"ditt samtykke til denne kapselen (ekomloven § 3-15 første ledd)",
	"knappen «Fjern stedsvalg» på samme side sletter kapselen med ett trykk",
	"settes aldri før du logger inn",
	"strengt nødvendig for tjenesten du selv bruker og krever ikke samtykke",
];

// ------------------------------------------------------------------
// (e) STATISK — klassifisering + samtykke-UI + fjern-gren i kildene.
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	// region-cookie.ts: klassifisering MED kildeanker står i kommentar-hodet —
	// les rå fil (ikke utenKommentarer).
	const cookieKilde = fs.readFileSync(
		path.join(WEB, "lib", "region-cookie.ts"),
		"utf8",
	);
	for (const [navn, mønster] of [
		["JURIDISK KLASSIFISERING-blokk", /JURIDISK KLASSIFISERING/],
		["samtykkepliktig-konklusjon", /SAMTYKKEPLIKTIG/i],
		["lov-id LOV-2024-12-13-76", /LOV-2024-12-13-76/],
		["§ 3-15-referanse", /§ 3-15/],
		["ordlyd «strengt nødvendig»", /strengt nødvendig/],
		["unntaks-rekkevidden («forutsetning»)", /forutsetning/],
		["Datatilsynet-veileder 03.04.2025", /03\.04\.2025/],
		["lesedato 2026-06-11", /lest 2026-06-11/],
		["banner-rådet", /banner/],
	]) {
		if (!mønster.test(cookieKilde))
			feil.push(`region-cookie.ts mangler ${navn}`);
	}

	// RegionVelger: samtykketekst i skjemaet + fjern-form, ikke klient-komponent.
	const velger = fs.readFileSync(
		path.join(WEB, "components", "RegionVelger.tsx"),
		"utf8",
	);
	const velgerKode = utenKommentarer(velger);
	if (!/id="kapsel-samtykke"/.test(velgerKode))
		feil.push("RegionVelger: mangler samtykke-infotekst (id=kapsel-samtykke)");
	if (!/aria-describedby="kapsel-samtykke"/.test(velgerKode))
		feil.push("RegionVelger: input ikke koblet til infoteksten (aria)");
	if (!/name="fjern"/.test(velgerKode) || !/Fjern stedsvalg/.test(velgerKode))
		feil.push("RegionVelger: mangler «Fjern stedsvalg»-form (fjern=1)");
	if (/checked/.test(velgerKode))
		feil.push("RegionVelger: forhåndsavkrysset element (Datatilsynet-krav 5)");
	if (/"use client"/.test(velgerKode))
		feil.push("RegionVelger: unødig klient-komponent (skal virke uten JS)");

	// route.ts: fjern-gren med zod + maxAge 0; cookie settes fortsatt KUN her.
	const rute = utenKommentarer(
		fs.readFileSync(
			path.join(WEB, "app", "velg-sted", "velg", "route.ts"),
			"utf8",
		),
	);
	if (!/FjernSkjema/.test(rute) || !/maxAge:\s*0/.test(rute))
		feil.push("route: mangler fjern-gren (FjernSkjema + maxAge 0)");
	if (!/sammeOpphav/.test(rute))
		feil.push("route: CSRF-vern (sammeOpphav) mangler");

	// Kun velg-ruten skriver kr_region (REGION_COOKIE_NAVN + .set) i web-koden.
	const settere = [];
	const skann = (dir) => {
		for (const navn of fs.readdirSync(dir)) {
			const sti = path.join(dir, navn);
			if (fs.statSync(sti).isDirectory()) skann(sti);
			else if (/\.(ts|tsx)$/.test(navn)) {
				const kode = utenKommentarer(fs.readFileSync(sti, "utf8"));
				if (
					/REGION_COOKIE_NAVN/.test(kode) &&
					/\.set\(\s*REGION_COOKIE_NAVN/.test(kode)
				)
					settere.push(path.relative(WEB, sti));
			}
		}
	};
	skann(WEB);
	if (
		settere.length !== 1 ||
		settere[0] !== path.join("app", "velg-sted", "velg", "route.ts")
	)
		feil.push(
			`kr_region skrives utenfor velg-ruten: ${settere.join(", ") || "(fant ingen)"}`,
		);

	// «Ingen andre kapsler» for HELE appen: alle cookie-settere (uansett
	// kapselnavn) må stå på allowlisten med dokumentert begrunnelse.
	const alleSettere = finnCookieSettere();
	for (const { fil, mønster } of alleSettere) {
		if (SETTER_TILLATT.has(fil)) {
			console.log(
				`    [e-evidens] cookie-setter: ${fil} — TILLATT (${SETTER_TILLATT.get(fil)})`,
			);
		} else {
			feil.push(`UKJENT cookie-setter: ${fil} (traff ${mønster})`);
		}
	}
	for (const fil of SETTER_TILLATT.keys()) {
		if (!alleSettere.some((s) => s.fil === fil))
			console.log(
				`    [e-evidens] allowlist-oppføring uten treff (ok, dokumentasjon): ${fil}`,
			);
	}

	// page.tsx: fjernet-bekreftelse.
	const side = utenKommentarer(
		fs.readFileSync(path.join(WEB, "app", "velg-sted", "page.tsx"), "utf8"),
	);
	if (!/fjernet/.test(side) || !/Stedsvalget er fjernet/.test(side))
		feil.push("velg-sted/page: mangler fjernet-bekreftelse");

	// Leveransefilen: §7-fraser + kildeanker med lesedato.
	const md = fs.readFileSync(path.join(JURIDISK, "personvern.md"), "utf8");
	const p7 = md.split(/^## 7\./m)[1]?.split(/^## 8\./m)[0] || "";
	// Strip kun markdown-utheving (asterisker) — IKKE underscore, som er en
	// del av selve cookie-navnet kr_region.
	const p7Tekst = p7.replace(/\*/g, "").replace(/\s+/g, " ");
	for (const frase of P7_FRASER) {
		if (!p7Tekst.includes(frase))
			feil.push(`personvern.md §7 mangler: «${frase}»`);
	}
	if (!/03\.04\.2025/.test(p7) || !/lest 2026-06-11/.test(p7))
		feil.push("personvern.md §7 mangler kildeanker (veileder-dato + lesedato)");

	logg(
		"e",
		feil.length === 0,
		"klassifisering m/ kildeanker i region-cookie.ts; samtykketekst + fjern-form i RegionVelger; fjern-gren i route; §7-fraser + kildeanker i leveransefilen; kr_region skrives KUN i velg-ruten",
		feil.length === 0
			? "alle statiske krav OK — eneste kr_region-setter er velg-ruten"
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
		// Larvik-rad (T26-mønster): bruk DB-raden hvis den finnes, ellers seed.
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
		console.log(`[setup] Larvik-felt: ${larvikKilde}`);

		// Server: build + start, eller gjenbruk via VERIFY_WEB_URL.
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

		// ----------------------------------------------------------
		// (a) anonym browsing → INGEN Set-Cookie på noen rute (fravær logges).
		//     Komplett offentlig ruteliste utledes fra app-katalogen; kjerne-
		//     rutene skal også svare 200 (browsing ubetinget av valg).
		// ----------------------------------------------------------
		const aFeil = [];
		const observasjoner = [];
		const KJERNE = [
			"/",
			"/butikk",
			"/sok",
			"/vilkar",
			"/personvern",
			"/velg-sted",
		];
		const { ruter, dynamiske } = statiskeRuter();
		for (const kjerne of KJERNE) {
			if (!ruter.includes(kjerne))
				aFeil.push(`kjernerute ${kjerne} finnes ikke i app-katalogen lenger`);
		}
		for (const sti of ruter) {
			const svar = getMedHeadere(`${basisUrl}${sti}`, null);
			const kapsler = setCookieLinjer(svar.body);
			observasjoner.push(
				`${sti}: HTTP ${svar.status}, Set-Cookie: ${kapsler.length === 0 ? "ingen" : kapsler.join(" ; ")}`,
			);
			if (KJERNE.includes(sti) && svar.status !== 200)
				aFeil.push(
					`${sti} → HTTP ${svar.status} (skal være 200 — browsing ubetinget)`,
				);
			if (svar.status === 0)
				aFeil.push(`${sti} → ikke noe HTTP-svar (server nede?)`);
			if (kapsler.length > 0)
				aFeil.push(
					`${sti} satte kapsel uten brukerhandling: ${kapsler.join(" ; ")}`,
				);
		}
		for (const o of observasjoner) console.log(`    [a-evidens] ${o}`);
		if (dynamiske.length > 0)
			console.log(
				`    [a-evidens] dynamiske ruter hoppet over (krever data-id; dekket av setter-skannen i (e)): ${dynamiske.join(", ")}`,
			);
		logg(
			"a",
			aFeil.length === 0,
			`anonym browsing setter ingen kapsler — komplett ruteliste fra app-katalogen (${ruter.length} statiske ruter crawlet, ${dynamiske.length} dynamiske logget)`,
			aFeil.length === 0
				? "null Set-Cookie på samtlige ruter; kjernerutene svarer 200 — ingen kapsler før brukerens aktive valg, browsing ubetinget"
				: aFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (b) samtykketekst i skjemaet + cookie KUN via informert POST.
		// ----------------------------------------------------------
		const bFeil = [];
		const jar = path.join(TMP, "jar.txt");
		const velgSide = getMedHeadere(`${basisUrl}/velg-sted`, jar);
		if (setCookieLinjer(velgSide.body).length > 0)
			bFeil.push("GET /velg-sted satte kapsel (skal kreve POST)");
		const html = normaliserHtml(velgSide.body);
		const formStart = html.indexOf('action="/velg-sted/velg"');
		const formSlutt = html.indexOf("</form>", formStart);
		const form =
			formStart !== -1 && formSlutt !== -1
				? html.slice(formStart, formSlutt)
				: "";
		if (!form) bFeil.push("fant ikke stedvalg-skjemaet i HTML");
		const infoIdx = form.indexOf('id="kapsel-samtykke"');
		const submitIdx = form.indexOf('type="submit"');
		if (infoIdx === -1) bFeil.push("samtykke-infoteksten mangler i skjemaet");
		if (submitIdx !== -1 && infoIdx !== -1 && infoIdx > submitIdx)
			bFeil.push("infoteksten står ETTER submit-knappen (skal stå før)");
		const formTekst = bareTekst(form);
		for (const krævd of [
			"samtykker du til at valget",
			"kr_region",
			"inntil ett år",
			"vise varer fra ditt nedslagsfelt",
			"leses bare av kortreist.store",
			"Fjern stedsvalg",
		]) {
			if (!formTekst.includes(krævd))
				bFeil.push(`skjema-infoteksten mangler «${krævd}»`);
		}
		if (!form.includes('href="/personvern"'))
			bFeil.push("skjemaet lenker ikke til /personvern");
		if (!form.includes('aria-describedby="kapsel-samtykke"'))
			bFeil.push("input mangler aria-describedby til infoteksten");
		if (/checked/.test(form))
			bFeil.push("forhåndsavkrysset element i skjemaet");

		const velg = postForm(`${basisUrl}/velg-sted/velg`, { by: "Larvik" }, jar);
		const velgKapsler = setCookieLinjer(velg.body);
		console.log(
			`    [b-evidens] POST by=Larvik: HTTP ${velg.status}, Set-Cookie: ${velgKapsler.join(" ; ") || "ingen"}`,
		);
		if (velg.status !== 303) bFeil.push(`POST by=Larvik → HTTP ${velg.status}`);
		if (velgKapsler.length !== 1 || !velgKapsler[0].includes("kr_region="))
			bFeil.push(
				`forventet NØYAKTIG én Set-Cookie (kr_region), fikk: ${velgKapsler.join(" ; ") || "ingen"}`,
			);
		if (velgKapsler[0]) {
			if (!/max-age=31536000/i.test(velgKapsler[0]))
				bFeil.push("kr_region har ikke Max-Age=31536000 (1 år som opplyst)");
			if (/httponly/i.test(velgKapsler[0]))
				bFeil.push("kr_region er HttpOnly (skal være klient-lesbar)");
		}
		const forside = getMedHeadere(`${basisUrl}/`, jar);
		if (!normaliserHtml(forside.body).includes("Din region: Larvik"))
			bFeil.push("badge «Din region: Larvik» mangler etter samtykke-POST");

		const jarUkjent = path.join(TMP, "jar-ukjent.txt");
		const ukjent = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "VERIFY-T44-UkjentBy" },
			jarUkjent,
		);
		const ukjentKapsler = setCookieLinjer(ukjent.body);
		console.log(
			`    [b-evidens] POST ukjent by: HTTP ${ukjent.status}, Set-Cookie: ${ukjentKapsler.join(" ; ") || "ingen"}`,
		);
		if (!/location:.*feil=ukjent/im.test(ukjent.body))
			bFeil.push("ukjent by ga ikke feil=ukjent");
		if (ukjentKapsler.length > 0)
			bFeil.push("ukjent by satte kapsel (skal kun settes ved validert treff)");
		const csrf = postForm(
			`${basisUrl}/velg-sted/velg`,
			{ by: "Larvik" },
			null,
			["-H", "Origin: http://ond.example"],
		);
		if (csrf.status !== 403 || setCookieLinjer(csrf.body).length > 0)
			bFeil.push(
				`kryss-opphavs-POST → HTTP ${csrf.status} (forventet 403 uten kapsel)`,
			);
		logg(
			"b",
			bFeil.length === 0,
			"samtykke-infotekst (hva/formål/hvem/levetid/trekking) i skjemaet FØR submit; kr_region settes KUN via gyldig POST (nøyaktig én kapsel, 1 år, ikke HttpOnly); ukjent by/CSRF → ingen kapsel",
			bFeil.length === 0
				? "infotekst m/ aria-kobling foran knappen; POST → 303 + kun kr_region; badge i SSR; GET/ukjent/kryss-opphav setter ingenting"
				: bFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (c) tilbaketrekking: fjern=1 sletter kapselen like lett.
		// ----------------------------------------------------------
		const cFeil = [];
		const fjern = postForm(`${basisUrl}/velg-sted/velg`, { fjern: "1" }, jar);
		const fjernKapsler = setCookieLinjer(fjern.body);
		console.log(
			`    [c-evidens] POST fjern=1: HTTP ${fjern.status}, Set-Cookie: ${fjernKapsler.join(" ; ") || "ingen"}`,
		);
		if (fjern.status !== 303) cFeil.push(`POST fjern=1 → HTTP ${fjern.status}`);
		if (!/location:.*fjernet=1/im.test(fjern.body))
			cFeil.push("fjern redirecter ikke til ?fjernet=1");
		const sletting = fjernKapsler.find((l) => l.includes("kr_region="));
		if (!sletting || !/max-age=0/i.test(sletting))
			cFeil.push("fjern sletter ikke kr_region med Max-Age=0");
		if (fjernKapsler.length !== 1)
			cFeil.push(`fjern satte andre kapsler: ${fjernKapsler.join(" ; ")}`);
		const jarEtter = fs.existsSync(jar) ? fs.readFileSync(jar, "utf8") : "";
		const jarHarRegion = jarEtter
			.split("\n")
			.some((l) => !l.startsWith("#") && l.includes("kr_region"));
		if (jarHarRegion) cFeil.push("jar-en har fortsatt kr_region etter fjern");
		const bekreft = getMedHeadere(`${basisUrl}/velg-sted?fjernet=1`, jar);
		const bekreftHtml = normaliserHtml(bekreft.body);
		if (!bekreftHtml.includes("Stedsvalget er fjernet"))
			cFeil.push("fjernet-bekreftelsen vises ikke på /velg-sted");
		if (bekreftHtml.includes("Din region:"))
			cFeil.push("badge vises fortsatt etter fjerning");
		const forsideEtter = getMedHeadere(`${basisUrl}/`, jar);
		if (normaliserHtml(forsideEtter.body).includes("Din region:"))
			cFeil.push("forsiden viser badge etter at samtykket er trukket");
		logg(
			"c",
			cFeil.length === 0,
			"«Fjern stedsvalg» trekker samtykket like lett: ett POST sletter kr_region (Max-Age=0), ingen andre kapsler, badge borte, bekreftelse vist",
			cFeil.length === 0
				? "303 → ?fjernet=1; Set-Cookie kr_region Max-Age=0; jar tom; «Stedsvalget er fjernet» i HTML; ingen badge"
				: cFeil.join(" | "),
		);

		// ----------------------------------------------------------
		// (d) personvern §7 — identisk i leveransefil + web, og samsvarer
		//     med oppførselen bevist i (a)–(c).
		// ----------------------------------------------------------
		const dFeil = [];
		const pvSide = getMedHeadere(`${basisUrl}/personvern`, null);
		if (pvSide.status !== 200)
			dFeil.push(`/personvern → HTTP ${pvSide.status}`);
		const pvTekst = bareTekst(pvSide.body);
		for (const frase of P7_FRASER) {
			if (!pvTekst.includes(frase))
				dFeil.push(`/personvern-HTML mangler §7-frase: «${frase}»`);
		}
		// Påstand ↔ oppførsel: tekstens løfter er de samme som (a)–(c) beviste.
		if (!krav.a)
			dFeil.push("§7 lover «ingen kapsler ved besøk», men (a) feilet");
		if (!krav.b)
			dFeil.push(
				"§7 lover «settes først ved aktivt stedsvalg», men (b) feilet",
			);
		if (!krav.c)
			dFeil.push(
				"§7 lover «Fjern stedsvalg sletter med ett trykk», men (c) feilet",
			);
		logg(
			"d",
			dFeil.length === 0,
			"personvern §7: navn/innhold/formål/levetid/samtykke/fjernemåte i BÅDE leveransefil og web-HTML, og påstandene samsvarer med observert kapsel-oppførsel",
			dFeil.length === 0
				? `${P7_FRASER.length} nøkkelfraser felles i md + HTML; løftene dekkes av (a)–(c)-evidensen`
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
				"testrader slettet — nedslagsfelt-radtall tilbake til baseline",
				`baseline=${baseline} → etter=${etter} (slettet ${opprettedeIder.length} rad(er))`,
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
		console.error("verify-WEB-T44: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T44 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
