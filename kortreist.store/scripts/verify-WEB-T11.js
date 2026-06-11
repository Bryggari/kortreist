#!/usr/bin/env node
/**
 * verify-WEB-T11.js — selv-verifisering for WEB-T11 (checkout /checkout +
 * beginOrder-ordreutkast, §8.1/§4.4/§7 — evidensklasse E3 for MVA/selger-
 * av-rekord). Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri
 * hosted. Nøkler hentes runtime fra `supabase status`; DB-fasit måles
 * direkte i Postgres via LOKAL_DB_URL fra .env.local (pg) — ingen
 * nøkler/URL-er logges.
 *
 * Krav (ordre WEB-T11 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  checkout-stien er DB-koblet og mock-fri: page.tsx er
 *       Server Component (ingen "use client") som leser via
 *       lagSupabaseServerKlient + hentMinKurv/berikMinKurv; kurvBeregning/
 *       CheckoutSkjema/lib/ordre importerer IKKE mock-katalogen (lib/data /
 *       core/web/data); lib/ordre.ts validerer med zod og bygger utkastet
 *       via core-kontrakten (utkastFraCheckoutLinjer→byggOrdreUtkast);
 *       api/ordre/route.ts kjører beginOrder + sammeOpphav; skjemaet har
 *       inline-validering (role="alert" + aria-invalid), INGEN passord-/
 *       kontofelt (gjest-flyt) og INGEN Vipps-redirect (T12); ingen av
 *       filene definerer SQL-funksjoner.
 *  (p)  DATA  hentested/geo-testforutsetning fylles idempotent der NULL
 *       (samme mønster som verify-WEB-T07): parti.hentested for de to
 *       testpartiene avledes av produsentnavnet; produsentenes
 *       lokasjon_geo/sted backfylles kun når NULL.
 *  (a)  RUNTIME  kari logger inn via webets egen flyt, legger varer fra TO
 *       produsenter i DB-kurven (legg_i_kurv) og reserverer (reserver_for_
 *       kurv — T10-veien til kassen). GET /checkout (kari-jar) → 200 og
 *       <main>-HTML viser: ≤8 synlige skjemafelt (input/select/textarea,
 *       FAIL ved >8), enkolonne (ingen lg:grid-cols-tokolonne; «Din ordre»
 *       FØR <form>), totalpris inkl. mva regnet fra Postgres-rader
 *       (pris_grunnlag × mengde × 1,15 per linje) synlig FØR «Til betaling»,
 *       «Herav mva» med DB-beregnet beløp, hentevalg (Henting/Hjemlevering),
 *       hentested-select med begge DB-hentestedene, slot-select (≥2 vinduer)
 *       og kart-figur med viewets grovkornede koordinater; skjemaet har
 *       novalidate (inline-validering eier feilene).
 *  (b)  RUNTIME E3  POST /api/ordre (cookie-sesjon, JSON) — kontrakten §7
 *       mot Postgres-fasit: henting-utkastet har per varelinje
 *       selger_av_rekord == parti.selger_av_rekord (DB), mva_sats == 0.15,
 *       enhetspris_eks_mva == pris_grunnlag (DB), linjebeløp ==
 *       round(pris × mengde × 1,15), ingen leveringslinje, totalpris ==
 *       sum(linjebeløp) + avrunding, sum/mva-felter konsistente, hente_slot/
 *       hentested ekkoes, reservasjon_utloper == min(utloper_tid) i
 *       Postgres; levering-utkastet har i tillegg tjenestelinjen: linjetype
 *       'levering', selger_av_rekord 'kortreist', mva_sats == 0.25,
 *       linjebeløp == round(enhetspris × 1,25), og totalen inkluderer den.
 *  (c)  RUNTIME  validering + gjest-flyt: POST uten telefon → 400 med
 *       felter.telefon; henting uten hentested → 400 felter.hentested;
 *       levering uten postnr → 400 felter.adresse; POST uten sesjon → 401;
 *       GET /checkout uten sesjon → ærlig innloggingstilstand uten
 *       kurvdata-lekkasje; innlogget skjema har ingen passordfelt.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T11.js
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

const KARI = "kari@kunde.no"; // forbruker — kjøper i checkout-flyten
const START_FRIST_MS = 90 * 1000;
const MVA_VARE = 0.15; // §7: vare 15 % (desimalform fra ordrelinje/0007)
const MVA_TJENESTE = 0.25; // §7: tjeneste (levering) 25 %
const FELT_TAK = 8; // hardt tak (§8.1: 7–8 felt)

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
// kroner-format + kontrakt-replika — samme Intl/avrunding som
// @kortreist/core (web/format + domene.byggOrdreUtkast).
// ------------------------------------------------------------------
const kr = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const kroner = (belop) => kr.format(belop);
const linjebelopVare = (pris, mengde) =>
	Math.round(pris * mengde * (1 + MVA_VARE));

/** Replikert §7-kontrakt: totaler fra varelinjer (+ ev. leveringslinje). */
function forventetTotaler(varer, leveringEksMva) {
	const lb = varer.map((v) => linjebelopVare(v.pris, v.mengde));
	const sumVarer = lb.reduce((s, x) => s + x, 0);
	const levInkl =
		leveringEksMva > 0 ? Math.round(leveringEksMva * (1 + MVA_TJENESTE)) : 0;
	const mvaVarer = lb.reduce((s, x) => s + x - x / (1 + MVA_VARE), 0);
	const mvaTjeneste = levInkl ? levInkl - levInkl / (1 + MVA_TJENESTE) : 0;
	return {
		sumVarer,
		levInkl,
		mvaTotal: Math.round(mvaVarer + mvaTjeneste),
		total: sumVarer + levInkl,
	};
}

// ------------------------------------------------------------------
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T10/T22)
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

/** Strip <script> (RSC-payload) + React-SSRs <!-- -->-skiller. */
function utenScript(html) {
	return html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<!--[\s\S]*?-->/g, "");
}

/** <main>-utsnittet — felt-tak/enkolonne måles på sidens innhold, ikke
 *  Header/Footer (søkefelt + nyhetsbrev ligger utenfor kassen). */
function mainUtsnitt(html) {
	const start = html.indexOf("<main");
	const slutt = html.indexOf("</main>");
	if (start === -1 || slutt === -1) return null;
	return html.slice(start, slutt);
}

/** Synlige skjemafelt i HTML-utsnitt (input/select/textarea minus hidden). */
function tellFelter(htmlUtsnitt) {
	const re = /<(input|select|textarea)\b[^>]*>/gi;
	let m;
	let n = 0;
	while ((m = re.exec(htmlUtsnitt)) !== null) {
		if (/type="hidden"/i.test(m[0])) continue;
		n++;
	}
	return n;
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
// Postgres direkte (LOKAL_DB_URL fra .env.local) — kontrakts-fasiten
// (pris_grunnlag, selger_av_rekord, reservasjon) måles utenfor RLS.
// URL-en logges ALDRI; kun lokal vert aksepteres.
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

/** Slot-id for «i morgen kl. 16–18» — samme lokale datoform som lib/ordre. */
function morgendagensSlotId() {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}/16-18`;
}

// ------------------------------------------------------------------
// (s1) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const MOCK_IMPORT =
		/from\s+["'](?:@\/lib\/data|\.\.?\/lib\/data|@kortreist\/core\/web\/data)["']/;

	const les = (rel) => {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			return null;
		}
		return fs.readFileSync(sti, "utf8");
	};

	const side = les("apps/web/src/app/checkout/page.tsx");
	if (side) {
		if (/^\s*"use client"/m.test(side))
			feil.push("checkout/page.tsx er klientkomponent (skal være SSR)");
		if (!side.includes("lagSupabaseServerKlient"))
			feil.push("checkout/page.tsx leser ikke via lagSupabaseServerKlient");
		if (!/hentMinKurv|berikMinKurv/.test(side))
			feil.push("checkout/page.tsx bruker ikke DB-kurv-flaten (lib/kurv)");
		if (MOCK_IMPORT.test(side))
			feil.push("checkout/page.tsx importerer mock-katalogen");
		if (!side.includes("CheckoutSkjema"))
			feil.push("checkout/page.tsx rendrer ikke CheckoutSkjema");
	}

	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (skjema) {
		if (!/^\s*"use client"/m.test(skjema))
			feil.push(
				'CheckoutSkjema.tsx mangler "use client" (skjema er interaktivt)',
			);
		if (!skjema.includes("validerCheckoutInput"))
			feil.push(
				"CheckoutSkjema.tsx bruker ikke zod-valideringen fra lib/ordre",
			);
		if (!skjema.includes('role="alert"'))
			feil.push("CheckoutSkjema.tsx mangler inline-feil (role=alert)");
		if (!skjema.includes("aria-invalid"))
			feil.push("CheckoutSkjema.tsx mangler aria-invalid-kobling");
		if (/type="password"/.test(skjema))
			feil.push("CheckoutSkjema.tsx har passordfelt (gjest-flyt brutt)");
		if (!skjema.includes("utkastFraCheckoutLinjer"))
			feil.push("CheckoutSkjema.tsx regner ikke med core-kontrakten");
		if (/vipps\.no|betal_url|redirectUrl/i.test(skjema))
			feil.push(
				"CheckoutSkjema.tsx ser ut til å gjøre Vipps-redirect (T12-scope)",
			);
	}

	const ordre = les("apps/web/src/lib/ordre.ts");
	if (ordre) {
		if (!/from\s+["']zod["']/.test(ordre))
			feil.push("lib/ordre.ts validerer ikke med zod");
		if (!ordre.includes("export async function beginOrder"))
			feil.push("lib/ordre.ts eksporterer ikke beginOrder");
		if (!ordre.includes("utkastFraCheckoutLinjer"))
			feil.push("lib/ordre.ts bygger ikke utkastet via core-kontrakten");
		if (MOCK_IMPORT.test(ordre)) feil.push("lib/ordre.ts importerer mock");
	}

	const rute = les("apps/web/src/app/api/ordre/route.ts");
	if (rute) {
		if (!rute.includes("beginOrder"))
			feil.push("api/ordre/route.ts kaller ikke beginOrder");
		if (!rute.includes("sammeOpphav"))
			feil.push("api/ordre/route.ts mangler opphavs-vern");
	}

	const beregning = les("apps/web/src/kurv/kurvBeregning.ts");
	if (beregning) {
		if (MOCK_IMPORT.test(beregning))
			feil.push("kurvBeregning.ts importerer fortsatt mock-katalogen");
		if (!beregning.includes("byggOrdreUtkast"))
			feil.push("kurvBeregning.ts bruker ikke core byggOrdreUtkast");
	}

	// Ingen ny RPC: ingen av checkout-filene definerer SQL-funksjoner.
	for (const rel of [
		"apps/web/src/app/checkout/page.tsx",
		"apps/web/src/app/checkout/CheckoutSkjema.tsx",
		"apps/web/src/lib/ordre.ts",
		"apps/web/src/app/api/ordre/route.ts",
		"apps/web/src/kurv/kurvBeregning.ts",
	]) {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) continue;
		const kilde = fs.readFileSync(sti, "utf8");
		if (/create\s+(or\s+replace\s+)?function/i.test(kilde))
			feil.push(
				`${rel} ser ut til å definere en SQL-funksjon (ny RPC er forbudt)`,
			);
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) checkout DB-koblet, zod-inline-validering, gjest-flyt, ingen Vipps-redirect",
		feil.length
			? feil.join(" | ")
			: "page.tsx SSR via lib/kurv; skjema med zod + role=alert, uten passord/Vipps; lib/ordre→core-kontrakt; api/ordre→beginOrder; mock-fri",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, p: true, a: true, b: true, c: true };
	let webProsess = null;
	let pg = null;
	let kKari = null;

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
		oppsummerOgAvslutt({ ...krav, p: false, a: false, b: false, c: false });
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
				oppsummerOgAvslutt({ ...krav, p: false, a: false, b: false, c: false });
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
			oppsummerOgAvslutt({ ...krav, p: false, a: false, b: false, c: false });
			return;
		}

		// ---------- login kari via webets egen flyt ----------
		const jarKari = new CookieJar();
		const inn = await postSkjema(
			base,
			"/api/auth/innlogging",
			{ epost: KARI, passord: LOKAL_TEST_PASSORD },
			jarKari,
		);
		const token = hentAccessToken(jarKari);
		if (inn.status !== 303 || inn.location.includes("feil=") || !token) {
			logg(
				"RUNTIME",
				false,
				"web-login",
				`${KARI}: status=${inn.status} ${inn.location} token=${!!token}`,
			);
			oppsummerOgAvslutt({ ...krav, p: false, a: false, b: false, c: false });
			return;
		}
		kKari = lagTokenKlient(apiUrl, anonNøkkel, token);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- velg P1/P2 fra TO produsenter (Postgres-fasit) ----------
		const katalog = await pg.query(
			`select pa.id, pa.pris_grunnlag::float as pris, pa.selger_av_rekord,
			        pa.hentested, pr.navn as produkt_navn, pr.produsent_id,
			        ps.navn as produsent_navn,
			        (pa.mengde_tilgjengelig - pa.mengde_reservert)::float as ledig
			   from public.parti pa
			   join public.produkt pr on pr.id = pa.produkt_id
			   join public.produsent ps on ps.id = pr.produsent_id
			  where pa.status = 'pakket' and pa.pris_grunnlag is not null
			    and pa.pris_grunnlag > 0
			  order by pr.navn, pa.id`,
		);
		const trygg = (s) => s && !/[&<>"']/.test(s);
		const navnTelling = new Map();
		for (const r of katalog.rows) {
			navnTelling.set(
				r.produkt_navn,
				(navnTelling.get(r.produkt_navn) || 0) + 1,
			);
		}
		const kandidater = katalog.rows.filter(
			(r) =>
				trygg(r.produkt_navn) &&
				trygg(r.produsent_navn) &&
				navnTelling.get(r.produkt_navn) === 1,
		);
		let P1 = null;
		let P2 = null;
		for (const r of kandidater) {
			if (!P1) {
				if (r.ledig >= 2) P1 = r; // reserverer 1 → partiet forblir synlig
				continue;
			}
			if (
				r.produsent_id !== P1.produsent_id &&
				r.produkt_navn !== P1.produkt_navn &&
				r.produsent_navn !== P1.produsent_navn &&
				r.ledig >= 3 // reserverer 2 → partiet forblir synlig
			) {
				P2 = r;
				break;
			}
		}
		if (!P1 || !P2) {
			logg(
				"RUNTIME",
				false,
				"katalog-forutsetning",
				"fant ikke to partier fra to produsenter (ledig ≥ 2/3) — er DB seedet?",
			);
			oppsummerOgAvslutt({ ...krav, p: false, a: false, b: false, c: false });
			return;
		}
		const MENGDE_P1 = 1;
		const MENGDE_P2 = 2;

		// ================== (p) hentested/geo-testforutsetning ==================
		try {
			const hentestedRes = await pg.query(
				`update public.parti pa
				    set hentested = 'Gårdsbutikken, ' || ps.navn
				   from public.produkt pr
				   join public.produsent ps on ps.id = pr.produsent_id
				  where pr.id = pa.produkt_id
				    and pa.id = any($1::uuid[])
				    and pa.hentested is null`,
				[[P1.id, P2.id]],
			);
			const stedRes = await pg.query(
				`update public.produsent set sted = 'Larvik'
				  where id = any($1::uuid[]) and (sted is null or sted = '')`,
				[[P1.produsent_id, P2.produsent_id]],
			);
			const geoRes = await pg.query(
				`with nummerert as (
				   select id, row_number() over (order by id) as rn
				     from public.produsent
				    where id = any($1::uuid[]) and lokasjon_geo is null
				 )
				 update public.produsent p
				    set lokasjon_geo = st_setsrid(st_makepoint(
				          10.03 + (n.rn % 7) * 0.01,
				          59.05 + (n.rn % 5) * 0.01), 4326)::geography
				   from nummerert n where p.id = n.id`,
				[[P1.produsent_id, P2.produsent_id]],
			);
			// Les fasiten tilbake (gjelder uansett om backfill traff 0 rader).
			const fakta = await pg.query(
				`select pa.id, pa.hentested,
				        round(st_y(ps.lokasjon_geo::geometry)::numeric, 2)::float8 as lat,
				        round(st_x(ps.lokasjon_geo::geometry)::numeric, 2)::float8 as lon
				   from public.parti pa
				   join public.produkt pr on pr.id = pa.produkt_id
				   join public.produsent ps on ps.id = pr.produsent_id
				  where pa.id = any($1::uuid[])`,
				[[P1.id, P2.id]],
			);
			for (const rad of fakta.rows) {
				if (rad.id === P1.id) {
					P1.hentested = rad.hentested;
					P1.lat = rad.lat;
					P1.lon = rad.lon;
				} else {
					P2.hentested = rad.hentested;
					P2.lat = rad.lat;
					P2.lon = rad.lon;
				}
			}
			const pFeil = [];
			if (!P1.hentested || !P2.hentested)
				pFeil.push("hentested mangler etter backfill");
			if (P1.hentested === P2.hentested)
				pFeil.push("P1 og P2 fikk samme hentested (skal være distinkte)");
			logg(
				"DATA",
				pFeil.length === 0,
				"(p) hentested + grovkornet geo utfylt der NULL (T07-mønster)",
				pFeil.length
					? pFeil.join(" | ")
					: `hentested:${hentestedRes.rowCount} sted:${stedRes.rowCount} geo:${geoRes.rowCount} rader utfylt; P1=«${P1.hentested}», P2=«${P2.hentested}»`,
			);
			if (pFeil.length) krav.p = false;
		} catch (e) {
			logg("DATA", false, "(p) testforutsetning", String(e.message || e));
			krav.p = false;
		}

		// ---------- kurv + reservasjon (T10-veien til kassen) ----------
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
			logg(
				"RUNTIME",
				false,
				"legg_i_kurv",
				String((r1.error || r2.error || {}).message || "uten kurv_id"),
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
			return;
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
			if (res.error) {
				logg("RUNTIME", false, "reserver_for_kurv", res.error.message);
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false });
				return;
			}
		}

		// Forventede totaler fra Postgres-fasiten (henting: ingen tjenestelinje).
		const varer = [
			{ pris: P1.pris, mengde: MENGDE_P1 },
			{ pris: P2.pris, mengde: MENGDE_P2 },
		];
		const henting = forventetTotaler(varer, 0);

		// ================== (a) /checkout-HTML: felt-tak, enkolonne, totalpris ==================
		{
			const aFeil = [];
			const side = await hentMedJar(base, "/checkout", jarKari);
			if (side.status !== 200) aFeil.push(`GET /checkout → ${side.status}`);
			const html = utenScript(side.html);
			const main = mainUtsnitt(html);
			if (!main) {
				aFeil.push("<main>-utsnitt ikke funnet i HTML");
			} else {
				// Felt-tak (HARDT): >8 synlige felt = FAIL.
				const felter = tellFelter(main);
				if (felter > FELT_TAK)
					aFeil.push(`${felter} synlige skjemafelt > tak ${FELT_TAK}`);
				if (felter < 1) aFeil.push("ingen skjemafelt funnet (skjema mangler)");

				// Enkolonne: ingen desktop-tokolonne; «Din ordre» før skjemaet.
				if (/lg:grid-cols/.test(main))
					aFeil.push("checkout bruker lg:grid-cols (tokolonne-layout)");
				const ordreIdx = main.indexOf("Din ordre");
				const formIdx = main.indexOf("<form");
				if (ordreIdx === -1) aFeil.push("«Din ordre»-oppsummering mangler");
				if (formIdx === -1) aFeil.push("<form> mangler");
				if (ordreIdx !== -1 && formIdx !== -1 && ordreIdx > formIdx)
					aFeil.push(
						"oppsummeringen står ikke FØR skjemaet (enkolonne-rekkefølge)",
					);

				// Totalpris inkl. mva (DB-beregnet) FØR «Til betaling».
				const totalIdx = main.indexOf(kroner(henting.total));
				const betalIdx = main.indexOf("Til betaling");
				if (totalIdx === -1)
					aFeil.push(
						`totalpris ${kroner(henting.total)} (DB-beregnet) vises ikke`,
					);
				if (betalIdx === -1) aFeil.push("«Til betaling»-handling mangler");
				if (totalIdx !== -1 && betalIdx !== -1 && totalIdx > betalIdx)
					aFeil.push("totalpris vises ikke FØR betalingssteget");
				if (!main.includes("Herav mva")) aFeil.push("«Herav mva» mangler");
				else if (!main.includes(kroner(henting.mvaTotal)))
					aFeil.push(
						`mva-beløp ${kroner(henting.mvaTotal)} (DB-beregnet) vises ikke`,
					);
				for (const [hva, tekst] of [
					["linjebeløp P1", kroner(linjebelopVare(P1.pris, MENGDE_P1))],
					["linjebeløp P2", kroner(linjebelopVare(P2.pris, MENGDE_P2))],
					["produktnavn P1", P1.produkt_navn],
					["produktnavn P2", P2.produkt_navn],
				]) {
					if (!main.includes(tekst)) aFeil.push(`${hva} («${tekst}») mangler`);
				}

				// Hentevalg: henting/levering + hentested-select + slot + kart.
				if (!main.includes("Henting") || !main.includes("Hjemlevering"))
					aFeil.push("hentevalg (Henting/Hjemlevering) mangler");
				if (!main.includes(P1.hentested) || !main.includes(P2.hentested))
					aFeil.push("hentested-valgene fra DB (P1/P2) mangler");
				const slotTreff = main.match(/kl\. 1[68]–(18|20)/g) || [];
				if (slotTreff.length < 2)
					aFeil.push(`slot-vinduer i skjemaet: ${slotTreff.length} < 2`);
				// Kart-pin: valgt (første) hentested har geo → figcaption med
				// viewets grovkornede koordinater (round(.,2) vist med toFixed(3)).
				if (P1.lat !== null && P1.lon !== null) {
					const koordinat = `${P1.lat.toFixed(3)}, ${P1.lon.toFixed(3)}`;
					if (!main.includes("<figure") || !main.includes(koordinat))
						aFeil.push(`kart-figur med koordinat «${koordinat}» mangler`);
				}

				// Inline-validering eier feilene (novalidate på skjemaet).
				if (!/<form[^>]*novalidate/i.test(main))
					aFeil.push("skjemaet mangler novalidate (inline-validering)");
				// Gjest-flyt: ingen passordfelt i kassen.
				if (/type="password"/i.test(main))
					aFeil.push("kassen har passordfelt (gjest-flyt brutt)");

				if (aFeil.length === 0) {
					logg(
						"RUNTIME",
						true,
						"(a) /checkout: ≤8 felt, enkolonne, totalpris m/ mva før betaling, hentevalg",
						`${felter}/${FELT_TAK} felt; «Din ordre» før skjema; total ${kroner(henting.total)} + mva ${kroner(henting.mvaTotal)} (fra pris_grunnlag i Postgres) før «Til betaling»; hentested×2 + ${slotTreff.length} slots + kart`,
					);
				}
			}
			if (aFeil.length) {
				logg(
					"RUNTIME",
					false,
					"(a) /checkout: ≤8 felt, enkolonne, totalpris m/ mva før betaling, hentevalg",
					aFeil.join(" | "),
				);
				krav.a = false;
			}
		}

		// ================== (b) E3: ordreutkast-kontrakten mot Postgres ==================
		{
			const bFeil = [];
			const slotId = morgendagensSlotId();
			const kontakt = {
				navn: "Kari Verifikasjon",
				epost: KARI,
				telefon: "99887766",
			};

			// --- henting ---
			const hentingSvar = await postJson(
				base,
				"/api/ordre",
				{
					...kontakt,
					leveringsvalg: "henting",
					hentested: P1.hentested,
					hente_slot: slotId,
				},
				jarKari,
			);
			if (hentingSvar.status !== 200 || !hentingSvar.json) {
				bFeil.push(
					`henting: POST /api/ordre → ${hentingSvar.status} ${JSON.stringify(hentingSvar.json || {}).slice(0, 200)}`,
				);
			} else {
				const svar = hentingSvar.json;
				const utkast = svar.utkast || {};
				const linjer = Array.isArray(utkast.linjer) ? utkast.linjer : [];
				if (svar.status !== "utkast_klart")
					bFeil.push(`status=${svar.status} != utkast_klart`);
				// Per-linje-kontrakten: alle linjer har de tre feltene.
				for (const [i, l] of linjer.entries()) {
					for (const felt of [
						"selger_av_rekord",
						"mva_sats",
						"linjebelop_inkl_mva",
					]) {
						if (!(felt in l)) bFeil.push(`linje ${i}: mangler ${felt}`);
					}
				}
				const vareLinjer = linjer.filter((l) => l.linjetype === "vare");
				const levLinjer = linjer.filter((l) => l.linjetype === "levering");
				if (vareLinjer.length !== 2)
					bFeil.push(`henting: varelinjer=${vareLinjer.length} != 2`);
				if (levLinjer.length !== 0)
					bFeil.push(`henting: uventet leveringslinje (${levLinjer.length})`);
				for (const fasit of [
					{ rad: P1, mengde: MENGDE_P1 },
					{ rad: P2, mengde: MENGDE_P2 },
				]) {
					const l = vareLinjer.find((x) => x.parti_id === fasit.rad.id);
					if (!l) {
						bFeil.push(
							`varelinje for parti ${fasit.rad.id.slice(0, 8)}… mangler`,
						);
						continue;
					}
					if (l.selger_av_rekord !== fasit.rad.selger_av_rekord)
						bFeil.push(
							`«${fasit.rad.produkt_navn}»: selger_av_rekord=${l.selger_av_rekord} != DB=${fasit.rad.selger_av_rekord}`,
						);
					if (l.mva_sats !== MVA_VARE)
						bFeil.push(
							`«${fasit.rad.produkt_navn}»: mva_sats=${l.mva_sats} != ${MVA_VARE}`,
						);
					if (Math.abs(l.enhetspris_eks_mva - fasit.rad.pris) > 1e-9)
						bFeil.push(
							`«${fasit.rad.produkt_navn}»: enhetspris=${l.enhetspris_eks_mva} != DB pris_grunnlag=${fasit.rad.pris}`,
						);
					const forventet = linjebelopVare(fasit.rad.pris, fasit.mengde);
					if (l.linjebelop_inkl_mva !== forventet)
						bFeil.push(
							`«${fasit.rad.produkt_navn}»: linjebeløp=${l.linjebelop_inkl_mva} != round(${fasit.rad.pris}×${fasit.mengde}×1,15)=${forventet}`,
						);
				}
				// Totalpris == sum per kontrakt (§7).
				const sumLinjer = linjer.reduce(
					(s, l) => s + Number(l.linjebelop_inkl_mva || 0),
					0,
				);
				if (
					utkast.total_inkl_mva !==
					sumLinjer + Number(utkast.avrunding_til_stiftelse || 0)
				)
					bFeil.push(
						`total=${utkast.total_inkl_mva} != sum linjebeløp ${sumLinjer} + avrunding ${utkast.avrunding_til_stiftelse}`,
					);
				if (utkast.total_inkl_mva !== henting.total)
					bFeil.push(
						`total=${utkast.total_inkl_mva} != DB-beregnet ${henting.total}`,
					);
				if (utkast.sum_varer_inkl_mva !== henting.sumVarer)
					bFeil.push(
						`sum_varer=${utkast.sum_varer_inkl_mva} != DB-beregnet ${henting.sumVarer}`,
					);
				if (utkast.mva_total !== henting.mvaTotal)
					bFeil.push(
						`mva_total=${utkast.mva_total} != DB-beregnet ${henting.mvaTotal}`,
					);
				// Ekko av hentevalg + reservasjonsfrist mot Postgres.
				if (svar.hentested !== P1.hentested)
					bFeil.push(`hentested-ekko=${svar.hentested} != ${P1.hentested}`);
				if (!svar.hente_slot || svar.hente_slot.id !== slotId)
					bFeil.push(`hente_slot-ekko != ${slotId}`);
				const resvFasit = await pg.query(
					`select min(utloper_tid) as frist from public.reservasjon
					  where kurv_id = $1 and status = 'aktiv'`,
					[kurvId],
				);
				const fristDb = resvFasit.rows[0] && resvFasit.rows[0].frist;
				if (!svar.reservasjon_utloper || !fristDb) {
					bFeil.push(
						"reservasjon_utloper mangler (skal følge aktiv TTL-reservasjon)",
					);
				} else {
					const diff = Math.abs(
						new Date(svar.reservasjon_utloper).getTime() -
							new Date(fristDb).getTime(),
					);
					if (!(diff < 1000))
						bFeil.push(
							`reservasjon_utloper avviker ${diff}ms fra Postgres min(utloper_tid)`,
						);
				}
			}

			// --- levering: tjenestelinjen (25 %) ---
			const leveringSvar = await postJson(
				base,
				"/api/ordre",
				{
					...kontakt,
					leveringsvalg: "levering",
					adresse: "Storgata 1, 3256 Larvik",
				},
				jarKari,
			);
			if (leveringSvar.status !== 200 || !leveringSvar.json) {
				bFeil.push(`levering: POST /api/ordre → ${leveringSvar.status}`);
			} else {
				const utkast = leveringSvar.json.utkast || {};
				const linjer = Array.isArray(utkast.linjer) ? utkast.linjer : [];
				const lev = linjer.find((l) => l.linjetype === "levering");
				if (!lev) {
					bFeil.push("levering: tjenestelinje (linjetype=levering) mangler");
				} else {
					if (lev.selger_av_rekord !== "kortreist")
						bFeil.push(
							`leveringslinje: selger_av_rekord=${lev.selger_av_rekord} != kortreist`,
						);
					if (lev.mva_sats !== MVA_TJENESTE)
						bFeil.push(
							`leveringslinje: mva_sats=${lev.mva_sats} != ${MVA_TJENESTE}`,
						);
					const forventetLev = Math.round(
						Number(lev.enhetspris_eks_mva) *
							Number(lev.mengde) *
							(1 + MVA_TJENESTE),
					);
					if (lev.linjebelop_inkl_mva !== forventetLev)
						bFeil.push(
							`leveringslinje: linjebeløp=${lev.linjebelop_inkl_mva} != round(enhetspris×mengde×1,25)=${forventetLev}`,
						);
					const medLevering = forventetTotaler(
						varer,
						Number(lev.enhetspris_eks_mva) * Number(lev.mengde),
					);
					if (utkast.total_inkl_mva !== medLevering.total)
						bFeil.push(
							`levering: total=${utkast.total_inkl_mva} != DB-beregnet ${medLevering.total}`,
						);
					if (utkast.mva_total !== medLevering.mvaTotal)
						bFeil.push(
							`levering: mva_total=${utkast.mva_total} != DB-beregnet ${medLevering.mvaTotal}`,
						);
					if (utkast.leveringsgebyr_inkl_mva !== lev.linjebelop_inkl_mva)
						bFeil.push(
							`leveringsgebyr_inkl_mva=${utkast.leveringsgebyr_inkl_mva} != tjenestelinjens beløp`,
						);
				}
			}

			logg(
				"RUNTIME",
				bFeil.length === 0,
				"(b) E3: ordreutkast-JSON — per linje selger_av_rekord + mva_sats (0.15/0.25) + linjebeløp mot Postgres",
				bFeil.length
					? `${bFeil.length} avvik; første 6: ${bFeil.slice(0, 6).join(" | ")}`
					: `2 varelinjer (mva 0.15, selger fra parti-rad, beløp=round(pris×mengde×1,15)); leveringslinje kortreist/0.25; total==sum begge veier; slot/hentested/reservasjonsfrist ekko mot DB`,
			);
			if (bFeil.length) krav.b = false;
		}

		// ================== (c) validering + gjest/uinnlogget ==================
		{
			const cFeil = [];
			const slotId = morgendagensSlotId();
			const gyldig = {
				navn: "Kari Verifikasjon",
				epost: KARI,
				telefon: "99887766",
				leveringsvalg: "henting",
				hentested: P1.hentested,
				hente_slot: slotId,
			};

			const utenTelefon = await postJson(
				base,
				"/api/ordre",
				{ ...gyldig, telefon: "" },
				jarKari,
			);
			if (utenTelefon.status !== 400)
				cFeil.push(`uten telefon → ${utenTelefon.status} != 400`);
			else if (
				!utenTelefon.json ||
				!utenTelefon.json.felter ||
				typeof utenTelefon.json.felter.telefon !== "string"
			)
				cFeil.push("uten telefon: felter.telefon-feilmelding mangler");

			const utenHentested = await postJson(
				base,
				"/api/ordre",
				{ ...gyldig, hentested: undefined },
				jarKari,
			);
			if (
				utenHentested.status !== 400 ||
				!utenHentested.json ||
				!utenHentested.json.felter ||
				!utenHentested.json.felter.hentested
			)
				cFeil.push(
					`henting uten hentested → ${utenHentested.status}, felter.hentested mangler`,
				);

			const utenPostnr = await postJson(
				base,
				"/api/ordre",
				{
					navn: gyldig.navn,
					epost: gyldig.epost,
					telefon: gyldig.telefon,
					leveringsvalg: "levering",
					adresse: "Storgata uten postnummer",
				},
				jarKari,
			);
			if (
				utenPostnr.status !== 400 ||
				!utenPostnr.json ||
				!utenPostnr.json.felter ||
				!utenPostnr.json.felter.adresse
			)
				cFeil.push(
					`levering uten postnr → ${utenPostnr.status}, felter.adresse mangler`,
				);

			const uinnlogget = await postJson(base, "/api/ordre", gyldig, null);
			if (uinnlogget.status !== 401)
				cFeil.push(`uinnlogget POST /api/ordre → ${uinnlogget.status} != 401`);

			const anonSide = await hentMedJar(base, "/checkout", null);
			const anonHtml = utenScript(anonSide.html);
			if (anonSide.status !== 200 || !/Logg inn/.test(anonHtml))
				cFeil.push("uinnlogget /checkout viser ikke innloggingstilstand");
			if (anonHtml.includes(P1.produkt_navn))
				cFeil.push("uinnlogget /checkout lekker kurvdata");

			logg(
				"RUNTIME",
				cFeil.length === 0,
				"(c) zod-validering per felt (400+felter), uinnlogget 401, gjest-flyt uten kontofelt",
				cFeil.length
					? cFeil.join(" | ")
					: "telefon/hentested/adresse gir 400 med felt-feilmelding; uinnlogget POST → 401; uinnlogget GET viser login uten kurvdata",
			);
			if (cFeil.length) krav.c = false;
		}

		// ---------- post-opprydding (fjern_fra_kurv frigir reservasjonene) ----------
		await ryddKurver(kKari);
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
		`\n[verify-WEB-T11] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T11] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
