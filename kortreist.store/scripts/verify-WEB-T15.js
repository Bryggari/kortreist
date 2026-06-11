#!/usr/bin/env node
/**
 * verify-WEB-T15.js — selv-verifisering for WEB-T15 (bonde-onboarding på
 * /portal/onboarding: orgnr→Brreg, Mattilsynet + kategorier, REKO valgfritt).
 * Kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Ingen
 * nøkler/tokens/passord i output. Auth-mønsteret (cookie-jar, web-login) er
 * gjenbrukt fra verify-WEB-T04/T14.
 *
 * Brreg-testene er EKTE RUNTIME mot https://data.brreg.no — ingen mock.
 * Samme testmønster som byggepakke/scripts/verify-T04.js: kjent orgnr
 * 923609016 (finnes) og 000000000 (finnes ikke → 404). Scriptet henter selv
 * fasit fra Brreg (uavhengig referansekall) og sammenligner med sidens
 * SSR-HTML, så forventet navn/adresse er aldri hardkodet.
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (d) RUNTIME  tilgang til ruten: uinnlogget GET /portal/onboarding → 3xx
 *      mot /login; innlogget forbruker (kari, IKKE produsent) får 200 med
 *      onboarding-skjemaet — IKKE «Ingen tilgang» (T15-justering av vakten:
 *      her BLIR man produsent). Kontroll: kari på /portal får fortsatt
 *      «Ingen tilgang» (T14-gatingen i page holder etter layout-justeringen).
 *  (a) RUNTIME  Brreg-fyll: GET ?orgnr=923609016 → SSR-HTML inneholder navn
 *      og poststed fra referansekallet + «Hentet fra Brønnøysundregistrene»,
 *      og skjemaet bærer navnet videre i hidden-felt.
 *  (b) RUNTIME  404-fallback: GET ?orgnr=000000000 → «ble ikke funnet», UTEN
 *      gjetting (referansenavnet fra (a) og Brreg-merkelappen finnes ikke i
 *      HTML; manuelt navnefelt vises tomt). I tillegg: ?orgnr=abc → lokal
 *      formatfeil «9 sifre» uten skjema.
 *  (c) RUNTIME  profil-opprett via POST /portal/onboarding/opprett:
 *      - negative POST-er først (ingen kategori → feil=kategori; kjøtt uten
 *        Mattilsynet-flagg → feil=mattilsynet; uinnlogget → /login): INGEN
 *        produsentrad opprettes og kari får ALDRI produsentrolle av avviste
 *        forsøk.
 *      - suksess-POST (orgnr + Brreg-navn + mattilsynet=on + kategoriene
 *        egg/honning/kjott + reko_ring + naeringsdrivende=on — egenerklæringen
 *        ble obligatorisk i WEB-T42, angrl. § 9 a (1) b): 303 → ?ferdig=1; klar-steget viser
 *        «tittel og pris»; DB-raden har navn/orgnr/sted fra Brreg,
 *        mattilsynet_registrert=true, kvalitetsklasse_tillatelser =
 *        kategoriene (samme feltmapping som mobil-onboardingen) og
 *        reko_ring; bruker.rolle inneholder 'produsent'.
 *      Testdata slettes alltid (pre- og post-opprydding): kari-produsenten
 *      fjernes og rollen settes tilbake til {forbruker} — DB i seed-tilstand.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T15.js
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

const FORBRUKER = "kari@kunde.no"; // kun forbruker-rolle i seed
const ORGNR_FINNES = "923609016"; // kjent orgnr (verify-T04-mønsteret)
const ORGNR_MANGLER = "000000000"; // gir 404 i Enhetsregisteret
const BRREG_URL = "https://data.brreg.no/enhetsregisteret/api/enheter";
const TEST_REKO = "REKO Larvik (verify-T15)";
const TEST_KATEGORIER = ["egg", "honning", "kjott"]; // kjott → krever mattilsynet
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
		"[verify-WEB-T15] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

// ------------------------------------------------------------------
// Brreg-referansekall (EKTE API — fasit for hva siden skal vise)
// ------------------------------------------------------------------
async function brregReferanse(orgnr) {
	const res = await fetch(`${BRREG_URL}/${orgnr}`, {
		headers: { Accept: "application/json" },
		signal: AbortSignal.timeout(10000),
	});
	if (res.status === 404) return { status: 404 };
	if (!res.ok) throw new Error(`Brreg svarte ${res.status} for ${orgnr}`);
	const data = await res.json();
	return {
		status: 200,
		navn: (data.navn || "").trim(),
		poststed: data.forretningsadresse?.poststed || "",
	};
}

// ------------------------------------------------------------------
// Cookie-jar + HTTP-hjelpere (gjenbrukt fra verify-WEB-T04/T14)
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
	// felter: array av [navn, verdi]-par — tillater gjentatt `kategori`.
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

/** Verdi av <input ... name="X" ... value="..."> i SSR-HTML (JSX-entiteter dekodes). */
function inputVerdi(html, navn) {
	const m = html.match(
		new RegExp(`<input[^>]*name="${navn}"[^>]*value="([^"]*)"`),
	);
	if (!m) return null;
	return m[1]
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#x27;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");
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
// Testdata-tilstand via LOKAL_DB_URL (KUN opprydding/assertions — selve
// flyten kjører gjennom webserveren med kari sine cookies)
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
}

async function kariTilstand(pg, brukerId) {
	const prod = await pg.query(
		`select orgnr, navn, sted, mattilsynet_registrert,
		        kvalitetsklasse_tillatelser, reko_ring, status
		   from public.produsent where bruker_id = $1`,
		[brukerId],
	);
	const rolle = await pg.query(
		"select rolle from public.bruker where id = $1",
		[brukerId],
	);
	return { produsenter: prod.rows, rolle: rolle.rows[0]?.rolle ?? [] };
}

async function hoved() {
	const krav = { a: true, b: true, c: true, d: true };
	let webProsess = null;
	let pg = null;
	let brukerId = null;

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
		oppsummerOgAvslutt({ a: false, b: false, c: false, d: false });
		return;
	}
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg("RUNTIME", false, "lokal stack", "fant ikke anon-nøkkel i status");
		oppsummerOgAvslutt({ a: false, b: false, c: false, d: false });
		return;
	}
	const dbUrl = lesDbUrl();

	// ---------- Brreg-referanse (ekte API — fasit, aldri hardkodet navn) ----
	let fasit;
	try {
		fasit = await brregReferanse(ORGNR_FINNES);
		if (fasit.status !== 200 || !fasit.navn) {
			throw new Error(`uventet referansesvar for ${ORGNR_FINNES}`);
		}
		const miss = await brregReferanse(ORGNR_MANGLER);
		if (miss.status !== 404) {
			throw new Error(`${ORGNR_MANGLER} ga ikke 404 i Enhetsregisteret`);
		}
		logg(
			"RUNTIME",
			true,
			"Brreg-referansekall (ekte API, ingen mock)",
			`${ORGNR_FINNES} → navn="${fasit.navn}", poststed="${fasit.poststed}"; ${ORGNR_MANGLER} → 404`,
		);
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"Brreg-referansekall (ekte API, ingen mock)",
			`${String(e.message || e)} — krever nett-tilgang til data.brreg.no (verify-T04-forutsetningen)`,
		);
		oppsummerOgAvslutt({ a: false, b: false, c: false, d: false });
		return;
	}

	// ---------- DB-tilkobling + pre-opprydding (selvhelende) ----------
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
		logg(
			"RUNTIME",
			true,
			"utgangstilstand",
			"kari har 0 produsentprofiler og rolle uten 'produsent' (seed-tilstand)",
		);
	} catch (e) {
		logg("RUNTIME", false, "utgangstilstand", String(e.message || e));
		if (pg) await pg.end().catch(() => {});
		oppsummerOgAvslutt({ a: false, b: false, c: false, d: false });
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
		await ryddOgAvslutt(pg, brukerId, null, {
			a: false,
			b: false,
			c: false,
			d: false,
		});
		return;
	}
	logg(
		"RUNTIME",
		true,
		"next build",
		"exit 0 (env fra lokal `supabase status`)",
	);

	const port = await ledigPort(4610, 4699);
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
		await ryddOgAvslutt(pg, brukerId, webProsess, {
			a: false,
			b: false,
			c: false,
			d: false,
		});
		return;
	}

	try {
		// ---------- (d) tilgang til ruten ----------
		{
			const r = await hentMedJar(base, "/portal/onboarding", null);
			const ok =
				r.status >= 300 &&
				r.status < 400 &&
				/\/login(\?|$)/.test(new URL(r.location, base).pathname + "");
			if (
				!logg(
					"RUNTIME",
					ok,
					"(d) uinnlogget GET /portal/onboarding → redirect /login",
					`status=${r.status}, Location=${r.location || "(mangler)"}`,
				)
			)
				krav.d = false;
		}

		const kariJar = await loggInn(base, FORBRUKER, "kari");
		logg(
			"RUNTIME",
			true,
			"web-login for kari (kun forbruker-rolle)",
			"303 uten feilkode; sesjonscookies satt (tokens logges aldri)",
		);

		{
			const r = await hentMedJar(base, "/portal/onboarding", kariJar);
			const ssr = utenScript(r.html);
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status} (forventet 200)`);
			if (ssr.includes("Ingen tilgang"))
				feil.push(
					"forbruker avvises med «Ingen tilgang» — vakten slipper ikke inn",
				);
			if (!ssr.includes("Bli produsent"))
				feil.push("mangler onboarding-overskriften «Bli produsent»");
			if (!/name="orgnr"/.test(ssr)) feil.push("mangler orgnr-feltet");
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(d) innlogget forbruker slipper inn på onboarding",
					feil.length
						? feil.join(" | ")
						: "200 med «Bli produsent» + orgnr-skjema; ingen «Ingen tilgang»",
				)
			)
				krav.d = false;

			// Kontroll mot T14: dashboardet er FORTSATT stengt for forbruker.
			const dash = await hentMedJar(base, "/portal", kariJar);
			const dashSsr = utenScript(dash.html);
			const dashOk =
				dash.status === 200 &&
				dashSsr.includes("Ingen tilgang") &&
				!dashSsr.includes("Aktive partier");
			if (
				!logg(
					"RUNTIME",
					dashOk,
					"(d) /portal er fortsatt produsent-gatet for forbruker (T14 holder)",
					dashOk
						? "200 med «Ingen tilgang», ingen dashboard-seksjoner"
						: `status=${dash.status}; IngenTilgang=${dashSsr.includes("Ingen tilgang")}; AktivePartier-lekkasje=${dashSsr.includes("Aktive partier")}`,
				)
			)
				krav.d = false;
		}

		// ---------- (a) Brreg-fyll ----------
		let skjemaNavn = null;
		let skjemaSted = null;
		{
			const r = await hentMedJar(
				base,
				`/portal/onboarding?orgnr=${ORGNR_FINNES}`,
				kariJar,
			);
			const ssr = utenScript(r.html);
			skjemaNavn = inputVerdi(ssr, "navn");
			skjemaSted = inputVerdi(ssr, "sted");
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes(fasit.navn))
				feil.push(`mangler Brreg-navnet «${fasit.navn}» i SSR-HTML`);
			if (fasit.poststed && !ssr.includes(fasit.poststed))
				feil.push(`mangler poststed «${fasit.poststed}» fra Brreg`);
			if (!ssr.includes("Hentet fra Brønnøysundregistrene"))
				feil.push("mangler «Hentet fra Brønnøysundregistrene»-merkelappen");
			if (skjemaNavn !== fasit.navn)
				feil.push(
					`hidden navn-felt="${skjemaNavn}" ≠ Brreg-navn "${fasit.navn}"`,
				);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(a) gyldig orgnr fyller navn/adresse fra Brreg (ekte API)",
					feil.length
						? feil.join(" | ")
						: `SSR viser «${fasit.navn}» + «${fasit.poststed}» og bærer navnet i skjemaet`,
				)
			)
				krav.a = false;
		}

		// ---------- (b) 404-fallback uten gjetting ----------
		{
			const r = await hentMedJar(
				base,
				`/portal/onboarding?orgnr=${ORGNR_MANGLER}`,
				kariJar,
			);
			const ssr = utenScript(r.html);
			const manueltNavn = inputVerdi(ssr, "navn");
			const feil = [];
			if (r.status !== 200) feil.push(`status=${r.status}`);
			if (!ssr.includes("ble ikke funnet"))
				feil.push("mangler «ble ikke funnet»-meldingen");
			if (ssr.includes(fasit.navn))
				feil.push(
					`GJETTING: viser «${fasit.navn}» for et orgnr som ikke finnes`,
				);
			if (ssr.includes("Hentet fra Brønnøysundregistrene"))
				feil.push("GJETTING: Brreg-merkelappen vises ved 404");
			if (!/name="navn"/.test(ssr))
				feil.push("mangler manuelt navnefelt (fallback)");
			if (manueltNavn !== null && manueltNavn !== "")
				feil.push(`manuelt navnefelt er forhåndsutfylt («${manueltNavn}»)`);
			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(b) ukjent orgnr (404) gir «ikke funnet» uten å gjette",
					feil.length
						? feil.join(" | ")
						: "«ble ikke funnet» + tomt manuelt navnefelt; ingen Brreg-navn/-merkelapp",
				)
			)
				krav.b = false;

			// Lokal formatvalidering (sparer Brreg, samme regex som core).
			const r2 = await hentMedJar(
				base,
				"/portal/onboarding?orgnr=abc",
				kariJar,
			);
			const ssr2 = utenScript(r2.html);
			const ok2 =
				r2.status === 200 &&
				ssr2.includes("9 sifre") &&
				!ssr2.includes("Opprett produsentprofil");
			if (
				!logg(
					"RUNTIME",
					ok2,
					"(b) ugyldig format (abc) stoppes lokalt med «9 sifre»",
					ok2
						? "feilmelding uten videre skjema"
						: `status=${r2.status}; 9-sifre-melding=${ssr2.includes("9 sifre")}`,
				)
			)
				krav.b = false;
		}

		// ---------- (c) negative POST-er først (ingen rad, ingen rolle) -------
		{
			const feil = [];
			const utenKategori = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["orgnr", ORGNR_FINNES],
					["navn", fasit.navn],
					["mattilsynet", "on"],
				],
				kariJar,
			);
			if (
				utenKategori.status !== 303 ||
				!utenKategori.location.includes("feil=kategori")
			)
				feil.push(
					`uten kategori: status=${utenKategori.status}, Location=${utenKategori.location} (forventet 303 med feil=kategori)`,
				);

			const kjottUtenFlagg = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["orgnr", ORGNR_FINNES],
					["navn", fasit.navn],
					["kategori", "kjott"],
				],
				kariJar,
			);
			if (
				kjottUtenFlagg.status !== 303 ||
				!kjottUtenFlagg.location.includes("feil=mattilsynet")
			)
				feil.push(
					`kjøtt uten flagg: status=${kjottUtenFlagg.status}, Location=${kjottUtenFlagg.location} (forventet 303 med feil=mattilsynet)`,
				);

			const uinnlogget = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["navn", "X"],
					["kategori", "egg"],
				],
				null,
			);
			if (
				uinnlogget.status !== 303 ||
				!/\/login(\?|$)/.test(new URL(uinnlogget.location, base).pathname + "")
			)
				feil.push(
					`uinnlogget: status=${uinnlogget.status}, Location=${uinnlogget.location} (forventet 303 → /login)`,
				);

			const etter = await kariTilstand(pg, brukerId);
			if (etter.produsenter.length !== 0)
				feil.push(
					`${etter.produsenter.length} produsentrad(er) opprettet av avviste forsøk`,
				);
			if (etter.rolle.includes("produsent"))
				feil.push("avvist forsøk ga kari produsentrolle");

			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) avviste POST-er oppretter verken rad eller rolle",
					feil.length
						? feil.join(" | ")
						: "feil=kategori, feil=mattilsynet og uinnlogget→/login; DB uendret (0 rader, ingen produsentrolle)",
				)
			)
				krav.c = false;
		}

		// ---------- (c) suksess-POST → ferdig + DB-rad + rolle ----------
		{
			const feil = [];
			const r = await postSkjema(
				base,
				"/portal/onboarding/opprett",
				[
					["orgnr", ORGNR_FINNES],
					["navn", skjemaNavn ?? fasit.navn],
					["sted", skjemaSted ?? ""],
					["mattilsynet", "on"],
					// WEB-T42: egenerklæring næringsdrivende er obligatorisk
					// (uten den: 303 med feil=naeringsdrivende — dekkes av T42).
					["naeringsdrivende", "on"],
					...TEST_KATEGORIER.map((k) => ["kategori", k]),
					["reko_ring", TEST_REKO],
				],
				kariJar,
			);
			if (r.status !== 303 || !r.location.includes("ferdig=1"))
				feil.push(
					`status=${r.status}, Location=${r.location} (forventet 303 → ?ferdig=1)`,
				);

			const klar = await hentMedJar(
				base,
				"/portal/onboarding?ferdig=1",
				kariJar,
			);
			const klarSsr = utenScript(klar.html);
			if (klar.status !== 200) feil.push(`klar-steg status=${klar.status}`);
			if (!klarSsr.includes("Du er klar"))
				feil.push("klar-steget mangler «Du er klar»");
			if (!klarSsr.includes("tittel og pris"))
				feil.push("klar-steget mangler «minimum publisere = tittel og pris»");
			if (!klarSsr.includes("Registrer første parti"))
				feil.push("klar-steget mangler lenken til /portal/parti/ny");

			const tilstand = await kariTilstand(pg, brukerId);
			if (tilstand.produsenter.length !== 1) {
				feil.push(
					`forventet nøyaktig 1 produsentrad for kari, fant ${tilstand.produsenter.length}`,
				);
			} else {
				const rad = tilstand.produsenter[0];
				if (rad.navn !== fasit.navn)
					feil.push(`DB-navn "${rad.navn}" ≠ Brreg-navn "${fasit.navn}"`);
				if (rad.orgnr !== ORGNR_FINNES)
					feil.push(`DB-orgnr "${rad.orgnr}" ≠ ${ORGNR_FINNES}`);
				if (fasit.poststed && rad.sted !== fasit.poststed)
					feil.push(
						`DB-sted "${rad.sted}" ≠ Brreg-poststed "${fasit.poststed}"`,
					);
				if (rad.mattilsynet_registrert !== true)
					feil.push("mattilsynet_registrert er ikke true");
				const dbKat = [...(rad.kvalitetsklasse_tillatelser || [])].sort();
				if (dbKat.join(",") !== [...TEST_KATEGORIER].sort().join(","))
					feil.push(
						`kategorier i DB [${dbKat.join(",")}] ≠ valgte [${TEST_KATEGORIER.join(",")}]`,
					);
				if (rad.reko_ring !== TEST_REKO)
					feil.push(`reko_ring "${rad.reko_ring}" ≠ "${TEST_REKO}"`);
				if (rad.status !== "aktiv") feil.push(`status "${rad.status}" ≠ aktiv`);
			}
			if (!tilstand.rolle.includes("produsent"))
				feil.push("bruker.rolle mangler 'produsent' etter onboarding");

			if (
				!logg(
					"RUNTIME",
					feil.length === 0,
					"(c) produsentprofil opprettet med Mattilsynet-flagg + kategorier",
					feil.length
						? feil.join(" | ")
						: `303 → ?ferdig=1; klar-steg med «tittel og pris»; DB-rad: navn/orgnr/sted fra Brreg, mattilsynet=true, kategorier {${TEST_KATEGORIER.join(",")}} i kvalitetsklasse_tillatelser (mobil-feltmapping), reko_ring satt; rolle inkluderer 'produsent'`,
				)
			)
				krav.c = false;
		}
	} catch (e) {
		logg("RUNTIME", false, "uventet feil i sjekkene", String(e.message || e));
		krav.a = krav.b = krav.c = krav.d = false;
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
				const rent =
					etter.produsenter.length === 0 && !etter.rolle.includes("produsent");
				logg(
					"RUNTIME",
					rent,
					"opprydding av testdata",
					rent
						? "kari-produsenten slettet og rollen tilbake til {forbruker} — DB i seed-tilstand"
						: `gjenstår: ${etter.produsenter.length} produsentrad(er), rolle=[${etter.rolle.join(",")}] — sjekk manuelt`,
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
	console.log("\n=== WEB-T15 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
