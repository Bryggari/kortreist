#!/usr/bin/env node
/**
 * verify-WEB-T04.js — selv-verifisering for WEB-T04 (Supabase SSR-auth,
 * cookie-sesjon, RLS-paritet med appen). Kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Ingen nøkler/tokens/passord i output.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  RLS-paritet over web-cookie-sesjonen: bruker A (ole@bonde.no)
 *      og bruker B (fisk@seed.kortreist.test) logger inn via webets EGEN
 *      login-flyt (POST /api/auth/innlogging → Set-Cookie). Access-token
 *      hentes fra sesjonscookien (samme JWT som SSR-spørringer kjører med) og
 *      brukes mot PostgREST med anon-nøkkel: hver produsent oppretter et eget
 *      IKKE-offentlig testparti (status pakket, mengde 0 → utenfor
 *      katalog-policyen). Krav: A leser B sitt parti → 0 rader OG B leser A
 *      sitt → 0 rader (kryss), mens hver eier ser sitt eget → 1 rad
 *      (kontroll — beviser at 0 rader ikke er en artefakt). LIKE-spørring på
 *      testmerket gir KUN egne rader. Anonym klient ser ingen av dem.
 *      Testpartiene slettes alltid (pre- og post-opprydding på merke
 *      VERIFY-T04-%). Negativ kontroll: feil passord → /login?feil=ugyldig
 *      og INGEN sesjonscookies.
 *  (b) STATISK+BYGG  service-role-nøkkelen finnes IKKE i klientbundlen:
 *      `next build`, deretter grep av apps/web/.next/static for (i)
 *      service-nøkkelverdier hentet runtime fra `supabase status` (verdiene
 *      logges aldri), (ii) «sb_secret_»-prefikset, (iii) navnet
 *      SUPABASE_SERVICE_ROLE_KEY. Positiv kontroll: anon-nøkkelen (publiserbar,
 *      NEXT_PUBLIC) SKAL finnes i klientbundlen — beviser at grep-en faktisk
 *      skanner de riktige artefaktene. I tillegg statisk kildesjekk: ingen
 *      process.env.*SERVICE*-lesninger i apps/web/src eller packages/core/web.
 *  (c) RUNTIME  sesjonen overlever SSR-navigasjon: med cookie-jar fra (a)
 *      viser GET /login «Innlogget som ole@bonde.no» i script-strippet HTML
 *      (ren SSR, ingen JS), deretter GET / (proxy kjører sesjons-refresh),
 *      deretter GET /login igjen → fortsatt innlogget. Utlogging: POST
 *      /api/auth/utlogging → 303, sesjonscookies ryddes, /login viser
 *      skjemaet igjen (og uten cookie-jar vises alltid skjemaet).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T04.js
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

const BRUKER_A = "ole@bonde.no";
const BRUKER_B = "fisk@seed.kortreist.test";
const TESTMERKE_PREFIKS = "VERIFY-T04-";
const START_FRIST_MS = 90 * 1000;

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
// Lokal stack (samme gate som verify-WEB-T00 — aldri hosted)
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

// ------------------------------------------------------------------
// Cookie-jar (minimal, nok for sb-*-auth-token over 127.0.0.1)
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

/** Access-token fra sesjonscookien(e) (base64url-JSON, ev. chunket .0/.1…). */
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

/** JWT-claims (payload) — kun for å verifisere identitet (email). Logges aldri. */
function jwtClaims(token) {
	const deler = String(token || "").split(".");
	if (deler.length !== 3) return null;
	try {
		return JSON.parse(Buffer.from(deler[1], "base64url").toString("utf8"));
	} catch {
		return null;
	}
}

// ------------------------------------------------------------------
// HTTP-hjelpere mot web-serveren
// ------------------------------------------------------------------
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
	return { status: res.status, html: await res.text() };
}

/** Strip <script>…</script> — det som er igjen er ren SSR-HTML (jf. WEB-T02). */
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

// ------------------------------------------------------------------
// Supabase-klienter for (a) — token fra WEB-cookie-sesjonen + anon-nøkkel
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

/** Egen produsent + første eget produkt for innlogget identitet (RLS-stier). */
async function finnEgetProdukt(klient, etikett) {
	const bruker = await klient.from("bruker").select("id");
	if (bruker.error)
		throw new Error(`${etikett}: bruker: ${bruker.error.message}`);
	if (!bruker.data || bruker.data.length !== 1)
		throw new Error(
			`${etikett}: bruker_select_self ga ${bruker.data ? bruker.data.length : 0} rader (forventet 1)`,
		);
	const produsent = await klient
		.from("produsent")
		.select("id, navn")
		.eq("bruker_id", bruker.data[0].id);
	if (produsent.error)
		throw new Error(`${etikett}: produsent: ${produsent.error.message}`);
	if (!produsent.data || produsent.data.length === 0)
		throw new Error(`${etikett}: fant ingen egen produsent-rad`);
	const produkt = await klient
		.from("produkt")
		.select("id, navn")
		.eq("produsent_id", produsent.data[0].id)
		.order("navn", { ascending: true })
		.limit(1);
	if (produkt.error)
		throw new Error(`${etikett}: produkt: ${produkt.error.message}`);
	if (!produkt.data || produkt.data.length === 0)
		throw new Error(
			`${etikett}: produsenten har ingen produkter (er DB seedet?)`,
		);
	return {
		produsentNavn: produsent.data[0].navn,
		produktId: produkt.data[0].id,
	};
}

/** Opprett IKKE-offentlig testparti (pakket, mengde 0 → utenfor katalog-RLS). */
async function opprettTestParti(klient, produktId, merke, etikett) {
	const res = await klient
		.from("parti")
		.insert({
			produkt_id: produktId,
			kvalitetsklasse: "1_kurant",
			mengde_tilgjengelig: 0,
			selger_av_rekord: "produsent",
			sporings_id: merke,
			status: "pakket",
			pris_grunnlag: 1,
		})
		.select("id")
		.single();
	if (res.error)
		throw new Error(`${etikett}: parti-insert: ${res.error.message}`);
	return res.data.id;
}

/** Slett egne testpartier (eier-RLS). Returnerer antall slettet. */
async function ryddTestPartier(klient) {
	const res = await klient
		.from("parti")
		.delete()
		.like("sporings_id", `${TESTMERKE_PREFIKS}%`)
		.select("id");
	if (res.error) return -1;
	return (res.data || []).length;
}

// ------------------------------------------------------------------
// (b) bundle-grep — verdier logges ALDRI, kun etiketter/antall
// ------------------------------------------------------------------
function listFilerRek(dir, ext) {
	const ut = [];
	if (!fs.existsSync(dir)) return ut;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) ut.push(...listFilerRek(p, ext));
		else if (ext.has(path.extname(e.name))) ut.push(p);
	}
	return ut;
}

async function hoved() {
	const krav = { a: true, b: true, c: true };
	let webProsess = null;
	let klientA = null;
	let klientB = null;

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
		logg(
			"RUNTIME",
			false,
			"lokal stack",
			"fant ikke anon-nøkkel i supabase status",
		);
		oppsummerOgAvslutt({ a: false, b: false, c: false });
		return;
	}
	// Service-nøkkelkandidater (legacy JWT + ev. nytt secret-format).
	const serviceNøkler = [
		...new Set(
			[status.SERVICE_ROLE_KEY, status.SECRET_KEY]
				.filter((v) => typeof v === "string" && v.length >= 20)
				.filter((v) => v !== anonNøkkel),
		),
	];

	// ---------- (b1) STATISK: ingen service-env-lesninger i web-kildene ----------
	{
		const kildeRøtter = [
			path.join(WEB, "src"),
			path.join(ROT, "packages", "core", "web"),
		];
		const funn = [];
		for (const rot of kildeRøtter) {
			for (const fil of listFilerRek(rot, new Set([".ts", ".tsx"]))) {
				const innhold = fs.readFileSync(fil, "utf8");
				const m = innhold.match(/process\.env\.[A-Z0-9_]*SERVICE[A-Z0-9_]*/g);
				if (m)
					funn.push(
						`${path.relative(ROT, fil)}: ${[...new Set(m)].join(", ")}`,
					);
			}
		}
		if (funn.length) {
			logg(
				"STATISK",
				false,
				"(b) ingen service-env i web-kilder",
				funn.join(" | "),
			);
			krav.b = false;
		} else {
			logg(
				"STATISK",
				true,
				"(b) ingen service-env i web-kilder",
				"ingen process.env.*SERVICE*-lesninger i apps/web/src eller packages/core/web",
			);
		}
	}

	// ---------- bygg (felles for (a)/(b)/(c)) ----------
	const webEnv = {
		NEXT_PUBLIC_SUPABASE_URL: apiUrl,
		NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
	};
	const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
	if (bygg.kode !== 0) {
		logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
		oppsummerOgAvslutt({ a: false, b: false, c: false });
		return;
	}
	logg(
		"RUNTIME",
		true,
		"next build",
		"exit 0 (env fra lokal `supabase status`)",
	);

	// ---------- (b2) BYGG: grep av klientbundlen ----------
	{
		const statiskDir = path.join(WEB, ".next", "static");
		const filer = listFilerRek(statiskDir, new Set([".js"]));
		if (filer.length === 0) {
			logg(
				"STATISK",
				false,
				"(b) klientbundle-grep",
				".next/static inneholder ingen .js-filer",
			);
			krav.b = false;
		} else {
			const treff = []; // { etikett, fil } — aldri verdier
			let anonFunnet = false;
			for (const fil of filer) {
				const innhold = fs.readFileSync(fil, "utf8");
				if (innhold.includes(anonNøkkel)) anonFunnet = true;
				serviceNøkler.forEach((nøkkel, i) => {
					if (innhold.includes(nøkkel))
						treff.push(
							`service-nøkkelverdi #${i + 1} i ${path.relative(WEB, fil)}`,
						);
				});
				if (innhold.includes("sb_secret_"))
					treff.push(`«sb_secret_»-prefiks i ${path.relative(WEB, fil)}`);
				if (innhold.includes("SUPABASE_SERVICE_ROLE_KEY"))
					treff.push(
						`navnet SUPABASE_SERVICE_ROLE_KEY i ${path.relative(WEB, fil)}`,
					);
			}
			if (treff.length || !anonFunnet || serviceNøkler.length === 0) {
				logg(
					"STATISK",
					false,
					"(b) service-role ikke i klientbundle",
					treff.length
						? `${treff.length} treff: ${treff.slice(0, 5).join(" | ")}`
						: !anonFunnet
							? "positiv kontroll feilet: anon-nøkkelen (NEXT_PUBLIC) ble ikke funnet i klientbundlen — grep-en treffer ikke artefaktene"
							: "fant ingen service-nøkkel i `supabase status` å sjekke mot",
				);
				krav.b = false;
			} else {
				logg(
					"STATISK",
					true,
					"(b) service-role ikke i klientbundle",
					`${filer.length} klient-JS-filer skannet: 0 treff på ${serviceNøkler.length} service-nøkkelverdi(er), «sb_secret_» og SUPABASE_SERVICE_ROLE_KEY; positiv kontroll OK (anon-nøkkelen finnes — publiserbar per design)`,
				);
			}
		}
	}

	// ---------- start web-serveren ----------
	const port = await ledigPort(4410, 4499);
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
		ryddServer(webProsess);
		oppsummerOgAvslutt({ a: false, b: krav.b, c: false });
		return;
	}

	// ---------- (a) RLS-paritet over web-cookie-sesjonen ----------
	const jarA = new CookieJar();
	let partiA = null;
	let partiB = null;
	try {
		// Negativ kontroll: feil passord → feilkode og INGEN sesjonscookies.
		{
			const jarFeil = new CookieJar();
			const r = await postSkjema(
				base,
				"/api/auth/innlogging",
				{ epost: BRUKER_A, passord: "feil-passord-12345" },
				jarFeil,
			);
			const ok =
				r.status === 303 &&
				r.location.includes("/login?feil=ugyldig") &&
				jarFeil.authCookieNavn().length === 0;
			if (
				!logg(
					"RUNTIME",
					ok,
					"(a) negativ kontroll: feil passord avvises",
					ok
						? "303 → /login?feil=ugyldig, ingen sesjonscookies satt"
						: `status=${r.status} location=${r.location} authCookies=${jarFeil.authCookieNavn().length}`,
				)
			)
				krav.a = false;
		}

		// Web-login A og B (ekte login-flyt → cookie-sesjon).
		const innA = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: BRUKER_A, passord: LOKAL_TEST_PASSORD },
			jarA,
		);
		const jarB = new CookieJar();
		const innB = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: BRUKER_B, passord: LOKAL_TEST_PASSORD },
			jarB,
		);
		const tokenA = hentAccessToken(jarA);
		const tokenB = hentAccessToken(jarB);
		const claimsA = tokenA ? jwtClaims(tokenA) : null;
		const claimsB = tokenB ? jwtClaims(tokenB) : null;
		const loginOk =
			innA.status === 303 &&
			!innA.location.includes("feil=") &&
			innB.status === 303 &&
			!innB.location.includes("feil=") &&
			claimsA &&
			claimsA.email === BRUKER_A &&
			claimsB &&
			claimsB.email === BRUKER_B;
		if (
			!logg(
				"RUNTIME",
				!!loginOk,
				"(a) web-login setter cookie-sesjon for A og B",
				loginOk
					? `303 uten feilkode; sesjonscookie dekodet — JWT-claims: A=${claimsA.email}, B=${claimsB.email} (tokens logges aldri)`
					: `A: status=${innA.status} loc=${innA.location} claims=${claimsA ? claimsA.email : "mangler"}; B: status=${innB.status} loc=${innB.location} claims=${claimsB ? claimsB.email : "mangler"}`,
			)
		) {
			krav.a = false;
		} else {
			klientA = lagTokenKlient(apiUrl, anonNøkkel, tokenA);
			klientB = lagTokenKlient(apiUrl, anonNøkkel, tokenB);

			// Pre-opprydding (selvhelende ved tidligere avbrutt kjøring).
			await ryddTestPartier(klientA);
			await ryddTestPartier(klientB);

			const egetA = await finnEgetProdukt(klientA, "A");
			const egetB = await finnEgetProdukt(klientB, "B");
			const stempel = Date.now();
			partiA = await opprettTestParti(
				klientA,
				egetA.produktId,
				`${TESTMERKE_PREFIKS}A-${stempel}`,
				"A",
			);
			partiB = await opprettTestParti(
				klientB,
				egetB.produktId,
				`${TESTMERKE_PREFIKS}B-${stempel}`,
				"B",
			);

			const feil = [];
			// Kryss: A leser B sitt parti → 0 rader (og omvendt).
			const aSerB = await klientA.from("parti").select("id").eq("id", partiB);
			if (aSerB.error) feil.push(`A→B-spørring feilet: ${aSerB.error.message}`);
			else if (aSerB.data.length !== 0)
				feil.push(
					`A ser B sitt parti (${aSerB.data.length} rader, forventet 0)`,
				);
			const bSerA = await klientB.from("parti").select("id").eq("id", partiA);
			if (bSerA.error) feil.push(`B→A-spørring feilet: ${bSerA.error.message}`);
			else if (bSerA.data.length !== 0)
				feil.push(
					`B ser A sitt parti (${bSerA.data.length} rader, forventet 0)`,
				);
			// Kontroll: eier ser sitt eget (beviser at raden finnes og er lesbar).
			const aSerA = await klientA.from("parti").select("id").eq("id", partiA);
			if (aSerA.error || aSerA.data.length !== 1)
				feil.push(
					`A ser ikke sitt eget testparti (${aSerA.error ? aSerA.error.message : aSerA.data.length + " rader"})`,
				);
			const bSerB = await klientB.from("parti").select("id").eq("id", partiB);
			if (bSerB.error || bSerB.data.length !== 1)
				feil.push(
					`B ser ikke sitt eget testparti (${bSerB.error ? bSerB.error.message : bSerB.data.length + " rader"})`,
				);
			// «Leser KUN egne rader»: LIKE på testmerket gir nøyaktig egen rad.
			const aLike = await klientA
				.from("parti")
				.select("id")
				.like("sporings_id", `${TESTMERKE_PREFIKS}%`);
			if (aLike.error || aLike.data.length !== 1 || aLike.data[0].id !== partiA)
				feil.push(
					`A sin LIKE-spørring ga ${aLike.error ? aLike.error.message : aLike.data.map((r) => r.id).join(",")} (forventet kun eget parti)`,
				);
			const bLike = await klientB
				.from("parti")
				.select("id")
				.like("sporings_id", `${TESTMERKE_PREFIKS}%`);
			if (bLike.error || bLike.data.length !== 1 || bLike.data[0].id !== partiB)
				feil.push(
					`B sin LIKE-spørring ga ${bLike.error ? bLike.error.message : bLike.data.map((r) => r.id).join(",")} (forventet kun eget parti)`,
				);
			// Anonym ser ingen av dem (utenfor offentlig katalog: mengde 0).
			const anon = lagAnonKlient(apiUrl, anonNøkkel);
			const anonSer = await anon
				.from("parti")
				.select("id")
				.in("id", [partiA, partiB]);
			if (anonSer.error || anonSer.data.length !== 0)
				feil.push(
					`anonym klient ser testpartier (${anonSer.error ? anonSer.error.message : anonSer.data.length + " rader"})`,
				);

			if (feil.length) {
				logg(
					"RUNTIME",
					false,
					"(a) RLS: A leser KUN egne rader",
					feil.slice(0, 6).join(" | "),
				);
				krav.a = false;
			} else {
				logg(
					"RUNTIME",
					true,
					"(a) RLS: A leser KUN egne rader",
					`kryss A↔B ga 0 rader begge veier (B=${egetB.produsentNavn}, A=${egetA.produsentNavn}); eier-kontroll 1 rad hver; LIKE-spørring kun egen rad; anonym 0 rader — alt med access-token fra webets egne sesjonscookies + anon-nøkkel`,
				);
			}
		}
	} catch (e) {
		logg("RUNTIME", false, "(a) RLS-paritet", String(e.message || e));
		krav.a = false;
	} finally {
		// Post-opprydding — kjøres alltid; eier-RLS sletter kun egne rader.
		try {
			if (klientA) await ryddTestPartier(klientA);
			if (klientB) await ryddTestPartier(klientB);
			const igjen =
				klientA &&
				(await klientA
					.from("parti")
					.select("id")
					.like("sporings_id", `${TESTMERKE_PREFIKS}%`));
			if (partiA || partiB)
				logg(
					"RUNTIME",
					!igjen || (!igjen.error && igjen.data.length === 0),
					"(a) opprydding av testpartier",
					"testpartier slettet (merke VERIFY-T04-%); DB tilbake til seed-tilstand",
				);
		} catch {
			logg(
				"RUNTIME",
				false,
				"(a) opprydding av testpartier",
				"uventet feil under opprydding — sjekk manuelt for VERIFY-T04-%-partier",
			);
		}
	}

	// ---------- (c) sesjon overlever SSR-navigasjon ----------
	try {
		if (jarA.authCookieNavn().length === 0)
			throw new Error(
				"ingen cookie-sesjon fra (a) — kan ikke teste SSR-navigasjon",
			);

		const første = await hentMedJar(base, "/login", jarA);
		const førsteSsr = utenScript(første.html);
		const innloggetFørst =
			første.status === 200 &&
			førsteSsr.includes("Innlogget som") &&
			førsteSsr.includes(BRUKER_A);

		// Server-navigasjon: annen rute (proxy kjører sesjons-refresh) …
		const mellom = await hentMedJar(base, "/", jarA);
		// … og tilbake: sesjonen skal fortsatt være synlig i ren SSR-HTML.
		const andre = await hentMedJar(base, "/login", jarA);
		const andreSsr = utenScript(andre.html);
		const innloggetEtter =
			andre.status === 200 &&
			andreSsr.includes("Innlogget som") &&
			andreSsr.includes(BRUKER_A);

		if (!innloggetFørst || mellom.status !== 200 || !innloggetEtter) {
			logg(
				"RUNTIME",
				false,
				"(c) sesjon overlever SSR-navigasjon",
				`/login#1: ${første.status}/${innloggetFørst ? "innlogget" : "IKKE innlogget i SSR-HTML"}; /: ${mellom.status}; /login#2: ${andre.status}/${innloggetEtter ? "innlogget" : "IKKE innlogget i SSR-HTML"}`,
			);
			krav.c = false;
		} else {
			logg(
				"RUNTIME",
				true,
				"(c) sesjon overlever SSR-navigasjon",
				`«Innlogget som ${BRUKER_A}» i script-strippet SSR-HTML på /login, etter navigasjon til / (200, proxy-refresh) fortsatt innlogget på /login`,
			);
		}

		// Utlogging: 303, cookies ryddes, skjemaet vises igjen.
		const ut = await postSkjema(base, "/api/auth/utlogging", {}, jarA);
		const etterUt = await hentMedJar(base, "/login", jarA);
		const etterUtSsr = utenScript(etterUt.html);
		const utloggetOk =
			ut.status === 303 &&
			jarA.authCookieNavn().length === 0 &&
			etterUt.status === 200 &&
			!etterUtSsr.includes("Innlogget som") &&
			etterUtSsr.includes('name="epost"');

		// Uten cookie-jar: alltid skjema (sanity for anonym SSR).
		const anonym = await hentMedJar(base, "/login", null);
		const anonymSsr = utenScript(anonym.html);
		const anonymOk =
			anonym.status === 200 &&
			!anonymSsr.includes("Innlogget som") &&
			anonymSsr.includes('name="epost"');

		if (!utloggetOk || !anonymOk) {
			logg(
				"RUNTIME",
				false,
				"(c) utlogging rydder sesjonen",
				`utlogging: status=${ut.status} authCookies=${jarA.authCookieNavn().length} skjema=${etterUtSsr.includes('name="epost"')}; anonym: skjema=${anonymOk}`,
			);
			krav.c = false;
		} else {
			logg(
				"RUNTIME",
				true,
				"(c) utlogging rydder sesjonen",
				"POST /api/auth/utlogging → 303; sesjonscookies fjernet; /login viser skjemaet igjen (og anonym SSR viser alltid skjema)",
			);
		}
	} catch (e) {
		logg("RUNTIME", false, "(c) SSR-navigasjon", String(e.message || e));
		krav.c = false;
	}

	ryddServer(webProsess);
	oppsummerOgAvslutt(krav);
}

function ryddServer(webProsess) {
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

function oppsummerOgAvslutt(krav) {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T04 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
