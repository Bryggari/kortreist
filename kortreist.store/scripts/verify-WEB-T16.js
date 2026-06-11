#!/usr/bin/env node
/**
 * verify-WEB-T16.js — selv-verifisering for WEB-T16 (registrer parti +
 * pakk→signer Hendelse A fra web, kanon §4 RETTET v2 / §6.2 / §14-R1).
 * Kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Ingen
 * nøkler/tokens/passord i output. Auth-/cookie-/token-mønsteret er gjenbrukt
 * fra verify-WEB-T14/T15; rollback-mønsteret (count-snapshots rundt indusert
 * feil) fra byggepakke-sporets verify-T05.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  gating holder: uinnlogget GET /portal/parti/ny → 3xx /login;
 *      uinnlogget POST ./signer (gyldige felter) → 303 /login; innlogget
 *      forbruker (kari) får «Ingen tilgang» uten skjema.
 *  (b) RUNTIME  foto-først produktopprett: ole (Huseby Gård) ser skjemaet
 *      med bilde-URL-feltet FØR navnefeltet i opprett-skjemaet; POST
 *      ./produkt → 303 ?produkt=<uuid>; DB-raden eies av oles produsent;
 *      retur-siden preselekterer det nye produktet.
 *  (c) RUNTIME  normal signer fra web: POST ./signer (mengde med norsk
 *      komma) → 303 ?kvittering=<parti_id>; databasen har ALLE artefaktene
 *      fra Hendelse A: parti (status=pakket, sporings_id kr-<32hex>) +
 *      sporingspost (sekvens 1, hendelse pakket, qr_ref=sporings_id) +
 *      merking (navn/produsent på partiet, opphav null for grønnsaker) +
 *      HACCP (temp_sone, signatur) + salgsbilag-MAL (er_mal=true, utsteder
 *      produsent, mva_sats 0.15); kvitteringssiden viser alle 5 artefaktene
 *      med ID-er; count-delta er nøyaktig +1 per tabell. Kari kan IKKE lese
 *      kvitteringen (eier-RLS).
 *  (d) RUNTIME  indusert feil → FULL rollback (E3): count-snapshot av
 *      parti/sporingspost/haccp/salgsbilag, deretter fire induserte feil —
 *      (1) RPC v1 p_test_indusert_feil='etter_sporingspost' (test-hook
 *      0004), (2) v1 'etter_haccp', (3) v2 med ugyldig klasse 'X' som
 *      feiler i SISTE ledd (UPDATE etter alle fire inserts, 0011:34-37 mot
 *      parti_kvalitetsklasse_check 0009), (4) via web-ruta: kari POST-er
 *      oles produkt → feil=eier, og ole POST-er negativ mengde →
 *      feil=verdier. INGEN artefakter persistert: counts uendret.
 *      RPC-kallene gjøres med access-token fra webets egne sesjonscookies +
 *      anon-nøkkel (samme klientstack som web).
 *  (e) RUNTIME  QR deterministisk (§14-R1): kvitteringens QR-URL ==
 *      'https://kortreist.app/sporing/' + sporings_id (fasit fra DB); to
 *      GET-er av kvitteringen gir identisk QR-URL; direkte RPC-kall
 *      returnerer qr_url som matcher sporings_id-avledningen.
 *  (r) RUNTIME  opprydding: testdata (produkt navn VERIFY-T16-%) slettes
 *      pre- og post-kjøring; counts tilbake til baseline — DB i seed-tilstand.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T16.js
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

// Testbruker-passord: env-overstyring (gitignored .env/.env.local) foran
// lokal-fixturen — verdien logges ALDRI.
const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

const PRODUSENT = "ole@bonde.no"; // Huseby Gård (seed)
const FORBRUKER = "kari@kunde.no"; // kun forbruker-rolle (seed)
const PRODUKT_NAVN = "VERIFY-T16-Gulrot"; // LIKE 'VERIFY-T16-%' i opprydding
const SIGNATUR = "Ole Verify T16";
const QR_PREFIKS = "https://kortreist.app/sporing/"; // 0004:179 (§14-R1)
const SPORINGS_REGEX = /^kr-[0-9a-f]{32}$/;
const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
		"[verify-WEB-T16] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

// ------------------------------------------------------------------
// Cookie-jar + token (gjenbrukt fra verify-WEB-T04/T14/T15)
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

async function postSkjema(base, sti, felter, jar) {
	// felter: array av [navn, verdi]-par.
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

/** Strip <script>…</script> + React-tekstnode-kommentarer (<!-- -->) —
 *  det som er igjen er ren SSR-HTML med sammenhengende tekst. */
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
	const token = hentAccessToken(jar);
	if (!token) throw new Error(`${etikett}: fant ikke access-token i cookies`);
	return { jar, token };
}

function lagTokenKlient(apiUrl, anonNøkkel, accessToken) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
		global: accessToken
			? { headers: { Authorization: `Bearer ${accessToken}` } }
			: {},
	});
}

/** Lokasjon → pathname+query relativt base (Location kan være absolutt). */
function relativLokasjon(location, base) {
	const u = new URL(location, base);
	return u.pathname + u.search;
}

// ------------------------------------------------------------------
// DB-helpers (LOKAL_DB_URL, postgres er tabelleier → forbi RLS; KUN
// opprydding/assertions — selve flyten kjører gjennom webserveren)
// ------------------------------------------------------------------
async function tellArtefakter(pg) {
	const r = await pg.query(
		`select
		   (select count(*) from public.parti)        as parti,
		   (select count(*) from public.sporingspost) as sporingspost,
		   (select count(*) from public.haccp)        as haccp,
		   (select count(*) from public.salgsbilag)   as salgsbilag`,
	);
	const rad = r.rows[0];
	return {
		parti: Number(rad.parti),
		sporingspost: Number(rad.sporingspost),
		haccp: Number(rad.haccp),
		salgsbilag: Number(rad.salgsbilag),
	};
}

function likeCounts(a, b) {
	return (
		a.parti === b.parti &&
		a.sporingspost === b.sporingspost &&
		a.haccp === b.haccp &&
		a.salgsbilag === b.salgsbilag
	);
}

function visCounts(c) {
	return `parti=${c.parti} sporingspost=${c.sporingspost} haccp=${c.haccp} salgsbilag=${c.salgsbilag}`;
}

async function ryddTestdata(pg) {
	// sporingspost har on delete RESTRICT (0001) → slettes først;
	// haccp/salgsbilag cascades når partiet slettes (0001/0004).
	await pg.query(
		`delete from public.sporingspost where parti_id in (
		   select pa.id from public.parti pa
		   join public.produkt pr on pr.id = pa.produkt_id
		   where pr.navn like 'VERIFY-T16-%')`,
	);
	await pg.query(
		`delete from public.parti where produkt_id in (
		   select id from public.produkt where navn like 'VERIFY-T16-%')`,
	);
	await pg.query(`delete from public.produkt where navn like 'VERIFY-T16-%'`);
}

async function produsentForEpost(pg, epost) {
	const r = await pg.query(
		`select ps.id, ps.navn from public.produsent ps
		  join public.bruker b on b.id = ps.bruker_id
		  join auth.users u on u.id = b.auth_user_id
		 where u.email = $1
		 order by ps.navn limit 1`,
		[epost],
	);
	if (r.rows.length !== 1) throw new Error(`fant ikke produsent for ${epost}`);
	return r.rows[0];
}

async function artefakterForParti(pg, partiId) {
	const parti = await pg.query(
		`select pa.id, pa.status, pa.kvalitetsklasse,
		        pa.mengde_tilgjengelig::text as mengde,
		        pa.pris_grunnlag::text as pris,
		        pa.sporings_id, pa.holdbarhet::text as holdbarhet,
		        pa.merking_navn, pa.merking_produsent, pa.merking_opphav,
		        pr.navn as produkt_navn
		   from public.parti pa
		   join public.produkt pr on pr.id = pa.produkt_id
		  where pa.id = $1`,
		[partiId],
	);
	const spor = await pg.query(
		`select id, sekvens, hendelse, qr_ref from public.sporingspost
		  where parti_id = $1 order by sekvens`,
		[partiId],
	);
	const haccp = await pg.query(
		`select id, temp_sone, signatur from public.haccp where parti_id = $1`,
		[partiId],
	);
	const bilag = await pg.query(
		`select id, utsteder, er_mal, linjer from public.salgsbilag
		  where parti_id = $1`,
		[partiId],
	);
	return {
		parti: parti.rows[0] ?? null,
		sporingsposter: spor.rows,
		haccp: haccp.rows,
		bilag: bilag.rows,
	};
}

function datoOmDager(dager) {
	const d = new Date();
	d.setDate(d.getDate() + dager);
	return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------
// Hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const krav = { a: true, b: true, c: true, d: true, e: true, r: true };
	const feilAlle = () => {
		for (const k of Object.keys(krav)) krav[k] = false;
	};
	let webProsess = null;
	let pg = null;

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
		feilAlle();
		oppsummerOgAvslutt(krav);
		return;
	}
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg("RUNTIME", false, "lokal stack", "fant ikke anon-nøkkel i status");
		feilAlle();
		oppsummerOgAvslutt(krav);
		return;
	}
	const dbUrl = lesDbUrl();

	// ---------- DB + pre-opprydding (selvhelende) + baseline ----------
	let baseline = null;
	let huseby = null;
	try {
		const { Client } = require("pg");
		pg = new Client({ connectionString: dbUrl });
		await pg.connect();
		await ryddTestdata(pg);
		baseline = await tellArtefakter(pg);
		huseby = await produsentForEpost(pg, PRODUSENT);
		logg(
			"RUNTIME",
			true,
			"utgangstilstand",
			`ingen VERIFY-T16-rader; baseline ${visCounts(baseline)}; produsent «${huseby.navn}»`,
		);
	} catch (e) {
		logg("RUNTIME", false, "utgangstilstand", String(e.message || e));
		if (pg) await pg.end().catch(() => {});
		feilAlle();
		oppsummerOgAvslutt(krav);
		return;
	}

	// ---------- bygg + start web-serveren ----------
	const webEnv = {
		NEXT_PUBLIC_SUPABASE_URL: apiUrl,
		NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
	};
	const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
	if (bygg.kode !== 0) {
		logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
		await ryddOgAvslutt(pg, baseline, null, krav, true);
		return;
	}
	logg(
		"RUNTIME",
		true,
		"next build",
		"exit 0 (env fra lokal `supabase status`)",
	);

	const port = await ledigPort(4710, 4799);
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
		await ryddOgAvslutt(pg, baseline, webProsess, krav, true);
		return;
	}

	let produktId = null;
	let partiId = null;
	try {
		const holdbarhet = datoOmDager(30);

		// ---------- (a) gating ----------
		{
			const r = await hentMedJar(base, "/portal/parti/ny", null);
			const ok =
				r.status >= 300 &&
				r.status < 400 &&
				/\/login(\?|$)/.test(new URL(r.location, base).pathname);
			if (
				!logg(
					"RUNTIME",
					ok,
					"(a) uinnlogget GET /portal/parti/ny → redirect /login",
					`status=${r.status}, Location=${r.location || "(mangler)"}`,
				)
			)
				krav.a = false;

			const post = await postSkjema(
				base,
				"/portal/parti/ny/signer",
				[
					["produkt_id", "00000000-0000-4000-8000-000000000000"],
					["kvalitetsklasse", "1_kurant"],
					["mengde", "1"],
					["pris", "10"],
					["holdbarhet", holdbarhet],
					["temp_sone", "kjøl"],
					["signatur", ""],
				],
				null,
			);
			const postOk =
				post.status === 303 &&
				/\/login(\?|$)/.test(new URL(post.location, base).pathname);
			if (
				!logg(
					"RUNTIME",
					postOk,
					"(a) uinnlogget POST ./signer → 303 /login",
					`status=${post.status}, Location=${post.location || "(mangler)"}`,
				)
			)
				krav.a = false;
		}

		const kari = await loggInn(base, FORBRUKER, "kari");
		{
			const r = await hentMedJar(base, "/portal/parti/ny", kari.jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("Ingen tilgang"))
				feil.push("mangler «Ingen tilgang» for forbruker");
			if (/name="mengde"/.test(ssr))
				feil.push("LEKKASJE: signer-skjemaet rendres for forbruker");
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(a) innlogget forbruker (kari) avvises uten skjema",
					feil.length
						? feil.join(" | ")
						: "200 med «Ingen tilgang», ingen skjemafelter",
				)
			)
				krav.a = false;
		}

		// ---------- (b) foto-først produktopprett ----------
		const ole = await loggInn(base, PRODUSENT, "ole");
		logg(
			"RUNTIME",
			true,
			"web-login for ole (produsent) og kari (forbruker)",
			"303 uten feilkode; sesjonscookies satt (tokens logges aldri)",
		);
		{
			const r = await hentMedJar(base, "/portal/parti/ny", ole.jar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("Registrer parti"))
				feil.push("mangler «Registrer parti»-overskriften");
			const formStart = ssr.indexOf('action="/portal/parti/ny/produkt"');
			if (formStart === -1) {
				feil.push("mangler opprett-produkt-skjemaet");
			} else {
				const formSlutt = ssr.indexOf("</form>", formStart);
				const form = ssr.slice(formStart, formSlutt);
				const iBilde = form.indexOf('name="bilde_url"');
				const iNavn = form.indexOf('name="navn"');
				if (iBilde === -1) feil.push("mangler bilde_url-feltet (foto-først)");
				if (iNavn === -1) feil.push("mangler navnefeltet");
				if (iBilde !== -1 && iNavn !== -1 && iBilde > iNavn)
					feil.push("bilde-feltet kommer ETTER navnefeltet — ikke foto-først");
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) skjema rendres med foto-URL-felt før navnefeltet (foto-først)",
					feil.length
						? feil.join(" | ")
						: "200 med skjema; bilde_url før navn i opprett-skjemaet",
				)
			)
				krav.b = false;
		}
		{
			const bildeUrl = `${LOKAL_API_URL}/storage/v1/object/public/seed/verify-t16-illustrasjon.jpg`;
			const r = await postSkjema(
				base,
				"/portal/parti/ny/produkt",
				[
					["produsent_id", huseby.id],
					["bilde_url", bildeUrl],
					["navn", PRODUKT_NAVN],
					["kategori", "gronnsaker"],
					["enhet", "kg"],
					["beskrivelse", "Testprodukt for verify-WEB-T16."],
					// WEB-T40 (funn #19): allergen-stilling er obligatorisk ved
					// opprettelse — uten den avvises POST med feil=p_allergener.
					["allergen_status", "ingen"],
					["allergener", ""],
				],
				ole.jar,
			);
			const feil = [];
			const lok = r.status === 303 ? relativLokasjon(r.location, base) : "";
			const m = lok.match(/[?&]produkt=([0-9a-f-]{36})/i);
			if (r.status !== 303 || !m) {
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 → ?produkt=<uuid>)`,
				);
			} else {
				produktId = m[1];
				const rad = await pg.query(
					`select navn, kategori, enhet, bilde_url, produsent_id
					   from public.produkt where id = $1`,
					[produktId],
				);
				if (rad.rows.length !== 1) feil.push("produktraden finnes ikke i DB");
				else {
					const p = rad.rows[0];
					if (p.navn !== PRODUKT_NAVN) feil.push(`DB-navn "${p.navn}"`);
					if (p.kategori !== "gronnsaker") feil.push(`kategori ${p.kategori}`);
					if (p.enhet !== "kg") feil.push(`enhet ${p.enhet}`);
					if (p.bilde_url !== bildeUrl) feil.push("bilde_url ikke lagret");
					if (p.produsent_id !== huseby.id)
						feil.push("produktet eies ikke av oles produsent");
				}
				const side = await hentMedJar(base, lok, ole.jar);
				const ssr = utenScript(side.html);
				// React SSR rendrer attributtene i vilkårlig rekkefølge (checked=""
				// kan komme før value) — match tag-vis, ikke posisjonsvis.
				const radios = ssr.match(/<input[^>]*name="produkt_id"[^>]*>/g) ?? [];
				const valgt = radios.some(
					(tag) =>
						tag.includes(`value="${produktId}"`) && tag.includes("checked"),
				);
				if (!ssr.includes(PRODUKT_NAVN))
					feil.push("retur-siden viser ikke det nye produktet");
				if (!valgt)
					feil.push("det nye produktet er ikke preselektert i skjemaet");
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) POST ./produkt oppretter produkt (foto-først) og preselekterer det",
					feil.length
						? feil.join(" | ")
						: `303 → ?produkt=${produktId.slice(-8)}; DB-rad hos «${huseby.navn}» med bilde_url; radio preselektert`,
				)
			)
				krav.b = false;
		}

		// ---------- (c) normal signer fra web → 5 artefakter ----------
		let sporingsId = null;
		let kvitteringSti = null;
		{
			const førC = await tellArtefakter(pg);
			const r = await postSkjema(
				base,
				"/portal/parti/ny/signer",
				[
					["produkt_id", produktId ?? ""],
					["kvalitetsklasse", "2_ukurant"],
					["mengde", "12,5"], // norsk komma — normaliseres i ruta
					["pris", "49.5"],
					["holdbarhet", holdbarhet],
					["temp_sone", "kjøl"],
					["signatur", SIGNATUR],
				],
				ole.jar,
			);
			const feil = [];
			const lok = r.status === 303 ? relativLokasjon(r.location, base) : "";
			const m = lok.match(/[?&]kvittering=([0-9a-f-]{36})/i);
			if (r.status !== 303 || !m) {
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 → ?kvittering=<uuid>)`,
				);
			} else {
				partiId = m[1];
				kvitteringSti = lok;
				const a = await artefakterForParti(pg, partiId);
				if (!a.parti) feil.push("parti-raden finnes ikke");
				else {
					if (a.parti.status !== "pakket")
						feil.push(`status=${a.parti.status}`);
					if (a.parti.kvalitetsklasse !== "2_ukurant")
						feil.push(`klasse=${a.parti.kvalitetsklasse}`);
					if (Number(a.parti.mengde) !== 12.5)
						feil.push(`mengde=${a.parti.mengde} (komma-normalisering feilet?)`);
					if (Number(a.parti.pris) !== 49.5) feil.push(`pris=${a.parti.pris}`);
					if (a.parti.holdbarhet !== holdbarhet)
						feil.push(`holdbarhet=${a.parti.holdbarhet}`);
					if (!SPORINGS_REGEX.test(a.parti.sporings_id))
						feil.push(
							`sporings_id «${a.parti.sporings_id}» matcher ikke kr-<32hex>`,
						);
					sporingsId = a.parti.sporings_id;
					// Artefakt 3 — merking (på partiet, 0004 Del B/§5)
					if (a.parti.merking_navn !== PRODUKT_NAVN)
						feil.push(`merking_navn=${a.parti.merking_navn}`);
					if (a.parti.merking_produsent !== huseby.navn)
						feil.push(`merking_produsent=${a.parti.merking_produsent}`);
					if (a.parti.merking_opphav !== null)
						feil.push(
							"merking_opphav satt for grønnsaker (skal kun for kjøtt)",
						);
				}
				// Artefakt 2 — sporingspost
				if (a.sporingsposter.length !== 1) {
					feil.push(`${a.sporingsposter.length} sporingsposter (forventet 1)`);
				} else {
					const s = a.sporingsposter[0];
					// sekvens er bigint (0001) — pg returnerer den som streng.
					if (Number(s.sekvens) !== 1) feil.push(`sekvens=${s.sekvens}`);
					if (s.hendelse !== "pakket") feil.push(`hendelse=${s.hendelse}`);
					if (s.qr_ref !== sporingsId)
						feil.push(`qr_ref=${s.qr_ref} ≠ sporings_id`);
				}
				// Artefakt 4 — HACCP
				if (a.haccp.length !== 1) {
					feil.push(`${a.haccp.length} HACCP-poster (forventet 1)`);
				} else {
					if (a.haccp[0].temp_sone !== "kjøl")
						feil.push(`temp_sone=${a.haccp[0].temp_sone}`);
					if (a.haccp[0].signatur !== SIGNATUR)
						feil.push(`haccp-signatur=${a.haccp[0].signatur}`);
				}
				// Artefakt 5 — salgsbilag-MAL
				if (a.bilag.length !== 1) {
					feil.push(`${a.bilag.length} salgsbilag (forventet 1 mal)`);
				} else {
					const b = a.bilag[0];
					if (b.er_mal !== true) feil.push("salgsbilag er ikke mal");
					if (b.utsteder !== "produsent")
						feil.push(`utsteder=${b.utsteder} (selger_av_rekord=produsent)`);
					const linje = Array.isArray(b.linjer) ? b.linjer[0] : null;
					if (!linje || Number(linje.mva_sats) !== 0.15)
						feil.push(`mva_sats=${linje ? linje.mva_sats : "(mangler)"}`);
					if (!linje || Number(linje.mengde) !== 12.5)
						feil.push(`bilag-mengde=${linje ? linje.mengde : "(mangler)"}`);
				}
				const etterC = await tellArtefakter(pg);
				const delta = {
					parti: etterC.parti - førC.parti,
					sporingspost: etterC.sporingspost - førC.sporingspost,
					haccp: etterC.haccp - førC.haccp,
					salgsbilag: etterC.salgsbilag - førC.salgsbilag,
				};
				if (
					delta.parti !== 1 ||
					delta.sporingspost !== 1 ||
					delta.haccp !== 1 ||
					delta.salgsbilag !== 1
				)
					feil.push(`count-delta ${visCounts(delta)} (forventet +1 overalt)`);
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) normal signer fra web persisterer ALLE Hendelse A-artefaktene",
					feil.length
						? feil.join(" | ")
						: `parti+sporingspost(seq 1, qr_ref)+merking(navn/produsent)+HACCP(kjøl, signatur)+bilag-mal(er_mal, mva 0.15) i DB; delta +1 per tabell; sporings_id=${sporingsId}`,
				)
			)
				krav.c = false;
		}
		{
			const feil = [];
			if (!kvitteringSti) {
				feil.push("ingen kvitterings-URL fra (c)");
			} else {
				const r = await hentMedJar(base, kvitteringSti, ole.jar);
				const ssr = utenScript(r.html);
				if (r.status !== 200) feil.push(`status=${r.status}`);
				if (!ssr.includes("Hendelse A fullført"))
					feil.push("mangler «Hendelse A fullført»");
				if (!ssr.includes(sporingsId)) feil.push("mangler sporings_id");
				for (const seksjon of [
					"1. Parti",
					"2. Sporingspost",
					"3. Merking",
					"4. HACCP-loggpost",
					"5. Salgsbilag-mal",
				]) {
					if (!ssr.includes(seksjon))
						feil.push(`mangler seksjonen «${seksjon}»`);
				}
				const a = await artefakterForParti(pg, partiId);
				for (const [navn, id] of [
					["parti-ID", partiId],
					["sporingspost-ID", a.sporingsposter[0]?.id],
					["HACCP-ID", a.haccp[0]?.id],
					["salgsbilag-ID", a.bilag[0]?.id],
				]) {
					if (!id || !ssr.includes(id))
						feil.push(`kvitteringen viser ikke ${navn}`);
				}
				if (!ssr.includes(huseby.navn))
					feil.push("kvitteringen viser ikke merking-produsenten");
				// Eier-RLS: kari skal IKKE kunne lese kvitteringen.
				const kariR = await hentMedJar(base, kvitteringSti, kari.jar);
				const kariSsr = utenScript(kariR.html);
				if (!kariSsr.includes("Ingen tilgang") || kariSsr.includes(sporingsId))
					feil.push("forbruker (kari) kan lese kvitteringen — eier-RLS-brudd");
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) kvitteringssiden viser de 5 artefaktene med ID-er (eier-RLS)",
					feil.length
						? feil.join(" | ")
						: "alle 5 seksjoner + ID-er fra DB i SSR-HTML; kari avvises",
				)
			)
				krav.c = false;
		}

		// ---------- (d) indusert feil i ett ledd → FULL rollback (E3) ----------
		{
			const før = await tellArtefakter(pg);
			const klientOle = lagTokenKlient(apiUrl, anonNøkkel, ole.token);
			const feil = [];
			const rpcArgs = {
				p_produkt_id: produktId,
				p_kvalitetsklasse: "2_ukurant",
				p_mengde_tilgjengelig: 1,
				p_selger_av_rekord: "produsent",
				p_holdbarhet: holdbarhet,
				p_pris_grunnlag: 10,
				p_temp_sone: "kjøl",
			};

			// (1)+(2) test-hook i v1 (0004): etter sporingspost / etter HACCP.
			for (const ledd of ["etter_sporingspost", "etter_haccp"]) {
				const r = await klientOle.rpc("pakk_signer_hendelse_a", {
					...rpcArgs,
					p_test_indusert_feil: ledd,
				});
				if (!r.error || !/test_indusert_feil/i.test(r.error.message))
					feil.push(`indusert '${ledd}' feilet ikke som forventet`);
			}

			// (3) sent ledd i v2: ugyldig klasse passerer v1-mapping, alle fire
			// inserts skjer, og UPDATE-en i v2 (0011:34-37) bryter
			// parti_kvalitetsklasse_check (0009) → ALT skal rulles tilbake.
			{
				const r = await klientOle.rpc("pakk_signer_hendelse_a_v2", {
					...rpcArgs,
					p_kvalitetsklasse: "X",
				});
				if (!r.error || !/kvalitetsklasse|check/i.test(r.error.message))
					feil.push(
						`v2 sent-ledd-feil uteble (error=${r.error ? r.error.message.slice(0, 80) : "ingen"})`,
					);
			}

			// (4) via web-ruta: kari (ikke eier) → feil=eier; ole med negativ
			// mengde → feil=verdier. Ingen av dem skal persistere noe.
			{
				const r = await postSkjema(
					base,
					"/portal/parti/ny/signer",
					[
						["produkt_id", produktId],
						["kvalitetsklasse", "1_kurant"],
						["mengde", "1"],
						["pris", "10"],
						["holdbarhet", holdbarhet],
						["temp_sone", "kjøl"],
						["signatur", ""],
					],
					kari.jar,
				);
				if (r.status !== 303 || !r.location.includes("feil=eier"))
					feil.push(
						`kari-POST: status=${r.status}, Location=${r.location} (forventet 303 med feil=eier)`,
					);
				const r2 = await postSkjema(
					base,
					"/portal/parti/ny/signer",
					[
						["produkt_id", produktId],
						["kvalitetsklasse", "1_kurant"],
						["mengde", "-5"],
						["pris", "10"],
						["holdbarhet", holdbarhet],
						["temp_sone", "kjøl"],
						["signatur", ""],
					],
					ole.jar,
				);
				if (r2.status !== 303 || !r2.location.includes("feil=verdier"))
					feil.push(
						`negativ mengde: status=${r2.status}, Location=${r2.location} (forventet 303 med feil=verdier)`,
					);
			}

			const etter = await tellArtefakter(pg);
			if (!likeCounts(før, etter))
				feil.push(
					`RESIDUE etter induserte feil: før ${visCounts(før)} → etter ${visCounts(etter)}`,
				);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(d) indusert feil i ett ledd → INGEN artefakter persistert (full rollback)",
					feil.length
						? feil.join(" | ")
						: `etter_sporingspost + etter_haccp (test-hook 0004) + v2 sent-ledd (klasse X) + web-rute (eier/verdier): counts uendret ${visCounts(etter)}`,
				)
			)
				krav.d = false;
		}

		// ---------- (e) QR deterministisk (§14-R1) ----------
		{
			const feil = [];
			if (!sporingsId || !kvitteringSti) {
				feil.push("mangler sporings_id/kvittering fra (c)");
			} else {
				const forventet = QR_PREFIKS + sporingsId;
				const r1 = await hentMedJar(base, kvitteringSti, ole.jar);
				const r2 = await hentMedJar(base, kvitteringSti, ole.jar);
				const ssr1 = utenScript(r1.html);
				const ssr2 = utenScript(r2.html);
				if (!ssr1.includes(forventet))
					feil.push(`kvitteringen mangler forventet QR-URL ${forventet}`);
				const hent = (ssr) => {
					const m = ssr.match(
						/https:\/\/kortreist\.app\/sporing\/kr-[0-9a-f]{32}/,
					);
					return m ? m[0] : null;
				};
				const u1 = hent(ssr1);
				const u2 = hent(ssr2);
				if (!u1 || u1 !== u2)
					feil.push(`QR-URL ustabil mellom to GET-er (${u1} vs ${u2})`);
				if (u1 !== forventet)
					feil.push(`QR-URL ${u1} ≠ deterministisk avledning ${forventet}`);

				// Direkte RPC-kall: returnert qr_url skal være avledet av returnert
				// sporings_id — samme kontrakt som web-liben verifiserer.
				const klientOle = lagTokenKlient(apiUrl, anonNøkkel, ole.token);
				const r = await klientOle.rpc("pakk_signer_hendelse_a_v2", {
					p_produkt_id: produktId,
					p_kvalitetsklasse: "1_kurant",
					p_mengde_tilgjengelig: 2,
					p_selger_av_rekord: "produsent",
					p_holdbarhet: holdbarhet,
					p_pris_grunnlag: 20,
					p_temp_sone: "kjøl",
				});
				if (r.error || !r.data) {
					feil.push(
						`direkte RPC feilet: ${r.error ? r.error.message : "tomt svar"}`,
					);
				} else {
					const svar = r.data;
					if (!SPORINGS_REGEX.test(svar.sporings_id || ""))
						feil.push(`RPC sporings_id «${svar.sporings_id}» ugyldig format`);
					if (svar.qr_url !== QR_PREFIKS + svar.sporings_id)
						feil.push(
							`RPC qr_url ${svar.qr_url} ≠ ${QR_PREFIKS + svar.sporings_id}`,
						);
				}
			}
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(e) QR-URL deterministisk avledet av sporings_id",
					feil.length
						? feil.join(" | ")
						: `kvittering viser ${QR_PREFIKS}<sporings_id>, stabil over to GET-er; RPC-svarets qr_url matcher avledningen`,
				)
			)
				krav.e = false;
		}
	} catch (e) {
		logg("RUNTIME", false, "uventet feil i sjekkene", String(e.message || e));
		krav.a = krav.b = krav.c = krav.d = krav.e = false;
	}

	await ryddOgAvslutt(pg, baseline, webProsess, krav, false);
}

async function ryddOgAvslutt(pg, baseline, webProsess, krav, alleredeFeilet) {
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
			await ryddTestdata(pg);
			const etter = await tellArtefakter(pg);
			const rent = baseline ? likeCounts(baseline, etter) : false;
			if (
				!logg(
					"RUNTIME",
					rent,
					"(r) opprydding av testdata",
					rent
						? `VERIFY-T16-produkt + partier/artefakter slettet; counts tilbake til baseline ${visCounts(etter)} — DB i seed-tilstand`
						: `counts ${visCounts(etter)} ≠ baseline ${baseline ? visCounts(baseline) : "(ukjent)"} — sjekk manuelt`,
				)
			)
				krav.r = false;
		} catch (e) {
			logg(
				"RUNTIME",
				false,
				"(r) opprydding av testdata",
				String(e.message || e),
			);
			krav.r = false;
		}
		await pg.end().catch(() => {});
	}
	if (alleredeFeilet) {
		for (const k of Object.keys(krav)) if (k !== "r") krav[k] = false;
	}
	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T16 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
