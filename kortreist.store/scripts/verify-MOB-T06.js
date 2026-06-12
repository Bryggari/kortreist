#!/usr/bin/env node
/**
 * verify-MOB-T06.js — selv-verifisering for MOB-T06 (nedslagsfelt: region-
 * velger by→felt + katalog-filter/sortering på core-avstand; spec/07 §P3.1,
 * web-paritet T25–T27). Alt kjører mot LOKAL Supabase-stack (byggespec §11)
 * — aldri hosted. Nøkler hentes runtime fra `supabase status` og skrives
 * ALDRI til logg/fil.
 *
 * Krav (ordre MOB-T06 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  region-velger-skjermen app/velg-sted/index.tsx finnes,
 *       rendrer RegionVelger og bruker HELE valg-kodeveien fra
 *       components/ui/region.ts (velgRegionForBy/fjernRegionValg/
 *       lesRegionValg) — ingen skjerm-egen geo-/persistenslogikk.
 *  (s2) STATISK  region.ts: by→felt via core byTilFelt (@kortreist/core/geo),
 *       persistens i basen via bruker.samtykker-update (RLS
 *       bruker_update_self) + lokal kr_region-fallback (webs cookie-
 *       kontrakt); katalog-skjermen leser via lesRegionValg (ingen rå
 *       AsyncStorage-parsing igjen).
 *  (s3) STATISK  region-badge rendres fra felt-valget: katalog rendrer
 *       <RegionBadge valg=…>; RegionBadge viser «Din region: <navn>» /
 *       «Velg sted» og ruter til /velg-sted (webs header-badge-paritet T26).
 *  (s4) STATISK  sorterings-paritet: mobilens SORTERINGER == webs
 *       SORTERINGER (komponent-kilde mot komponent-kilde); katalog rendrer
 *       SorteringsVelger og sorterer via sorterPartier.
 *  (r1) RUNTIME  PERSISTENS VIA SAMME KODEVEI SOM SKJERMEN: transpilert
 *       components/ui/region.ts kjøres i node — innlogget testbruker velger
 *       by (velgRegionForBy) → bruker.samtykker.kr_region i basen == valget
 *       (faktisk select sitert); RELOGIN med NY klient og TOMT lokalt lager
 *       ser samme valg (basen er sannheten, ikke enheten); fjernRegionValg
 *       fjerner nøkkelen (trekking like lett som valg).
 *  (r2) RUNTIME  AVSTANDSSORTERING == WEB for samme felt+seed: transpilert
 *       components/ui/sortering.ts + core (katalog/domene/geo) beregner
 *       mobilens rekkefølge (felt-avgrensing produsenterIFelt + avstandKm
 *       fra feltets senterpunkt + sorterPartier "avstand"); web bygges/
 *       startes (eller VERIFY_WEB_URL), `curl /butikk` med kr_region-cookie
 *       (avstand er default-sortering) over alle sider → parti-id-rekkefølgen
 *       i servert HTML SKAL være identisk. Begge rekkefølger siteres.
 *  (d)  GATE     node scripts/verify-design-native.js → exit 0.
 *  (t)  GATE     tsc --noEmit grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T06.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT.)
 * Testpassord: KORTREIST_TEST_PASSORD (env) eller lokal-forsokspersoner-
 * fixturen (kun lokal stack, roteres aldri inn i hosted).
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const { LOKAL_TEST_PASSORD } = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const TEST_BRUKER = "kari@kunde.no";

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
	return ok;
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

function curl(url, headers = []) {
	const args = ["-s", "-S", "--max-time", "30"];
	for (const h of headers) args.push("-H", h);
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function lesFil(rel) {
	const sti = path.join(ROT, rel);
	return fs.existsSync(sti) ? fs.readFileSync(sti, "utf8") : null;
}

/** Kodelinjer uten kommentarer (kommentarer kan omtale forbudene). */
function utenKommentarer(kilde) {
	return kilde
		.split("\n")
		.filter((l) => {
			const t = l.trim();
			return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
		})
		.join("\n");
}

// ------------------------------------------------------------------
// SAMME KODEVEI: transpiler mobil-/core-modulene skjermene bruker og kjør
// dem direkte (typescript.transpileModule — ingen replika av logikken).
// Som verify-MOB-T05, utvidet med @kortreist/core/*-oppløsning slik at
// apps/mobil/components/ui/{region,sortering}.ts kan lastes i node.
// ------------------------------------------------------------------
const ts = require("typescript");
const modulCache = new Map();

function løsModulSti(mål) {
	if (fs.existsSync(mål) && fs.statSync(mål).isDirectory()) {
		return path.join(mål, "index.ts");
	}
	if (mål.endsWith(".ts")) return mål;
	if (fs.existsSync(`${mål}.ts`)) return `${mål}.ts`;
	return `${mål}.ts`;
}

function lastModul(absSti) {
	const nokkel = path.resolve(absSti);
	if (modulCache.has(nokkel)) return modulCache.get(nokkel);
	const kilde = fs.readFileSync(nokkel, "utf8");
	const { outputText } = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
			esModuleInterop: true,
		},
		fileName: nokkel,
	});
	const m = { exports: {} };
	modulCache.set(nokkel, m.exports);
	const krev = (id) => {
		// Type-only-avhengigheter er fjernet av transpileringen; resterende
		// runtime-imports er relative stier eller @kortreist/core-subpaths.
		let mål = null;
		if (id.startsWith(".")) {
			mål = path.resolve(path.dirname(nokkel), id);
		} else if (id === "@kortreist/core" || id.startsWith("@kortreist/core/")) {
			mål = path.join(CORE, id.slice("@kortreist/core".length + 1) || "index");
		}
		if (mål) {
			mål = løsModulSti(mål);
			if (path.basename(mål) === "db.types.ts") return {}; // kun typer
			return lastModul(mål);
		}
		return require(id);
	};
	new Function("require", "module", "exports", outputText)(krev, m, m.exports);
	// new Function-evaluering muterer m.exports etter cache-innsetting —
	// oppdater cachen med endelig objekt.
	modulCache.set(nokkel, m.exports);
	return m.exports;
}

/** In-memory lager med AsyncStorage-form (RegionLager-kontrakten). */
function lagMinneLager() {
	const kart = new Map();
	return {
		async getItem(k) {
			return kart.has(k) ? kart.get(k) : null;
		},
		async setItem(k, v) {
			kart.set(k, v);
		},
		async removeItem(k) {
			kart.delete(k);
		},
	};
}

// ------------------------------------------------------------------
// Lokal stack — nøkler runtime fra `supabase status`, aldri logget.
// ------------------------------------------------------------------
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
	if (r.status !== 0 || start === -1 || slutt <= start) return null;
	try {
		return JSON.parse(ut.slice(start, slutt + 1));
	} catch {
		return null;
	}
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4600) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4500–4600"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

/** Varekort-blokker avgrenset til </article> (samme som verify-MOB-T05). */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Hent alle varekort over alle paginerte sider (rekkefølgen bevart). */
async function alleKortFraButikk(basisUrl, headers) {
	const kort = [];
	let url = `${basisUrl}/butikk`;
	const sett = new Set();
	while (url && !sett.has(url)) {
		sett.add(url);
		const res = curl(url, headers);
		if (!res.ok) {
			throw new Error(`curl ${url} → HTTP ${res.status} ${res.feil}`);
		}
		kort.push(...lesVarekort(res.body));
		const neste = finnRelNext(res.body);
		url = neste ? new URL(neste, basisUrl).toString() : null;
	}
	return kort;
}

// ------------------------------------------------------------------
// STATISK (s1–s4)
// ------------------------------------------------------------------
function sjekkS1() {
	const feil = [];
	const kildeRaw = lesFil("apps/mobil/app/velg-sted/index.tsx");
	if (kildeRaw === null) {
		logg("STATISK", false, "(s1) /velg-sted-skjerm", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(kildeRaw);
	if (!/<RegionVelger\b/.test(kode))
		feil.push("rendrer ikke RegionVelger (native komponent)");
	for (const symbol of [
		"velgRegionForBy(",
		"fjernRegionValg(",
		"lesRegionValg(",
		"hentFelter(",
	]) {
		if (!kode.includes(symbol))
			feil.push(`bruker ikke ${symbol.replace("(", "")} fra region-kodeveien`);
	}
	if (!/components\/ui\/region/.test(kode))
		feil.push("importerer ikke components/ui/region (delt kodevei)");
	// Ingen skjerm-egen geo-logikk: byTilFelt skal IKKE kalles i skjermen —
	// utledningen bor i velgRegionForBy (samme kodevei som verify kjører).
	if (/byTilFelt\(/.test(kode))
		feil.push("skjermen kaller byTilFelt selv (skal gå via velgRegionForBy)");
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) /velg-sted-skjerm bruker RegionVelger + region-kodeveien",
		feil.length
			? feil.join(" | ")
			: "RegionVelger + velgRegionForBy/fjernRegionValg/lesRegionValg/hentFelter",
	);
	return feil.length === 0;
}

function sjekkS2() {
	const feil = [];
	const region = lesFil("apps/mobil/components/ui/region.ts");
	const katalog = lesFil("apps/mobil/app/katalog/index.tsx");
	if (region === null || katalog === null) {
		logg("STATISK", false, "(s2) region-persistens", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(region);
	if (!/from\s+["']@kortreist\/core\/geo["']/.test(kode))
		feil.push("region.ts importerer ikke @kortreist/core/geo");
	if (!/byTilFelt\(/.test(kode))
		feil.push("region.ts løser ikke by→felt via core byTilFelt");
	if (!/\.from\(\s*["']nedslagsfelt["']\s*\)/.test(kode))
		feil.push("region.ts leser ikke felt-rader fra nedslagsfelt-tabellen");
	if (!/\.from\(\s*["']bruker["']\s*\)/.test(kode))
		feil.push("region.ts persisterer ikke i bruker-tabellen (basen/RLS)");
	if (
		!/\.update\(\s*\{\s*\n?\s*samtykker/.test(kode) &&
		!/samtykker:/.test(kode)
	)
		feil.push("region.ts oppdaterer ikke samtykker-jsonb (brukerprofilen)");
	if (!/REGION_NOKKEL\s*=\s*["']kr_region["']/.test(kode))
		feil.push("region.ts bruker ikke kr_region-kontrakten (web-paritet)");
	const katalogKode = utenKommentarer(katalog);
	if (!/lesRegionValg\(/.test(katalogKode))
		feil.push("katalog leser ikke valget via lesRegionValg");
	if (/AsyncStorage\.getItem\(\s*REGION_NOKKEL\s*\)/.test(katalogKode))
		feil.push("katalog parser fortsatt rå AsyncStorage-verdi selv");
	logg(
		"STATISK",
		feil.length === 0,
		"(s2) region.ts: core byTilFelt + base-persistens (bruker.samtykker) + kr_region",
		feil.length
			? feil.join(" | ")
			: "byTilFelt over nedslagsfelt-rader; bruker.samtykker-update; katalog via lesRegionValg",
	);
	return feil.length === 0;
}

function sjekkS3() {
	const feil = [];
	const katalog = lesFil("apps/mobil/app/katalog/index.tsx");
	const badge = lesFil("apps/mobil/components/ui/RegionBadge.tsx");
	if (katalog === null || badge === null) {
		logg("STATISK", false, "(s3) region-badge", "fil mangler");
		return false;
	}
	const katalogKode = utenKommentarer(katalog);
	if (!/<RegionBadge\s+valg=/.test(katalogKode))
		feil.push("katalog rendrer ikke <RegionBadge valg=…> (badge fra valget)");
	const badgeKode = utenKommentarer(badge);
	if (!/Din region: \$\{valg\.navn\}/.test(badgeKode))
		feil.push("RegionBadge viser ikke «Din region: <navn>» fra felt-valget");
	if (!/Velg sted/.test(badgeKode))
		feil.push("RegionBadge mangler «Velg sted»-fallback (ikke valgt)");
	if (!/router\.push\(\s*["']\/velg-sted["']\s*\)/.test(badgeKode))
		feil.push("RegionBadge ruter ikke til /velg-sted");
	logg(
		"STATISK",
		feil.length === 0,
		"(s3) region-badge rendres fra felt-valget og ruter til /velg-sted",
		feil.length
			? feil.join(" | ")
			: "«Din region: <navn>» / «Velg sted» → /velg-sted (T26-paritet)",
	);
	return feil.length === 0;
}

function sjekkS4() {
	const feil = [];
	const mobilSort = lesFil("apps/mobil/components/ui/sortering.ts");
	const webSort = lesFil("apps/web/src/components/SorteringsVelger.tsx");
	const katalog = lesFil("apps/mobil/app/katalog/index.tsx");
	if (mobilSort === null || webSort === null || katalog === null) {
		logg("STATISK", false, "(s4) sorterings-paritet", "fil mangler");
		return false;
	}
	const lesListe = (kilde) => {
		const m = utenKommentarer(kilde).match(/SORTERINGER\s*=\s*\[([^\]]+)\]/);
		return m
			? m[1]
					.split(",")
					.map((s) => s.trim().replace(/["']/g, ""))
					.filter(Boolean)
			: null;
	};
	const mobil = lesListe(mobilSort);
	const web = lesListe(webSort);
	if (!mobil || !web || mobil.join("|") !== web.join("|"))
		feil.push(
			`SORTERINGER divergerer: mobil [${(mobil || []).join(", ")}] != web [${(web || []).join(", ")}]`,
		);
	const katalogKode = utenKommentarer(katalog);
	if (!/<SorteringsVelger\b/.test(katalogKode))
		feil.push("katalog rendrer ikke SorteringsVelger");
	if (!/sorterPartier\(/.test(katalogKode))
		feil.push("katalog sorterer ikke via sorterPartier (delt komparator)");
	logg(
		"STATISK",
		feil.length === 0,
		"(s4) sorterings-paritet: SORTERINGER mobil == web; katalog bruker velger+komparator",
		feil.length
			? feil.join(" | ")
			: `[${(mobil || []).join(", ")}] == web; SorteringsVelger + sorterPartier i katalog`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: sjekkS1(),
		s2: sjekkS2(),
		s3: sjekkS3(),
		s4: sjekkS4(),
		r1: false,
		r2: false,
		d: false,
		t: false,
	};
	let webProsess = null;

	// ---------- lokal stack ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNokkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNokkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		oppsummerOgAvslutt(krav);
		return;
	}

	const { createClient } = require("@supabase/supabase-js");
	const lagKlient = () =>
		createClient(apiUrl, anonNokkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});

	// ---------- (r1) persistens via samme kodevei + relogin ----------
	let regionModul = null;
	try {
		regionModul = lastModul(path.join(MOBIL, "components", "ui", "region.ts"));
		const r1Feil = [];

		// Kontrollert felt fra seed: trenger minst én kommune for by→felt.
		const anon = lagKlient();
		const feltRes = await anon
			.from("nedslagsfelt")
			.select("*")
			.order("navn", { ascending: true });
		if (feltRes.error) throw new Error(feltRes.error.message);
		const felt = (feltRes.data || []).find(
			(f) => (f.kommuner || []).length > 0,
		);
		if (!felt)
			throw new Error(
				"ingen nedslagsfelt med kommuner i seed (by→felt umulig)",
			);
		const by = felt.kommuner[0];

		// Innlogget klient A: velg by via SAMME kodevei som skjermen.
		const klientA = lagKlient();
		const innloggA = await klientA.auth.signInWithPassword({
			email: TEST_BRUKER,
			password: TEST_PASSORD,
		});
		if (innloggA.error)
			throw new Error(`innlogging ${TEST_BRUKER}: ${innloggA.error.message}`);
		const lagerA = lagMinneLager();
		const resultat = await regionModul.velgRegionForBy(klientA, lagerA, by);
		if (!resultat.ok)
			throw new Error(
				`velgRegionForBy(«${by}») feilet: ${resultat.feil} ${resultat.detalj || ""}`,
			);
		if (resultat.valg.feltId !== felt.id)
			r1Feil.push(
				`by «${by}» løste til felt ${resultat.valg.feltId}, ikke ${felt.id}`,
			);

		// Faktisk DB-tilstand (RLS: egen rad): samtykker.kr_region == valget.
		const dbRes = await klientA
			.from("bruker")
			.select("id, samtykker")
			.maybeSingle();
		if (dbRes.error) throw new Error(`bruker-select: ${dbRes.error.message}`);
		const lagret =
			dbRes.data && dbRes.data.samtykker
				? dbRes.data.samtykker.kr_region
				: null;
		const lagretStr = JSON.stringify(lagret);
		if (
			!lagret ||
			lagret.feltId !== resultat.valg.feltId ||
			lagret.navn !== resultat.valg.navn
		)
			r1Feil.push(
				`basen har samtykker.kr_region=${lagretStr}, forventet ${JSON.stringify(resultat.valg)}`,
			);

		// RELOGIN: NY klient, NY sesjon, TOMT lokalt lager → samme valg fra
		// basen (valget følger kontoen, ikke enheten).
		const klientB = lagKlient();
		const innloggB = await klientB.auth.signInWithPassword({
			email: TEST_BRUKER,
			password: TEST_PASSORD,
		});
		if (innloggB.error) throw new Error(`relogin: ${innloggB.error.message}`);
		const tomtLager = lagMinneLager();
		const etterRelogin = await regionModul.lesRegionValg(klientB, tomtLager);
		if (
			!etterRelogin ||
			etterRelogin.feltId !== resultat.valg.feltId ||
			etterRelogin.navn !== resultat.valg.navn
		)
			r1Feil.push(
				`etter relogin (tomt lokalt lager) leses ${JSON.stringify(etterRelogin)}, forventet ${JSON.stringify(resultat.valg)}`,
			);

		// Trekking like lett som valg: fjern + bekreft borte fra basen.
		const fjernet = await regionModul.fjernRegionValg(klientB, tomtLager);
		if (!fjernet.ok) r1Feil.push(`fjernRegionValg feilet: ${fjernet.feil}`);
		const etterFjern = await klientB
			.from("bruker")
			.select("samtykker")
			.maybeSingle();
		if (etterFjern.error)
			throw new Error(`bruker-select etter fjern: ${etterFjern.error.message}`);
		if (
			etterFjern.data &&
			etterFjern.data.samtykker &&
			etterFjern.data.samtykker.kr_region !== undefined
		)
			r1Feil.push("samtykker.kr_region ligger igjen i basen etter fjerning");

		await klientA.auth.signOut();
		await klientB.auth.signOut();
		logg(
			"RUNTIME",
			r1Feil.length === 0,
			"(r1) persistens i basen + relogin (samme kodevei som skjermen)",
			r1Feil.length
				? r1Feil.join(" | ")
				: `velgRegionForBy(«${by}») → bruker.samtykker.kr_region=${lagretStr}; relogin m/ tomt lager ser samme valg; fjerning verifisert`,
		);
		krav.r1 = r1Feil.length === 0;
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(r1) persistens i basen + relogin",
			String(e.message || e),
		);
	}

	// ---------- (r2) avstandssortering == web ----------
	let basisUrl = process.env.VERIFY_WEB_URL || null;
	try {
		// Mobilens kodevei: core-katalog + felt-avgrensing + avstand + sortering.
		const core = {
			katalog: lastModul(path.join(CORE, "katalog.ts")),
			geo: lastModul(path.join(CORE, "geo", "index.ts")),
		};
		const sorteringModul = lastModul(
			path.join(MOBIL, "components", "ui", "sortering.ts"),
		);
		const anon = lagKlient();
		const katalog = await core.katalog.hentBerikedePartier(anon);

		const feltRes = await anon
			.from("nedslagsfelt")
			.select("*")
			.not("senterpunkt", "is", null)
			.order("navn", { ascending: true })
			.limit(1)
			.maybeSingle();
		if (feltRes.error) throw new Error(feltRes.error.message);
		const felt = feltRes.data;
		if (!felt)
			throw new Error(
				"ingen nedslagsfelt med senterpunkt i seed (kontrollert region kreves)",
			);
		const senter = core.geo.senterpunktFor(felt);
		if (!senter) throw new Error("senterpunkt parser ikke som punkt");

		// SAMME felt-avgrensing som katalog-skjermen (core produsenterIFelt).
		const produsentRefs = [
			...new Map(
				katalog.map((b) => [
					b.produsent.id,
					{
						id: b.produsent.id,
						nedslagsfelt_id: b.produsent.nedslagsfelt_id ?? null,
					},
				]),
			).values(),
		];
		const iFelt = new Set(
			core.geo.produsenterIFelt(felt, produsentRefs).map((p) => p.id),
		);
		const feltKatalog = katalog.filter((b) => iFelt.has(b.produsent.id));
		if (feltKatalog.length < 2)
			throw new Error(
				`kun ${feltKatalog.length} partier i feltet — rekkefølge kan ikke verifiseres`,
			);

		// SAMME avstandskart som katalog-skjermen (core avstandKm + fallback).
		const avstander = new Map();
		for (const b of feltKatalog) {
			const til =
				b.parti.hentested_lat !== 0 || b.parti.hentested_lon !== 0
					? { lat: b.parti.hentested_lat, lon: b.parti.hentested_lon }
					: b.produsent.lat !== 0 || b.produsent.lon !== 0
						? { lat: b.produsent.lat, lon: b.produsent.lon }
						: null;
			if (til)
				avstander.set(
					b.parti.id,
					core.geo.avstandKm(senter.lat, senter.lon, til.lat, til.lon),
				);
		}

		// Mobilens rekkefølge: sorterPartier("avstand") — appens komparator.
		const mobilOrden = sorteringModul.sorterPartier(
			feltKatalog,
			"avstand",
			avstander,
		);
		const mobilIds = mobilOrden.map((b) => b.parti.id);
		const mobilStreng = mobilOrden
			.map(
				(b) =>
					`${b.produkt.navn} (${
						avstander.has(b.parti.id)
							? avstander.get(b.parti.id).toFixed(1) + " km"
							: "uten avstand"
					})`,
			)
			.join(" → ");

		// Webs rekkefølge: /butikk med kr_region-cookie (avstand = default).
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNokkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				throw new Error(`next build feilet: ${bygg.ut.slice(-1500)}`);
			}
			const port = await ledigPort(4500);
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
			while (Date.now() < frist) {
				if (curl(`${basisUrl}/butikk`).ok) break;
				await pause(1500);
			}
		}

		const cookie = `kr_region=${encodeURIComponent(
			JSON.stringify({ feltId: felt.id, navn: felt.navn }),
		)}`;
		const kort = await alleKortFraButikk(basisUrl, [`Cookie: ${cookie}`]);
		const webIds = [];
		for (const k of kort) {
			const m = k.match(/\/vare\/([0-9a-f-]{36})/);
			if (m) webIds.push(m[1]);
		}
		const navnPerId = new Map(katalog.map((b) => [b.parti.id, b.produkt.navn]));
		const webStreng = webIds
			.map((id) => navnPerId.get(id) || id.slice(0, 8))
			.join(" → ");

		const r2Feil = [];
		if (webIds.length !== mobilIds.length)
			r2Feil.push(
				`web viser ${webIds.length} kort != mobilens felt-katalog ${mobilIds.length}`,
			);
		else if (mobilIds.some((id, i) => id !== webIds[i]))
			r2Feil.push(
				`rekkefølge divergerer: mobil [${mobilStreng}] != web [${webStreng}]`,
			);
		logg(
			"RUNTIME",
			r2Feil.length === 0,
			"(r2) avstandssortering: mobilens sorterPartier == webs /butikk-rekkefølge",
			r2Feil.length
				? r2Feil.join(" | ")
				: `felt «${felt.navn}», ${mobilIds.length} kort; mobil: [${mobilStreng}]; web: [${webStreng}]`,
		);
		krav.r2 = r2Feil.length === 0;
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(r2) avstandssortering mot web",
			String(e.message || e),
		);
	} finally {
		if (webProsess) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {}
			}
		}
	}

	// ---------- (d) design-lint native ----------
	const lint = kjør(["node", path.join("scripts", "verify-design-native.js")]);
	krav.d = lint.kode === 0;
	logg(
		"GATE",
		krav.d,
		"(d) verify-design-native.js → exit 0",
		krav.d ? "design-lint grønt" : lint.ut.slice(-1500),
	);

	// ---------- (t) tsc --noEmit i apps/mobil ----------
	const tsc = kjør(["pnpm", "exec", "tsc", "--noEmit"], { cwd: MOBIL });
	krav.t = tsc.kode === 0;
	logg(
		"GATE",
		krav.t,
		"(t) tsc --noEmit (apps/mobil)",
		krav.t ? "typecheck grønt" : tsc.ut.slice(-1500),
	);

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const navn = Object.keys(krav);
	const grønne = navn.filter((k) => krav[k]);
	console.log("");
	console.log(
		`verify-MOB-T06: ${grønne.length}/${navn.length} krav grønne (${navn
			.map((k) => `${k}=${krav[k] ? "PASS" : "FAIL"}`)
			.join(" ")})`,
	);
	process.exit(grønne.length === navn.length ? 0 : 1);
}

hoved().catch((e) => {
	console.error("verify-MOB-T06: uventet feil:", e);
	process.exit(1);
});
