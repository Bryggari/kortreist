#!/usr/bin/env node
/**
 * verify-WEB-T10.js — selv-verifisering for WEB-T10 (mikset kurv /kurv +
 * reservasjon m/ TTL + rad-lås, §14-R2 — evidensklasse E3). Alt kjører mot
 * LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime
 * fra `supabase status`; DB-målinger gjøres direkte i Postgres via
 * LOKAL_DB_URL fra .env.local (pg) — ingen nøkler/URL-er logges.
 *
 * Krav (ordre WEB-T10 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  /kurv er server-rendret fra DB (ingen "use client" i
 *       page.tsx, leser via lagSupabaseServerKlient; mock-kurven er
 *       pensjonert); lib/kurv.ts kaller KUN de eksisterende RPC-ene
 *       legg_i_kurv/oppdater_kurv_mengde/fjern_fra_kurv/reserver_for_kurv
 *       (+ frigjor_utlopte_reservasjoner); INGEN ny RPC: de fem funksjonene
 *       er definert kun i migrasjonene 0006/0010/0013, og ingen kodefil i
 *       apps/web/src lager SQL-funksjoner; KurvContext er DB-backet (ingen
 *       localStorage-kurv); LeggIKurv går via KurvContext→legg_i_kurv.
 *  (a)  RUNTIME  mikset kurv persisteres i DB og vises SSR: kari legger to
 *       partier fra TO ULIKE produsenter i kurven via legg_i_kurv-RPC (samme
 *       JWT-vei som browser-klienten); kurv-tabellen har NØYAKTIG linjene
 *       {P1:1, P2:2}; script-strippet /kurv-HTML (kari-jar) viser begge
 *       produkt- og produsentnavn, «2 produsenter», DB-riktige linjebeløp
 *       (round(pris×mengde×1,15), kroner-format) + totalsum, mengde- og
 *       fjern-kontroller og «Reserver og gå til kassen»; oppdater_kurv_mengde
 *       og fjern_fra_kurv endrer DB-linjene og SSR-bildet; uinnlogget /kurv
 *       viser innloggingstilstand uten kurvdata.
 *  (b)  RUNTIME E3-race  ole (produsent) lager VERIFY-T10-parti med NØYAKTIG
 *       1 enhet; kari og fisk legger den i hver sin kurv og kaller
 *       reserver_for_kurv SAMTIDIG (Promise.all, to autentiserte klienter):
 *       nøyaktig én vinner (1 OK + 1 feil med 'Utsolgt'); målt i Postgres:
 *       nøyaktig ÉN aktiv reservasjonsrad (vinnerens kurv) og
 *       parti.mengde_reservert == 1; taperens /kurv-SSR viser «Utsolgt»,
 *       vinnerens viser «Reservert til deg».
 *  (c)  RUNTIME TTL  fjern_fra_kurv frigir reservasjonen (mengde_reservert →
 *       0 i Postgres); ny reservasjon med p_ttl_sekunder=1 utløper og
 *       frigjøres av frigjor_utlopte_reservasjoner() (retur ≥ 1): raden får
 *       status 'utløpt' og parti.mengde_reservert går tilbake til 0 — og den
 *       frigjorte mengden kan reserveres av taperen (ny aktiv rad, eid av
 *       taperens kurv).
 *
 * Testdata: VERIFY-T10-merket produkt/parti (ole). Race-partiet MÅ være
 * katalog-synlig (pakket + 1 ledig) for at reservasjon skal være mulig —
 * det er derfor tydelig merket «VERIFY-T10-racevare», opprettes rett før
 * racet og ryddes alltid (pre + post, eier-RLS; reservasjoner kaskadeslettes).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T10.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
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

const KARI = "kari@kunde.no"; // forbruker — kjøper 1 + mikset kurv (a)
const FISK = "fisk@seed.kortreist.test"; // forbruker — kjøper 2 i racet
const OLE = "ole@bonde.no"; // produsent — eier VERIFY-T10-testpartiet
const TESTMERKE = "VERIFY-T10-";
const TESTPRODUKT_NAVN = "VERIFY-T10-racevare";
const START_FRIST_MS = 90 * 1000;
const MVA_VARE = 0.15; // §7: vare 15 % (speiler @kortreist/core)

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
// kroner-format — samme Intl-oppsett som @kortreist/core/web/format
// ------------------------------------------------------------------
const kr = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const kroner = (belop) => kr.format(belop);
const linjebelop = (pris, mengde) => Math.round(pris * mengde * (1 + MVA_VARE));

// ------------------------------------------------------------------
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T22)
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

async function hentMedJar(base, sti, jar) {
	const res = await fetch(base + sti, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, html: await res.text() };
}

/** Strip <script>…</script> (RSC-payload) + React-SSRs <!-- -->-skiller
 *  mellom tekstnoder — ren SSR-HTML for sammenhengende tekstsjekker. */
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

// ------------------------------------------------------------------
// Supabase-klienter: anon + sesjons-token fra web-login (samme JWT som
// browser-klientens kurv-RPC-er kjører med)
// ------------------------------------------------------------------
function lagAnonKlient(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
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

// ------------------------------------------------------------------
// Postgres direkte (LOKAL_DB_URL fra .env.local — race/TTL-bevis måles i DB,
// utenfor RLS). URL-en logges ALDRI; kun lokal vert aksepteres.
// ------------------------------------------------------------------
async function lagPgKlient() {
	let url = null;
	try {
		const env = fs.readFileSync(path.join(ROT, ".env.local"), "utf8");
		const m = env.match(/^LOKAL_DB_URL=(.+)$/m);
		if (m) url = m[1].trim();
	} catch {
		// .env.local mangler — prøv supabase status under
	}
	if (!url) {
		const status = hentSupabaseStatus();
		url = (status && status.DB_URL) || null;
	}
	if (!url) {
		throw new Error(
			"LOKAL_DB_URL mangler i .env.local (og `supabase status` ga ingen DB_URL)",
		);
	}
	const vert = new URL(url).hostname;
	if (vert !== "127.0.0.1" && vert !== "localhost") {
		throw new Error("LOKAL_DB_URL peker ikke på lokal stack — avbryter");
	}
	const { Client } = require("pg");
	const klient = new Client({ connectionString: url });
	await klient.connect();
	return klient;
}

/** Aktive reservasjonsrader for ett parti, målt direkte i Postgres. */
async function aktiveReservasjoner(pg, partiId) {
	const r = await pg.query(
		`select id, kurv_id, mengde::float as mengde, utloper_tid
		   from public.reservasjon
		  where parti_id = $1 and status = 'aktiv'`,
		[partiId],
	);
	return r.rows;
}

/** parti.mengde_reservert (float) målt direkte i Postgres. */
async function mengdeReservert(pg, partiId) {
	const r = await pg.query(
		`select mengde_reservert::float as mr from public.parti where id = $1`,
		[partiId],
	);
	return r.rows.length ? r.rows[0].mr : null;
}

// ------------------------------------------------------------------
// Kurv-hjelpere (RPC-vei — samme som webklienten)
// ------------------------------------------------------------------
async function ryddKurver(klient) {
	// Egen åpen kurv: tøm linjene via fjern_fra_kurv-RPC (frigir ev.
	// reservasjoner riktig), og slett deretter kurv-raden (eier-RLS 0002).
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

async function ryddTestdata(klientOle) {
	await klientOle.from("parti").delete().like("sporings_id", `${TESTMERKE}%`);
	await klientOle.from("produkt").delete().eq("navn", TESTPRODUKT_NAVN);
}

/** Kurv-linjer (jsonb) → Map parti_id → samlet mengde, over alle åpne kurver. */
function linjerSomKart(kurvRader) {
	const kart = new Map();
	for (const rad of kurvRader || []) {
		for (const linje of rad.linjer || []) {
			const id = String(linje.parti_id);
			kart.set(id, (kart.get(id) || 0) + Number(linje.mengde));
		}
	}
	return kart;
}

function reserver(klient, kurvId, partiId, mengde, ttlSekunder) {
	const args = { p_kurv_id: kurvId, p_parti_id: partiId, p_mengde: mengde };
	if (ttlSekunder !== undefined) args.p_ttl_sekunder = ttlSekunder;
	return klient.rpc("reserver_for_kurv", args);
}

// ------------------------------------------------------------------
// (s1) STATISK
// ------------------------------------------------------------------
const KURV_RPCER = [
	"legg_i_kurv",
	"oppdater_kurv_mengde",
	"fjern_fra_kurv",
	"reserver_for_kurv",
	"frigjor_utlopte_reservasjoner",
];
const RPC_HJEM = {
	legg_i_kurv: ["0006_reservasjon.sql", "0013_legg_i_kurv_upsert.sql"],
	oppdater_kurv_mengde: ["0010_kurv_actions.sql"],
	fjern_fra_kurv: ["0010_kurv_actions.sql"],
	reserver_for_kurv: ["0006_reservasjon.sql"],
	frigjor_utlopte_reservasjoner: ["0006_reservasjon.sql"],
};

function sjekkStatisk() {
	const feil = [];

	// /kurv er server-rendret fra DB — mock-kurven pensjonert.
	const sideSti = path.join(WEB, "src", "app", "kurv", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("apps/web/src/app/kurv/page.tsx mangler");
	} else {
		const side = fs.readFileSync(sideSti, "utf8");
		if (/^\s*"use client"/m.test(side))
			feil.push("kurv/page.tsx er klientkomponent (skal være SSR)");
		if (!side.includes("lagSupabaseServerKlient"))
			feil.push("kurv/page.tsx leser ikke via lagSupabaseServerKlient");
		if (!/hentMinKurv|berikMinKurv/.test(side))
			feil.push("kurv/page.tsx bruker ikke DB-kurv-flaten (lib/kurv)");
		if (/@\/kurv\/kurvBeregning|@\/lib\/data/.test(side))
			feil.push("kurv/page.tsx importerer fortsatt mock-katalog-veien");
		if (!side.includes("Reserver og gå til kassen"))
			feil.push("kurv/page.tsx mangler reserver-handlingen");
	}

	// lib/kurv.ts kaller de eksisterende RPC-ene.
	const libSti = path.join(WEB, "src", "lib", "kurv.ts");
	if (!fs.existsSync(libSti)) {
		feil.push("apps/web/src/lib/kurv.ts mangler");
	} else {
		const lib = fs.readFileSync(libSti, "utf8");
		for (const rpc of [
			"legg_i_kurv",
			"oppdater_kurv_mengde",
			"fjern_fra_kurv",
			"reserver_for_kurv",
		]) {
			if (!lib.includes(`rpc("${rpc}"`))
				feil.push(`lib/kurv.ts kaller ikke rpc("${rpc}")`);
		}
	}

	// KurvContext er DB-backet (localStorage-kurven pensjonert); LeggIKurv
	// går via konteksten (→ legg_i_kurv).
	const ctxSti = path.join(WEB, "src", "kurv", "KurvContext.tsx");
	if (fs.existsSync(ctxSti)) {
		const ctx = fs.readFileSync(ctxSti, "utf8");
		if (/localStorage\s*[.[]/.test(ctx))
			feil.push("KurvContext.tsx bruker fortsatt localStorage-kurv");
		if (!ctx.includes("leggIKurvDb"))
			feil.push("KurvContext.tsx kobler ikke leggTil til legg_i_kurv-RPC");
	} else {
		feil.push("apps/web/src/kurv/KurvContext.tsx mangler");
	}
	const leggSti = path.join(WEB, "src", "components", "LeggIKurv.tsx");
	if (fs.existsSync(leggSti)) {
		const legg = fs.readFileSync(leggSti, "utf8");
		if (!legg.includes("useKurv"))
			feil.push("LeggIKurv.tsx bruker ikke kurv-konteksten (DB-veien)");
		if (!legg.includes("/login"))
			feil.push("LeggIKurv.tsx mangler uinnlogget→/login-håndtering");
	} else {
		feil.push("apps/web/src/components/LeggIKurv.tsx mangler");
	}
	const kontrollSti = path.join(WEB, "src", "kurv", "KurvKontroller.tsx");
	if (fs.existsSync(kontrollSti)) {
		const kontroll = fs.readFileSync(kontrollSti, "utf8");
		if (!kontroll.includes("reserverKurv"))
			feil.push("KurvKontroller.tsx mangler reserver-handlingen");
		if (!kontroll.includes('role="alert"'))
			feil.push("KurvKontroller.tsx: feil er stille (mangler role=alert)");
	} else {
		feil.push("apps/web/src/kurv/KurvKontroller.tsx mangler");
	}

	// INGEN NY RPC: kurv-/reservasjonsfunksjonene er definert KUN i de
	// kjente migrasjonene, og ingen kodefil lager SQL-funksjoner.
	const migDir = path.join(ROT, "supabase", "migrations");
	const migFiler = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql"));
	for (const fn of KURV_RPCER) {
		const definertI = migFiler.filter((f) => {
			const sql = fs.readFileSync(path.join(migDir, f), "utf8");
			return new RegExp(
				`create\\s+(or\\s+replace\\s+)?function\\s+public\\.${fn}\\s*\\(`,
			).test(sql);
		});
		const tillatt = RPC_HJEM[fn];
		const uventet = definertI.filter((f) => !tillatt.includes(f));
		if (definertI.length === 0)
			feil.push(`RPC ${fn} er ikke definert i noen migrasjon`);
		if (uventet.length > 0)
			feil.push(
				`RPC ${fn} (re)defineres utenfor ordre-migrasjonene: ${uventet.join(", ")}`,
			);
	}
	const webKilder = [];
	(function vandre(dir) {
		for (const navn of fs.readdirSync(dir)) {
			const sti = path.join(dir, navn);
			const st = fs.statSync(sti);
			if (st.isDirectory()) vandre(sti);
			else if (/\.(ts|tsx)$/.test(navn)) webKilder.push(sti);
		}
	})(path.join(WEB, "src"));
	for (const sti of webKilder) {
		const kilde = fs.readFileSync(sti, "utf8");
		if (/create\s+(or\s+replace\s+)?function/i.test(kilde))
			feil.push(
				`${path.relative(ROT, sti)} ser ut til å definere en SQL-funksjon (ny RPC er forbudt)`,
			);
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) SSR-kurv fra DB + kun eksisterende RPC-er (0006/0010/0013)",
		feil.length
			? feil.join(" | ")
			: "page.tsx SSR via lagSupabaseServerKlient; lib/kurv kaller de 4 RPC-ene; RPC-definisjoner kun i 0006/0010/0013; KurvContext uten localStorage",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, a: true, b: true, c: true };
	let webProsess = null;
	let pg = null;
	let kKari = null;
	let kFisk = null;
	let kOle = null;

	krav.s1 = sjekkStatisk();

	// ---------- lokal stack (aldri hosted) ----------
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
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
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
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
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

		// vent til serveren svarer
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
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
			return;
		}

		// ---------- login kari, fisk og ole via webets egen flyt ----------
		const jarKari = new CookieJar();
		const jarFisk = new CookieJar();
		const jarOle = new CookieJar();
		const innlogginger = [
			[KARI, jarKari],
			[FISK, jarFisk],
			[OLE, jarOle],
		];
		const tokener = {};
		for (const [epost, jar] of innlogginger) {
			const inn = await postSkjema(
				base,
				"/api/auth/innlogging",
				{ epost, passord: LOKAL_TEST_PASSORD },
				jar,
			);
			const token = hentAccessToken(jar);
			if (inn.status !== 303 || inn.location.includes("feil=") || !token) {
				logg(
					"RUNTIME",
					false,
					"web-login",
					`${epost}: status=${inn.status} ${inn.location} token=${!!token}`,
				);
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
				return;
			}
			tokener[epost] = token;
		}
		kKari = lagTokenKlient(apiUrl, anonNøkkel, tokener[KARI]);
		kFisk = lagTokenKlient(apiUrl, anonNøkkel, tokener[FISK]);
		kOle = lagTokenKlient(apiUrl, anonNøkkel, tokener[OLE]);
		const anon = lagAnonKlient(apiUrl, anonNøkkel);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await ryddKurver(kFisk);
		await ryddTestdata(kOle);
		await kKari.rpc("frigjor_utlopte_reservasjoner"); // hygiene

		// ---------- katalog fra DB (anon-RLS 0006: kun tilgjengelige) ----------
		const [produktRes, partiRes, produsentRes] = await Promise.all([
			anon.from("produkt").select("id, navn, produsent_id").order("navn"),
			anon
				.from("parti")
				.select(
					"id, produkt_id, status, mengde_tilgjengelig, mengde_reservert, pris_grunnlag, holdbarhet",
				)
				.eq("status", "pakket"),
			anon.from("produsent_katalog").select("id, navn, sted"),
		]);
		if (produktRes.error || partiRes.error || produsentRes.error) {
			logg(
				"RUNTIME",
				false,
				"DB-katalog",
				String(
					(produktRes.error || partiRes.error || produsentRes.error).message,
				),
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
			return;
		}
		const produsentNavn = new Map(
			(produsentRes.data || []).map((p) => [p.id, p.navn]),
		);
		const tilgjengelig = (p) =>
			Number(p.mengde_tilgjengelig) - Number(p.mengde_reservert) > 0;
		const partierPerProdukt = new Map();
		for (const p of (partiRes.data || []).filter(tilgjengelig)) {
			if (!partierPerProdukt.has(p.produkt_id))
				partierPerProdukt.set(p.produkt_id, []);
			partierPerProdukt.get(p.produkt_id).push(p);
		}
		const trygg = (s) => s && !/[&<>"']/.test(s);

		// To produkter fra TO ULIKE produsenter, trygge/unike navn, P2 med
		// kjøpbar mengde ≥ 2 (mengde-oppdateringen testes på P2).
		const kandidater = (produktRes.data || []).filter(
			(p) =>
				trygg(p.navn) &&
				p.navn !== TESTPRODUKT_NAVN &&
				trygg(produsentNavn.get(p.produsent_id)) &&
				(partierPerProdukt.get(p.id) || []).length > 0,
		);
		const navnTelling = new Map();
		for (const p of kandidater)
			navnTelling.set(p.navn, (navnTelling.get(p.navn) || 0) + 1);
		const unike = kandidater.filter((p) => navnTelling.get(p.navn) === 1);

		let prod1 = null;
		let prod2 = null;
		for (const p of unike) {
			if (!prod1) {
				prod1 = p;
				continue;
			}
			const partier2 = (partierPerProdukt.get(p.id) || []).filter(
				(x) => Number(x.mengde_tilgjengelig) - Number(x.mengde_reservert) >= 2,
			);
			if (
				p.produsent_id !== prod1.produsent_id &&
				p.navn !== prod1.navn &&
				produsentNavn.get(p.produsent_id) !==
					produsentNavn.get(prod1.produsent_id) &&
				partier2.length > 0
			) {
				prod2 = p;
				break;
			}
		}
		if (!prod1 || !prod2) {
			logg(
				"RUNTIME",
				false,
				"katalog-forutsetning",
				"fant ikke to produkter fra to ulike produsenter (P2 med kjøpbar ≥ 2) — er DB seedet?",
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
			return;
		}
		const P1 = (partierPerProdukt.get(prod1.id) || [])[0];
		const P2 = (partierPerProdukt.get(prod2.id) || []).filter(
			(x) => Number(x.mengde_tilgjengelig) - Number(x.mengde_reservert) >= 2,
		)[0];
		const navnP1 = prod1.navn;
		const navnP2 = prod2.navn;
		const prodNavn1 = produsentNavn.get(prod1.produsent_id);
		const prodNavn2 = produsentNavn.get(prod2.produsent_id);

		// ================== (a) mikset kurv: DB + SSR ==================
		{
			const aFeil = [];
			// Webets kurv-vei: legg_i_kurv-RPC med sesjonens JWT (samme som
			// browser-klienten i lib/kurv.ts).
			const r1 = await kKari.rpc("legg_i_kurv", {
				p_parti_id: P1.id,
				p_mengde: 1,
			});
			const r2 = await kKari.rpc("legg_i_kurv", {
				p_parti_id: P2.id,
				p_mengde: 2,
			});
			if (r1.error) aFeil.push(`legg_i_kurv P1: ${r1.error.message}`);
			if (r2.error) aFeil.push(`legg_i_kurv P2: ${r2.error.message}`);

			// DB-bevis: nøyaktig én åpen kurv med linjene {P1:1, P2:2}.
			const kurvRes = await kKari
				.from("kurv")
				.select("id, linjer, status")
				.eq("status", "åpen");
			const kurver = kurvRes.data || [];
			if (kurver.length !== 1)
				aFeil.push(`forventet 1 åpen kurv i DB, fant ${kurver.length}`);
			const kart = linjerSomKart(kurver);
			if (kart.get(P1.id) !== 1)
				aFeil.push(`DB-linje P1: ${kart.get(P1.id)} != 1`);
			if (kart.get(P2.id) !== 2)
				aFeil.push(`DB-linje P2: ${kart.get(P2.id)} != 2`);
			if (kart.size !== 2) aFeil.push(`DB-kurven har ${kart.size} linjer != 2`);
			if (prod1.produsent_id === prod2.produsent_id)
				aFeil.push("P1 og P2 har samme produsent (ikke mikset)");

			// SSR-bevis: script-strippet HTML viser mikset kurv fra DB.
			const side = await hentMedJar(base, "/kurv", jarKari);
			const html = utenScript(side.html);
			if (side.status !== 200) aFeil.push(`GET /kurv → ${side.status}`);
			for (const [hva, tekst] of [
				["produktnavn P1", navnP1],
				["produktnavn P2", navnP2],
				["produsentnavn 1", prodNavn1],
				["produsentnavn 2", prodNavn2],
				["mikset-tekst", "2 produsenter"],
				["linjebeløp P1", kroner(linjebelop(Number(P1.pris_grunnlag), 1))],
				["linjebeløp P2", kroner(linjebelop(Number(P2.pris_grunnlag), 2))],
				[
					"totalsum",
					kroner(
						linjebelop(Number(P1.pris_grunnlag), 1) +
							linjebelop(Number(P2.pris_grunnlag), 2),
					),
				],
				["reserver-handling", "Reserver og gå til kassen"],
				["fjern-kontroll", `Fjern ${navnP1}`],
				["mengde-kontroll", `Antall ${navnP2}`],
			]) {
				if (!html.includes(tekst))
					aFeil.push(`SSR mangler ${hva} («${tekst}»)`);
			}

			// Mengde-endring via RPC → DB + SSR følger.
			const kurvId = kurver.length === 1 ? kurver[0].id : null;
			if (kurvId) {
				const opp = await kKari.rpc("oppdater_kurv_mengde", {
					p_kurv_id: kurvId,
					p_parti_id: P2.id,
					p_ny_mengde: 1,
				});
				if (opp.error) aFeil.push(`oppdater_kurv_mengde: ${opp.error.message}`);
				const etterOpp = linjerSomKart(
					(await kKari.from("kurv").select("id, linjer").eq("status", "åpen"))
						.data,
				);
				if (etterOpp.get(P2.id) !== 1)
					aFeil.push(
						`DB-linje P2 etter oppdatering: ${etterOpp.get(P2.id)} != 1`,
					);
				const sideOpp = await hentMedJar(base, "/kurv", jarKari);
				const nyTotal = kroner(
					linjebelop(Number(P1.pris_grunnlag), 1) +
						linjebelop(Number(P2.pris_grunnlag), 1),
				);
				if (!utenScript(sideOpp.html).includes(nyTotal))
					aFeil.push(
						`SSR viser ikke ny totalsum ${nyTotal} etter mengde-endring`,
					);

				// Fjerning via RPC → DB + SSR følger.
				const fjern = await kKari.rpc("fjern_fra_kurv", {
					p_kurv_id: kurvId,
					p_parti_id: P1.id,
				});
				if (fjern.error) aFeil.push(`fjern_fra_kurv: ${fjern.error.message}`);
				const etterFjern = linjerSomKart(
					(await kKari.from("kurv").select("id, linjer").eq("status", "åpen"))
						.data,
				);
				if (etterFjern.has(P1.id))
					aFeil.push("P1 står igjen i DB etter fjerning");
				if (etterFjern.get(P2.id) !== 1)
					aFeil.push("P2-linjen ble berørt av fjerningen");
				const sideFjern = await hentMedJar(base, "/kurv", jarKari);
				if (utenScript(sideFjern.html).includes(navnP1))
					aFeil.push("SSR viser P1 etter fjerning");
			}

			// Uinnlogget: innloggingstilstand uten kurvdata.
			const anonSide = await hentMedJar(base, "/kurv", null);
			const anonHtml = utenScript(anonSide.html);
			if (!/Logg inn/.test(anonHtml))
				aFeil.push("uinnlogget /kurv mangler innloggingstilstand");
			if (anonHtml.includes(navnP2))
				aFeil.push("uinnlogget /kurv lekker kurvdata");

			logg(
				"RUNTIME",
				aFeil.length === 0,
				"(a) mikset kurv (2 produsenter) persistert i DB + SSR-HTML",
				aFeil.length
					? aFeil.join(" | ")
					: `kurv.linjer == {${P1.id.slice(0, 8)}…:1, ${P2.id.slice(0, 8)}…:2} fra 2 produsenter; SSR viser navn/beløp/kontroller; oppdater/fjern-RPC speiles i DB og SSR; uinnlogget ser login-tilstand`,
			);
			if (aFeil.length) krav.a = false;
		}

		// ================== (b) E3-race: nøyaktig én vinner ==================
		let testPartiId = null;
		let testProduktId = null;
		let vinner = null; // { navn, klient, jar, kurvId }
		let taper = null;
		{
			const bFeil = [];
			// Ole (produsent) lager VERIFY-T10-partiet med NØYAKTIG 1 enhet.
			const prodOle = await kOle
				.from("produsent")
				.select("id")
				.order("navn")
				.limit(1);
			const produsentOleId =
				prodOle.data && prodOle.data[0] && prodOle.data[0].id;
			if (!produsentOleId) {
				bFeil.push("ole har ingen produsent-rad (er DB seedet?)");
			} else {
				const nyProd = await kOle
					.from("produkt")
					.insert({
						produsent_id: produsentOleId,
						navn: TESTPRODUKT_NAVN,
						kategori: "gronnsaker",
						enhet: "stk",
					})
					.select("id")
					.single();
				if (nyProd.error) {
					bFeil.push(`testprodukt: ${nyProd.error.message}`);
				} else {
					testProduktId = nyProd.data.id;
					const nyParti = await kOle
						.from("parti")
						.insert({
							produkt_id: testProduktId,
							kvalitetsklasse: "1_kurant",
							mengde_tilgjengelig: 1,
							selger_av_rekord: "produsent",
							sporings_id: `${TESTMERKE}${Date.now()}`,
							status: "pakket",
							pris_grunnlag: 10,
						})
						.select("id")
						.single();
					if (nyParti.error) bFeil.push(`testparti: ${nyParti.error.message}`);
					else testPartiId = nyParti.data.id;
				}
			}

			if (testPartiId) {
				// Begge kjøpere legger siste enhet i hver sin kurv (RPC-veien).
				const lk = await kKari.rpc("legg_i_kurv", {
					p_parti_id: testPartiId,
					p_mengde: 1,
				});
				const lf = await kFisk.rpc("legg_i_kurv", {
					p_parti_id: testPartiId,
					p_mengde: 1,
				});
				const kurvKari = lk.data && lk.data.kurv_id;
				const kurvFisk = lf.data && lf.data.kurv_id;
				if (lk.error || !kurvKari)
					bFeil.push(
						`kari legg_i_kurv: ${lk.error ? lk.error.message : "uten kurv_id"}`,
					);
				if (lf.error || !kurvFisk)
					bFeil.push(
						`fisk legg_i_kurv: ${lf.error ? lf.error.message : "uten kurv_id"}`,
					);

				if (kurvKari && kurvFisk) {
					// To EKTE samtidige reservasjonsforsøk (Promise.all, to klienter).
					const [resKari, resFisk] = await Promise.all([
						reserver(kKari, kurvKari, testPartiId, 1),
						reserver(kFisk, kurvFisk, testPartiId, 1),
					]);
					const utfall = [
						{
							navn: "kari",
							res: resKari,
							klient: kKari,
							jar: jarKari,
							kurvId: kurvKari,
						},
						{
							navn: "fisk",
							res: resFisk,
							klient: kFisk,
							jar: jarFisk,
							kurvId: kurvFisk,
						},
					];
					const vinnere = utfall.filter((u) => !u.res.error);
					const tapere = utfall.filter((u) => u.res.error);
					if (vinnere.length !== 1)
						bFeil.push(
							`forventet nøyaktig 1 vinner, fikk ${vinnere.length} (feil: ${tapere
								.map((t) => t.res.error.message)
								.join(" / ")})`,
						);
					if (
						tapere.length === 1 &&
						!/utsolgt/i.test(tapere[0].res.error.message)
					)
						bFeil.push(
							`taperen fikk ikke utsolgt-signal: «${tapere[0].res.error.message}»`,
						);
					vinner = vinnere[0] || null;
					taper = tapere[0] || null;

					// DB-bevis (Postgres direkte): nøyaktig ÉN aktiv reservasjon —
					// eid av vinnerens kurv — og mengde_reservert == 1.
					const aktive = await aktiveReservasjoner(pg, testPartiId);
					if (aktive.length !== 1)
						bFeil.push(`aktive reservasjonsrader i DB: ${aktive.length} != 1`);
					if (
						vinner &&
						aktive.length === 1 &&
						aktive[0].kurv_id !== vinner.kurvId
					)
						bFeil.push("den aktive reservasjonen er ikke vinnerens kurv");
					const mr = await mengdeReservert(pg, testPartiId);
					if (mr !== 1) bFeil.push(`parti.mengde_reservert == ${mr} != 1`);

					// Webkanal-signal: taperens /kurv viser «Utsolgt», vinnerens
					// viser «Reservert til deg» (§14-R2).
					if (taper) {
						const taperSide = await hentMedJar(base, "/kurv", taper.jar);
						if (!utenScript(taperSide.html).includes("Utsolgt"))
							bFeil.push("taperens /kurv-SSR viser ikke «Utsolgt»");
					}
					if (vinner) {
						const vinnerSide = await hentMedJar(base, "/kurv", vinner.jar);
						if (!utenScript(vinnerSide.html).includes("Reservert til deg"))
							bFeil.push("vinnerens /kurv-SSR viser ikke «Reservert til deg»");
					}
				}
			}

			logg(
				"RUNTIME",
				bFeil.length === 0,
				"(b) E3-race: to samtidige kjøpere på siste enhet → én vinner",
				bFeil.length
					? bFeil.join(" | ")
					: `1 OK + 1 'Utsolgt'; Postgres: 1 aktiv reservasjon (vinnerens kurv), mengde_reservert=1; taper-SSR «Utsolgt», vinner-SSR «Reservert til deg»`,
			);
			if (bFeil.length) krav.b = false;
		}

		// ================== (c) TTL: utløp frigjør mengden ==================
		{
			const cFeil = [];
			if (!testPartiId || !vinner || !taper) {
				cFeil.push("hopper over: racet i (b) ga ikke vinner/taper");
			} else {
				// fjern_fra_kurv frigir vinnerens aktive reservasjon (0010).
				const fjern = await vinner.klient.rpc("fjern_fra_kurv", {
					p_kurv_id: vinner.kurvId,
					p_parti_id: testPartiId,
				});
				if (fjern.error) cFeil.push(`fjern_fra_kurv: ${fjern.error.message}`);
				const mrEtterFjern = await mengdeReservert(pg, testPartiId);
				if (mrEtterFjern !== 0)
					cFeil.push(`mengde_reservert etter fjerning: ${mrEtterFjern} != 0`);

				// Ny reservasjon med 1 s TTL (vinnerens kurv; linja legges inn igjen
				// først — ærlig flyt: reservasjon hører til en kurvlinje).
				await vinner.klient.rpc("legg_i_kurv", {
					p_parti_id: testPartiId,
					p_mengde: 1,
				});
				const kortRes = await reserver(
					vinner.klient,
					vinner.kurvId,
					testPartiId,
					1,
					1,
				);
				if (kortRes.error)
					cFeil.push(`reserver (ttl=1s): ${kortRes.error.message}`);
				const mrFørUtløp = await mengdeReservert(pg, testPartiId);
				if (mrFørUtløp !== 1)
					cFeil.push(`mengde_reservert før utløp: ${mrFørUtløp} != 1`);

				// Vent til TTL er passert, og frigjør (idempotent RPC fra 0006).
				await pause(2000);
				const frigjor = await taper.klient.rpc("frigjor_utlopte_reservasjoner");
				if (frigjor.error)
					cFeil.push(`frigjor_utlopte_reservasjoner: ${frigjor.error.message}`);
				else if (Number(frigjor.data) < 1)
					cFeil.push(
						`frigjor_utlopte_reservasjoner behandlet ${frigjor.data} != ≥1`,
					);

				// DB-bevis: raden er 'utløpt' og mengden er frigjort.
				const utlopt = await pg.query(
					`select status from public.reservasjon where kurv_id = $1 and parti_id = $2`,
					[vinner.kurvId, testPartiId],
				);
				if (!utlopt.rows.length || utlopt.rows[0].status !== "utløpt")
					cFeil.push(
						`reservasjonsstatus etter TTL: ${utlopt.rows.length ? utlopt.rows[0].status : "(mangler)"} != 'utløpt'`,
					);
				const mrEtterUtløp = await mengdeReservert(pg, testPartiId);
				if (mrEtterUtløp !== 0)
					cFeil.push(
						`mengde_reservert etter TTL-frigjøring: ${mrEtterUtløp} != 0`,
					);

				// Frigjort mengde er reserverbar igjen: TAPEREN vinner nå.
				const nyRes = await reserver(
					taper.klient,
					taper.kurvId,
					testPartiId,
					1,
				);
				if (nyRes.error)
					cFeil.push(
						`taperen fikk ikke reservert frigjort mengde: ${nyRes.error.message}`,
					);
				const aktiveNå = await aktiveReservasjoner(pg, testPartiId);
				if (aktiveNå.length !== 1 || aktiveNå[0].kurv_id !== taper.kurvId)
					cFeil.push(
						"frigjort mengde endte ikke som taperens aktive reservasjon",
					);
			}

			logg(
				"RUNTIME",
				cFeil.length === 0,
				"(c) TTL: utløpt reservasjon frigjør mengde_reservert i DB",
				cFeil.length
					? cFeil.join(" | ")
					: "fjern→0; reserver(ttl=1s)→1; frigjor_utlopte≥1 → status 'utløpt' og mengde_reservert=0; taperen reserverer frigjort mengde",
			);
			if (cFeil.length) krav.c = false;
		}

		// ---------- post-opprydding ----------
		await ryddKurver(kKari);
		await ryddKurver(kFisk);
		await ryddTestdata(kOle);
		// Kontroll: VERIFY-T10-partiet er borte fra anon-katalogen.
		if (testPartiId) {
			const rest = await anon.from("parti").select("id").eq("id", testPartiId);
			if ((rest.data || []).length > 0) {
				logg(
					"RUNTIME",
					false,
					"opprydding",
					"VERIFY-T10-testpartiet er fortsatt synlig i katalogen",
				);
				krav.b = false;
			}
		}
	} finally {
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
		`\n[verify-WEB-T10] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T10] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
