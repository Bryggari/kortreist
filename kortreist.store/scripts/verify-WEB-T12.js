#!/usr/bin/env node
/**
 * verify-WEB-T12.js — selv-verifisering for WEB-T12 (Vipps web-flyt SIMULERT:
 * beginOrder → redirect → retur-landing → ordre betalt; §3/§14-R6/R-W3 —
 * evidensklasse E3: rå DB-tilstand inline). Alt kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime fra
 * `supabase status`; DB-fasit måles direkte i Postgres via LOKAL_DB_URL fra
 * .env.local (pg). Ingen nøkler/URL-er logges.
 *
 * Krav (ordre WEB-T12 — exit 0 KUN hvis alle fem passerer):
 *  (v)   STATISK  adapter-grensesnittet: packages/core/vipps/type.ts
 *        eksponerer create/get/capture-form med amount i minor units og
 *        feltene fra dokumentert ePayment-API (currency/value, reference
 *        ^[a-zA-Z0-9-]{8,64}$, returnUrl, userFlow WEB_REDIRECT, state-enum,
 *        Idempotency-Key, metadata) + kildeforankring (URL);
 *        simulertAdapter implementerer grensesnittet uten Date.now()/fetch;
 *        web-rutene importerer KUN factory/typer (aldri simulertAdapter
 *        direkte); CheckoutSkjema har adapter-styrt flagg «Vipps simulert til
 *        selskapsregistrering» + kall til /api/vipps/start (≥44px-rad og
 *        feil med handlingsråd); /checkout/retur er Server Component mot DB
 *        (ordreLager/localStorage pensjonert).
 *  (i)   RUNTIME E3  full flyt: login kari → kurv fra TO produsenter →
 *        reserver (T10-veien) → POST /api/ordre (beginOrder, utkast_klart) →
 *        POST /api/vipps/start → følg videre_url → /api/vipps/retur → 303 →
 *        Postgres: ordre.status='betalt', kurv.status='bestilt',
 *        reservasjoner 'konvertert' — radene printes rå.
 *  (ii)  RUNTIME E3  beløp: adapterbeløpet (amount.value fra start-svaret)
 *        er HELTALL øre og == betaling.belop×100 == ordre.belop_brutto×100,
 *        og kjeden re-regnes fra parti.pris_grunnlag-radene (::text, eksakt):
 *        sum(prisØre×mengde) + gebyrØre → ceil ved rund-opp. To flyter:
 *        rund_opp=true (henting) og rund_opp=false (levering, beløp MED
 *        øre-desimal → beviser tap-fri desimal→øre-konvertering).
 *  (iii) RUNTIME E3  avrunding → stiftelse: ordre.avrunding_til_stiftelse ==
 *        betaling.avrunding_til_stiftelse == ceil-differansen > 0, i EGEN
 *        kolonne ADSKILT fra Kortreist-inntekt (take_rate/spread re-regnet
 *        uavhengig fra parti-radene, upåvirket av avrundingen) — hele
 *        betaling-raden printes.
 *  (iv)  RUNTIME E3  idempotens: redirect-landingen fyres DOBBELT PARALLELT
 *        (Promise.all før første fullføring) + sekvensiell replay etterpå →
 *        nøyaktig ÉN ordre og ÉN betaling-rad per kurv (antall printes).
 *        Evidensklassifisering: samme prosess parallelt (promise-kart) =
 *        runtime-bevist; replay etter fullføring (RPC-vakt «Kurv allerede
 *        bestilt» + oppslag) = runtime-bevist; flerprosess = IKKE bevist her
 *        (0007 låser ikke kurv-raden — kjent base-begrensning, rapportert).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T12.js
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

const KARI = "kari@kunde.no"; // forbruker — kjøper i betalingsflyten
const START_FRIST_MS = 90 * 1000;
const GEBYR_LEVERING_KRONER = 99; // core-kontrakten: round(79 × 1,25) (§7)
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
// Eksakt penge-aritmetikk: numeric(12,2)-tekst fra Postgres → heltall øre.
// Aldri flyttall på pengeveien (enhets-kontrakten i ordre WEB-T12).
// ------------------------------------------------------------------
function tekstTilOre(numeriskTekst) {
	const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(numeriskTekst).trim());
	if (!m) throw new Error(`ikke et numeric(12,2)-beløp: ${numeriskTekst}`);
	return Number(m[1]) * 100 + Number((m[2] || "0").padEnd(2, "0"));
}
/** Half-up (Postgres round(numeric,2)-oppførsel) av t tideler-øre → øre. */
const halvOppTidelerTilOre = (tideler) => Math.floor((tideler + 5) / 10);

// ------------------------------------------------------------------
// Cookie-jar + sesjons-token (mønster fra verify-WEB-T10/T11)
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

/** GET uten å følge redirect — Location-headeren er selve beviset. */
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
		global: { headers: { Authorization: `Bearer ${accessToken}` } },
	});
}

// ------------------------------------------------------------------
// Postgres direkte (LOKAL_DB_URL fra .env.local) — beløpsfasiten måles på
// faktiske rader utenfor RLS. URL-en logges ALDRI; kun lokal vert.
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
// (v) STATISK: adapter-grensesnittet og flatene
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
	// det pensjonerte — samme prinsipp som verify-WEB-T05 (s1)).
	const utenKommentarer = (kilde) =>
		(kilde || "")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("\n")
			.map((l) => l.replace(/(^|\s)\/\/.*$/, "$1"))
			.join("\n");

	// --- type.ts: dokumentert ePayment-form (kildeforankret) ---
	const type = les("packages/core/vipps/type.ts");
	if (type) {
		for (const [hva, mønster] of [
			["VippsAdapter-interface", /export interface VippsAdapter/],
			["createPayment i grensesnittet", /createPayment\(/],
			["getPayment i grensesnittet", /getPayment\(/],
			["capturePayment i grensesnittet", /capturePayment\(/],
			["amount.currency-felt", /currency: VippsValuta/],
			["amount.value-felt (minor units)", /value: number/],
			["minor units dokumentert", /minor units/i],
			["reference-regex fra API-spec", /\[a-zA-Z0-9-\]\{8,64\}/],
			["returnUrl-felt", /returnUrl: string/],
			["userFlow WEB_REDIRECT", /"WEB_REDIRECT"/],
			["state-enum CREATED", /"CREATED"/],
			["state-enum AUTHORIZED", /"AUTHORIZED"/],
			["state-enum ABORTED", /"ABORTED"/],
			["state-enum EXPIRED", /"EXPIRED"/],
			["state-enum TERMINATED", /"TERMINATED"/],
			["Idempotency-Key-kontrakt", /idempotencyKey: string/],
			["metadata-felt (maks 5 par)", /metadata\?:/],
			["modificationAmount (capture)", /modificationAmount/],
			["kildeforankring (URL)", /developer\.vippsmobilepay\.com/],
			["tap-fri kroner→øre", /export function kronerTilOre/],
		]) {
			if (!mønster.test(type)) feil.push(`type.ts: mangler ${hva}`);
		}
	}

	// --- simulertAdapter: implementerer grensesnittet, ingen ekte kall ---
	const sim = les("packages/core/vipps/simulertAdapter.ts");
	if (sim) {
		const simKode = utenKommentarer(sim);
		if (!/implements VippsAdapter/.test(sim))
			feil.push("simulertAdapter.ts: implementerer ikke VippsAdapter");
		if (/Date\.now\(\)/.test(simKode))
			feil.push("simulertAdapter.ts: Date.now() (ikke-deterministisk id)");
		if (/fetch\(/.test(simKode) || /vipps\.no/.test(simKode))
			feil.push("simulertAdapter.ts: ser ut til å kalle ekte endepunkt");
	}

	// --- vipps.ts-broen: factory + pensjonert Date.now()-mock ---
	const bro = les("packages/core/vipps.ts");
	if (bro) {
		if (!/export function hentVippsAdapter/.test(bro))
			feil.push("vipps.ts: factory hentVippsAdapter mangler");
		if (!/export function vippsModus/.test(bro))
			feil.push("vipps.ts: vippsModus (adapter-styrt UI-flagg) mangler");
		if (!/from "\.\/vipps\/type"/.test(bro))
			feil.push("vipps.ts: re-eksporterer ikke vipps/type");
		if (/Date\.now\(\)/.test(utenKommentarer(bro)))
			feil.push("vipps.ts: Date.now()-mocken er ikke pensjonert");
	}

	// --- web-rutene: kun grensesnittet/factory, aldri simulertAdapter ---
	for (const rel of [
		"apps/web/src/app/api/vipps/start/route.ts",
		"apps/web/src/app/api/vipps/retur/route.ts",
	]) {
		const kilde = les(rel);
		if (!kilde) continue;
		if (!/from "@kortreist\/core\/vipps"/.test(kilde))
			feil.push(`${rel}: importerer ikke adapter-factory fra core/vipps`);
		if (/vipps\/simulertAdapter/.test(kilde))
			feil.push(
				`${rel}: importerer simulertAdapter direkte (skal kun se grensesnittet)`,
			);
		if (/create\s+(or\s+replace\s+)?function/i.test(kilde))
			feil.push(`${rel}: definerer SQL-funksjon (ny RPC er forbudt)`);
	}
	const startRute = les("apps/web/src/app/api/vipps/start/route.ts");
	if (startRute && !/sammeOpphav/.test(startRute))
		feil.push("api/vipps/start: mangler opphavs-vern");
	const returRute = les("apps/web/src/app/api/vipps/retur/route.ts");
	if (returRute) {
		if (!/getPayment/.test(returRute))
			feil.push(
				"api/vipps/retur: verifiserer ikke tilstanden server-side (getPayment)",
			);
		if (!/ordre_betalt_hendelse_b/.test(returRute))
			feil.push("api/vipps/retur: kaller ikke DB-RPC-en (Hendelse B)");
		if (!/Kurv allerede bestilt/.test(returRute))
			feil.push("api/vipps/retur: mangler replay-vakt (Kurv allerede bestilt)");
	}

	// --- CheckoutSkjema: adapter-styrt flagg + /api/vipps/start (Del 8) ---
	const skjema = les("apps/web/src/app/checkout/CheckoutSkjema.tsx");
	if (skjema) {
		if (!skjema.includes("Vipps simulert til selskapsregistrering"))
			feil.push(
				"CheckoutSkjema: flagget «Vipps simulert til selskapsregistrering» mangler",
			);
		if (!/vippsSimulert\s*&&/.test(skjema))
			feil.push(
				"CheckoutSkjema: flagget er ikke adapter-styrt (vippsSimulert-betingelse)",
			);
		if (!skjema.includes("/api/vipps/start"))
			feil.push("CheckoutSkjema: kaller ikke /api/vipps/start");
		if (/vipps\/simulertAdapter|@kortreist\/core\/vipps/.test(skjema))
			feil.push(
				"CheckoutSkjema: importerer core/vipps direkte (skal gå via web-API)",
			);
		if (!/min-h-\[4[48]px\]/.test(skjema))
			feil.push("CheckoutSkjema: betalingssteget mangler ≥44px touch-mål");
		if (!/rund_opp/.test(skjema))
			feil.push("CheckoutSkjema: frivillig rund-opp-valg mangler");
	}
	const side = les("apps/web/src/app/checkout/page.tsx");
	if (side && !/vippsModus/.test(side))
		feil.push("checkout/page.tsx: sender ikke adapter-modusen til skjemaet");

	// --- /checkout/retur: SSR mot DB, prototype pensjonert ---
	const retur = les("apps/web/src/app/checkout/retur/page.tsx");
	if (retur) {
		if (/^\s*"use client"/m.test(retur))
			feil.push(
				"checkout/retur/page.tsx er klientkomponent (skal være SSR mot DB)",
			);
		if (/ordreLager|localStorage/.test(utenKommentarer(retur)))
			feil.push(
				"checkout/retur/page.tsx leser fortsatt localStorage-prototypen",
			);
		if (!/lagSupabaseServerKlient/.test(retur))
			feil.push(
				"checkout/retur/page.tsx leser ikke via lagSupabaseServerKlient",
			);
		for (const tabell of ['from("ordre")', 'from("betaling")']) {
			if (!retur.includes(tabell))
				feil.push(`checkout/retur/page.tsx leser ikke ${tabell}-raden`);
		}
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(v) adapter-grensesnitt == dokumentert ePayment-form; web ser kun grensesnittet; retur-siden SSR mot DB",
		feil.length
			? feil.join(" | ")
			: "type.ts speiler create/get/capture med amount i minor units + reference/userFlow/state/Idempotency-Key/metadata (kildeforankret); simulertAdapter implements VippsAdapter; ruter via factory; flagg adapter-styrt; retur-side DB-koblet",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { v: true, i: true, ii: true, iii: true, iv: true };
	let webProsess = null;
	let pg = null;
	let kKari = null;

	krav.v = sjekkStatisk();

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
		kKari = lagTokenKlient(apiUrl, anonNøkkel, token);

		// ---------- pre-opprydding ----------
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- P1/P2 fra TO produsenter (Postgres-fasit, eksakt ::text) ----------
		// Behov over BEGGE flyter: P1 selges 1+1, P2 selges 2+2 — og partiene må
		// forbli synlige i katalog-RLS underveis (ledig > 0): P1 ≥ 3, P2 ≥ 5.
		const katalog = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris_tekst, pa.selger_av_rekord,
			        pa.spread_grunnlag::text as spread_tekst,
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

		// ---------- testforutsetning (T11 (p)-mønster, idempotent) ----------
		// 1. hentested der NULL (kassen krever hentested fra DB-raden).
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
		// 2. Øre-desimal i brutto: avrunding→stiftelse må bli > 0 i flyt 1.
		//    P1 settes til x,37 kr hvis sum(prisØre×mengde) er delelig på 100 —
		//    37 er odde og 2×P2-bidraget er partall, så summen kan aldri bli
		//    hel-krone igjen. Idempotent: betingelsen slår bare til ved behov.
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
		// Les fasiten tilbake (eksakt tekst).
		const fasit = await pg.query(
			`select pa.id, pa.pris_grunnlag::text as pris_tekst, pa.selger_av_rekord,
			        pa.spread_grunnlag::text as spread_tekst, pa.hentested
			   from public.parti pa where pa.id = any($1::uuid[])`,
			[[P1.id, P2.id]],
		);
		for (const rad of fasit.rows) {
			const mål = rad.id === P1.id ? P1 : P2;
			mål.pris_tekst = rad.pris_tekst;
			mål.spread_tekst = rad.spread_tekst;
			mål.hentested = rad.hentested;
		}
		const p1Ore = tekstTilOre(P1.pris_tekst);
		const p2Ore = tekstTilOre(P2.pris_tekst);

		// ---------- fasit-formelen (0007): sum(pris×mengde) + gebyr ----------
		const sumVarerOre = p1Ore * MENGDE_P1 + p2Ore * MENGDE_P2;
		const forventet = {
			// flyt 1: henting + rund_opp → ceil til hele kroner
			flyt1Ore: Math.ceil(sumVarerOre / 100) * 100,
			flyt1AvrundOre: Math.ceil(sumVarerOre / 100) * 100 - sumVarerOre,
			// flyt 2: levering + uten rund-opp → eksakt sum med øre-desimal
			flyt2Ore: sumVarerOre + GEBYR_LEVERING_KRONER * 100,
		};

		// take_rate/spread re-regnet uavhengig (0007: round(pris×mengde×0.10,2)
		// for produsent-linjer; spread_grunnlag×mengde for kortreist-linjer).
		let forventetTakeOre = 0;
		let forventetSpreadOre = 0;
		for (const [rad, mengde] of [
			[P1, MENGDE_P1],
			[P2, MENGDE_P2],
		]) {
			const linjeOre = tekstTilOre(rad.pris_tekst) * mengde;
			if (rad.selger_av_rekord === "produsent") {
				forventetTakeOre += halvOppTidelerTilOre(linjeOre); // ×0.10 = /10 tideler-øre
			} else {
				forventetSpreadOre += tekstTilOre(rad.spread_tekst || "0") * mengde;
			}
		}

		// ---------- felles flyt-hjelper: beginOrder → start → redirect ----------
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

		/** Kjør beginOrder + /api/vipps/start; returnér start-svaret (uten å
		 *  følge redirecten — kalleren styrer retur-steget for idempotens-test). */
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

		const hentingValg = {
			leveringsvalg: "henting",
			hentested: P1.hentested,
			hente_slot: morgendagensSlotId(),
		};

		// ================== FLYT 1: henting + rund_opp=true ==================
		let kurv1 = null;
		let start1 = null;
		let ordre1Id = null;
		let retur1Svar = [];
		{
			kurv1 = await leggIKurvOgReserver();
			start1 = await startBetaling(kurv1, {
				rundOpp: true,
				ordre: hentingValg,
			});

			// (iv) del 1: redirect-landingen fyres DOBBELT PARALLELT — begge før
			// første fullføring, så promise-kartet i retur-ruten må serialisere.
			const returUrl = new URL(start1.videre_url, base).href;
			retur1Svar = await Promise.all([
				hentRedirect(returUrl, jar),
				hentRedirect(returUrl, jar),
			]);
			const m = retur1Svar[0].location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			ordre1Id = m ? m[1] : null;
		}

		// ================== FLYT 2: levering + rund_opp=false ==================
		let kurv2 = null;
		let start2 = null;
		let ordre2Id = null;
		{
			kurv2 = await leggIKurvOgReserver();
			start2 = await startBetaling(kurv2, {
				rundOpp: false,
				ordre: {
					leveringsvalg: "levering",
					adresse: "Storgata 1, 3256 Larvik",
				},
			});
			const retur = await hentRedirect(
				new URL(start2.videre_url, base).href,
				jar,
			);
			const m = retur.location.match(/[?&]ordre=([0-9a-f-]{36})/i);
			ordre2Id = m ? m[1] : null;
		}

		// ---------- rå DB-tilstand (E3) ----------
		async function dbTilstand(kurvId) {
			const ordre = await pg.query(
				`select id, status, belop_brutto::text, avrunding_til_stiftelse::text,
				        leveringsgebyr::text, kurv_id from public.ordre where kurv_id = $1`,
				[kurvId],
			);
			const betaling = await pg.query(
				`select b.id, b.ordre_id, b.belop::text, b.take_rate::text, b.spread::text,
				        b.leveringsgebyr::text, b.avrunding_til_stiftelse::text, b.metode, b.status
				   from public.betaling b join public.ordre o on o.id = b.ordre_id
				  where o.kurv_id = $1`,
				[kurvId],
			);
			const kurv = await pg.query(
				`select status, leveringsvalg, hentepunkt, adresse from public.kurv where id = $1`,
				[kurvId],
			);
			const resv = await pg.query(
				`select status, count(*)::int as antall from public.reservasjon
				  where kurv_id = $1 group by status order by status`,
				[kurvId],
			);
			return {
				ordre: ordre.rows,
				betaling: betaling.rows,
				kurv: kurv.rows[0] || null,
				reservasjoner: resv.rows,
			};
		}

		const t1 = await dbTilstand(kurv1);
		const t2 = await dbTilstand(kurv2);
		console.log(`[E3] flyt 1 (henting, rund_opp) rå DB-tilstand:
  ordre     = ${JSON.stringify(t1.ordre)}
  betaling  = ${JSON.stringify(t1.betaling)}
  kurv      = ${JSON.stringify(t1.kurv)}
  reservasj = ${JSON.stringify(t1.reservasjoner)}`);
		console.log(`[E3] flyt 2 (levering, uten rund-opp) rå DB-tilstand:
  ordre     = ${JSON.stringify(t2.ordre)}
  betaling  = ${JSON.stringify(t2.betaling)}
  kurv      = ${JSON.stringify(t2.kurv)}`);

		// ================== (i) full flyt → betalt ==================
		{
			const iFeil = [];
			for (const [navn, svar] of [
				["retur-kall A", retur1Svar[0]],
				["retur-kall B", retur1Svar[1]],
			]) {
				if (svar.status !== 303)
					iFeil.push(`${navn}: status=${svar.status} != 303`);
				if (!/\/checkout\/retur\?ordre=/.test(svar.location))
					iFeil.push(
						`${navn}: location=${svar.location} peker ikke på bekreftelsen`,
					);
			}
			if (!ordre1Id) iFeil.push("flyt 1: ordre-id mangler i redirect");
			if (!ordre2Id) iFeil.push("flyt 2: ordre-id mangler i redirect");
			if (t1.ordre.length !== 1 || t1.ordre[0].status !== "betalt")
				iFeil.push(
					`flyt 1: ordre.status=${(t1.ordre[0] || {}).status} != betalt`,
				);
			if (t2.ordre.length !== 1 || t2.ordre[0].status !== "betalt")
				iFeil.push(
					`flyt 2: ordre.status=${(t2.ordre[0] || {}).status} != betalt`,
				);
			if (!t1.kurv || t1.kurv.status !== "bestilt")
				iFeil.push(`flyt 1: kurv.status=${(t1.kurv || {}).status} != bestilt`);
			const aktive = (t1.reservasjoner || []).filter(
				(r) => r.status === "aktiv",
			);
			const konverterte = (t1.reservasjoner || []).filter(
				(r) => r.status === "konvertert",
			);
			if (aktive.length > 0 || konverterte.length === 0)
				iFeil.push(
					`flyt 1: reservasjoner ${JSON.stringify(t1.reservasjoner)} — forventet alle 'konvertert'`,
				);
			if (t1.betaling.length !== 1 || t1.betaling[0].status !== "fullført")
				iFeil.push("flyt 1: betaling-rad mangler eller ikke fullført");
			logg(
				"RUNTIME",
				iFeil.length === 0,
				"(i) E3: beginOrder → /api/vipps/start → redirect → retur → ordre 'betalt' i Postgres",
				iFeil.length
					? iFeil.join(" | ")
					: `begge flyter 303 → /checkout/retur?ordre=…; ordre betalt, kurv bestilt, ${konverterte.map((r) => r.antall).join("+")} reservasjoner konvertert (rå rader over)`,
			);
			if (iFeil.length) krav.i = false;
		}

		// ================== (ii) heltall øre == DB-kroner×100, kjede fra pris_grunnlag ==================
		{
			const iiFeil = [];
			for (const [navn, start, tilstand, forventetOre] of [
				["flyt 1", start1, t1, forventet.flyt1Ore],
				["flyt 2", start2, t2, forventet.flyt2Ore],
			]) {
				const amount = start.amount || {};
				if (!Number.isInteger(amount.value))
					iiFeil.push(`${navn}: adapterbeløp ${amount.value} er ikke heltall`);
				if (amount.currency !== "NOK")
					iiFeil.push(`${navn}: currency=${amount.currency} != NOK`);
				const betalingsRad = tilstand.betaling[0];
				const ordreRad = tilstand.ordre[0];
				if (!betalingsRad || !ordreRad) {
					iiFeil.push(`${navn}: mangler ordre/betaling-rad`);
					continue;
				}
				const belopOre = tekstTilOre(betalingsRad.belop);
				const bruttoOre = tekstTilOre(ordreRad.belop_brutto);
				if (amount.value !== belopOre)
					iiFeil.push(
						`${navn}: adapter ${amount.value} øre != betaling.belop ${betalingsRad.belop} kr (${belopOre} øre)`,
					);
				if (amount.value !== bruttoOre)
					iiFeil.push(
						`${navn}: adapter ${amount.value} øre != ordre.belop_brutto ${ordreRad.belop_brutto} kr`,
					);
				if (amount.value !== forventetOre)
					iiFeil.push(
						`${navn}: adapter ${amount.value} øre != re-regnet fra pris_grunnlag-radene ${forventetOre} øre`,
					);
			}
			// flyt 2 skal ha øre-desimal (tap-fri desimal→øre er poenget):
			if (forventet.flyt2Ore % 100 === 0)
				iiFeil.push(
					"flyt 2: brutto ble hel krone — testforutsetningen sviktet",
				);
			logg(
				"RUNTIME",
				iiFeil.length === 0,
				"(ii) E3: adapterbeløp heltall øre == betaling.belop×100 == ordre.belop_brutto×100 == sum(pris_grunnlag×mengde)+gebyr",
				iiFeil.length
					? iiFeil.join(" | ")
					: `flyt 1: ${start1.amount.value} øre (ceil av ${sumVarerOre} øre); flyt 2: ${start2.amount.value} øre inkl. gebyr ${GEBYR_LEVERING_KRONER} kr — med øre-desimal (${forventet.flyt2Ore % 100} øre-rest), alle heltall, kjedet fra parti.pris_grunnlag::text`,
			);
			if (iiFeil.length) krav.ii = false;
		}

		// ================== (iii) avrunding → stiftelse, adskilt fra inntekt ==================
		{
			const iiiFeil = [];
			const betalingsRad = t1.betaling[0] || {};
			const ordreRad = t1.ordre[0] || {};
			const avrundOreOrdre = tekstTilOre(
				ordreRad.avrunding_til_stiftelse || "0",
			);
			const avrundOreBetaling = tekstTilOre(
				betalingsRad.avrunding_til_stiftelse || "0",
			);
			if (forventet.flyt1AvrundOre <= 0)
				iiiFeil.push("testforutsetning: avrundingen ble 0 (skal være > 0)");
			if (avrundOreOrdre !== forventet.flyt1AvrundOre)
				iiiFeil.push(
					`ordre.avrunding_til_stiftelse=${ordreRad.avrunding_til_stiftelse} != forventet ${forventet.flyt1AvrundOre} øre`,
				);
			if (avrundOreBetaling !== forventet.flyt1AvrundOre)
				iiiFeil.push(
					`betaling.avrunding_til_stiftelse=${betalingsRad.avrunding_til_stiftelse} != forventet ${forventet.flyt1AvrundOre} øre`,
				);
			// Adskilt fra Kortreist-inntekt: take_rate/spread re-regnet uavhengig
			// fra parti-radene — avrundingen skal IKKE påvirke dem.
			const takeOre = tekstTilOre(betalingsRad.take_rate || "0");
			const spreadOre = tekstTilOre(betalingsRad.spread || "0");
			if (takeOre !== forventetTakeOre)
				iiiFeil.push(
					`betaling.take_rate=${betalingsRad.take_rate} != re-regnet ${forventetTakeOre} øre (uavhengig av avrunding)`,
				);
			if (spreadOre !== forventetSpreadOre)
				iiiFeil.push(
					`betaling.spread=${betalingsRad.spread} != re-regnet ${forventetSpreadOre} øre`,
				);
			// Og flyt 2 (uten rund-opp): frivilligheten — avrunding == 0.
			const avrund2 = tekstTilOre(
				(t2.betaling[0] || {}).avrunding_til_stiftelse || "0",
			);
			if (avrund2 !== 0)
				iiiFeil.push(`flyt 2 (uten rund-opp): avrunding=${avrund2} øre != 0`);
			logg(
				"RUNTIME",
				iiiFeil.length === 0,
				"(iii) E3: frivillig avrunding → egen stiftelse-kolonne på ordre+betaling, adskilt fra take_rate/spread",
				iiiFeil.length
					? iiiFeil.join(" | ")
					: `avrunding ${forventet.flyt1AvrundOre} øre i ordre- OG betaling-raden (egen kolonne); take_rate ${betalingsRad.take_rate} kr + spread ${betalingsRad.spread} kr == re-regnet inntekt uten avrunding; flyt 2 uten rund-opp → 0 (frivillig)`,
			);
			if (iiiFeil.length) krav.iii = false;
		}

		// ================== (iv) idempotens: én ordre, én betaling ==================
		{
			const ivFeil = [];
			// Sekvensiell replay ETTER fullføring (RPC-vakt-løypa).
			const replay = await hentRedirect(
				new URL(start1.videre_url, base).href,
				jar,
			);
			if (
				replay.status !== 303 ||
				!replay.location.includes(`ordre=${ordre1Id}`)
			)
				ivFeil.push(
					`replay: ${replay.status} ${replay.location} != samme ordre ${ordre1Id}`,
				);
			const ordreIder = new Set(
				retur1Svar
					.map((s) => (s.location.match(/[?&]ordre=([0-9a-f-]{36})/i) || [])[1])
					.filter(Boolean),
			);
			if (ordreIder.size !== 1)
				ivFeil.push(
					`parallelle retur-kall ga ${ordreIder.size} ulike ordre-id-er`,
				);
			const antall = await pg.query(
				`select (select count(*)::int from public.ordre where kurv_id = $1) as ordre,
				        (select count(*)::int from public.betaling b
				          join public.ordre o on o.id = b.ordre_id where o.kurv_id = $1) as betaling`,
				[kurv1],
			);
			const n = antall.rows[0];
			console.log(
				`[E3] idempotens flyt 1: 2 parallelle + 1 replay-retur → antall ordre=${n.ordre}, antall betaling=${n.betaling}`,
			);
			if (n.ordre !== 1) ivFeil.push(`${n.ordre} ordre-rader != 1`);
			if (n.betaling !== 1) ivFeil.push(`${n.betaling} betaling-rader != 1`);
			logg(
				"RUNTIME",
				ivFeil.length === 0,
				"(iv) E3: dobbel/parallell retur-redirect → nøyaktig én betalt ordre og én betaling-rad",
				ivFeil.length
					? ivFeil.join(" | ")
					: `2 parallelle retur-kall (før fullføring; promise-kart) + 1 sekvensiell replay (RPC-vakt «Kurv allerede bestilt») → ordre=1, betaling=1, samme ordre-id ${ordre1Id}. Flerprosess-race er IKKE runtime-bevist (0007 uten kurv-lås — rapportert basebegrensning)`,
			);
			if (ivFeil.length) krav.iv = false;
		}
	} catch (e) {
		console.error(`[verify-WEB-T12] flyt-feil: ${e.stack || e}`);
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
		`\n[verify-WEB-T12] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T12] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
