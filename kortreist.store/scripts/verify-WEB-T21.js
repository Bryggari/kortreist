#!/usr/bin/env node
/**
 * verify-WEB-T21.js — selv-verifisering for WEB-T21 (min side: ordrehistorikk
 * + «kjøp igjen»). Evidenskrav E2: parsed datapunkt + kilde/utdrag per felt.
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler
 * hentes runtime fra `supabase status`; DB-fasit måles direkte i Postgres via
 * LOKAL_DB_URL fra .env.local (pg). Ingen nøkler/URL-er logges.
 *
 * Krav (ordre WEB-T21 — exit 0 KUN hvis alle passerer):
 *  (s)   STATISK  /min-side + /min-side/ordrer er Server Components mot DB
 *        under kjøpers RLS (lagSupabaseServerKlient, ingen "use client",
 *        ingen mutasjon i sidene); ordrelisten er B2C-låst (type='b2c') og
 *        lenker til /ordre/[id] (T13) + /min-side/favoritter (T22);
 *        lib/kjop-igjen.ts GJENBRUKER erTilgjengelig fra lib/favoritt
 *        (katalog-def 0006 — ikke duplisert regel) og kaller legg_i_kurv-
 *        RPC-en (0013) med ordrelinjens mengde; kjop-igjen-ruten har
 *        samme-opphavsvern + zod-validering + PRG (303).
 *  (i)   RUNTIME  RLS-isolasjon: bruker A (kari) ser NØYAKTIG sine egne
 *        b2c-ordrer i SSR-HTML (lenkesettet /ordre/<id> == DB-settet telt
 *        direkte i Postgres, nyeste først, med DB-beløp + statusetikett);
 *        bruker B (uten relasjon til A-ordren) ser INGEN av A sine ordrer —
 *        faktisk respons logges; /min-side viser sesjonens e-post og
 *        DB-antallet ordrer.
 *  (ii)  RUNTIME  reorder: betalt ordre med 2 varelinjer fra TO produsenter
 *        skapes via T12-flyten (P1×2 + P2×1); P2 gjøres utilgjengelig direkte
 *        i Postgres (mengde_reservert=mengde_tilgjengelig → kjøpbar 0;
 *        gjenopprettes etterpå); POST /min-side/ordrer/kjop-igjen → 303
 *        ?ordre=<id>&lagt=1&utsolgt=1; A sin DB-kurv-delta == NØYAKTIG
 *        {P1: +2} (ordrelinjens mengde, ikke 1), P2 IKKE i kurven; varselet
 *        («1 vare lagt i kurven … 1 vare er utsolgt og ble hoppet over»)
 *        synlig i script-strippet SSR-HTML; B sin POST på A-ordren avvises
 *        (feil=ukjent — RLS) uten kurv-endring hos B.
 *  (iii) RUNTIME  uinnlogget: /min-side og /min-side/ordrer viser ærlig
 *        innloggingstilstand uten ordredata; POST kjop-igjen uten sesjon →
 *        303 /login og A sin kurv er uendret.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T21.js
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
	AUTH_BRUKERE,
} = require("./lokal-forsokspersoner");

const KARI = "kari@kunde.no"; // forbruker A — kjøperen i flyten
const START_FRIST_MS = 90 * 1000;
const MENGDE_P1 = 2; // forblir tilgjengelig — beviser at ordrelinjens MENGDE brukes
const MENGDE_P2 = 1; // gjøres utilgjengelig i Postgres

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
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T13/T22)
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

async function postJson(base, sti, body, jar) {
	const res = await fetch(base + sti, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(jar && jar.kart.size ? { cookie: jar.header() } : {}),
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30000),
	});
	let json = null;
	try {
		json = await res.json();
	} catch {
		// ikke-JSON-svar — håndteres av kallerne
	}
	return { status: res.status, json };
}

/** GET uten å følge redirect — Location-headeren er beviset. */
async function hentRedirect(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
}

/** GET av en side (følger ikke redirect — status + body er evidensen). */
async function hentSide(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, body: await res.text() };
}

/** Strip <script>…</script> + React-kommentarnoder — ren SSR-tekst. */
function utenScript(html) {
	return html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<!--[\s\S]*?-->/g, "");
}

/** Unike /ordre/<uuid>-lenker i HTML (SSR-ankere, ikke RSC-payload). */
function lesOrdreLenker(html) {
	const treff = utenScript(html).match(
		/href="\/ordre\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/gi,
	);
	return new Set(
		(treff || []).map((t) => t.slice('href="/ordre/'.length, -1).toLowerCase()),
	);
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
// Postgres direkte (LOKAL_DB_URL fra .env.local) — fasit utenfor RLS.
// URL-en logges ALDRI; kun lokal vert tillates.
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

async function ryddKurver(klient) {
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

async function åpneKurver(klient) {
	const res = await klient
		.from("kurv")
		.select("id, linjer")
		.eq("status", "åpen");
	return res.error ? [] : res.data || [];
}

/** Slot-id for «i morgen kl. 16–18» — samme lokale datoform som lib/ordre. */
function morgendagensSlotId() {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}/16-18`;
}

/** Samme nb-NO-formatering som core/web/format.ts kronerDesimal. */
const krDesimal = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

// Statusetiketter slik /min-side/ordrer rendrer dem (T13-kundespråket).
const STATUS_ETIKETT = {
	opprettet: "Opprettet",
	reservert: "Reservert",
	betalt: "Betalt",
	plukket: "Plukket",
	levert: "Klar / på vei",
	bekreftet: "Bekreftet",
	kansellert: "Kansellert",
	refundert: "Refundert",
};

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const les = (rel) => {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			return null;
		}
		return fs.readFileSync(sti, "utf8");
	};
	// Negative mønstre måles på KODE, ikke kommentarer (docblocks får omtale
	// mønstrene — samme prinsipp som verify-WEB-T13 (s)).
	const utenKommentarer = (kilde) =>
		(kilde || "")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("\n")
			.map((l) => l.replace(/(^|\s)\/\/.*$/, "$1"))
			.join("\n");

	// /min-side — innlogget oversikt, lenker til ordrer + favoritter.
	const minSide = les("apps/web/src/app/min-side/page.tsx");
	if (minSide) {
		const kode = utenKommentarer(minSide);
		if (/^\s*"use client"/m.test(minSide))
			feil.push("min-side/page.tsx er klientkomponent (skal være SSR)");
		if (!/lagSupabaseServerKlient/.test(minSide))
			feil.push("min-side/page.tsx leser ikke via lagSupabaseServerKlient");
		if (!/\/min-side\/ordrer/.test(minSide))
			feil.push("min-side/page.tsx lenker ikke til /min-side/ordrer");
		if (!/\/min-side\/favoritter/.test(minSide))
			feil.push("min-side/page.tsx lenker ikke til /min-side/favoritter (T22)");
		if (!/Logg inn/.test(minSide))
			feil.push("min-side/page.tsx mangler uinnlogget-tilstand («Logg inn»)");
		if (/\.(update|insert|upsert|delete|rpc)\(/.test(kode))
			feil.push("min-side/page.tsx muterer tilstand — siden skal kun lese");
	}

	// /min-side/ordrer — ordreliste under RLS, B2C-låst, lenker til T13-siden.
	const ordrerSide = les("apps/web/src/app/min-side/ordrer/page.tsx");
	if (ordrerSide) {
		const kode = utenKommentarer(ordrerSide);
		if (/^\s*"use client"/m.test(ordrerSide))
			feil.push("ordrer/page.tsx er klientkomponent (skal være SSR mot DB)");
		if (!/lagSupabaseServerKlient/.test(ordrerSide))
			feil.push("ordrer/page.tsx leser ikke via lagSupabaseServerKlient");
		if (!/from\("ordre"\)/.test(ordrerSide))
			feil.push("ordrer/page.tsx leser ikke ordre-tabellen");
		if (!/eq\("type",\s*"b2c"\)/.test(ordrerSide))
			feil.push("ordrer/page.tsx er ikke B2C-låst (mangler .eq('type','b2c'))");
		if (!/\/ordre\/\$\{/.test(ordrerSide))
			feil.push("ordrer/page.tsx lenker ikke til /ordre/[id] (T13)");
		if (!/kjop-igjen/.test(ordrerSide))
			feil.push("ordrer/page.tsx mangler kjøp-igjen-skjemaet");
		if (!/Kjøp igjen/.test(ordrerSide))
			feil.push("ordrer/page.tsx mangler «Kjøp igjen»-knappen");
		if (!/Logg inn/.test(ordrerSide))
			feil.push("ordrer/page.tsx mangler uinnlogget-tilstand («Logg inn»)");
		if (/\.(update|insert|upsert|delete|rpc)\(/.test(kode))
			feil.push(
				"ordrer/page.tsx muterer tilstand (.update/.insert/.upsert/.delete/.rpc) — kun visning",
			);
		for (const status of Object.keys(STATUS_ETIKETT)) {
			if (!ordrerSide.includes(`${status}:`))
				feil.push(`ordrer/page.tsx mangler statusetikett for '${status}'`);
		}
	}

	// lib/kjop-igjen.ts — gjenbrukt tilgjengelig-regel + legg_i_kurv-RPC.
	const lib = les("apps/web/src/lib/kjop-igjen.ts");
	if (lib) {
		const kode = utenKommentarer(lib);
		if (
			!/import\s*\{[^}]*erTilgjengelig[^}]*\}\s*from\s*"@\/lib\/favoritt"/.test(
				lib,
			)
		)
			feil.push(
				"kjop-igjen.ts gjenbruker ikke erTilgjengelig fra lib/favoritt (katalog-def 0006)",
			);
		if (/===\s*['"]pakket['"]/.test(kode))
			feil.push(
				"kjop-igjen.ts duplinerer tilgjengelig-regelen (status==='pakket' i koden) i stedet for å gjenbruke erTilgjengelig",
			);
		if (!/rpc\("legg_i_kurv"/.test(lib))
			feil.push("kjop-igjen.ts kaller ikke legg_i_kurv-RPC-en (0013)");
		if (!/eq\("linjetype",\s*"vare"\)/.test(lib))
			feil.push("kjop-igjen.ts filtrerer ikke på linjetype='vare'");
		if (!/p_mengde:\s*mengde/.test(lib))
			feil.push("kjop-igjen.ts sender ikke ordrelinjens mengde til RPC-en");
	}

	// Route-handleren — T22-mønsteret: opphav + sesjon + zod + PRG 303.
	const rute = les("apps/web/src/app/min-side/ordrer/kjop-igjen/route.ts");
	if (rute) {
		if (!/sammeOpphav/.test(rute))
			feil.push("kjop-igjen/route.ts mangler samme-opphavsvernet");
		if (!/z\.uuid\(\)|z\.string\(\)\.uuid\(\)/.test(rute))
			feil.push("kjop-igjen/route.ts validerer ikke ordre-id med zod-UUID");
		if (!/kjopIgjen\(/.test(rute))
			feil.push("kjop-igjen/route.ts bruker ikke lib/kjop-igjen.ts");
		if (!/\/login/.test(rute))
			feil.push("kjop-igjen/route.ts sender ikke uinnloggede til /login");
		if (!/303/.test(rute))
			feil.push("kjop-igjen/route.ts svarer ikke 303 (PRG)");
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s) SSR under RLS, B2C-lås, T13/T22-lenker, gjenbrukt tilgjengelig-regel, legg_i_kurv-RPC, opphav+zod+PRG",
		feil.length
			? feil.join(" | ")
			: "min-side + ordrer er Server Components uten mutasjon; kjop-igjen.ts gjenbruker erTilgjengelig og legg_i_kurv med ordrelinjens mengde; ruten har opphavsvern, zod-UUID og 303",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s: true, i: true, ii: true, iii: true };
	let webProsess = null;
	let pg = null;
	let p2Original = null; // { id, mengde_reservert } — gjenopprettes alltid
	let kKari = null;

	krav.s = sjekkStatisk();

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
		oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false });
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
				oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false });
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
			oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false });
			return;
		}

		// ---------- login kari (A) via webets egen flyt ----------
		const jar = new CookieJar();
		const inn = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: KARI, passord: LOKAL_TEST_PASSORD },
			jar,
		);
		const token = hentAccessToken(jar);
		if (inn.status !== 303 || inn.location.includes("feil=") || !token) {
			logg(
				"RUNTIME",
				false,
				"web-login",
				`${KARI}: status=${inn.status} ${inn.location} token=${!!token}`,
			);
			oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false });
			return;
		}
		kKari = lagTokenKlient(apiUrl, anonNøkkel, token);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- P1/P2 fra TO produsenter (samme utvalg som T12/T13) ----------
		const katalog = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris_tekst, pa.hentested,
			        pr.navn as produkt_navn, pr.produsent_id, ps.navn as produsent_navn,
			        (pa.mengde_tilgjengelig - pa.mengde_reservert)::float as ledig
			   from public.parti pa
			   join public.produkt pr on pr.id = pa.produkt_id
			   join public.produsent ps on ps.id = pr.produsent_id
			  where pa.status = 'pakket' and pa.pris_grunnlag is not null
			    and pa.pris_grunnlag > 0
			  order by pr.navn, pa.id`,
		);
		const trygg = (s) => s && !/[&<>"']/.test(s);
		const kandidater = katalog.rows.filter(
			(r) => trygg(r.produkt_navn) && trygg(r.produsent_navn),
		);
		let P1 = null;
		let P2 = null;
		for (const r of kandidater) {
			if (!P1) {
				if (r.ledig >= 3) P1 = r;
				continue;
			}
			if (r.produsent_id !== P1.produsent_id && r.ledig >= 5) {
				P2 = r;
				break;
			}
		}
		if (!P1 || !P2) {
			logg(
				"RUNTIME",
				false,
				"katalog-forutsetning",
				"fant ikke to partier fra to produsenter (ledig ≥ 3/5) — er DB seedet?",
			);
			oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false });
			return;
		}
		// hentested der NULL (kassen krever hentested fra DB-raden) — idempotent.
		await pg.query(
			`update public.parti pa
			    set hentested = 'Gårdsbutikken, ' || ps.navn
			   from public.produkt pr
			   join public.produsent ps on ps.id = pr.produsent_id
			  where pr.id = pa.produkt_id
			    and pa.id = any($1::uuid[])
			    and pa.hentested is null`,
			[[P1.id, P2.id]],
		);
		const hentestedRes = await pg.query(
			`select hentested from public.parti where id = $1`,
			[P1.id],
		);
		P1.hentested = hentestedRes.rows[0].hentested;

		// ---------- betalt ordre via T12-flyten (P1×2 + P2×1) ----------
		const r1 = await kKari.rpc("legg_i_kurv", {
			p_parti_id: P1.id,
			p_mengde: MENGDE_P1,
		});
		const r2 = await kKari.rpc("legg_i_kurv", {
			p_parti_id: P2.id,
			p_mengde: MENGDE_P2,
		});
		const kurvId = r1.data && r1.data.kurv_id;
		if (r1.error || r2.error || !kurvId) {
			throw new Error(
				`legg_i_kurv: ${String((r1.error || r2.error || {}).message || "uten kurv_id")}`,
			);
		}
		for (const [partiId, mengde] of [
			[P1.id, MENGDE_P1],
			[P2.id, MENGDE_P2],
		]) {
			const res = await kKari.rpc("reserver_for_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: partiId,
				p_mengde: mengde,
			});
			if (res.error) throw new Error(`reserver_for_kurv: ${res.error.message}`);
		}
		const hentingValg = {
			leveringsvalg: "henting",
			hentested: P1.hentested,
			hente_slot: morgendagensSlotId(),
		};
		const utkast = await postJson(
			base,
			"/api/ordre",
			{
				navn: "Kari Verifikasjon",
				epost: KARI,
				telefon: "99887766",
				...hentingValg,
			},
			jar,
		);
		if (
			utkast.status !== 200 ||
			!utkast.json ||
			utkast.json.status !== "utkast_klart"
		) {
			throw new Error(
				`beginOrder: ${utkast.status} ${JSON.stringify(utkast.json || {}).slice(0, 200)}`,
			);
		}
		const start = await postJson(
			base,
			"/api/vipps/start",
			{ kurv_id: kurvId, rund_opp: true, ...hentingValg },
			jar,
		);
		if (start.status !== 200 || !start.json || !start.json.videre_url) {
			throw new Error(
				`/api/vipps/start: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 200)}`,
			);
		}
		const retur = await hentRedirect(
			new URL(start.json.videre_url, base).href,
			jar,
		);
		const mOrdre = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
		const ordreId = mOrdre ? mOrdre[1] : null;
		if (retur.status !== 303 || !ordreId) {
			throw new Error(`vipps-retur: ${retur.status} ${retur.location}`);
		}

		// ---------- DB-fasit (rå rader, E2) ----------
		const kariAuthUuid = AUTH_BRUKERE.find(
			(b) => b.nokkel === "kari",
		).auth_uuid;
		const dbOrdrer = (
			await pg.query(
				`select o.id, o.status, o.belop_brutto::text, o.opprettet
				   from public.ordre o
				   join public.kurv k on k.id = o.kurv_id
				   join public.bruker b on b.id = k.forbruker_id
				  where b.auth_user_id = $1 and o.type = 'b2c'
				  order by o.opprettet desc`,
				[kariAuthUuid],
			)
		).rows;
		const dbVareLinjer = (
			await pg.query(
				`select ol.parti_id, ol.mengde::text, ol.produsent_id
				   from public.ordrelinje ol
				  where ol.ordre_id = $1 and ol.linjetype = 'vare'
				  order by ol.opprettet`,
				[ordreId],
			)
		).rows;
		const nyOrdre = dbOrdrer.find((o) => o.id === ordreId);
		console.log(`[E2] DB-fasit:
  A (${KARI}) har ${dbOrdrer.length} b2c-ordrer i Postgres (join kurv→bruker→auth_user_id)
  ny ordre ${ordreId}: status=${nyOrdre ? nyOrdre.status : "?"} belop_brutto=${nyOrdre ? nyOrdre.belop_brutto : "?"}
  varelinjer = ${JSON.stringify(dbVareLinjer)}`);
		if (!nyOrdre || nyOrdre.status !== "betalt" || dbVareLinjer.length !== 2) {
			throw new Error(
				`fasit-forutsetning sviktet: ny ordre status=${nyOrdre ? nyOrdre.status : "mangler"}, varelinjer=${dbVareLinjer.length} (forventet betalt + 2)`,
			);
		}

		// ================== (i) RLS-isolasjon i SSR-HTML ==================
		{
			const iFeil = [];
			const sideA = await hentSide(`${base}/min-side/ordrer`, jar);
			if (sideA.status !== 200)
				iFeil.push(`GET /min-side/ordrer (A): ${sideA.status} != 200`);
			const htmlA = utenScript(sideA.body);
			const lenkerA = lesOrdreLenker(sideA.body);
			const dbIder = new Set(dbOrdrer.map((o) => o.id.toLowerCase()));

			// Lenkesettet i SSR-HTML == DB-settet, nøyaktig.
			for (const id of dbIder) {
				if (!lenkerA.has(id))
					iFeil.push(`DB-ordre ${id.slice(0, 8)}… mangler i A sin SSR-HTML`);
			}
			for (const id of lenkerA) {
				if (!dbIder.has(id))
					iFeil.push(
						`SSR-HTML viser ordre ${id.slice(0, 8)}… som IKKE er A sin i DB`,
					);
			}
			// Nyeste først: den nye ordren står før alle andre.
			const posNy = htmlA.indexOf(`/ordre/${ordreId}`);
			for (const o of dbOrdrer) {
				if (o.id === ordreId) continue;
				const pos = htmlA.indexOf(`/ordre/${o.id}`);
				if (pos !== -1 && pos < posNy) {
					iFeil.push("ordrelisten er ikke sortert nyeste først");
					break;
				}
			}
			// DB-beløp + statusetikett + «Kjøp igjen» for den nye ordren.
			const totalt = krDesimal.format(Number(nyOrdre.belop_brutto));
			if (!htmlA.includes(totalt))
				iFeil.push(
					`totalbeløp ${JSON.stringify(totalt)} (belop_brutto=${nyOrdre.belop_brutto}) mangler i HTML`,
				);
			const etikett = STATUS_ETIKETT[nyOrdre.status];
			if (!htmlA.includes(etikett))
				iFeil.push(`statusetiketten «${etikett}» mangler i HTML`);
			if (!htmlA.includes("Kjøp igjen"))
				iFeil.push("«Kjøp igjen»-knappen mangler i HTML");

			// /min-side: sesjonens e-post + DB-antallet ordrer.
			const minSideA = await hentSide(`${base}/min-side`, jar);
			const minHtmlA = utenScript(minSideA.body);
			if (minSideA.status !== 200)
				iFeil.push(`GET /min-side (A): ${minSideA.status} != 200`);
			if (!minHtmlA.includes(KARI))
				iFeil.push("/min-side viser ikke sesjonens e-post");
			const antallTekst = `${dbOrdrer.length} ${dbOrdrer.length === 1 ? "ordre" : "ordrer"}`;
			if (!minHtmlA.includes(antallTekst))
				iFeil.push(
					`/min-side viser ikke DB-antallet «${antallTekst}» (RLS-tellingen)`,
				);

			// Bruker B: innlogget konto uten relasjon til den nye ordren
			// (verken kjøper eller produsent på linjene — produsent har LOV
			// å se egne linjer, §14-R3).
			const ordreProdusenter = dbVareLinjer
				.map((l) => l.produsent_id)
				.filter(Boolean);
			const eierAuth = (
				await pg.query(
					`select b.auth_user_id from public.produsent p
					   join public.bruker b on b.id = p.bruker_id
					  where p.id = any($1::uuid[])`,
					[ordreProdusenter],
				)
			).rows.map((r) => r.auth_user_id);
			const annen = AUTH_BRUKERE.find(
				(b) => b.nokkel !== "kari" && !eierAuth.includes(b.auth_uuid),
			);
			if (!annen) {
				iFeil.push("fant ingen testbruker uten relasjon til ordren");
			} else {
				const jarB = new CookieJar();
				const innB = await postSkjema(
					base,
					"/api/auth/innlogging",
					{ epost: annen.epost, passord: LOKAL_TEST_PASSORD },
					jarB,
				);
				if (innB.status !== 303 || innB.location.includes("feil="))
					iFeil.push(`login ${annen.epost}: ${innB.status} ${innB.location}`);
				const sideB = await hentSide(`${base}/min-side/ordrer`, jarB);
				const lenkerB = lesOrdreLenker(sideB.body);
				const dbOrdrerB = (
					await pg.query(
						`select o.id from public.ordre o
						   join public.kurv k on k.id = o.kurv_id
						   join public.bruker b on b.id = k.forbruker_id
						  where b.auth_user_id = $1 and o.type = 'b2c'`,
						[annen.auth_uuid],
					)
				).rows.map((r) => r.id.toLowerCase());
				// Lekkasje måles på RÅ respons (inkl. RSC-payload) — A sine
				// ordre-id-er skal ikke finnes NOE sted hos B.
				const lekkasje = [...dbIder].filter((id) =>
					sideB.body.toLowerCase().includes(id),
				);
				console.log(
					`[E2] B (${annen.epost}) GET /min-side/ordrer → status=${sideB.status}; B har ${dbOrdrerB.length} egne DB-ordrer og ${lenkerB.size} ordre-lenker i HTML; A-ordre-id-er i B sin rårespons: ${lekkasje.length ? lekkasje.map((i) => i.slice(0, 8)).join(",") : "ingen"}; B-HTML viser tom-tilstand=${utenScript(sideB.body).includes("Ingen ordrer ennå")}`,
				);
				if (sideB.status !== 200)
					iFeil.push(`GET /min-side/ordrer (B): ${sideB.status} != 200`);
				if (lekkasje.length > 0)
					iFeil.push(
						`B ser A sine ordrer i responsen: ${lekkasje.map((i) => i.slice(0, 8)).join(",")} (RLS-lekkasje)`,
					);
				// Kontroll mot «siden viser alltid tomt»: B sine egne DB-ordrer
				// skal vises hos B; har B ingen, skal tom-tilstanden rendres.
				for (const id of dbOrdrerB) {
					if (!lenkerB.has(id))
						iFeil.push(`B sin egen ordre ${id.slice(0, 8)}… mangler hos B`);
				}
				if (
					dbOrdrerB.length === 0 &&
					!utenScript(sideB.body).includes("Ingen ordrer ennå")
				)
					iFeil.push(
						"B uten ordrer ser ikke tom-tilstanden (siden rendret ikke)",
					);
			}

			logg(
				"RUNTIME",
				iFeil.length === 0,
				"(i) E2: A ser NØYAKTIG egne ordrer (lenkesett == DB-sett, beløp/status fra radene); B ser ingen av A sine",
				iFeil.length
					? iFeil.join(" | ")
					: `A: ${dbOrdrer.length}/${dbOrdrer.length} DB-ordrer i SSR-HTML uten ekstra lenker, nyeste først, ${krDesimal.format(Number(nyOrdre.belop_brutto))} + «${STATUS_ETIKETT[nyOrdre.status]}» fra DB-raden; /min-side viser ${KARI} + «${dbOrdrer.length} ordrer»; B uten A-data (rå respons sjekket)`,
			);
			if (iFeil.length) krav.i = false;
		}

		// ================== (ii) reorder: tilgjengelige inn, utsolgt hoppes over ==================
		{
			const iiFeil = [];
			// P2 gjøres utilgjengelig DIREKTE i Postgres (lov i verify, aldri i
			// sidekoden): kjøpbar mengde = 0 → utenfor katalog-def (0006).
			const orig = await pg.query(
				`select mengde_reservert::text from public.parti where id = $1`,
				[P2.id],
			);
			p2Original = {
				id: P2.id,
				mengde_reservert: orig.rows[0].mengde_reservert,
			};
			await pg.query(
				`update public.parti set mengde_reservert = mengde_tilgjengelig where id = $1`,
				[P2.id],
			);
			const p2Naa = (
				await pg.query(
					`select status, (mengde_tilgjengelig - mengde_reservert)::float as kjopbar
					   from public.parti where id = $1`,
					[P2.id],
				)
			).rows[0];
			console.log(
				`[E2] P2 ${P2.id.slice(0, 8)}… gjort utilgjengelig: status=${p2Naa.status}, kjøpbar=${p2Naa.kjopbar} (original mengde_reservert=${p2Original.mengde_reservert} gjenopprettes)`,
			);
			if (p2Naa.kjopbar !== 0)
				iiFeil.push(`P2 kjøpbar=${p2Naa.kjopbar} != 0 (oppsett-feil)`);

			// Kurv FØR (DB-rader under A sin RLS).
			const kurvFør = linjerSomKart(await åpneKurver(kKari));

			// POST kjøp-igjen med A-jar (webets egen rute, vanlig form-POST).
			const post = await postSkjema(
				base,
				"/min-side/ordrer/kjop-igjen",
				{ ordre: ordreId },
				jar,
			);
			console.log(
				`[E2] A POST /min-side/ordrer/kjop-igjen ordre=${ordreId.slice(0, 8)}… → status=${post.status} location=${post.location}`,
			);
			if (post.status !== 303 || !post.location.includes("/min-side/ordrer"))
				iiFeil.push(`POST → status=${post.status} location=${post.location}`);
			if (
				!/[?&]lagt=1\b/.test(post.location) ||
				!/[?&]utsolgt=1\b/.test(post.location)
			)
				iiFeil.push(`forventet ?lagt=1&utsolgt=1, fikk ${post.location}`);
			if (!post.location.includes(`ordre=${ordreId}`))
				iiFeil.push(`location mangler ordre=${ordreId.slice(0, 8)}…`);

			// Kurv ETTER — delta er beviset: NØYAKTIG {P1: +MENGDE_P1}.
			const kurvEtter = linjerSomKart(await åpneKurver(kKari));
			const delta = new Map();
			for (const [id, mengde] of kurvEtter) {
				const diff = mengde - (kurvFør.get(id) || 0);
				if (diff !== 0) delta.set(id, diff);
			}
			console.log(
				`[E2] kurv-delta etter reorder: ${JSON.stringify([...delta].map(([id, d]) => [id.slice(0, 8), d]))} (forventet [[${P1.id.slice(0, 8)},${MENGDE_P1}]])`,
			);
			if (delta.get(P1.id) !== MENGDE_P1)
				iiFeil.push(
					`kurv-delta for P1: ${delta.get(P1.id) || 0} != ${MENGDE_P1} (ordrelinjens mengde)`,
				);
			for (const [id] of delta) {
				if (id !== P1.id)
					iiFeil.push(`uventet parti i kurv-delta: ${id.slice(0, 8)}…`);
			}
			if (kurvEtter.has(P2.id))
				iiFeil.push("utsolgt parti P2 havnet i kurven!");

			// Varselet i SSR-HTML (PRG-resultatsiden fra Location-headeren).
			const resultatSti = post.location.startsWith("http")
				? new URL(post.location).pathname + new URL(post.location).search
				: post.location;
			const resultatSide = await hentSide(`${base}${resultatSti}`, jar);
			const resultatHtml = utenScript(resultatSide.body);
			if (!resultatHtml.includes("1 vare lagt i kurven"))
				iiFeil.push("varselet «1 vare lagt i kurven» mangler i HTML");
			if (!resultatHtml.includes("1 vare er utsolgt og ble hoppet over"))
				iiFeil.push(
					"varselet «1 vare er utsolgt og ble hoppet over» mangler i HTML",
				);
			if (!resultatHtml.includes(`fra ordre ${ordreId.slice(0, 8)}`))
				iiFeil.push("varselet peker ikke på ordren (kort-id mangler)");

			// RLS: B kan IKKE kjøpe igjen A sin ordre (usynlig under B sin RLS).
			const ordreProdusenter = dbVareLinjer
				.map((l) => l.produsent_id)
				.filter(Boolean);
			const eierAuth = (
				await pg.query(
					`select b.auth_user_id from public.produsent p
					   join public.bruker b on b.id = p.bruker_id
					  where p.id = any($1::uuid[])`,
					[ordreProdusenter],
				)
			).rows.map((r) => r.auth_user_id);
			const annen = AUTH_BRUKERE.find(
				(b) => b.nokkel !== "kari" && !eierAuth.includes(b.auth_uuid),
			);
			if (annen) {
				const jarB = new CookieJar();
				await postSkjema(
					base,
					"/api/auth/innlogging",
					{ epost: annen.epost, passord: LOKAL_TEST_PASSORD },
					jarB,
				);
				const tokenB = hentAccessToken(jarB);
				const kB = tokenB ? lagTokenKlient(apiUrl, anonNøkkel, tokenB) : null;
				const kurvBFør = kB ? linjerSomKart(await åpneKurver(kB)) : new Map();
				const postB = await postSkjema(
					base,
					"/min-side/ordrer/kjop-igjen",
					{ ordre: ordreId },
					jarB,
				);
				console.log(
					`[E2] B (${annen.epost}) POST kjop-igjen på A sin ordre → status=${postB.status} location=${postB.location}`,
				);
				if (postB.status !== 303 || !/[?&]feil=ukjent\b/.test(postB.location))
					iiFeil.push(
						`B sin reorder på A-ordren: status=${postB.status} location=${postB.location} (forventet 303 feil=ukjent — RLS)`,
					);
				if (kB) {
					const kurvBEtter = linjerSomKart(await åpneKurver(kB));
					let endret = kurvBFør.size !== kurvBEtter.size;
					for (const [id, m] of kurvBEtter)
						if (kurvBFør.get(id) !== m) endret = true;
					if (endret) iiFeil.push("B sin kurv ble endret av avvist reorder");
				}
			}

			logg(
				"RUNTIME",
				iiFeil.length === 0,
				"(ii) E2: reorder fyller kurven med NØYAKTIG de tilgjengelige linjene (riktig mengde), hopper over utsolgt med varsel; B avvist av RLS",
				iiFeil.length
					? iiFeil.join(" | ")
					: `303 ?ordre=…&lagt=1&utsolgt=1; kurv-delta == {${P1.id.slice(0, 8)}…: +${MENGDE_P1}}; P2 (kjøpbar 0) ikke i kurven; varsel «1 vare lagt i kurven … 1 vare er utsolgt og ble hoppet over» i SSR-HTML; B → feil=ukjent uten kurv-endring`,
			);
			if (iiFeil.length) krav.ii = false;
		}

		// ================== (iii) uinnlogget ==================
		{
			const iiiFeil = [];
			const minSide = await hentSide(`${base}/min-side`, null);
			const minHtml = utenScript(minSide.body);
			if (minSide.status !== 200 || !minHtml.includes("Logg inn"))
				iiiFeil.push(
					`GET /min-side uinnlogget: status=${minSide.status}, «Logg inn»=${minHtml.includes("Logg inn")}`,
				);
			if (minHtml.includes(KARI))
				iiiFeil.push("/min-side uinnlogget lekker A sin e-post");

			const ordrerSide = await hentSide(`${base}/min-side/ordrer`, null);
			const ordrerHtml = utenScript(ordrerSide.body);
			if (ordrerSide.status !== 200 || !ordrerHtml.includes("Logg inn"))
				iiiFeil.push(
					`GET /min-side/ordrer uinnlogget: status=${ordrerSide.status}, «Logg inn»=${ordrerHtml.includes("Logg inn")}`,
				);
			if (lesOrdreLenker(ordrerSide.body).size > 0)
				iiiFeil.push("uinnlogget ordreliste viser ordre-lenker (lekkasje)");
			if (ordreId && ordrerSide.body.includes(ordreId))
				iiiFeil.push("uinnlogget respons inneholder A sin ordre-id");

			const kurvFør = linjerSomKart(await åpneKurver(kKari));
			const postAnon = await postSkjema(
				base,
				"/min-side/ordrer/kjop-igjen",
				{ ordre: ordreId },
				null,
			);
			console.log(
				`[E2] uinnlogget POST kjop-igjen → status=${postAnon.status} location=${postAnon.location}`,
			);
			if (postAnon.status !== 303 || !postAnon.location.includes("/login"))
				iiiFeil.push(
					`uinnlogget POST → status=${postAnon.status} location=${postAnon.location} (forventet 303 /login)`,
				);
			const kurvEtter = linjerSomKart(await åpneKurver(kKari));
			let endret = kurvFør.size !== kurvEtter.size;
			for (const [id, m] of kurvEtter) if (kurvFør.get(id) !== m) endret = true;
			if (endret) iiiFeil.push("uinnlogget POST endret A sin kurv");

			logg(
				"RUNTIME",
				iiiFeil.length === 0,
				"(iii) E2: uinnlogget får ærlig innloggingstilstand; POST avvist uten kurv-endring",
				iiiFeil.length
					? iiiFeil.join(" | ")
					: "/min-side + /min-side/ordrer viser «Logg inn» uten ordredata/e-post; POST → 303 /login; A sin kurv uendret",
			);
			if (iiiFeil.length) krav.iii = false;
		}

		// ---------- post-opprydding (testkurven fra reorder) ----------
		await ryddKurver(kKari);
	} catch (e) {
		console.error(`[verify-WEB-T21] flyt-feil: ${e.stack || e}`);
		krav.i = false;
		krav.ii = false;
		krav.iii = false;
	} finally {
		// Gjenopprett P2 NØYAKTIG som før (alltid — også ved feil).
		if (pg && p2Original) {
			try {
				await pg.query(
					`update public.parti set mengde_reservert = $2 where id = $1`,
					[p2Original.id, p2Original.mengde_reservert],
				);
			} catch (e) {
				console.error(
					`[verify-WEB-T21] ADVARSEL: klarte ikke gjenopprette P2: ${e.message}`,
				);
			}
		}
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
		`\n[verify-WEB-T21] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T21] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
