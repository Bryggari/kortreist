#!/usr/bin/env node
/**
 * verify-WEB-T22.js — selv-verifisering for WEB-T22 (favoritter/handleliste).
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler
 * hentes runtime fra `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T22 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  migrasjon 0027_favoritter.sql har RLS aktivert +
 *       select/insert/delete-policyer bundet til gjeldende_bruker_id og INGEN
 *       update-policy; lib/favoritt.ts, /min-side/favoritter/page.tsx og
 *       legg-i-kurv/route.ts (kaller legg_i_kurv-RPC, 0013) finnes;
 *       PartiKort + produktsiden monterer HjerteToggle.
 *  (a)  RUNTIME  toggle persisterer i DB: bruker A (kari@kunde.no) logger inn
 *       via webets EGEN login-flyt (POST /api/auth/innlogging → cookie-jar);
 *       favoritt-insert (produkt + produsent) over sesjonens JWT (samme vei
 *       som browser-klienten) → faktiske rader i favoritt-tabellen; duplikat
 *       avvises av unik-indeks (23505); SSR-siden /min-side/favoritter viser
 *       favorittene (varekort-lenke /vare/<valgt parti> + produsentnavn +
 *       «Legg alle tilgjengelige i kurv»-knapp) i script-strippet HTML;
 *       delete fjerner raden og siden viser tom produkt-tilstand.
 *  (b)  RUNTIME  RLS — bruker A ser ikke B sine favoritter: B (ole@bonde.no)
 *       har egen favoritt (kontroll: 1 rad — 0 er ikke artefakt) men ser
 *       ingen av A sine rader, og omvendt; B sin SSR-side viser ikke A sitt
 *       valgte parti; B kan IKKE skrive favoritt med bruker_id=A (kolonne-
 *       granulær grant + with check); anon har ingen tilgang til tabellen.
 *  (c)  RUNTIME  «legg alle tilgjengelige i kurv» legger KUN tilgjengelige
 *       partier: A favoriserer to produkter med tilgjengelige partier + ett
 *       VERIFY-T22-testprodukt hvis eneste parti har kjøpbar mengde 0
 *       (opprettet av B/produsent; anon-kontroll bekrefter at det er utenfor
 *       katalog-RLS 0006). POST /min-side/favoritter/legg-i-kurv med A-jar →
 *       303 ?lagt=2&utilgjengelig=1, og A sin DB-kurv (kurv.linjer) får
 *       NØYAKTIG de to deterministisk valgte tilgjengelige partiene (kortest
 *       holdbarhet, nulls sist, så laveste id — samme regel som web) med
 *       mengde 1 — og INGEN parti av testproduktet. Telt mot faktiske
 *       DB-rader (kurv før/etter-delta).
 *  (d)  RUNTIME  uinnlogget: GET /min-side/favoritter uten cookies viser
 *       innloggingstilstand (ingen favorittdata/kurv-knapp); POST
 *       legg-i-kurv uten sesjon → 303 /login og kurven er uendret.
 *
 * Testdata ryddes alltid (pre + post): favoritter for A/B, A sine åpne
 * kurver, VERIFY-T22-partier/-produkt (eier-RLS).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T22.js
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

const BRUKER_A = "kari@kunde.no"; // forbruker
const BRUKER_B = "ole@bonde.no"; // forbruker + produsent (lager testparti)
const TESTMERKE = "VERIFY-T22-";
const TESTPRODUKT_NAVN = "VERIFY-T22-utilgjengelig";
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
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T04)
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

/** Strip <script>…</script> + RSC-payload — ren SSR-HTML for tekstsjekker. */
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
// Supabase-klienter: anon + sesjons-token fra web-login (samme JWT som
// browser-klientens favoritt-skriving kjører med)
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
// Handleliste-regler (replikerer apps/web/src/lib/favoritt.ts)
// ------------------------------------------------------------------
const erTilgjengelig = (p) =>
	p.status === "pakket" &&
	Number(p.mengde_tilgjengelig) - Number(p.mengde_reservert) > 0;

/** Kortest holdbarhet (nulls sist), deretter laveste id — som web-koden. */
function velgHandlelisteParti(partier) {
	const kandidater = partier.filter(erTilgjengelig);
	if (kandidater.length === 0) return null;
	return kandidater.reduce((beste, p) => {
		const bh = beste.holdbarhet;
		const ph = p.holdbarhet;
		if (bh === ph) return p.id < beste.id ? p : beste;
		if (ph === null) return beste;
		if (bh === null) return p;
		return ph < bh ? p : beste;
	});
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

// ------------------------------------------------------------------
// Opprydding (pre + post): favoritter, A-kurver, VERIFY-T22-testdata
// ------------------------------------------------------------------
async function ryddFavoritter(klient) {
	const res = await klient
		.from("favoritt")
		.delete()
		.not("id", "is", null)
		.select("id");
	return res.error ? -1 : (res.data || []).length;
}

async function ryddKurver(klient) {
	// Egen åpen kurv: tøm linjene via fjern_fra_kurv-RPC (frigir ev.
	// reservasjoner riktig), og forsøk deretter delete (eier-RLS 0002).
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

async function ryddTestdata(klientB) {
	await klientB.from("parti").delete().like("sporings_id", `${TESTMERKE}%`);
	await klientB.from("produkt").delete().eq("navn", TESTPRODUKT_NAVN);
}

// ------------------------------------------------------------------
// (s1) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const migrasjon = path.join(
		ROT,
		"supabase",
		"migrations",
		"0027_favoritter.sql",
	);
	if (!fs.existsSync(migrasjon)) {
		feil.push("supabase/migrations/0027_favoritter.sql mangler");
	} else {
		const sql = fs.readFileSync(migrasjon, "utf8");
		if (!/alter table public\.favoritt enable row level security/.test(sql))
			feil.push("0027: RLS ikke aktivert");
		for (const op of ["select", "insert", "delete"]) {
			const re = new RegExp(
				`create policy favoritt_${op}_egen[\\s\\S]{0,200}?gjeldende_bruker_id`,
			);
			if (!re.test(sql)) feil.push(`0027: ${op}-policy mangler eier-binding`);
		}
		if (/create policy favoritt_update/.test(sql))
			feil.push("0027: uventet update-policy (toggle = insert/delete)");
		if (!/revoke all on table public\.favoritt from anon/.test(sql))
			feil.push("0027: anon-grants ikke trukket");
	}
	const filer = [
		["apps/web/src/lib/favoritt.ts", /velgHandlelisteParti/],
		["apps/web/src/components/HjerteToggle.tsx", /aria-pressed/],
		// Feil er aldri stille (Del 8): synlig role="alert" med konkret
		// handlingsråd («Prøv igjen») + revert av optimistisk tilstand.
		["apps/web/src/components/HjerteToggle.tsx", /role="alert"/],
		["apps/web/src/components/HjerteToggle.tsx", /Prøv igjen/],
		["apps/web/src/components/HjerteToggle.tsx", /setAktiv\(!ny\)/],
		[
			"apps/web/src/app/min-side/favoritter/page.tsx",
			/Legg alle tilgjengelige i kurv/,
		],
		[
			"apps/web/src/app/min-side/favoritter/legg-i-kurv/route.ts",
			/rpc\("legg_i_kurv"/,
		],
		["apps/web/src/components/PartiKort.tsx", /HjerteToggle/],
		["apps/web/src/app/vare/[parti_id]/page.tsx", /HjerteToggle/],
	];
	for (const [rel, mønster] of filer) {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			continue;
		}
		if (!mønster.test(fs.readFileSync(sti, "utf8")))
			feil.push(`${rel}: mangler forventet innhold (${mønster})`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) migrasjon med eier-RLS + filer + HjerteToggle montert",
		feil.length
			? feil.join(" | ")
			: "0027 eier-policyer (select/insert/delete, ingen update) + alle filer på plass",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, a: true, b: true, c: true, d: true };
	let webProsess = null;
	let klientA = null;
	let klientB = null;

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
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}

	try {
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
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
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
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}

		// ---------- login A og B via webets egen flyt ----------
		const jarA = new CookieJar();
		const jarB = new CookieJar();
		const innA = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: BRUKER_A, passord: LOKAL_TEST_PASSORD },
			jarA,
		);
		const innB = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: BRUKER_B, passord: LOKAL_TEST_PASSORD },
			jarB,
		);
		const tokenA = hentAccessToken(jarA);
		const tokenB = hentAccessToken(jarB);
		if (
			innA.status !== 303 ||
			innB.status !== 303 ||
			innA.location.includes("feil=") ||
			innB.location.includes("feil=") ||
			!tokenA ||
			!tokenB
		) {
			logg(
				"RUNTIME",
				false,
				"web-login A+B",
				`A: status=${innA.status} ${innA.location} token=${!!tokenA}; B: status=${innB.status} ${innB.location} token=${!!tokenB}`,
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}
		klientA = lagTokenKlient(apiUrl, anonNøkkel, tokenA);
		klientB = lagTokenKlient(apiUrl, anonNøkkel, tokenB);
		const anon = lagAnonKlient(apiUrl, anonNøkkel);

		// ---------- pre-opprydding ----------
		await ryddFavoritter(klientA);
		await ryddFavoritter(klientB);
		await ryddKurver(klientA);
		await ryddTestdata(klientB);

		// ---------- katalog fra DB (anon = katalog-RLS 0006: kun tilgjengelige) ----------
		const [produktRes, partiRes] = await Promise.all([
			anon.from("produkt").select("id, navn").order("navn"),
			anon
				.from("parti")
				.select(
					"id, produkt_id, status, mengde_tilgjengelig, mengde_reservert, holdbarhet",
				)
				.eq("status", "pakket"),
		]);
		if (produktRes.error || partiRes.error) {
			logg(
				"RUNTIME",
				false,
				"DB-katalog",
				String((produktRes.error || partiRes.error).message),
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}
		const partierPerProdukt = new Map();
		for (const p of partiRes.data || []) {
			if (!partierPerProdukt.has(p.produkt_id))
				partierPerProdukt.set(p.produkt_id, []);
			partierPerProdukt.get(p.produkt_id).push(p);
		}
		// To favorittkandidater med tilgjengelige partier og «trygge» navn
		// (uten HTML-spesialtegn — navnet sjekkes i SSR-HTML).
		const kandidater = (produktRes.data || []).filter(
			(p) =>
				!/[&<>"']/.test(p.navn) &&
				p.navn !== TESTPRODUKT_NAVN &&
				velgHandlelisteParti(partierPerProdukt.get(p.id) || []),
		);
		// Unike navn (navnekollisjon ville gjort HTML-sjekkene tvetydige).
		const perNavn = new Map();
		for (const p of kandidater)
			if (!perNavn.has(p.navn)) perNavn.set(p.navn, p);
		const unike = [...perNavn.values()];
		if (unike.length < 3) {
			logg(
				"RUNTIME",
				false,
				"katalog-forutsetning",
				`fant bare ${unike.length} tilgjengelige produkter med unike navn (trenger 3) — er DB seedet?`,
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}
		const P1 = unike[0]; // A-favoritt (a/c)
		const P3 = unike[1]; // A-favoritt (c)
		const P2 = unike[2]; // B-favoritt (b)
		const valgtP1 = velgHandlelisteParti(partierPerProdukt.get(P1.id));
		const valgtP3 = velgHandlelisteParti(partierPerProdukt.get(P3.id));

		// ---------- (a) toggle persisterer i DB + SSR-siden viser favoritter ----------
		{
			const aFeil = [];
			// Favoritt-produsent: produsenten til P1 (fra katalog-viewet).
			const prRes = await anon
				.from("produsent_katalog")
				.select("id, navn")
				.order("navn")
				.limit(1);
			const produsent = prRes.data && prRes.data[0];
			if (!produsent) aFeil.push("fant ingen produsent i katalog-viewet");

			const ins1 = await klientA.from("favoritt").insert({ produkt_id: P1.id });
			if (ins1.error)
				aFeil.push(`insert produkt-favoritt: ${ins1.error.message}`);
			const dup = await klientA.from("favoritt").insert({ produkt_id: P1.id });
			if (!dup.error || dup.error.code !== "23505")
				aFeil.push(
					`duplikat-insert skulle gi 23505, ga ${dup.error ? dup.error.code : "suksess"}`,
				);
			if (produsent) {
				const ins2 = await klientA
					.from("favoritt")
					.insert({ produsent_id: produsent.id });
				if (ins2.error)
					aFeil.push(`insert produsent-favoritt: ${ins2.error.message}`);
			}
			const lesA = await klientA
				.from("favoritt")
				.select("produkt_id, produsent_id");
			const raderA = lesA.data || [];
			if (lesA.error) aFeil.push(`select: ${lesA.error.message}`);
			if (raderA.length !== 2)
				aFeil.push(`forventet 2 favoritt-rader i DB, fant ${raderA.length}`);
			if (!raderA.some((r) => r.produkt_id === P1.id))
				aFeil.push("produkt-favoritten mangler i DB");

			// SSR-siden viser favorittene (curl med A-jar, uten JS).
			const side = await hentMedJar(base, "/min-side/favoritter", jarA);
			const html = utenScript(side.html);
			if (side.status !== 200)
				aFeil.push(`GET /min-side/favoritter → ${side.status}`);
			if (!html.includes(`/vare/${valgtP1.id}`))
				aFeil.push(
					`siden viser ikke varekort-lenken /vare/${valgtP1.id.slice(0, 8)}…`,
				);
			if (!html.includes("Legg alle tilgjengelige i kurv"))
				aFeil.push("«Legg alle tilgjengelige i kurv»-knappen mangler");
			if (produsent && !html.includes(produsent.navn))
				aFeil.push(`produsentfavoritten «${produsent.navn}» vises ikke`);

			// Toggle av: delete → raden borte i DB og på siden.
			const slett = await klientA
				.from("favoritt")
				.delete()
				.eq("produkt_id", P1.id)
				.select("id");
			if (slett.error || (slett.data || []).length !== 1)
				aFeil.push(
					`delete fjernet ${slett.data ? slett.data.length : "?"} rader (forventet 1)`,
				);
			const lesEtter = await klientA.from("favoritt").select("produkt_id");
			if ((lesEtter.data || []).some((r) => r.produkt_id === P1.id))
				aFeil.push("produkt-favoritten finnes fortsatt etter delete");
			const sideEtter = await hentMedJar(base, "/min-side/favoritter", jarA);
			if (utenScript(sideEtter.html).includes(`/vare/${valgtP1.id}`))
				aFeil.push("siden viser varekortet etter at favoritten er fjernet");

			logg(
				"RUNTIME",
				aFeil.length === 0,
				"(a) toggle persisterer i DB + SSR-side viser favoritter",
				aFeil.length
					? aFeil.join(" | ")
					: `insert→1 rad i favoritt-tabellen (+produsent), duplikat→23505, SSR viser /vare/${valgtP1.id.slice(0, 8)}… + kurv-knapp, delete→0 rader og borte fra siden`,
			);
			if (aFeil.length) krav.a = false;
		}

		// ---------- (b) RLS: A ser ikke B, spoof avvises, anon avvises ----------
		{
			const bFeil = [];
			// Tilstand: A har produsent-favoritt (fra (a)); gi A produkt P1 igjen,
			// og B sin egen kontroll-favoritt P2.
			await klientA.from("favoritt").insert({ produkt_id: P1.id });
			const insB = await klientB.from("favoritt").insert({ produkt_id: P2.id });
			if (insB.error) bFeil.push(`B insert: ${insB.error.message}`);

			const lesB = await klientB
				.from("favoritt")
				.select("produkt_id, produsent_id, bruker_id");
			const raderB = lesB.data || [];
			if (raderB.length !== 1)
				bFeil.push(`B ser ${raderB.length} rader (forventet kun egen 1) `);
			if (raderB.some((r) => r.produkt_id === P1.id))
				bFeil.push("B ser A sin produkt-favoritt (RLS-lekkasje)");
			const lesA = await klientA.from("favoritt").select("produkt_id");
			if ((lesA.data || []).some((r) => r.produkt_id === P2.id))
				bFeil.push("A ser B sin favoritt (RLS-lekkasje)");

			// B sin SSR-side viser IKKE A sitt valgte parti.
			const sideB = await hentMedJar(base, "/min-side/favoritter", jarB);
			if (utenScript(sideB.html).includes(`/vare/${valgtP1.id}`))
				bFeil.push("B sin side viser A sitt varekort (RLS-lekkasje i SSR)");

			// Spoof: B forsøker å skrive favoritt SOM A (bruker_id=A). Kolonne-
			// granulær insert-grant (0027 Del C) skal avvise før with check.
			const brukerA = await klientA.from("bruker").select("id").limit(1);
			const brukerAId = brukerA.data && brukerA.data[0] && brukerA.data[0].id;
			if (!brukerAId) {
				bFeil.push("fant ikke A sin bruker-id (bruker_select_self)");
			} else {
				const spoof = await klientB
					.from("favoritt")
					.insert({ produkt_id: P3.id, bruker_id: brukerAId });
				if (!spoof.error)
					bFeil.push("B kunne skrive favoritt med bruker_id=A (spoof!)");
				const aEtterSpoof = await klientA.from("favoritt").select("produkt_id");
				if ((aEtterSpoof.data || []).some((r) => r.produkt_id === P3.id))
					bFeil.push("spoof-raden landet hos A");
			}

			// Anon: ingen tilgang (grants trukket — fravær av rader er ikke nok).
			const anonLes = await anon.from("favoritt").select("id");
			if (!anonLes.error && (anonLes.data || []).length > 0)
				bFeil.push("anon kan lese favoritt-rader");
			const anonIns = await anon.from("favoritt").insert({ produkt_id: P1.id });
			if (!anonIns.error) bFeil.push("anon kunne skrive favoritt");

			logg(
				"RUNTIME",
				bFeil.length === 0,
				"(b) RLS: kun egne favoritter (kryss A/B + spoof + anon)",
				bFeil.length
					? bFeil.join(" | ")
					: "B ser kun egen rad (kontroll 1 rad), A/B kryss-lesning gir 0, B sin SSR-side uten A-data, bruker_id-spoof avvist, anon avvist",
			);
			if (bFeil.length) krav.b = false;
		}

		// ---------- (c) legg alle tilgjengelige i kurv (telt mot DB-rader) ----------
		{
			const cFeil = [];
			// Testprodukt U (B/produsent) med ETT parti, kjøpbar mengde 0.
			const prodB = await klientB
				.from("produsent")
				.select("id")
				.order("navn")
				.limit(1);
			const produsentBId = prodB.data && prodB.data[0] && prodB.data[0].id;
			let testProduktId = null;
			let testPartiId = null;
			if (!produsentBId) {
				cFeil.push("B har ingen produsent-rad (er DB seedet?)");
			} else {
				const nyProd = await klientB
					.from("produkt")
					.insert({
						produsent_id: produsentBId,
						navn: TESTPRODUKT_NAVN,
						kategori: "gronnsaker",
						enhet: "stk",
					})
					.select("id")
					.single();
				if (nyProd.error) {
					cFeil.push(`testprodukt: ${nyProd.error.message}`);
				} else {
					testProduktId = nyProd.data.id;
					const nyParti = await klientB
						.from("parti")
						.insert({
							produkt_id: testProduktId,
							kvalitetsklasse: "1_kurant",
							mengde_tilgjengelig: 0,
							selger_av_rekord: "produsent",
							sporings_id: `${TESTMERKE}${Date.now()}`,
							status: "pakket",
							pris_grunnlag: 1,
						})
						.select("id")
						.single();
					if (nyParti.error) cFeil.push(`testparti: ${nyParti.error.message}`);
					else testPartiId = nyParti.data.id;
				}
			}
			// Kontroll: testpartiet er UTENFOR katalog-RLS (0006) = utilgjengelig.
			if (testPartiId) {
				const anonSer = await anon
					.from("parti")
					.select("id")
					.eq("id", testPartiId);
				if ((anonSer.data || []).length !== 0)
					cFeil.push(
						"testpartiet er synlig i anon-katalogen (skulle vært utilgjengelig)",
					);
			}

			// A sine favoritter for kurv-fyllet: P1 (har fra (b)) + P3 + U.
			await klientA.from("favoritt").insert({ produkt_id: P3.id });
			if (testProduktId)
				await klientA.from("favoritt").insert({ produkt_id: testProduktId });

			// Kurv FØR (DB-rader).
			const kurvFørRes = await klientA
				.from("kurv")
				.select("id, linjer")
				.eq("status", "åpen");
			const kartFør = linjerSomKart(kurvFørRes.data);

			// POST med A-jar (webets egen rute).
			const post = await postSkjema(
				base,
				"/min-side/favoritter/legg-i-kurv",
				{},
				jarA,
			);
			const loc = post.location || "";
			if (post.status !== 303 || !loc.includes("/min-side/favoritter"))
				cFeil.push(`POST → status=${post.status} location=${loc}`);
			if (!/[?&]lagt=2\b/.test(loc) || !/[?&]utilgjengelig=1\b/.test(loc))
				cFeil.push(`forventet ?lagt=2&utilgjengelig=1, fikk ${loc}`);

			// Kurv ETTER (DB-rader) — delta er beviset.
			const kurvEtterRes = await klientA
				.from("kurv")
				.select("id, linjer")
				.eq("status", "åpen");
			const kartEtter = linjerSomKart(kurvEtterRes.data);
			const delta = new Map();
			for (const [id, mengde] of kartEtter) {
				const diff = mengde - (kartFør.get(id) || 0);
				if (diff !== 0) delta.set(id, diff);
			}
			const forventet = new Map([
				[valgtP1.id, 1],
				[valgtP3.id, 1],
			]);
			for (const [id, diff] of forventet) {
				if (delta.get(id) !== diff)
					cFeil.push(
						`kurv-delta for valgt parti ${id.slice(0, 8)}…: ${delta.get(id) || 0} != ${diff}`,
					);
			}
			for (const [id] of delta) {
				if (!forventet.has(id))
					cFeil.push(`uventet parti i kurv-delta: ${id.slice(0, 8)}…`);
			}
			// Det utilgjengelige partiet er IKKE i kurven i det hele tatt.
			if (testPartiId && kartEtter.has(testPartiId))
				cFeil.push("utilgjengelig testparti havnet i kurven!");
			// Alle delta-partier er i DB-settet av tilgjengelige (katalog-def).
			const tilgjengeligeIds = new Set(
				(partiRes.data || []).filter(erTilgjengelig).map((p) => p.id),
			);
			for (const [id] of delta) {
				if (!tilgjengeligeIds.has(id))
					cFeil.push(
						`kurv-parti ${id.slice(0, 8)}… er ikke i tilgjengelig-settet`,
					);
			}

			logg(
				"RUNTIME",
				cFeil.length === 0,
				"(c) «legg alle» legger KUN tilgjengelige partier i DB-kurven",
				cFeil.length
					? cFeil.join(" | ")
					: `303 ?lagt=2&utilgjengelig=1; kurv-delta == {${valgtP1.id.slice(0, 8)}…: +1, ${valgtP3.id.slice(0, 8)}…: +1}; utilgjengelig testparti ikke i kurven; alle kurv-partier i katalogens tilgjengelig-sett`,
			);
			if (cFeil.length) krav.c = false;

			// ---------- (d) uinnlogget ----------
			{
				const dFeil = [];
				const side = await hentMedJar(base, "/min-side/favoritter", null);
				const html = utenScript(side.html);
				if (side.status !== 200) dFeil.push(`GET uinnlogget → ${side.status}`);
				if (!/Logg inn/.test(html))
					dFeil.push("innloggingstilstand mangler «Logg inn»");
				if (html.includes("Legg alle tilgjengelige i kurv"))
					dFeil.push("uinnlogget side viser kurv-knappen");
				if (html.includes(`/vare/${valgtP1.id}`))
					dFeil.push("uinnlogget side viser favorittdata");

				const kurvFørAnon = linjerSomKart(
					(await klientA.from("kurv").select("id, linjer").eq("status", "åpen"))
						.data,
				);
				const postAnon = await postSkjema(
					base,
					"/min-side/favoritter/legg-i-kurv",
					{},
					null,
				);
				if (postAnon.status !== 303 || !postAnon.location.includes("/login"))
					dFeil.push(
						`uinnlogget POST → status=${postAnon.status} location=${postAnon.location} (forventet 303 /login)`,
					);
				const kurvEtterAnon = linjerSomKart(
					(await klientA.from("kurv").select("id, linjer").eq("status", "åpen"))
						.data,
				);
				let endret = kurvFørAnon.size !== kurvEtterAnon.size;
				for (const [id, m] of kurvEtterAnon)
					if (kurvFørAnon.get(id) !== m) endret = true;
				if (endret) dFeil.push("uinnlogget POST endret kurven");

				logg(
					"RUNTIME",
					dFeil.length === 0,
					"(d) uinnlogget: innloggingstilstand + POST avvist uten kurv-endring",
					dFeil.length
						? dFeil.join(" | ")
						: "GET viser «Logg inn» uten favorittdata/kurv-knapp; POST → 303 /login; kurv uendret",
				);
				if (dFeil.length) krav.d = false;
			}
		}

		// ---------- post-opprydding ----------
		await ryddFavoritter(klientA);
		await ryddFavoritter(klientB);
		await ryddKurver(klientA);
		await ryddTestdata(klientB);
	} finally {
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
		`\n[verify-WEB-T22] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T22] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
