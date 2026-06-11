#!/usr/bin/env node
/**
 * verify-WEB-T13.js — selv-verifisering for WEB-T13 (/ordre/[id]:
 * tilstandsmaskin opprettet→reservert→betalt→plukket→levert→bekreftet (kanon
 * §3 Ordre / byggespec §6-T13), QR ved henting deterministisk fra sporings_id
 * (funksjonsspec §3.2/§4.6), kjøper ser hele sin ordre under RLS (§14-R3)).
 * Evidenskrav E2: parsed datapunkt + kilde/utdrag per felt. Alt kjører mot
 * LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime
 * fra `supabase status`; DB-fasit måles direkte i Postgres via LOKAL_DB_URL
 * fra .env.local (pg). Ingen nøkler/URL-er logges.
 *
 * Krav (ordre WEB-T13 — exit 0 KUN hvis alle fire passerer):
 *  (s)   STATISK  siden er Server Component mot DB under kjøpers RLS:
 *        ingen "use client", leser ordre/ordrelinje/betaling/kurv via
 *        lagSupabaseServerKlient, localStorage-prototypen (ordreLager) er
 *        slettet uten gjenværende konsumenter, QR via lib/qr.ts, og siden
 *        ENDRER ALDRI tilstand (ingen update/insert/rpc — scope-lås: skjer
 *        via sjåfør-app/backoffice). /checkout/retur lenker til /ordre/[id].
 *  (i)   RUNTIME  korrekt tilstand fra DB: betalt ordre skapes via T12-flyten
 *        (kurv → reserver → beginOrder → /api/vipps/start → retur-redirect);
 *        siden markerer 'Betalt' (aria-current="step") og viser belop_brutto/
 *        avrunding/hentepunkt/betaling-status fra DB-radene. Deretter flyttes
 *        status DIREKTE i Postgres til 'plukket' (lov i verify, aldri i
 *        sidekoden) → siden markerer 'Plukket'. Alle seks stadier vises.
 *  (ii)  RUNTIME  RLS: kjøper ser HELE sin ordre (alle vare-linjer med
 *        DB-beløp); en annen innlogget bruker (verken kjøper eller produsent
 *        på ordrens linjer) får 404 uten å se ordre-id/beløp; uinnlogget får
 *        ærlig logg-inn-tilstand uten ordredata. Faktisk respons printes.
 *  (iii) RUNTIME  QR deterministisk: QR-SVG-ene i HTML er byte-identiske
 *        over to kall OG identiske med referansen generert fra lib/qr.ts-
 *        payloaden (https://kortreist.store/sporing/<sporings_id>) med samme
 *        qrcode-opsjoner og theme-farger — én QR per vare-linje.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T13.js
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

const KARI = "kari@kunde.no"; // forbruker — kjøperen i flyten
const START_FRIST_MS = 90 * 1000;
const MENGDE_P1 = 1;
const MENGDE_P2 = 2;

// Stadie-titler slik siden rendrer dem (kanon §3 Ordre — alle seks).
const STADIE_TITLER = [
	"Opprettet",
	"Reservert",
	"Betalt",
	"Plukket",
	"Klar / på vei",
	"Bekreftet",
];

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
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T10/T11/T12)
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

/** Slot-id for «i morgen kl. 16–18» — samme lokale datoform som lib/ordre. */
function morgendagensSlotId() {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}/16-18`;
}

/** Samme nb-NO-formatering som core/web/format.ts kronerDesimal — kjører i
 *  samme Node/ICU som serveren, så strengen er byte-lik sidens. */
const krDesimal = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** Theme-fargene QR-en rendres med (samme kilde som verify-WEB-T08). */
function lesThemeFarger() {
	const kilde = fs.readFileSync(
		path.join(ROT, "packages", "core", "theme.ts"),
		"utf8",
	);
	const dark = kilde.match(/textPrimary:\s*"(#[0-9A-Fa-f]{6})"/);
	const light = kilde.match(/surface:\s*"(#[0-9A-Fa-f]{6})"/);
	if (!dark || !light) {
		throw new Error("fant ikke textPrimary/surface i packages/core/theme.ts");
	}
	return { dark: dark[1], light: light[1] };
}

/** Alle <svg>…</svg>-blokker i dokumentet. */
function lesSvger(html) {
	return html.match(/<svg[\s\S]*?<\/svg>/g) || [];
}

/** <li …aria-current="step"…>…</li>-blokken (nåværende stadium). */
function lesAktivtStadium(html) {
	const m = html.match(/<li[^>]*aria-current="step"[\s\S]*?<\/li>/);
	return m ? m[0] : null;
}

// ------------------------------------------------------------------
// (s) STATISK: SSR mot DB, kun visning, prototype pensjonert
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
	// det pensjonerte — samme prinsipp som verify-WEB-T12 (v)).
	const utenKommentarer = (kilde) =>
		(kilde || "")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("\n")
			.map((l) => l.replace(/(^|\s)\/\/.*$/, "$1"))
			.join("\n");

	const side = les("apps/web/src/app/ordre/[id]/page.tsx");
	if (side) {
		const kode = utenKommentarer(side);
		if (/^\s*"use client"/m.test(side))
			feil.push(
				"ordre/[id]/page.tsx er klientkomponent (skal være SSR mot DB)",
			);
		if (!/lagSupabaseServerKlient/.test(side))
			feil.push("ordre/[id]/page.tsx leser ikke via lagSupabaseServerKlient");
		for (const tabell of [
			'from("ordre")',
			'from("ordrelinje")',
			'from("betaling")',
			'from("kurv")',
		]) {
			if (!side.includes(tabell))
				feil.push(`ordre/[id]/page.tsx leser ikke ${tabell}-raden`);
		}
		if (/ordreLager|localStorage/.test(kode))
			feil.push("ordre/[id]/page.tsx bruker fortsatt localStorage-prototypen");
		if (!/qrSvg/.test(side))
			feil.push("ordre/[id]/page.tsx rendrer ikke QR via lib/qr.ts (qrSvg)");
		// Scope-lås: KUN visning — siden skal aldri endre tilstand.
		if (/\.(update|insert|upsert|delete|rpc)\(/.test(kode))
			feil.push(
				"ordre/[id]/page.tsx muterer tilstand (.update/.insert/.upsert/.delete/.rpc) — scope-lås brutt",
			);
		for (const stadium of [
			"opprettet",
			"reservert",
			"betalt",
			"plukket",
			"levert",
			"bekreftet",
		]) {
			if (!side.includes(`"${stadium}"`))
				feil.push(`ordre/[id]/page.tsx mangler stadiet '${stadium}'`);
		}
	}

	// Prototypen pensjonert: fila slettet og ingen konsumenter igjen.
	if (fs.existsSync(path.join(WEB, "src", "kurv", "ordreLager.ts")))
		feil.push("apps/web/src/kurv/ordreLager.ts finnes fortsatt (skal slettes)");
	const grep = spawnSync(
		"grep",
		[
			"-rn",
			"ordreLager",
			path.join(WEB, "src"),
			"--include=*.ts",
			"--include=*.tsx",
		],
		{ encoding: "utf8" },
	);
	if (grep.status === 0 && grep.stdout.trim().length > 0)
		feil.push(
			`ordreLager har fortsatt konsumenter: ${grep.stdout.trim().slice(0, 200)}`,
		);

	// Retur-siden lenker til ordresiden (T13-koblingen).
	const retur = les("apps/web/src/app/checkout/retur/page.tsx");
	if (retur && !/\/ordre\/\$\{ordre\.id\}/.test(retur))
		feil.push("checkout/retur/page.tsx lenker ikke til /ordre/[id]");

	logg(
		"STATISK",
		feil.length === 0,
		"(s) Server Component mot DB under RLS; kun visning; ordreLager pensjonert; retur-lenke på plass",
		feil.length
			? feil.join(" | ")
			: "SSR leser ordre/ordrelinje/betaling/kurv; ingen mutasjon i siden; alle seks stadier i koden; QR via lib/qr.ts; retur-siden lenker til /ordre/[id]",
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

		// ---------- login kari via webets egen flyt ----------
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
		const kKari = lagTokenKlient(apiUrl, anonNøkkel, token);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- P1/P2 fra TO produsenter (samme utvalg som T12) ----------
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

		// ---------- betalt ordre via T12-flyten ----------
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
		const kontakt = {
			navn: "Kari Verifikasjon",
			epost: KARI,
			telefon: "99887766",
		};
		const utkast = await postJson(
			base,
			"/api/ordre",
			{ ...kontakt, ...hentingValg },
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
		const dbOrdre = (
			await pg.query(
				`select id, status, belop_brutto::text, leveringsgebyr::text,
				        avrunding_til_stiftelse::text, kurv_id, opprettet
				   from public.ordre where id = $1`,
				[ordreId],
			)
		).rows[0];
		const dbLinjer = (
			await pg.query(
				`select ol.id, ol.linjetype, ol.mengde::text, ol.enhetspris::text,
				        ol.mva_sats::text, ol.parti_id, ol.produsent_id,
				        pa.sporings_id, pr.navn as produkt_navn
				   from public.ordrelinje ol
				   left join public.parti pa on pa.id = ol.parti_id
				   left join public.produkt pr on pr.id = pa.produkt_id
				  where ol.ordre_id = $1
				  order by ol.linjetype, ol.id`,
				[ordreId],
			)
		).rows;
		const dbKurv = (
			await pg.query(
				`select leveringsvalg, hentepunkt, adresse from public.kurv where id = $1`,
				[dbOrdre.kurv_id],
			)
		).rows[0];
		const dbBetaling = (
			await pg.query(
				`select belop::text, metode, status from public.betaling where ordre_id = $1`,
				[ordreId],
			)
		).rows[0];
		const vareFasit = dbLinjer.filter((l) => l.linjetype === "vare");
		console.log(`[E2] DB-fasit for ordre ${ordreId}:
  ordre    = ${JSON.stringify(dbOrdre)}
  linjer   = ${JSON.stringify(dbLinjer)}
  kurv     = ${JSON.stringify(dbKurv)}
  betaling = ${JSON.stringify(dbBetaling)}`);

		// ================== (i) korrekt tilstand fra DB ==================
		{
			const iFeil = [];
			const side1 = await hentSide(`${base}/ordre/${ordreId}`, jar);
			if (side1.status !== 200)
				iFeil.push(`GET /ordre/${ordreId}: ${side1.status} != 200`);
			if (dbOrdre.status !== "betalt")
				iFeil.push(`DB-status=${dbOrdre.status} != betalt (flyten sviktet)`);

			// Alle seks stadier vises.
			for (const tittel of STADIE_TITLER) {
				if (!side1.body.includes(tittel))
					iFeil.push(`stadiet «${tittel}» mangler i HTML`);
			}
			// Nåværende stadium markert (aria-current="step") == DB-status.
			const aktiv1 = lesAktivtStadium(side1.body);
			if (!aktiv1) iFeil.push('ingen <li aria-current="step"> i HTML');
			else if (!aktiv1.includes("Betalt"))
				iFeil.push(
					`aktivt stadium er ikke «Betalt»: ${aktiv1
						.replace(/<[^>]+>/g, " ")
						.trim()
						.slice(0, 80)}`,
				);

			// Beløp/status/henteinfo fra DB-radene (samme Intl som siden).
			const totalt = krDesimal.format(Number(dbOrdre.belop_brutto));
			if (!side1.body.includes(totalt))
				iFeil.push(
					`totalbeløp ${JSON.stringify(totalt)} (ordre.belop_brutto=${dbOrdre.belop_brutto}) mangler i HTML`,
				);
			const avrund = Number(dbOrdre.avrunding_til_stiftelse);
			if (avrund > 0 && !side1.body.includes(krDesimal.format(avrund)))
				iFeil.push(
					`avrunding ${dbOrdre.avrunding_til_stiftelse} kr mangler i HTML`,
				);
			if (dbKurv.hentepunkt && !side1.body.includes(dbKurv.hentepunkt))
				iFeil.push(
					`hentepunkt «${dbKurv.hentepunkt}» (kurv-raden) mangler i HTML`,
				);
			if (dbBetaling && !side1.body.includes(dbBetaling.status))
				iFeil.push(`betaling.status «${dbBetaling.status}» mangler i HTML`);
			if (!side1.body.includes(ordreId)) iFeil.push("ordre-id mangler i HTML");
			// Ferskhets-/kjøl-narrativet (funksjonsspec §3.1/§3.2).
			if (!side1.body.includes("Ferskhet og kjøling"))
				iFeil.push("ferskhets-/kjøl-narrativet mangler i HTML");
			if (!/kjøl/i.test(side1.body)) iFeil.push("kjøl-omtale mangler i HTML");

			// Manuell DB-flytt (lov i verify, aldri i sidekoden): betalt → plukket.
			await pg.query(
				`update public.ordre set status = 'plukket' where id = $1`,
				[ordreId],
			);
			const side2 = await hentSide(`${base}/ordre/${ordreId}`, jar);
			const aktiv2 = lesAktivtStadium(side2.body);
			if (!aktiv2 || !aktiv2.includes("Plukket"))
				iFeil.push(
					`etter UPDATE status='plukket': aktivt stadium ${
						aktiv2
							? `«${aktiv2
									.replace(/<[^>]+>/g, " ")
									.trim()
									.slice(0, 60)}»`
							: "(mangler)"
					} != «Plukket»`,
				);
			// Tilbake til betalt (DB-konsistens med betaling-raden).
			await pg.query(
				`update public.ordre set status = 'betalt' where id = $1`,
				[ordreId],
			);

			logg(
				"RUNTIME",
				iFeil.length === 0,
				"(i) E2: siden viser korrekt tilstand fra DB (betalt → markert; DB-flytt til 'plukket' → markert; beløp/henteinfo fra radene)",
				iFeil.length
					? iFeil.join(" | ")
					: `aria-current=«Betalt» ved DB-status betalt; etter UPDATE→plukket markeres «Plukket»; totalt ${totalt}, hentepunkt og betaling.status=${dbBetaling.status} matcher DB-radene; alle 6 stadier rendret`,
			);
			if (iFeil.length) krav.i = false;
		}

		// ================== (ii) RLS: hele ordren for kjøper; 404 for andre ==================
		{
			const iiFeil = [];
			const side = await hentSide(`${base}/ordre/${ordreId}`, jar);

			// Kjøper ser HELE sin ordre: hver vare-linje med navn og DB-linjebeløp.
			for (const l of vareFasit) {
				const linjeBelop = krDesimal.format(
					Math.round(Number(l.mengde) * Number(l.enhetspris) * 100) / 100,
				);
				if (l.produkt_navn && !side.body.includes(l.produkt_navn))
					iiFeil.push(`vare-linje «${l.produkt_navn}» mangler for kjøperen`);
				if (!side.body.includes(linjeBelop))
					iiFeil.push(
						`linjebeløp ${JSON.stringify(linjeBelop)} (${l.mengde}×${l.enhetspris}) mangler for kjøperen`,
					);
			}
			if (vareFasit.length < 2)
				iiFeil.push(`bare ${vareFasit.length} vare-linjer i DB (forventet 2)`);

			// «Annen bruker»: innlogget konto som verken er kjøper eller produsent
			// på ordrens linjer (produsent har LOV å se egne linjer, §14-R3).
			const ordreProdusenter = vareFasit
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
				iiFeil.push("fant ingen testbruker uten relasjon til ordren");
			} else {
				const jarAnnen = new CookieJar();
				const innAnnen = await postSkjema(
					base,
					"/api/auth/innlogging",
					{ epost: annen.epost, passord: LOKAL_TEST_PASSORD },
					jarAnnen,
				);
				if (innAnnen.status !== 303 || innAnnen.location.includes("feil="))
					iiFeil.push(
						`login ${annen.epost}: ${innAnnen.status} ${innAnnen.location}`,
					);
				const sideAnnen = await hentSide(`${base}/ordre/${ordreId}`, jarAnnen);
				// MERK: forespørselens egen URL (med ordre-id) ekkoes i App
				// Router-payloaden på 404-siden — det er requesterens egen input,
				// ikke DB-data. Lekkasje måles på DB-AVLEDEDE felter.
				const lekkasjerAnnen = [
					["totalbeløp", krDesimal.format(Number(dbOrdre.belop_brutto))],
					["hentepunkt", dbKurv.hentepunkt || ""],
					...vareFasit
						.filter((l) => l.produkt_navn)
						.map((l) => [`produktnavn «${l.produkt_navn}»`, l.produkt_navn]),
				].filter(([, verdi]) => verdi && sideAnnen.body.includes(verdi));
				console.log(
					`[E2] annen bruker (${annen.epost}) GET /ordre/${ordreId} → status=${sideAnnen.status}, URL-ekko av id=${sideAnnen.body.includes(ordreId)}, DB-data i responsen=${lekkasjerAnnen.length ? lekkasjerAnnen.map(([n]) => n).join(",") : "ingen"}`,
				);
				if (sideAnnen.status !== 404)
					iiFeil.push(`annen bruker fikk status ${sideAnnen.status} != 404`);
				for (const [navn] of lekkasjerAnnen)
					iiFeil.push(`annen bruker ser ${navn} i responsen (lekkasje)`);
			}

			// Uinnlogget: ærlig logg-inn-tilstand uten ordredata.
			const sideUinnlogget = await hentSide(`${base}/ordre/${ordreId}`, null);
			const lekkasjerUinnlogget = [
				["totalbeløp", krDesimal.format(Number(dbOrdre.belop_brutto))],
				["hentepunkt", dbKurv.hentepunkt || ""],
				...vareFasit
					.filter((l) => l.produkt_navn)
					.map((l) => [`produktnavn «${l.produkt_navn}»`, l.produkt_navn]),
			].filter(([, verdi]) => verdi && sideUinnlogget.body.includes(verdi));
			console.log(
				`[E2] uinnlogget GET /ordre/${ordreId} → status=${sideUinnlogget.status}, inneholder «Logg inn»=${sideUinnlogget.body.includes("Logg inn")}, DB-data i responsen=${lekkasjerUinnlogget.length ? lekkasjerUinnlogget.map(([n]) => n).join(",") : "ingen"}`,
			);
			if (
				sideUinnlogget.status !== 200 ||
				!sideUinnlogget.body.includes("Logg inn")
			)
				iiFeil.push(
					`uinnlogget: status=${sideUinnlogget.status}, «Logg inn»=${sideUinnlogget.body.includes("Logg inn")} — forventet ærlig logg-inn-tilstand`,
				);
			for (const [navn] of lekkasjerUinnlogget)
				iiFeil.push(`uinnlogget respons lekker ${navn}`);

			logg(
				"RUNTIME",
				iiFeil.length === 0,
				"(ii) E2: kjøper ser hele sin ordre (alle vare-linjer + DB-beløp); annen bruker 404 uten lekkasje; uinnlogget ærlig logg-inn",
				iiFeil.length
					? iiFeil.join(" | ")
					: `${vareFasit.length}/2 vare-linjer med navn+beløp hos kjøper; ${annen ? annen.epost : "?"} → 404 uten DB-data (beløp/hentepunkt/produktnavn); uinnlogget → 200 «Logg inn» uten ordredata`,
			);
			if (iiFeil.length) krav.ii = false;
		}

		// ================== (iii) QR deterministisk == lib/qr.ts-payload ==================
		{
			const iiiFeil = [];
			try {
				const farger = lesThemeFarger();
				const QRCode = require("qrcode");
				// Samme payload som packages/core/web/qr.ts (re-eksportert av
				// lib/qr.ts): sporingUrl(id) = https://kortreist.store/sporing/<id>.
				const referanser = new Map();
				for (const l of vareFasit) {
					if (!l.sporings_id) continue;
					referanser.set(
						l.sporings_id,
						(
							await QRCode.toString(
								`https://kortreist.store/sporing/${l.sporings_id}`,
								{
									type: "svg",
									errorCorrectionLevel: "M",
									margin: 1,
									color: { dark: farger.dark, light: farger.light },
								},
							)
						).trim(),
					);
				}
				if (referanser.size === 0)
					iiiFeil.push("ingen sporings_id på ordrens vare-linjer (fasit-feil)");

				const kall1 = await hentSide(`${base}/ordre/${ordreId}`, jar);
				const kall2 = await hentSide(`${base}/ordre/${ordreId}`, jar);
				if (kall1.status !== 200 || kall2.status !== 200) {
					iiiFeil.push("ett av to QR-kall ga ikke 200");
				} else {
					const qr1 = lesSvger(kall1.body).filter((s) =>
						s.includes(farger.dark),
					);
					const qr2 = lesSvger(kall2.body).filter((s) =>
						s.includes(farger.dark),
					);
					if (
						qr1.length !== referanser.size ||
						qr2.length !== referanser.size
					) {
						iiiFeil.push(
							`fant ${qr1.length}/${qr2.length} QR-SVG-er (forventet ${referanser.size} — én per vare-linje)`,
						);
					} else {
						if (JSON.stringify(qr1) !== JSON.stringify(qr2))
							iiiFeil.push(
								"QR-SVG-ene er ulike over to kall (ikke deterministisk)",
							);
						for (const [sporingsId, referanse] of referanser) {
							const treff = qr1.filter((s) => s === referanse).length;
							if (treff !== 1)
								iiiFeil.push(
									`QR for ${sporingsId}: ${treff} treff != 1 mot lib/qr.ts-referansen`,
								);
						}
						// Lenken QR-en løses til finnes også som <a href> (samme payload).
						for (const sporingsId of referanser.keys()) {
							if (!kall1.body.includes(`/sporing/${sporingsId}`))
								iiiFeil.push(`lenke til /sporing/${sporingsId} mangler i HTML`);
						}
					}
				}
			} catch (e) {
				iiiFeil.push(String(e.message || e));
			}
			logg(
				"RUNTIME",
				iiiFeil.length === 0,
				"(iii) E2: QR byte-identisk over to kall OG == lib/qr.ts-payload (kortreist.store/sporing/<sporings_id>) per vare-linje",
				iiiFeil.length
					? iiiFeil.join(" | ")
					: `${vareFasit.length} QR-er deterministiske; payloads ${vareFasit.map((l) => l.sporings_id).join(", ")}`,
			);
			if (iiiFeil.length) krav.iii = false;
		}
	} catch (e) {
		console.error(`[verify-WEB-T13] flyt-feil: ${e.stack || e}`);
		krav.i = false;
		krav.ii = false;
		krav.iii = false;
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
		`\n[verify-WEB-T13] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T13] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
