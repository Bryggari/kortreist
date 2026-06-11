#!/usr/bin/env node
/**
 * verify-WEB-T42.js — selv-verifisering for WEB-T42 (produsent-egenerklæring
 * «næringsdrivende» i onboarding, juridisk funn #15 / angrl. § 9 a (1) b:
 * markedsplassen opplyser forbrukeren «om selgeren er næringsdrivende eller
 * ikke, på grunnlag av selgerens erklæring til tilbyderen»).
 *
 * Kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Ingen
 * nøkler/tokens/passord i output. Auth-/PRG-mønsteret er gjenbrukt fra
 * verify-WEB-T15; server-/katalogmønsteret fra verify-WEB-T05 (selvstartende
 * next build+start, gjenbruk via VERIFY_WEB_URL). Fasit for erklæringens
 * tekst/versjon leses fra packages/core/domene.ts (NAERINGSDRIVENDE_ERKLAERING)
 * — aldri hardkodet her, så verify ikke kan drive fra kilden.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (i)   RUNTIME  onboarding kan IKKE fullføres uten bekreftelse:
 *        - GET /portal/onboarding?orgnr=000000000 (kari, innlogget) viser
 *          egenerklæringen: kanonisk tekst, «Obligatorisk», tekstversjonen og
 *          required-markert checkbox name="naeringsdrivende".
 *        - POST /portal/onboarding/opprett UTEN naeringsdrivende (ellers
 *          gyldig: navn + kategorier egg/honning) → 303 med
 *          feil=naeringsdrivende; DB: INGEN produsent-rad og INGEN
 *          produsentrolle for kari (lest direkte fra Postgres).
 *  (ii)  RUNTIME  med bekreftelse logges erklæringen: POST med
 *        naeringsdrivende=on → 303 → ?ferdig=1; kari-raden i public.produsent
 *        har naeringsdrivende_erklaering = {bekreftet: true, tidsstempel
 *        (gyldig ISO innen testvinduet), tekstversjon = core-versjonen}.
 *        Raden VISES i loggen (rå data).
 *  (iii) RUNTIME  flagget er tilgjengelig for varekortet:
 *        - anon PostgREST mot produsent_katalog viser naeringsdrivende=true
 *          for kari-produsenten og =false for u-erklært seed-produsent.
 *        - viewet eksponerer IKKE rå naeringsdrivende_erklaering til anon
 *          (kolonnen finnes ikke i viewet → PostgREST-feil).
 *        - produktside-HTML (rå curl) for et parti fra en ERKLÆRT produsent
 *          (seed-produsent X gjøres erklært i DB før build) inneholder
 *          «Selges av {X} (næringsdrivende)»; katalogkortet for samme parti
 *          bærer også merkingen.
 *  (iv)  RUNTIME  seed-produsenter UTEN erklæring håndteres ærlig: produkt-
 *        side + katalogkort for parti fra u-erklært produsent Y viser
 *        «Selges av {Y}» UTEN «(næringsdrivende)» — regelen er: status-
 *        påstanden vises KUN på grunnlag av lagret egenerklæring (0028);
 *        uten erklæring ingen påstand (aldri falskt «næringsdrivende»).
 *
 *  Testdata ryddes alltid (pre + post): kari-produsenten slettes, rollen
 *  settes til {forbruker}, og ALLE naeringsdrivende_erklaering nullstilles
 *  (seed-tilstand for 0028-kolonnen — seed setter den aldri).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T42.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web");
const DOMENE_TS = path.join(ROT, "packages", "core", "domene.ts");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

// Testbruker-passord: env-overstyring (gitignored .env/.env.local) foran
// lokal-fixturen — verdien logges ALDRI.
const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const FORBRUKER = "kari@kunde.no"; // kun forbruker-rolle i seed (T15-mønsteret)
const TEST_NAVN = "Verify T42 Gård"; // manuelt navn — ingen Brreg-avhengighet i POST
const TEST_KATEGORIER = ["egg", "honning"]; // uten kjøtt/meieri → Mattilsynet-regelen uberørt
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
// Fasit: kanonisk erklæringstekst/-versjon fra core-kilden (aldri hardkodet)
// ------------------------------------------------------------------
function lesErklaeringFraKilden() {
	const kilde = fs.readFileSync(DOMENE_TS, "utf8");
	const blokk = kilde.match(
		/NAERINGSDRIVENDE_ERKLAERING\s*=\s*\{([\s\S]*?)\}\s*as const/,
	);
	if (!blokk) {
		throw new Error("fant ikke NAERINGSDRIVENDE_ERKLAERING i core/domene.ts");
	}
	const versjon = blokk[1].match(/versjon:\s*"([^"]+)"/);
	const tekst = blokk[1].match(/tekst:\s*"([^"]+)"/);
	if (!versjon || !tekst) {
		throw new Error("fant ikke versjon/tekst i NAERINGSDRIVENDE_ERKLAERING");
	}
	return { versjon: versjon[1], tekst: tekst[1] };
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
		"[verify-WEB-T42] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

// ------------------------------------------------------------------
// Cookie-jar + HTTP-hjelpere (gjenbrukt fra verify-WEB-T15)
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
	return {
		status: res.status,
		location: res.headers.get("location") || "",
		html: await res.text(),
	};
}

/** Strip <script>…</script> — det som er igjen er ren SSR-HTML. */
function utenScript(html) {
	return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

/** Normaliser bort Reacts SSR-kommentarskiller (<!-- -->) før tekstmatch. */
function utenKommentarer(html) {
	return html.replace(/<!--[\s\S]*?-->/g, "");
}

/** HTML-escape som React/JSX (for søk etter navn med &, ', " i SSR-HTML). */
function esc(s) {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#x27;");
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Varekort-blokker avgrenset til </article> (T05-mønsteret). */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

/** Hent varekortet (article-blokk) for et parti, på tvers av paginering. */
async function finnKatalogkort(base, partiId) {
	let sti = "/butikk";
	for (let side = 0; side < 30 && sti; side++) {
		const res = await hentMedJar(base, sti, null);
		if (res.status !== 200) return { feil: `GET ${sti} → ${res.status}` };
		const kort = lesVarekort(res.html).find((a) =>
			a.includes(`/vare/${partiId}`),
		);
		if (kort) return { kort };
		const neste = finnRelNext(res.html);
		sti = neste
			? new URL(neste, base).pathname + new URL(neste, base).search
			: null;
	}
	return { feil: `fant ikke varekort for parti ${partiId} i katalogen` };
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
	return jar;
}

// ------------------------------------------------------------------
// Anon PostgREST (samme flate som varekortets dataleser — aldri service-nøkkel)
// ------------------------------------------------------------------
async function anonRest(apiUrl, anonNøkkel, sti) {
	const res = await fetch(`${apiUrl}/rest/v1/${sti}`, {
		headers: {
			apikey: anonNøkkel,
			Authorization: `Bearer ${anonNøkkel}`,
			Accept: "application/json",
		},
		signal: AbortSignal.timeout(15000),
	});
	let data = null;
	try {
		data = await res.json();
	} catch {
		// ikke-JSON-svar håndteres av kallstedet via status
	}
	return { status: res.status, data };
}

// ------------------------------------------------------------------
// Testdata-tilstand via LOKAL_DB_URL (opprydding/assertions — selve flyten
// kjører gjennom webserveren med kari sine cookies)
// ------------------------------------------------------------------
async function kariBrukerId(pg) {
	const r = await pg.query(
		`select b.id from public.bruker b
		  join auth.users u on u.id = b.auth_user_id
		 where u.email = $1`,
		[FORBRUKER],
	);
	if (r.rows.length !== 1) throw new Error(`fant ikke bruker ${FORBRUKER}`);
	return r.rows[0].id;
}

async function ryddTestdata(pg, brukerId) {
	// kari har INGEN produsentprofil i seed → alle hennes rader er testdata.
	await pg.query("delete from public.produsent where bruker_id = $1", [
		brukerId,
	]);
	await pg.query(
		"update public.bruker set rolle = '{forbruker}' where id = $1",
		[brukerId],
	);
	// 0028-kolonnen settes ALDRI av seed — nullstilling = seed-tilstand
	// (selvhelende også etter avbrutte kjøringer som lot X stå erklært).
	await pg.query(
		"update public.produsent set naeringsdrivende_erklaering = null where naeringsdrivende_erklaering is not null",
	);
}

async function kariTilstand(pg, brukerId) {
	const prod = await pg.query(
		`select id, navn, orgnr, sted, mattilsynet_registrert,
		        kvalitetsklasse_tillatelser, reko_ring, status,
		        naeringsdrivende_erklaering
		   from public.produsent where bruker_id = $1`,
		[brukerId],
	);
	const rolle = await pg.query(
		"select rolle from public.bruker where id = $1",
		[brukerId],
	);
	return { produsenter: prod.rows, rolle: rolle.rows[0]?.rolle ?? [] };
}

/** To ulike produsenter med anon-synlig (pakket, ledig) parti og UTEN erklæring. */
async function velgTestProdusenter(pg) {
	const r = await pg.query(
		`select distinct on (pr.id) pr.id as produsent_id, pr.navn, p.id as parti_id
		   from public.parti p
		   join public.produkt pk on pk.id = p.produkt_id
		   join public.produsent pr on pr.id = pk.produsent_id
		  where p.status = 'pakket'
		    and (p.mengde_tilgjengelig - p.mengde_reservert) > 0
		    and pr.naeringsdrivende_erklaering is null
		  order by pr.id, p.id`,
	);
	if (r.rows.length < 2) {
		throw new Error(
			`trenger ≥2 produsenter med pakkede partier uten erklæring, fant ${r.rows.length} — kjør \`supabase db reset\``,
		);
	}
	const sortert = [...r.rows].sort((a, b) =>
		a.navn.localeCompare(b.navn, "nb"),
	);
	return { X: sortert[0], Y: sortert[1] };
}

async function hoved() {
	const krav = { i: true, ii: true, iii: true, iv: true };
	const testStartMs = Date.now();
	let webProsess = null;
	let pg = null;
	let brukerId = null;

	// ---------- fasit fra core-kilden ----------
	let erklaering;
	try {
		erklaering = lesErklaeringFraKilden();
		logg(
			"STATIC",
			true,
			"kanonisk erklæring lest fra packages/core/domene.ts",
			`versjon="${erklaering.versjon}", tekst="${erklaering.tekst.slice(0, 60)}…"`,
		);
	} catch (e) {
		logg(
			"STATIC",
			false,
			"kanonisk erklæring fra core",
			String(e.message || e),
		);
		oppsummerOgAvslutt({ i: false, ii: false, iii: false, iv: false });
		return;
	}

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
		oppsummerOgAvslutt({ i: false, ii: false, iii: false, iv: false });
		return;
	}
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg("RUNTIME", false, "lokal stack", "fant ikke anon-nøkkel i status");
		oppsummerOgAvslutt({ i: false, ii: false, iii: false, iv: false });
		return;
	}
	const dbUrl = lesDbUrl();

	// ---------- DB: pre-opprydding + velg X/Y + gjør X erklært ----------
	let X = null;
	let Y = null;
	try {
		const { Client } = require("pg");
		pg = new Client({ connectionString: dbUrl });
		await pg.connect();
		brukerId = await kariBrukerId(pg);
		await ryddTestdata(pg, brukerId);
		const start = await kariTilstand(pg, brukerId);
		if (start.produsenter.length !== 0 || start.rolle.includes("produsent")) {
			throw new Error("kari er ikke i seed-tilstand etter pre-opprydding");
		}
		({ X, Y } = await velgTestProdusenter(pg));
		// X gjøres erklært FØR next build (testdata — reverseres i opprydding):
		// dermed ser både build- og request-tids-rendring samme DB-sannhet.
		await pg.query(
			`update public.produsent
			    set naeringsdrivende_erklaering = jsonb_build_object(
			          'bekreftet', true,
			          'tidsstempel', $1::text,
			          'tekstversjon', $2::text)
			  where id = $3`,
			[new Date().toISOString(), erklaering.versjon, X.produsent_id],
		);
		logg(
			"RUNTIME",
			true,
			"utgangstilstand + testprodusenter",
			`kari i seed-tilstand; X (erklæres)="${X.navn}" parti=${X.parti_id.slice(0, 8)}…, Y (u-erklært)="${Y.navn}" parti=${Y.parti_id.slice(0, 8)}…`,
		);
	} catch (e) {
		logg("RUNTIME", false, "utgangstilstand", String(e.message || e));
		if (pg) await pg.end().catch(() => {});
		oppsummerOgAvslutt({ i: false, ii: false, iii: false, iv: false });
		return;
	}

	// ---------- web-server: gjenbruk (VERIFY_WEB_URL) eller build+start ------
	let base = process.env.VERIFY_WEB_URL || null;
	if (!base) {
		const webEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
		};
		const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
		if (bygg.kode !== 0) {
			logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
			await ryddOgAvslutt(pg, brukerId, null, {
				i: false,
				ii: false,
				iii: false,
				iv: false,
			});
			return;
		}
		logg(
			"RUNTIME",
			true,
			"next build",
			"exit 0 (env fra lokal `supabase status`)",
		);

		const port = await ledigPort(4710, 4799);
		base = `http://127.0.0.1:${port}`;
		const nextBin = path.join(
			ROT,
			"node_modules",
			"next",
			"dist",
			"bin",
			"next",
		);
		let serverLogg = "";
		webProsess = spawn(
			process.execPath,
			[nextBin, "start", "-p", String(port)],
			{
				cwd: WEB,
				env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
				detached: true,
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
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
			await ryddOgAvslutt(pg, brukerId, webProsess, {
				i: false,
				ii: false,
				iii: false,
				iv: false,
			});
			return;
		}
	} else {
		logg("RUNTIME", true, "gjenbruker server", base);
	}

	try {
		const kariJar = await loggInn(base, FORBRUKER, "kari");
		logg(
			"RUNTIME",
			true,
			"web-login for kari (kun forbruker-rolle)",
			"303 uten feilkode; sesjonscookies satt (tokens logges aldri)",
		);

		// ---------- (i) skjemaet viser obligatorisk egenerklæring ----------
		{
			// ?orgnr=000000000 → «ikke funnet»-fallback åpner skjemaet (ekte
			// Brreg-404, T15-mønsteret) uten å avhenge av et bestemt foretak.
			const r = await hentMedJar(
				base,
				"/portal/onboarding?orgnr=000000000",
				kariJar,
			);
			const ssr = utenKommentarer(utenScript(r.html));
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status} (forventet 200)`);
			if (
				!ssr.includes(esc(erklaering.tekst)) &&
				!ssr.includes(erklaering.tekst)
			)
				feil.push("kanonisk erklæringstekst mangler i SSR-HTML");
			if (!ssr.includes("Obligatorisk"))
				feil.push("mangler «Obligatorisk»-markeringen");
			if (!ssr.includes(erklaering.versjon))
				feil.push(`mangler tekstversjonen «${erklaering.versjon}»`);
			if (!ssr.includes("§ 9 a"))
				feil.push("mangler lovhjemmelen «§ 9 a» i forklaringen");
			const inputTag = (ssr.match(/<input[^>]*name="naeringsdrivende"[^>]*>/) ||
				[])[0];
			if (!inputTag) feil.push('mangler <input name="naeringsdrivende">');
			else if (!/\brequired\b/.test(inputTag))
				feil.push("naeringsdrivende-checkboxen er ikke required-markert");
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(i) onboarding-skjemaet viser obligatorisk egenerklæring",
					feil.length
						? feil.join(" | ")
						: `kanonisk tekst + «Obligatorisk» + versjon ${erklaering.versjon} + required-checkbox + § 9 a-forklaring`,
				)
			)
				krav.i = false;
		}

		// ---------- (i) POST uten bekreftelse → avvist, ingen rad/rolle -------
		{
			const feil = [];
			const r = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["orgnr", ""],
					["navn", TEST_NAVN],
					["sted", ""],
					["mattilsynet", "on"],
					...TEST_KATEGORIER.map((k) => ["kategori", k]),
				],
				kariJar,
			);
			if (r.status !== 303 || !r.location.includes("feil=naeringsdrivende"))
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 med feil=naeringsdrivende)`,
				);
			// Feilkoden vises ved feltet i skjemaet (PRG-runden).
			const tilbake = await hentMedJar(
				base,
				"/portal/onboarding?orgnr=000000000&feil=naeringsdrivende",
				kariJar,
			);
			const ssr = utenKommentarer(utenScript(tilbake.html));
			if (!ssr.includes("Du må bekrefte at virksomheten er næringsdrivende"))
				feil.push("inline-feilmeldingen for naeringsdrivende vises ikke");

			const etter = await kariTilstand(pg, brukerId);
			if (etter.produsenter.length !== 0)
				feil.push(
					`${etter.produsenter.length} produsent-rad(er) opprettet av avvist forsøk`,
				);
			if (etter.rolle.includes("produsent"))
				feil.push("avvist forsøk ga kari produsentrolle");
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(i) POST uten bekreftelse avvises — verken rad eller rolle",
					feil.length
						? feil.join(" | ")
						: "303 → feil=naeringsdrivende med inline-melding; DB: 0 produsent-rader, rolle uten 'produsent'",
				)
			)
				krav.i = false;
		}

		// ---------- (ii) POST med bekreftelse → logget erklæring i DB --------
		let kariProdusentId = null;
		{
			const feil = [];
			const r = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["orgnr", ""],
					["navn", TEST_NAVN],
					["sted", ""],
					["mattilsynet", "on"],
					["naeringsdrivende", "on"],
					...TEST_KATEGORIER.map((k) => ["kategori", k]),
				],
				kariJar,
			);
			if (r.status !== 303 || !r.location.includes("ferdig=1"))
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 → ?ferdig=1)`,
				);

			const tilstand = await kariTilstand(pg, brukerId);
			if (tilstand.produsenter.length !== 1) {
				feil.push(
					`forventet nøyaktig 1 produsent-rad for kari, fant ${tilstand.produsenter.length}`,
				);
			} else {
				const rad = tilstand.produsenter[0];
				kariProdusentId = rad.id;
				const e = rad.naeringsdrivende_erklaering;
				console.log(
					"    DB-rad (public.produsent, kari):",
					JSON.stringify(
						{
							id: rad.id,
							navn: rad.navn,
							status: rad.status,
							naeringsdrivende_erklaering: e,
						},
						null,
						2,
					).replace(/\n/g, "\n    "),
				);
				if (!e || typeof e !== "object")
					feil.push("naeringsdrivende_erklaering mangler/er ikke jsonb-objekt");
				else {
					if (e.bekreftet !== true)
						feil.push(`bekreftet=${e.bekreftet} ≠ true`);
					if (e.tekstversjon !== erklaering.versjon)
						feil.push(
							`tekstversjon "${e.tekstversjon}" ≠ core-versjon "${erklaering.versjon}"`,
						);
					const ts = Date.parse(e.tidsstempel || "");
					if (!Number.isFinite(ts))
						feil.push(`tidsstempel "${e.tidsstempel}" er ikke gyldig ISO-dato`);
					else if (ts < testStartMs - 60000 || ts > Date.now() + 60000)
						feil.push(
							`tidsstempel ${e.tidsstempel} utenfor testvinduet (start ${new Date(testStartMs).toISOString()})`,
						);
				}
				if (!tilstand.rolle.includes("produsent"))
					feil.push("bruker.rolle mangler 'produsent' etter gyldig onboarding");
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(ii) bekreftelsen logges med tidsstempel + tekstversjon i Postgres",
					feil.length
						? feil.join(" | ")
						: `303 → ?ferdig=1; raden over viser bekreftet=true, gyldig ISO-tidsstempel i testvinduet og tekstversjon=${erklaering.versjon}`,
				)
			)
				krav.ii = false;
		}

		// ---------- (iii) flagget tilgjengelig for varekortet ----------
		{
			const feil = [];
			// a) anon-spørring mot viewet: kari-produsenten = true.
			if (kariProdusentId) {
				const r = await anonRest(
					apiUrl,
					anonNøkkel,
					`produsent_katalog?id=eq.${kariProdusentId}&select=id,navn,naeringsdrivende`,
				);
				if (r.status !== 200 || !Array.isArray(r.data) || r.data.length !== 1)
					feil.push(
						`anon view-oppslag kari-produsent: status=${r.status}, rader=${Array.isArray(r.data) ? r.data.length : "?"}`,
					);
				else if (r.data[0].naeringsdrivende !== true)
					feil.push(
						`kari-produsentens flagg=${r.data[0].naeringsdrivende} ≠ true`,
					);
			} else {
				feil.push("hopper over view-oppslag — (ii) ga ingen produsent-id");
			}
			// b) u-erklært seed-produsent = false (aldri null/gjettet).
			{
				const r = await anonRest(
					apiUrl,
					anonNøkkel,
					`produsent_katalog?id=eq.${Y.produsent_id}&select=id,navn,naeringsdrivende`,
				);
				if (r.status !== 200 || !Array.isArray(r.data) || r.data.length !== 1)
					feil.push(`anon view-oppslag Y: status=${r.status}`);
				else if (r.data[0].naeringsdrivende !== false)
					feil.push(
						`u-erklært «${Y.navn}» har flagg=${r.data[0].naeringsdrivende} ≠ false`,
					);
			}
			// c) rå erklæring (tidsstempel) er IKKE eksponert i viewet.
			{
				const r = await anonRest(
					apiUrl,
					anonNøkkel,
					`produsent_katalog?select=naeringsdrivende_erklaering&limit=1`,
				);
				if (r.status === 200)
					feil.push(
						"viewet eksponerer rå naeringsdrivende_erklaering til anon (dataminimering brutt)",
					);
			}
			// d) produktside for parti fra ERKLÆRT produsent X (rå curl-HTML).
			// Kjøpspanelets dl: <dt>Selges av</dt><dd>{navn} (næringsdrivende)</dd>
			// — verdien er ÉN tekstnode i dd-en.
			{
				const r = await hentMedJar(base, `/vare/${X.parti_id}`, null);
				const ssr = utenKommentarer(utenScript(r.html));
				if (r.status !== 200) feil.push(`/vare/${X.parti_id} → ${r.status}`);
				else {
					if (!ssr.includes("Selges av</dt>"))
						feil.push("produktsiden mangler «Selges av»-raden i kjøpspanelet");
					if (!ssr.includes(`>${esc(X.navn)} (næringsdrivende)</dd>`))
						feil.push(
							`produktsiden mangler dd-verdien «${X.navn} (næringsdrivende)»`,
						);
				}
			}
			// e) katalogkortet for X-partiet bærer merkingen.
			{
				const res = await finnKatalogkort(base, X.parti_id);
				if (res.feil) feil.push(res.feil);
				else if (
					!res.kort.includes(`Selges av ${esc(X.navn)} (næringsdrivende)`)
				)
					feil.push(
						`katalogkortet for «${X.navn}» mangler «Selges av … (næringsdrivende)»`,
					);
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(iii) flagget når varekortet: anon-view + produktside + katalogkort",
					feil.length
						? feil.join(" | ")
						: `anon ser naeringsdrivende=true (kari) / false («${Y.navn}»), aldri rå erklæring; «Selges av ${X.navn} (næringsdrivende)» i rå HTML på /vare/${X.parti_id.slice(0, 8)}… og i katalogkortet`,
				)
			)
				krav.iii = false;
		}

		// ---------- (iv) u-erklært produsent: ærlig visning uten påstand ------
		{
			const feil = [];
			const forbudt = `${esc(Y.navn)} (næringsdrivende)`;
			{
				// Produktsiden: dd-verdien er KUN navnet (ingen status-påstand).
				const r = await hentMedJar(base, `/vare/${Y.parti_id}`, null);
				const ssr = utenKommentarer(utenScript(r.html));
				if (r.status !== 200) feil.push(`/vare/${Y.parti_id} → ${r.status}`);
				else {
					if (!ssr.includes("Selges av</dt>"))
						feil.push("produktsiden mangler «Selges av»-raden i kjøpspanelet");
					if (!ssr.includes(`>${esc(Y.navn)}</dd>`))
						feil.push(
							`produktsiden mangler dd-verdien «${Y.navn}» (uten påstand)`,
						);
					if (ssr.includes(forbudt))
						feil.push(
							`FALSK PÅSTAND: «${Y.navn} (næringsdrivende)» vises uten lagret erklæring`,
						);
				}
			}
			{
				// Katalogkortet: selgerlinjen er ÉN tekstnode «Selges av {navn}…».
				const forventetNøytral = `Selges av ${esc(Y.navn)}`;
				const res = await finnKatalogkort(base, Y.parti_id);
				if (res.feil) feil.push(res.feil);
				else {
					if (!res.kort.includes(forventetNøytral))
						feil.push(`katalogkortet mangler «Selges av ${Y.navn}»`);
					if (res.kort.includes(forbudt))
						feil.push(
							`FALSK PÅSTAND i katalogkortet for u-erklært «${Y.navn}»`,
						);
				}
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(iv) seed-produsent uten erklæring vises ærlig (ingen status-påstand)",
					feil.length
						? feil.join(" | ")
						: `regelen holder: «Selges av ${Y.navn}» UTEN «(næringsdrivende)» på produktside + katalogkort — påstanden krever lagret egenerklæring (0028)`,
				)
			)
				krav.iv = false;
		}
	} catch (e) {
		logg("RUNTIME", false, "uventet feil i sjekkene", String(e.message || e));
		krav.i = krav.ii = krav.iii = krav.iv = false;
	}

	await ryddOgAvslutt(pg, brukerId, webProsess, krav);
}

async function ryddOgAvslutt(pg, brukerId, webProsess, krav) {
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
			if (brukerId) {
				await ryddTestdata(pg, brukerId);
				const etter = await kariTilstand(pg, brukerId);
				const restErklaert = await pg.query(
					"select count(*)::int as n from public.produsent where naeringsdrivende_erklaering is not null",
				);
				const rent =
					etter.produsenter.length === 0 &&
					!etter.rolle.includes("produsent") &&
					restErklaert.rows[0].n === 0;
				logg(
					"RUNTIME",
					rent,
					"opprydding av testdata",
					rent
						? "kari-produsenten slettet, rollen tilbake til {forbruker}, alle erklæringer nullstilt — DB i seed-tilstand"
						: `gjenstår: ${etter.produsenter.length} produsent-rad(er), rolle=[${etter.rolle.join(",")}], ${restErklaert.rows[0].n} erklærte — sjekk manuelt`,
				);
			}
		} catch (e) {
			logg("RUNTIME", false, "opprydding av testdata", String(e.message || e));
		}
		await pg.end().catch(() => {});
	}
	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T42 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  (${k}): ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
