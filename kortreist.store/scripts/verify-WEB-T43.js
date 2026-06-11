#!/usr/bin/env node
/**
 * verify-WEB-T43.js — selv-verifisering for WEB-T43 (ordrebekreftelse på
 * VARIG MEDIUM, angrerettloven § 18 — juridisk funn #11). Evidensklasse E3:
 * den fangede utgående meldingen og Postgres-radene printes side om side.
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Nøkler hentes runtime fra `supabase status`; DB-fasit måles direkte i
 * Postgres via LOKAL_DB_URL fra .env.local (pg). Ingen nøkler logges.
 *
 * RETTSLIG FASIT (lovtekst LEST — mnemnon-speil av lovdata.no/pro,
 * LOV-2014-06-20-27, canonical hash sha256:0259b0ae…f245): § 18 (1)
 * «skriftlig bekreftelse … på et varig medium»; § 5 f varig medium =
 * opplysningene «i fremtiden … tilgjengelige i uendret form» → meldingen
 * skal være KOMPLETT i seg selv, ikke en lenke; § 18 (2) → § 8 (1)-feltene.
 *
 * Krav (ordre WEB-T43 — exit 0 KUN hvis alle fem passerer):
 *  (s)   STATISK  adapter-mønsteret: core/epost/{type,adapter}.ts speiler
 *        Vipps-adapterarkitekturen (interface + simulert impl + factory,
 *        idempotencyKey-kontrakt, EU/EØS-databehandlerkrav dokumentert,
 *        ingen eksterne kall/Date.now()); byggOrdrebekreftelse er ren
 *        funksjon med angrerettAvsnitt(linjer) som T35-koblingspunkt;
 *        0029 har unik (ordre_id, type), eier-RLS uten anon og uten
 *        update/delete; web ser kun factory (aldri SimulertEpostAdapter);
 *        retur-ruten har koblingen.
 *  (i)   RUNTIME E3  betalt ordre via T12-flyten (kurv fra TO produsenter,
 *        henting + rund-opp) → NØYAKTIG ÉN epost_utboks-rad, og innholdet
 *        sammenlignes FELT FOR FELT mot Postgres-radene: per varelinje
 *        (produktnavn, mengde+enhet, enhetspris, linjebeløp, mva-sats,
 *        selger-av-rekord), leveringsgebyr-linje (flyt 2), frivillig
 *        avrunding, total == belop_brutto, hentepunkt/adresse, mottaker ==
 *        kjøpers autentiserte e-post. Begge printes.
 *  (ii)  RUNTIME E3  idempotens: dobbel PARALLELL retur-redirect + 2
 *        parallelle + 1 sekvensiell POST /api/ordre/bekreftelse + 1
 *        retur-replay → fortsatt ÉN rad (antall printes). Ekte
 *        parallell-insert-race bevises i flyt 2: utboks-raden slettes og
 *        2 parallelle re-trigger-kall kjøres → Postgres-constrainten
 *        avgjør, nøyaktig én rad igjen.
 *  (iii) RUNTIME E3  varig medium-format: meldingen (tekst OG html) er
 *        komplett og selvstendig — alle nøkkelopplysninger står i SELVE
 *        meldingsteksten også etter at alle URL-er strippes (lenke til
 *        nettside er ikke nok, § 5 f); html er semantisk (lang="nb") uten
 *        eksterne ressurser (ingen <img>/src=).
 *  (iv)  RUNTIME E3  tilgang: uinnlogget POST → 401; fremmed bruker (ole)
 *        mot karis ordre → 404 og ingen ny rad; anon har INGEN tilgang til
 *        epost_utboks; fremmed authenticated ser 0 rader; eieren ser sin.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T43.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT.)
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

const KARI = "kari@kunde.no"; // forbruker — kjøper
const OLE = "ole@bonde.no"; // fremmed bruker i (iv)
const START_FRIST_MS = 90 * 1000;
const GEBYR_LEVERING_KRONER = 99; // core-kontrakten (§7) — som T12
const MENGDE_P1 = 1;
const MENGDE_P2 = 2;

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
// Eksakt penge-/formatspeiling av core/epost/ordrebekreftelse.ts —
// verify regner SAMME formatering fra Postgres-tekstene (aldri flyttall).
// ------------------------------------------------------------------
function tekstTilOre(numeriskTekst) {
	const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(numeriskTekst).trim());
	if (!m) throw new Error(`ikke et numeric(12,2)-beløp: ${numeriskTekst}`);
	return Number(m[1]) * 100 + Number((m[2] || "0").padEnd(2, "0"));
}

/** Speil av formatKronerOre (core/epost/ordrebekreftelse.ts). */
function formatKronerOre(ore) {
	const kroner = Math.floor(ore / 100);
	const rest = ore % 100;
	const kronerTekst = String(kroner).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
	return `${kronerTekst},${String(rest).padStart(2, "0")} kr`;
}

/** Speil av formatMengde (core/epost/ordrebekreftelse.ts). */
function formatMengde(mengde, enhet) {
	const tall = String(mengde).replace(".", ",");
	return enhet ? `${tall} ${enhet}` : `${tall} ×`;
}

/** numeric(12,3)-mengde-tekst → linjebeløp i øre (half-up som builderen). */
function linjeBelopOre(enhetsprisTekst, mengdeTall) {
	const prisOre = tekstTilOre(enhetsprisTekst);
	const mengdeTusendeler = Math.round(mengdeTall * 1000);
	const tusendelsOre = prisOre * mengdeTusendeler;
	const rest = tusendelsOre % 1000;
	return (tusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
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

async function hentRedirect(url, jar) {
	const res = await fetch(url, {
		headers: jar && jar.kart.size ? { cookie: jar.header() } : {},
		redirect: "manual",
		signal: AbortSignal.timeout(30000),
	});
	if (jar) jar.oppdaterFra(res);
	return { status: res.status, location: res.headers.get("location") || "" };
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
		global: accessToken
			? { headers: { Authorization: `Bearer ${accessToken}` } }
			: {},
	});
}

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

function morgendagensSlotId() {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}/16-18`;
}

// ------------------------------------------------------------------
// (s) STATISK: adapter-mønsteret, migrasjonen og koblingene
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
	const utenKommentarer = (kilde) =>
		(kilde || "")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("\n")
			.map((l) => l.replace(/(^|\s)\/\/.*$/, "$1"))
			.join("\n");

	// --- type.ts: grensesnitt + idempotensnøkkel + EU/EØS + varig medium ---
	const type = les("packages/core/epost/type.ts");
	if (type) {
		for (const [hva, mønster] of [
			["EpostAdapter-interface", /export interface EpostAdapter/],
			["sendEpost i grensesnittet", /sendEpost\(/],
			["idempotencyKey-kontrakt", /idempotencyKey: string/],
			["EU/EØS-databehandlerkrav dokumentert", /EU\/EØS/],
			["varig medium-forankring (§ 18)", /§ ?18/],
			["varig medium-definisjonen (§ 5 f)", /§ ?5 f/],
			["lovens kildeanker (LOV-2014-06-20-27)", /LOV-2014-06-20-27/],
			["tekst-felt (komplett ren tekst)", /tekst: string/],
			["html-felt", /html: string/],
		]) {
			if (!mønster.test(type)) feil.push(`epost/type.ts: mangler ${hva}`);
		}
		if (/fetch\(/.test(utenKommentarer(type)))
			feil.push("epost/type.ts: ser ut til å kalle nett");
	}

	// --- adapter.ts: simulert impl + factory, ingen eksterne kall ---
	const adapter = les("packages/core/epost/adapter.ts");
	if (adapter) {
		const kode = utenKommentarer(adapter);
		if (!/implements EpostAdapter/.test(adapter))
			feil.push("epost/adapter.ts: implementerer ikke EpostAdapter");
		if (!/export function hentEpostAdapter/.test(adapter))
			feil.push("epost/adapter.ts: factory hentEpostAdapter mangler");
		if (!/export function epostModus/.test(adapter))
			feil.push("epost/adapter.ts: epostModus (byttepunkt-flagg) mangler");
		if (!/simulert/i.test(adapter))
			feil.push("epost/adapter.ts: simulert modus er ikke ærlig merket");
		if (!/globalThis/.test(adapter))
			feil.push("epost/adapter.ts: mangler globalThis-singleton (T12-mønster)");
		if (/Date\.now\(\)/.test(kode))
			feil.push("epost/adapter.ts: Date.now() (ikke-deterministisk id)");
		if (/fetch\(|smtp|nodemailer|sendgrid|resend|mailgun/i.test(kode))
			feil.push("epost/adapter.ts: ser ut til å kalle ekstern tjeneste");
	}

	// --- ordrebekreftelse.ts: ren builder + T35-koblingspunkt ---
	const builder = les("packages/core/epost/ordrebekreftelse.ts");
	if (builder) {
		const kode = utenKommentarer(builder);
		for (const [hva, mønster] of [
			["byggOrdrebekreftelse", /export function byggOrdrebekreftelse/],
			[
				"angrerettAvsnitt(linjer) — T35-koblingspunkt",
				/export function angrerettAvsnitt\(\s*linjer: AngrerettLinje\[\]/,
			],
			[
				"angreskjemaLinjer (§ 8 h annet punktum)",
				/export function angreskjemaLinjer/,
			],
			["ferskvareunntaket § 22 b", /§ 22 bokstav b/],
			["angreskjema-forskriften som kilde", /FOR-2014-06-20-777/],
			["selger-av-rekord per linje", /selgerAvRekord/],
			["html-escaping av DB-data", /function escapeHtml/],
		]) {
			if (!mønster.test(builder))
				feil.push(`epost/ordrebekreftelse.ts: mangler ${hva}`);
		}
		if (/fetch\(|supabase|from\(/.test(kode))
			feil.push(
				"epost/ordrebekreftelse.ts: skal være ren funksjon uten DB/nett",
			);
	}

	// --- migrasjon 0029: unik-vakt + eier-RLS uten anon, append-only ---
	const migrasjon = les("supabase/migrations/0029_epost_utboks.sql");
	if (migrasjon) {
		if (!/unique \(ordre_id, type\)/.test(migrasjon))
			feil.push("0029: unik (ordre_id, type)-idempotensvakt mangler");
		if (!/enable row level security/.test(migrasjon))
			feil.push("0029: RLS er ikke skrudd på");
		if (
			!/grant select, insert on table public\.epost_utboks to authenticated;/.test(
				migrasjon,
			)
		)
			feil.push("0029: målrettet grant til authenticated mangler");
		if (/grant[^;]+epost_utboks[^;]+to[^;]*\banon\b/i.test(migrasjon))
			feil.push("0029: anon har fått grant på utboksen (skal IKKE)");
		if (/create policy[^;]*for (update|delete)/i.test(migrasjon))
			feil.push(
				"0029: update/delete-policy finnes (utboksen skal være append-only)",
			);
		if (!/mine_ordrelinje_produkter/.test(migrasjon))
			feil.push("0029: lese-RPC for produktnavn på egne ordrelinjer mangler");
	}

	// --- web: kun factory, aldri simulert-klassen direkte ---
	const lib = les("apps/web/src/lib/ordrebekreftelse.ts");
	if (lib) {
		if (!/hentEpostAdapter/.test(lib))
			feil.push("lib/ordrebekreftelse.ts: bruker ikke adapter-factory");
		if (/SimulertEpostAdapter/.test(lib))
			feil.push(
				"lib/ordrebekreftelse.ts: importerer SimulertEpostAdapter direkte",
			);
		if (!/23505/.test(lib))
			feil.push("lib/ordrebekreftelse.ts: håndterer ikke unik-vakten (23505)");
		if (!/mine_ordrelinje_produkter/.test(lib))
			feil.push("lib/ordrebekreftelse.ts: leser ikke produktnavn via 0029-RPC");
		if (/create\s+(or\s+replace\s+)?function/i.test(lib))
			feil.push("lib/ordrebekreftelse.ts: definerer SQL-funksjon i web-laget");
	}

	const rute = les("apps/web/src/app/api/ordre/bekreftelse/route.ts");
	if (rute) {
		if (!/sammeOpphav/.test(rute))
			feil.push("api/ordre/bekreftelse: mangler opphavs-vern");
		if (!/sendOrdrebekreftelse/.test(rute))
			feil.push("api/ordre/bekreftelse: kaller ikke fellesmotoren");
		if (!/zod|z\.uuid/.test(rute))
			feil.push("api/ordre/bekreftelse: mangler zod-validering");
		if (!/status: 401/.test(rute) || !/status: 404/.test(rute))
			feil.push("api/ordre/bekreftelse: mangler ærlige 401/404-svar");
	}

	const retur = les("apps/web/src/app/api/vipps/retur/route.ts");
	if (retur) {
		if (!/sendOrdrebekreftelse|sendBekreftelseFor/.test(retur))
			feil.push("api/vipps/retur: mangler bekreftelses-koblingen (T43)");
		if (!/ordre_betalt_hendelse_b/.test(retur))
			feil.push("api/vipps/retur: Hendelse B-RPC-en er borte (regresjon)");
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s) adapter-mønster (type+simulert+factory, EU/EØS, idempotencyKey), 0029-vakt/RLS, ren builder m/ T35-punkt, koblinger",
		feil.length
			? feil.join(" | ")
			: "epost/type.ts + adapter.ts speiler Vipps-mønsteret uten eksterne kall; 0029 unik (ordre_id,type) + eier-RLS uten anon/update/delete; byggOrdrebekreftelse ren m/ angrerettAvsnitt(linjer); web ser kun factory; retur-ruten koblet",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s: true, i: true, ii: true, iii: true, iv: true };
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
		oppsummerOgAvslutt({ ...krav, i: false, ii: false, iii: false, iv: false });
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
				oppsummerOgAvslutt({
					...krav,
					i: false,
					ii: false,
					iii: false,
					iv: false,
				});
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
			oppsummerOgAvslutt({
				...krav,
				i: false,
				ii: false,
				iii: false,
				iv: false,
			});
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
			oppsummerOgAvslutt({
				...krav,
				i: false,
				ii: false,
				iii: false,
				iv: false,
			});
			return;
		}
		const kKari = lagTokenKlient(apiUrl, anonNøkkel, token);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- P1/P2 fra TO produsenter (Postgres-fasit) ----------
		const katalog = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris_tekst, pa.selger_av_rekord,
			        pa.hentested, pr.navn as produkt_navn, pr.enhet, pr.produsent_id,
			        ps.navn as produsent_navn, ps.sted as produsent_sted,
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
			oppsummerOgAvslutt({
				...krav,
				i: false,
				ii: false,
				iii: false,
				iv: false,
			});
			return;
		}

		// ---------- testforutsetning (T12-mønsteret, idempotent) ----------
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
		// Øre-desimal så frivillig avrunding > 0 i flyt 1 (samme triks som T12).
		{
			const p1Ore = tekstTilOre(P1.pris_tekst);
			const p2Ore = tekstTilOre(P2.pris_tekst);
			if ((p1Ore * MENGDE_P1 + p2Ore * MENGDE_P2) % 100 === 0) {
				await pg.query(
					`update public.parti set pris_grunnlag = trunc(pris_grunnlag) + 0.37
					  where id = $1`,
					[P1.id],
				);
			}
		}
		const fasit = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris_tekst, pa.hentested
			   from public.parti pa where pa.id = any($1::uuid[])`,
			[[P1.id, P2.id]],
		);
		for (const rad of fasit.rows) {
			const mål = rad.id === P1.id ? P1 : P2;
			mål.pris_tekst = rad.pris_tekst;
			mål.hentested = rad.hentested;
		}

		// ---------- felles flyt-hjelpere (T12-mønsteret) ----------
		async function leggIKurvOgReserver() {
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
				if (res.error)
					throw new Error(`reserver_for_kurv: ${res.error.message}`);
			}
			return kurvId;
		}

		const kontakt = {
			navn: "Kari Verifikasjon",
			epost: KARI,
			telefon: "99887766",
		};

		async function startBetaling(kurvId, valg) {
			const utkast = await postJson(
				base,
				"/api/ordre",
				{ ...kontakt, ...valg.ordre },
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
				{ kurv_id: kurvId, rund_opp: valg.rundOpp, ...valg.ordre },
				jar,
			);
			if (start.status !== 200 || !start.json) {
				throw new Error(
					`/api/vipps/start: ${start.status} ${JSON.stringify(start.json || {}).slice(0, 200)}`,
				);
			}
			return start.json;
		}

		// ---------- DB-fasit for en ordre (rå rader) ----------
		async function dbFasit(ordreId) {
			const ordre = await pg.query(
				`select id, status, belop_brutto::text, leveringsgebyr::text,
				        avrunding_til_stiftelse::text, kurv_id, opprettet
				   from public.ordre where id = $1`,
				[ordreId],
			);
			const linjer = await pg.query(
				`select ol.id, ol.linjetype, ol.selger_av_rekord,
				        ol.mengde::float8 as mengde, ol.enhetspris::text as enhetspris,
				        ol.mva_sats::text as mva_sats,
				        pr.navn as produkt_navn, pr.enhet,
				        ps.navn as produsent_navn, ps.sted as produsent_sted
				   from public.ordrelinje ol
				   left join public.parti pa on pa.id = ol.parti_id
				   left join public.produkt pr on pr.id = pa.produkt_id
				   left join public.produsent ps on ps.id = ol.produsent_id
				  where ol.ordre_id = $1
				  order by ol.opprettet, ol.id`,
				[ordreId],
			);
			const kurv = await pg.query(
				`select k.leveringsvalg, k.hentepunkt, k.adresse
				   from public.kurv k join public.ordre o on o.kurv_id = k.id
				  where o.id = $1`,
				[ordreId],
			);
			const utboks = await pg.query(
				`select id, ordre_id, type, bruker_id, mottaker, emne,
				        innhold_tekst, innhold_html, adapter_status,
				        adapter_melding_id, opprettet
				   from public.epost_utboks where ordre_id = $1
				  order by opprettet`,
				[ordreId],
			);
			return {
				ordre: ordre.rows[0] || null,
				linjer: linjer.rows,
				kurv: kurv.rows[0] || null,
				utboks: utboks.rows,
			};
		}

		/** Felt-for-felt-sammenligning melding ↔ Postgres-rader. */
		function sammenlignMeldingMotDb(navn, fasitData, forventninger) {
			const feil = [];
			const rad = fasitData.utboks[0];
			if (!rad) {
				feil.push("ingen utboks-rad å sammenligne");
				return feil;
			}
			const { ordre, linjer, kurv } = fasitData;
			const begge = (beskrivelse, delstreng) => {
				for (const [format, innhold] of [
					["tekst", rad.innhold_tekst],
					["html", rad.innhold_html],
				]) {
					if (!innhold.includes(delstreng)) {
						feil.push(`${format}: mangler ${beskrivelse} «${delstreng}»`);
					}
				}
			};

			if (rad.type !== "ordrebekreftelse")
				feil.push(`type=${rad.type} != ordrebekreftelse`);
			if (rad.mottaker !== KARI)
				feil.push(`mottaker=${rad.mottaker} != kjøpers autentiserte ${KARI}`);
			if (rad.adapter_status !== "simulert_lagret")
				feil.push(
					`adapter_status=${rad.adapter_status} != simulert_lagret (ærlig merking)`,
				);
			if (!rad.emne.includes(ordre.id))
				feil.push(`emne «${rad.emne}» mangler ordre-id`);
			begge("ordre-id", ordre.id);

			// Varelinjene — felt for felt mot ordrelinje+produkt+produsent-radene.
			for (const l of linjer.filter((x) => x.linjetype === "vare")) {
				if (!l.produkt_navn) {
					feil.push(`DB: ordrelinje ${l.id} mangler produktnavn (join)`);
					continue;
				}
				begge("produktnavn (§ 8 a)", l.produkt_navn);
				begge(
					`mengde+enhet for ${l.produkt_navn}`,
					formatMengde(l.mengde, l.enhet),
				);
				begge(
					`enhetspris for ${l.produkt_navn}`,
					`à ${formatKronerOre(tekstTilOre(l.enhetspris))}`,
				);
				begge(
					`linjebeløp for ${l.produkt_navn}`,
					formatKronerOre(linjeBelopOre(l.enhetspris, l.mengde)),
				);
				const mvaProsent = Math.round(Number(l.mva_sats) * 100);
				begge(`mva-sats for ${l.produkt_navn}`, `${mvaProsent} % mva`);
				const selger =
					l.selger_av_rekord === "kortreist"
						? "Selges av Kortreist"
						: `Selges av ${l.produsent_sted ? `${l.produsent_navn} (${l.produsent_sted})` : l.produsent_navn}`;
				begge(`selger-av-rekord (§ 8 d) for ${l.produkt_navn}`, selger);
			}

			// Beløpskjeden mot ordre-raden.
			const bruttoOre = tekstTilOre(ordre.belop_brutto);
			const gebyrOre = tekstTilOre(ordre.leveringsgebyr);
			const avrundOre = tekstTilOre(ordre.avrunding_til_stiftelse);
			// Totalen (§ 8 e): i tekst som hel linje; i html står etikett og
			// beløp i hver sin tabellcelle (begge <strong>) — celle-presist.
			if (
				!rad.innhold_tekst.includes(
					`Totalt betalt (inkl. mva): ${formatKronerOre(bruttoOre)}`,
				)
			) {
				feil.push(
					`tekst: mangler total == ordre.belop_brutto «${formatKronerOre(bruttoOre)}» (§ 8 e)`,
				);
			}
			if (
				!rad.innhold_html.includes("Totalt betalt (inkl. mva)") ||
				!rad.innhold_html.includes(
					`<strong>${formatKronerOre(bruttoOre)}</strong>`,
				)
			) {
				feil.push(
					`html: mangler total == ordre.belop_brutto «${formatKronerOre(bruttoOre)}» (§ 8 e)`,
				);
			}
			if (forventninger.gebyr) {
				begge(
					"leveringsgebyr-linje == ordre.leveringsgebyr",
					`Levering (inkl. 25 % mva)`,
				);
				begge("leveringsgebyr-beløp", formatKronerOre(gebyrOre));
				if (gebyrOre === 0) feil.push("forventet gebyr > 0 i denne flyten");
			}
			if (forventninger.avrunding) {
				if (avrundOre <= 0)
					feil.push("testforutsetning: avrunding ble 0 (skal være > 0)");
				begge("frivillig avrunding (egen linje)", "Frivillig avrunding");
				begge("avrundingsbeløp", formatKronerOre(avrundOre));
			}

			// Hente-/leveringsinfo fra kurv-raden (§ 8 g).
			if (forventninger.henting) {
				if (!kurv || !kurv.hentepunkt) feil.push("DB: kurv.hentepunkt mangler");
				else begge("hentepunkt (kurv-raden)", kurv.hentepunkt);
			} else {
				if (!kurv || !kurv.adresse) feil.push("DB: kurv.adresse mangler");
				else begge("leveringsadresse (kurv-raden)", kurv.adresse);
			}

			// Betaling + identitet/kontakt.
			begge("betalingsmåte (§ 8 g)", "Vipps");
			begge("kontaktpunkt (§ 8 d)", "hei@kortreist.store");
			return feil;
		}

		const hentingValg = {
			leveringsvalg: "henting",
			hentested: P1.hentested,
			hente_slot: morgendagensSlotId(),
		};

		// ================== FLYT 1: henting + rund_opp, DOBBEL PARALLELL retur ==================
		const kurv1 = await leggIKurvOgReserver();
		const start1 = await startBetaling(kurv1, {
			rundOpp: true,
			ordre: hentingValg,
		});
		const returUrl1 = new URL(start1.videre_url, base).href;
		const retur1Svar = await Promise.all([
			hentRedirect(returUrl1, jar),
			hentRedirect(returUrl1, jar),
		]);
		const m1 = retur1Svar[0].location.match(/[?&]ordre=([0-9a-f-]{36})/i);
		const ordre1Id = m1 ? m1[1] : null;
		if (!ordre1Id) {
			throw new Error(
				`flyt 1: ingen ordre-id i redirect (${retur1Svar.map((s) => `${s.status} ${s.location}`).join(" | ")})`,
			);
		}

		const fasit1 = await dbFasit(ordre1Id);

		// ---------- E3: fanget melding og DB-rader SIDE OM SIDE ----------
		console.log(
			`\n[E3] ===== Postgres-radene (flyt 1, ordre ${ordre1Id}) =====`,
		);
		console.log(`  ordre      = ${JSON.stringify(fasit1.ordre)}`);
		for (const l of fasit1.linjer) {
			console.log(`  ordrelinje = ${JSON.stringify(l)}`);
		}
		console.log(`  kurv       = ${JSON.stringify(fasit1.kurv)}`);
		console.log(
			`  utboks-rad = ${JSON.stringify(
				fasit1.utboks.map((u) => ({
					id: u.id,
					ordre_id: u.ordre_id,
					type: u.type,
					mottaker: u.mottaker,
					emne: u.emne,
					adapter_status: u.adapter_status,
					adapter_melding_id: u.adapter_melding_id,
					tekst_lengde: u.innhold_tekst.length,
					html_lengde: u.innhold_html.length,
				})),
			)}`,
		);
		console.log(`[E3] ===== Fanget utgående melding (innhold_tekst) =====`);
		console.log(
			(fasit1.utboks[0] ? fasit1.utboks[0].innhold_tekst : "(ingen rad)")
				.split("\n")
				.map((l) => `  | ${l}`)
				.join("\n"),
		);
		console.log(`[E3] ===== slutt melding =====\n`);

		// ================== (i) én bekreftelse, felt for felt mot DB ==================
		{
			const iFeil = [];
			if (fasit1.utboks.length !== 1)
				iFeil.push(`${fasit1.utboks.length} utboks-rader != 1`);
			if (!fasit1.ordre || fasit1.ordre.status !== "betalt")
				iFeil.push(`ordre.status=${(fasit1.ordre || {}).status} != betalt`);
			// bruker_id på raden == karis bruker-rad (eier-formen fra 0029).
			const kariBruker = await pg.query(
				`select b.id from public.bruker b
				   join auth.users u on u.id = b.auth_user_id
				  where u.email = $1`,
				[KARI],
			);
			if (
				fasit1.utboks[0] &&
				kariBruker.rows[0] &&
				fasit1.utboks[0].bruker_id !== kariBruker.rows[0].id
			) {
				iFeil.push(
					`utboks.bruker_id=${fasit1.utboks[0].bruker_id} != karis bruker ${kariBruker.rows[0].id}`,
				);
			}
			iFeil.push(
				...sammenlignMeldingMotDb("flyt 1", fasit1, {
					henting: true,
					avrunding: true,
					gebyr: false,
				}),
			);
			logg(
				"RUNTIME",
				iFeil.length === 0,
				"(i) E3: betalt ordre → nøyaktig ÉN fanget bekreftelse; innhold == Postgres-radene felt for felt",
				iFeil.length
					? iFeil.join(" | ")
					: `1 utboks-rad; mottaker=${KARI}; per varelinje: produktnavn+mengde+enhetspris+linjebeløp+mva+selger-av-rekord == ordrelinje/produkt/produsent-radene; total ${fasit1.ordre.belop_brutto} kr == belop_brutto; avrunding ${fasit1.ordre.avrunding_til_stiftelse} kr vist; hentepunkt fra kurv-raden (rader + melding printet over)`,
			);
			if (iFeil.length) krav.i = false;
		}

		// ================== (ii) idempotens: dobbel/parallell → én melding ==================
		{
			const iiFeil = [];
			// a) Dobbel parallell retur-redirect skjedde allerede (flyt 1-landingen).
			// b) 2 PARALLELLE + 1 sekvensiell POST mot re-trigger-ruten:
			const [pA, pB] = await Promise.all([
				postJson(base, "/api/ordre/bekreftelse", { ordre_id: ordre1Id }, jar),
				postJson(base, "/api/ordre/bekreftelse", { ordre_id: ordre1Id }, jar),
			]);
			const pC = await postJson(
				base,
				"/api/ordre/bekreftelse",
				{ ordre_id: ordre1Id },
				jar,
			);
			for (const [navn, svar] of [
				["parallell A", pA],
				["parallell B", pB],
				["sekvensiell C", pC],
			]) {
				if (svar.status !== 200)
					iiFeil.push(`${navn}: status=${svar.status} != 200`);
				const s = svar.json && svar.json.status;
				if (s !== "allerede_sendt" && s !== "sendt")
					iiFeil.push(`${navn}: status=${s} != sendt/allerede_sendt`);
			}
			// c) retur-replay (koblingspunkt 1 enda en gang):
			const replay = await hentRedirect(returUrl1, jar);
			if (
				replay.status !== 303 ||
				!replay.location.includes(`ordre=${ordre1Id}`)
			)
				iiFeil.push(`retur-replay: ${replay.status} ${replay.location}`);

			const antall1 = await pg.query(
				`select count(*)::int as n from public.epost_utboks where ordre_id = $1`,
				[ordre1Id],
			);
			console.log(
				`[E3] idempotens flyt 1: 2 parallelle retur-redirects + 2 parallelle + 1 sekvensiell re-trigger + 1 retur-replay → antall utboks-rader = ${antall1.rows[0].n}`,
			);
			if (antall1.rows[0].n !== 1)
				iiFeil.push(`${antall1.rows[0].n} utboks-rader != 1 etter 6 triggere`);

			logg(
				"RUNTIME",
				iiFeil.length === 0,
				"(ii) E3: dobbel + parallell trigger av begge koblingspunkter → fortsatt nøyaktig én melding",
				iiFeil.length
					? iiFeil.join(" | ")
					: `6 triggere (2 parallelle redirects, 2 parallelle + 1 sekvensiell POST, 1 replay) → 1 rad; re-trigger svarte allerede_sendt (antall printet over)`,
			);
			if (iiFeil.length) krav.ii = false;
		}

		// ================== FLYT 2: levering uten rund-opp + ekte parallell-insert-race ==================
		let fasit2 = null;
		{
			const kurv2 = await leggIKurvOgReserver();
			const start2 = await startBetaling(kurv2, {
				rundOpp: false,
				ordre: {
					leveringsvalg: "levering",
					adresse: "Storgata 1, 3256 Larvik",
				},
			});
			const retur2 = await hentRedirect(
				new URL(start2.videre_url, base).href,
				jar,
			);
			const m2 = retur2.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			const ordre2Id = m2 ? m2[1] : null;
			if (!ordre2Id)
				throw new Error(`flyt 2: ingen ordre-id (${retur2.location})`);
			fasit2 = await dbFasit(ordre2Id);

			const f2Feil = sammenlignMeldingMotDb("flyt 2", fasit2, {
				henting: false,
				avrunding: false,
				gebyr: true,
			});
			if (fasit2.utboks.length !== 1)
				f2Feil.push(`${fasit2.utboks.length} utboks-rader != 1`);
			console.log(
				`[E3] flyt 2 (levering): ordre=${JSON.stringify(fasit2.ordre)} utboks-rader=${fasit2.utboks.length} (gebyr-linje + adresse sammenlignet mot radene)`,
			);

			// EKTE parallell-insert-race på tvers av requests: fjern raden
			// (test-fixture via pg, forbi RLS) og fyr 2 PARALLELLE re-triggere —
			// Postgres-constrainten (0029) skal felle dommen: nøyaktig én rad.
			await pg.query(`delete from public.epost_utboks where ordre_id = $1`, [
				ordre2Id,
			]);
			const [rA, rB] = await Promise.all([
				postJson(base, "/api/ordre/bekreftelse", { ordre_id: ordre2Id }, jar),
				postJson(base, "/api/ordre/bekreftelse", { ordre_id: ordre2Id }, jar),
			]);
			const antall2 = await pg.query(
				`select count(*)::int as n from public.epost_utboks where ordre_id = $1`,
				[ordre2Id],
			);
			console.log(
				`[E3] parallell-race flyt 2: rad slettet → 2 parallelle re-triggere (svar: ${(rA.json || {}).status}/${(rB.json || {}).status}) → antall rader = ${antall2.rows[0].n}`,
			);
			if (antall2.rows[0].n !== 1)
				f2Feil.push(
					`parallell-race: ${antall2.rows[0].n} rader != 1 (constraint-vakten)`,
				);
			for (const [navn, svar] of [
				["race A", rA],
				["race B", rB],
			]) {
				if (svar.status !== 200)
					f2Feil.push(`${navn}: status=${svar.status} != 200`);
			}
			if (
				![rA, rB].some(
					(s) =>
						s.json &&
						(s.json.status === "sendt" || s.json.status === "allerede_sendt"),
				)
			)
				f2Feil.push("race: ingen av kallene rapporterte sendt/allerede_sendt");

			logg(
				"RUNTIME",
				f2Feil.length === 0,
				"(i+ii forts.) E3: leverings-flyt (gebyr-linje + adresse == radene) og ekte parallell-insert-race → én rad",
				f2Feil.length
					? f2Feil.join(" | ")
					: `flyt 2: gebyr ${fasit2.ordre.leveringsgebyr} kr som egen linje, adresse fra kurv-raden; slettet rad + 2 parallelle re-triggere → 1 rad (constrainten avgjorde)`,
			);
			if (f2Feil.length) {
				krav.i = false;
				krav.ii = false;
			}
		}

		// ================== (iii) varig medium: komplett og selvstendig ==================
		{
			const iiiFeil = [];
			const rad = fasit1.utboks[0];
			if (!rad) {
				iiiFeil.push("ingen utboks-rad");
			} else {
				const utenUrler = (s) => s.replace(/https?:\/\/\S+/g, "");
				const tekstUtenLenker = utenUrler(rad.innhold_tekst);
				const vareNavn = fasit1.linjer
					.filter((l) => l.linjetype === "vare")
					.map((l) => l.produkt_navn);
				const bruttoOre = tekstTilOre(fasit1.ordre.belop_brutto);
				// Nøkkelopplysningene skal stå i SELVE meldingsteksten — også
				// etter at alle URL-er er fjernet (§ 5 f: uendret form hos
				// forbrukeren; en nettside-lenke kan endres/fjernes).
				for (const [hva, delstreng] of [
					["ordre-id", fasit1.ordre.id],
					...vareNavn.map((n) => [`varenavn ${n}`, n]),
					["total", `Totalt betalt (inkl. mva): ${formatKronerOre(bruttoOre)}`],
					["angrerett-seksjon", "ANGRERETT"],
					["ferskvareunntaket (§ 22 b)", "§ 22 bokstav b"],
					["14-dagersfristen", "14 dager"],
					["angreskjema (§ 8 h)", "ANGRESKJEMA"],
					["angreskjema-erklæringen", "gå fra min avtale"],
					["hentepunkt", fasit1.kurv.hentepunkt],
					["selger-identitet/kontakt", "hei@kortreist.store"],
					["lovgrunnlaget", "angrerettloven § 18"],
					["reklamasjon (§ 8 g/l)", "forbrukerkjøpsloven"],
				]) {
					if (!tekstUtenLenker.includes(delstreng))
						iiiFeil.push(`tekst (uten URL-er): mangler ${hva}`);
				}
				if (rad.innhold_tekst.length < 1500)
					iiiFeil.push(
						`tekst er ${rad.innhold_tekst.length} tegn — for kort til å være komplett`,
					);
				// HTML: semantisk + selvstendig (ingen eksterne ressurser).
				if (!/<html lang="nb">/.test(rad.innhold_html))
					iiiFeil.push('html: mangler lang="nb"');
				if (!/<meta charset="utf-8">/.test(rad.innhold_html))
					iiiFeil.push("html: mangler charset");
				if (/<img\b|\bsrc=/.test(rad.innhold_html))
					iiiFeil.push("html: refererer eksterne ressurser (img/src)");
				for (const krevd of ["<h1", "<table", '<th scope="col"'])
					if (!rad.innhold_html.includes(krevd))
						iiiFeil.push(`html: mangler semantisk markup ${krevd}`);
				const htmlUtenLenker = utenUrler(rad.innhold_html);
				for (const n of vareNavn)
					if (!htmlUtenLenker.includes(n))
						iiiFeil.push(`html (uten URL-er): mangler varenavn ${n}`);
			}
			logg(
				"RUNTIME",
				iiiFeil.length === 0,
				"(iii) E3: varig medium — meldingen er komplett og selvstendig (ikke bare lenke), i tekst OG html",
				iiiFeil.length
					? iiiFeil.join(" | ")
					: `alle nøkkelopplysninger (ordre-id, varenavn, total, angrerett+angreskjema, hentepunkt, kontakt, § 18-grunnlag) står i meldingsteksten også med alle URL-er strippet; html semantisk (lang=nb, tabell m/ th scope) uten eksterne ressurser`,
			);
			if (iiiFeil.length) krav.iii = false;
		}

		// ================== (iv) tilgang: uinnlogget/fremmed/anon ==================
		{
			const ivFeil = [];
			// a) uinnlogget POST → 401.
			const anonPost = await postJson(
				base,
				"/api/ordre/bekreftelse",
				{ ordre_id: ordre1Id },
				null,
			);
			if (anonPost.status !== 401)
				ivFeil.push(`uinnlogget POST: status=${anonPost.status} != 401`);

			// b) fremmed bruker (ole) mot karis ordre → 404, ingen ny rad.
			const oleJar = new CookieJar();
			const oleInn = await postSkjema(
				base,
				"/api/auth/innlogging",
				{ epost: OLE, passord: LOKAL_TEST_PASSORD },
				oleJar,
			);
			const oleToken = hentAccessToken(oleJar);
			if (oleInn.status !== 303 || !oleToken) {
				ivFeil.push(`ole-login feilet (${oleInn.status})`);
			} else {
				const fremmed = await postJson(
					base,
					"/api/ordre/bekreftelse",
					{ ordre_id: ordre1Id },
					oleJar,
				);
				if (fremmed.status !== 404)
					ivFeil.push(
						`fremmed POST: status=${fremmed.status} != 404 (RLS-usynlig)`,
					);
			}
			const antallEtter = await pg.query(
				`select count(*)::int as n from public.epost_utboks where ordre_id = $1`,
				[ordre1Id],
			);
			if (antallEtter.rows[0].n !== 1)
				ivFeil.push(`etter avviste kall: ${antallEtter.rows[0].n} rader != 1`);

			// c) anon-nøkkel uten sesjon: INGEN tilgang til utboksen (revoke).
			const kAnon = lagTokenKlient(apiUrl, anonNøkkel, null);
			const anonLes = await kAnon.from("epost_utboks").select("id");
			if (!anonLes.error && (anonLes.data || []).length > 0)
				ivFeil.push(`anon kunne lese ${anonLes.data.length} utboks-rader`);

			// d) fremmed authenticated (ole) ser 0 rader; eier (kari) ser sine.
			if (oleToken) {
				const kOle = lagTokenKlient(apiUrl, anonNøkkel, oleToken);
				const oleLes = await kOle.from("epost_utboks").select("id");
				if ((oleLes.data || []).length > 0)
					ivFeil.push(`fremmed bruker leste ${oleLes.data.length} rader != 0`);
			}
			const kariLes = await kKari
				.from("epost_utboks")
				.select("id, ordre_id")
				.eq("ordre_id", ordre1Id);
			if (kariLes.error || (kariLes.data || []).length !== 1)
				ivFeil.push(
					`eier-lesing: kari ser ${(kariLes.data || []).length} rader != 1 (${(kariLes.error || {}).message || "ok"})`,
				);

			console.log(
				`[E3] tilgang: uinnlogget=${anonPost.status}, fremmed-POST=404-forventet, anon-select=${anonLes.error ? `avvist (${anonLes.error.code || "feil"})` : `${(anonLes.data || []).length} rader`}, eier-select=${(kariLes.data || []).length} rad`,
			);
			logg(
				"RUNTIME",
				ivFeil.length === 0,
				"(iv) E3: uinnlogget 401, fremmed 404 (ingen lekkasje/ny rad), anon null tilgang, kun eier leser egne",
				ivFeil.length
					? ivFeil.join(" | ")
					: `uinnlogget POST → 401; ole mot karis ordre → 404 og fortsatt 1 rad; anon-select avvist; ole ser 0, kari ser sin egen`,
			);
			if (ivFeil.length) krav.iv = false;
		}
	} catch (e) {
		console.error(`[verify-WEB-T43] flyt-feil: ${e.stack || e}`);
		krav.i = false;
		krav.ii = false;
		krav.iii = false;
		krav.iv = false;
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
		`\n[verify-WEB-T43] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T43] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
