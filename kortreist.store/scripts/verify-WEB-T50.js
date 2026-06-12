#!/usr/bin/env node
/**
 * verify-WEB-T50.js — selv-verifisering for WEB-T50 (apps/json: MCP-adapter
 * tier T3 over handlingslaget, spec/06 §M3/§M11 + kanon §19). Alt kjører
 * mot LOKAL Supabase-stack — aldri hosted. Nøkler hentes runtime fra
 * `supabase status`; agent-nøkkel-hemmeligheten genereres tilfeldig PER
 * KJØRING. ENESTE simulerte komponent er Vipps-adapteret (WEB-T12) — alt
 * annet er ekte next-server, ekte Postgres, ekte RLS.
 *
 * MCP-klienten her er en REN JSON-RPC 2.0-klient over HTTP POST
 * (Streamable HTTP, re-verifisert revisjon 2025-11-25) — ingen SDK, så
 * skriptet beviser at en hvilken som helst JSON-RPC-talende agent kan
 * bruke flaten.
 *
 * Krav (ordre WEB-T50 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  leveransefilene finnes; MCP-adapteret er TYNT: ingen egne
 *       .rpc(-kall og ingen service-role i mcp-laget — tools/call kaller de
 *       EKSISTERENDE REST-handlerne (importert) — paritet ved konstruksjon;
 *       skjemaet deklarerer alle 7 verktøy med påkrevde bekreftelsesfelt
 *       (checkout_fullfor: bekreft_betalingsplikt const true + required,
 *       idempotency_key required på skrivende); core-manifest T3 «aktiv»;
 *       apps/web agent.json (kortreist.store) har FORTSATT mcp «planlagt»
 *       uten url (§M9: kortreist.store annonserer ingen URL som ikke
 *       svarer offentlig); manifest-payload har ÉN kilde (lib/manifest)
 *       for / og /.well-known/agent.json.
 *  (a)  RUNTIME  MCP-protokoll: initialize → forhandlet protocolVersion +
 *       capabilities.tools + serverInfo; notifications/initialized → 202
 *       uten body; ping → {}; tools/list → nøyaktig de 7 verktøyene;
 *       fullfor-skjemaet krever bekreft_betalingsplikt (const true);
 *       parse-feil → -32700; batch → -32600; ukjent metode → -32601;
 *       ukjent verktøy → -32602; GET/DELETE → 405; ugyldig
 *       MCP-Protocol-Version-header → 400.
 *  (b)  RUNTIME  lese-paritet: resolve_vare via MCP == GET /resolve (deep-
 *       equal) med korrekt kanonisk parti_id fra Postgres; quote via MCP ==
 *       POST /quote (deep-equal) og totalene == UAVHENGIG Postgres-fasit
 *       (§7-kontrakten); uvanlig mengde-flagget identisk i begge lag;
 *       ingen sideeffekt (DB-tellinger uendret).
 *  (c)  RUNTIME  scope N1/N2/N3 håndhevet GJENNOM MCP: skriv uten nøkkel →
 *       isError nokkel_mangler (401); N1-skriv → nivaa_utilstrekkelig
 *       (krever N2); N2-fullfør → nivaa_utilstrekkelig (krever N3) og
 *       INGEN ordre; fremmed brukers nøkkel når aldri sesjonen
 *       (ukjent_sesjon/404 — RLS); skriv uten idempotency_key →
 *       idempotency_key_mangler; avviste kall endrer ikke databasen;
 *       alle isError-svar bærer remediation.
 *  (d)  RUNTIME  checkout-flyt via MCP over SAMME base som REST:
 *       checkout_opprett (N2) → sesjons_id == kurv-rad i Postgres med
 *       SET-linjer + aktiv reservasjon; KRYSS-LAG: REST GET
 *       /checkout/{id} leser SAMME sesjon med identiske linjer/totaler
 *       som checkout_tilstand via MCP; REST-replay med SAMME
 *       Idempotency-Key som MCP-kallet → samme sesjons_id (delt
 *       idempotensregister — samme lag i bunn); checkout_oppdater setter
 *       mengde/hentested i DB; checkout_kanseller tømmer og frigjør.
 *  (e)  RUNTIME  bekreftelsesfelt påkrevd + atomisk fullføring:
 *       checkout_fullfor uten bekreftelser → isError bekreftelse_mangler
 *       med manglene som DATA og ingen ordre; med feltene (avledet av
 *       quote-kravene) → fullfort + ordre_id; Postgres: ordre betalt +
 *       ordrelinjer + betaling + salgsbilag (ordre_betalt_hendelse_b —
 *       samme atomiske RPC som REST/web/mobil, F4); belop_brutto ==
 *       heltalls-øre-fasit fra DB-priser.
 *  (f)  RUNTIME  idempotent fullfør: gjentatt checkout_fullfor med samme
 *       idempotency_key → samme ordre_id; nøyaktig ÉN ordre for kurven.
 *  (g)  RUNTIME  agent.json peker KUN til aktiv MCP: /.well-known/
 *       agent.json på json-originen har mcp.status="aktiv" + mcp.url, og
 *       initialize mot NØYAKTIG den annonserte url-en svarer 200 (ingen
 *       404-peker); nivå T3 «aktiv» i manifestet; mcp.verktoy ==
 *       tools/list-navnene; rot-manifestet / annonserer /mcp-endepunktet.
 *  (h)  REGRESJON verify-WEB-T48.js (lese-flaten) består mot samme server
 *       (VERIFY_JSON_URL) — eneste endrede forventning er nivå T3 aktiv.
 *
 * SPEILING: avlednings-repliker (§7-prisformelen, heltalls-tusendels-øre-
 * formelen, kanonisk klasse, avvikstekst-fallback, angrerett-default,
 * HMAC-nøkkelformatet ka1.*) er duplisert fra packages/core + apps/json
 * så skriptet kjører under ren Node (CJS). Endres logikken der, MÅ
 * speilingen her endres (samme konvensjon som verify-WEB-T48/T49).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T50.js
 */

const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { LOKAL_TEST_PASSORD } = require("./lokal-forsokspersoner");

const ROT = path.resolve(__dirname, "..");
const KARI = "kari@kunde.no";
const OLE = "ole@bonde.no";

const VERKTOY_NAVN = [
	"resolve_vare",
	"quote",
	"checkout_opprett",
	"checkout_tilstand",
	"checkout_oppdater",
	"checkout_fullfor",
	"checkout_kanseller",
];

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 15 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
// HTTP-klienter: ren JSON-RPC-MCP-klient + REST-klient (paritet).
// ------------------------------------------------------------------
let rpcTeller = 0;

async function mcpRaa(base, body, opts = {}) {
	const res = await fetch(`${base}/mcp`, {
		method: opts.method || "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			...(opts.protokollHeader === undefined
				? { "MCP-Protocol-Version": "2025-11-25" }
				: opts.protokollHeader === null
					? {}
					: { "MCP-Protocol-Version": opts.protokollHeader }),
			...(opts.nokkel ? { Authorization: `Bearer ${opts.nokkel}` } : {}),
			...(opts.headers || {}),
		},
		body: body === undefined ? undefined : body,
	});
	const tekst = await res.text();
	let data = null;
	try {
		data = JSON.parse(tekst);
	} catch {
		data = null;
	}
	return { status: res.status, data, tekst };
}

async function rpc(base, method, params, opts = {}) {
	const id = ++rpcTeller;
	const svar = await mcpRaa(
		base,
		JSON.stringify({
			jsonrpc: "2.0",
			id,
			method,
			...(params !== undefined ? { params } : {}),
		}),
		opts,
	);
	return { ...svar, id };
}

/** tools/call-hjelper: returnerer {httpStatus, rpcFeil, resultat,
 *  strukturert, isError, httpMeta, tekstInnhold}. */
async function verktoy(base, navn, args, opts = {}) {
	const svar = await rpc(
		base,
		"tools/call",
		{ name: navn, arguments: args },
		opts,
	);
	const resultat = svar.data && svar.data.result;
	return {
		httpStatus: svar.status,
		rpcFeil: svar.data && svar.data.error ? svar.data.error : null,
		resultat,
		strukturert: resultat ? resultat.structuredContent : undefined,
		isError: resultat ? resultat.isError === true : null,
		httpMeta:
			resultat && resultat._meta ? resultat._meta.http_status : undefined,
		tekstInnhold:
			resultat &&
			Array.isArray(resultat.content) &&
			resultat.content[0] &&
			resultat.content[0].type === "text"
				? resultat.content[0].text
				: null,
	};
}

async function rest(base, sti, opts = {}) {
	const res = await fetch(`${base}${sti}`, {
		method: opts.method || "GET",
		headers: {
			...(opts.body !== undefined
				? { "Content-Type": "application/json" }
				: {}),
			...(opts.nokkel ? { Authorization: `Bearer ${opts.nokkel}` } : {}),
			...(opts.idem ? { "Idempotency-Key": opts.idem } : {}),
		},
		body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
	});
	const tekst = await res.text();
	let data = null;
	try {
		data = JSON.parse(tekst);
	} catch {
		data = null;
	}
	return { status: res.status, data, tekst, headere: res.headers };
}

const djup = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// isError-svar fra MCP-verktøyene skal bære remediation (§M6) — samles.
const feilsvarSamlet = [];
function registrerVerktoyFeil(navn, v) {
	feilsvarSamlet.push({ navn, strukturert: v.strukturert });
}

// ------------------------------------------------------------------
// SPEILINGER (se filhodet).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const MVA_TJENESTE = 0.25;
const FERSKVARE_KATEGORIER = [
	"gronnsaker",
	"frukt_baer",
	"egg",
	"fisk_sjomat",
	"kjott",
	"meieri_ost",
	"reddet_mat",
];
const UVANLIG_TERSKEL = { kg: 10, g: 5000, l: 10, ml: 5000, stk: 20 };
const AVVIK_KLASSEBESKRIVELSE = {
	B: "Ukurant vare utenfor standard sortering — for eksempel uvanlig størrelse eller fasong. Smak og kvalitet er som beskrevet.",
	E: "Reddet fra matsvinn — for eksempel uvanlig fasong, kort holdbarhet eller overskuddsparti.",
};

function kanoniskKlasse(klasse) {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return null;
}

function avviksTekstFasit(rad) {
	const kanonisk = kanoniskKlasse(rad.kvalitetsklasse);
	if (kanonisk !== "B" && kanonisk !== "E") return null;
	const story = (rad.rescue_story || "").trim();
	return story || AVVIK_KLASSEBESKRIVELSE[kanonisk];
}

function angrerettFasit(kategori, juridiskStatus) {
	let override;
	if (
		juridiskStatus &&
		typeof juridiskStatus === "object" &&
		!Array.isArray(juridiskStatus) &&
		typeof juridiskStatus.angrerett === "string"
	) {
		override = juridiskStatus.angrerett;
	}
	if (
		override &&
		["unntatt_ferskvare", "angrerett_14_dager"].includes(override)
	) {
		return override;
	}
	return FERSKVARE_KATEGORIER.includes(kategori)
		? "unntatt_ferskvare"
		: "angrerett_14_dager";
}

/** §7-kontrakt-fasit (speil av byggOrdreUtkast): linjer {pris, mengde}. */
function fasitTotaler(linjer, leveringsvalg) {
	const linjebelop = linjer.map((l) =>
		Math.round(l.pris * l.mengde * (1 + MVA_VARE)),
	);
	const sum = linjebelop.reduce((a, b) => a + b, 0);
	const gebyr =
		leveringsvalg === "levering" ? Math.round(79 * (1 + MVA_TJENESTE)) : 0;
	const mvaVarer = linjebelop.reduce((s, b) => s + b - b / (1 + MVA_VARE), 0);
	const mvaTjeneste = gebyr ? gebyr - gebyr / (1 + MVA_TJENESTE) : 0;
	return {
		sum_varer_inkl_mva: sum,
		leveringsgebyr_inkl_mva: gebyr,
		mva_total: Math.round(mvaVarer + mvaTjeneste),
		total_inkl_mva: sum + gebyr,
		avrunding_til_stiftelse: 0,
	};
}

/** RPC-brutto-fasit (speil av 0007 + web-øreformelen): kroner. */
function fasitBrutto(linjer, gebyrKroner, rundOpp) {
	let sumTusendelsOre = 0;
	for (const l of linjer) {
		sumTusendelsOre += Math.round(l.pris * 100) * Math.round(l.mengde * 1000);
	}
	sumTusendelsOre += Math.round(gebyrKroner * 100) * 1000;
	let ore;
	if (rundOpp) {
		const rest = sumTusendelsOre % 100000;
		ore = ((sumTusendelsOre - rest) / 100000 + (rest > 0 ? 1 : 0)) * 100;
	} else {
		const rest = sumTusendelsOre % 1000;
		ore = (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
	}
	return ore / 100;
}

/** Speil av apps/json/src/lib/nokkel.ts — ka1.<payload>.<hmac-sha256>. */
function mintNokkel(hemmelighet, input) {
	const naa = new Date();
	const fullmakt = {
		v: 1,
		kid: `kid-${crypto.randomBytes(8).toString("base64url")}`,
		sub_epost: input.epost,
		niva: input.niva,
		spend_cap_nok: input.niva === "N3" ? (input.spend_cap_nok ?? null) : null,
		utstedt: naa.toISOString(),
		utloper: new Date(
			naa.getTime() + (input.gyldighet_sekunder ?? 3600) * 1000,
		).toISOString(),
	};
	const payload = Buffer.from(JSON.stringify(fullmakt), "utf8").toString(
		"base64url",
	);
	const sig = crypto
		.createHmac("sha256", hemmelighet)
		.update(payload)
		.digest("base64url");
	return `ka1.${payload}.${sig}`;
}

// ------------------------------------------------------------------
// Lokal stack + Postgres.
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

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4900) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4710–4900"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

async function tellinger(pg) {
	const r = await pg.query(
		`select
		   (select count(*) from public.kurv)::int        as kurv,
		   (select count(*) from public.ordre)::int       as ordre,
		   (select count(*) from public.ordrelinje)::int  as ordrelinje,
		   (select count(*) from public.reservasjon)::int as reservasjon,
		   (select count(*) from public.betaling)::int    as betaling,
		   (select count(*) from public.salgsbilag)::int  as salgsbilag`,
	);
	return r.rows[0];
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

// ------------------------------------------------------------------
// (s1) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const nye = [
		"apps/json/src/app/mcp/route.ts",
		"apps/json/src/lib/mcp/jsonrpc.ts",
		"apps/json/src/lib/mcp/skjema.ts",
		"apps/json/src/lib/manifest.ts",
		"apps/json/src/app/.well-known/agent.json/route.ts",
	];
	for (const rel of nye) {
		if (!fs.existsSync(path.join(ROT, rel))) feil.push(`${rel}: mangler`);
	}
	const les = (rel) => {
		try {
			return fs.readFileSync(path.join(ROT, rel), "utf8");
		} catch {
			return "";
		}
	};

	// TYNT adapter (§M11/F4): mcp-laget har INGEN egne .rpc(-kall og ingen
	// service-role — og kaller de eksisterende REST-handlerne (paritet ved
	// konstruksjon: samme zod, samme krevNivaa, samme idempotens, samme RPC).
	const mcpFiler = [
		"apps/json/src/app/mcp/route.ts",
		"apps/json/src/lib/mcp/jsonrpc.ts",
		"apps/json/src/lib/mcp/skjema.ts",
	];
	for (const rel of mcpFiler) {
		const kilde = les(rel);
		if (/\.rpc\(/.test(kilde))
			feil.push(`${rel}: har eget .rpc(-kall (skal gå via REST-handlerne)`);
		if (/SERVICE_ROLE|['"`]service_role['"`]/.test(kilde))
			feil.push(`${rel}: bruker service-role (forbudt, §M9)`);
		if (/createClient\(/.test(kilde))
			feil.push(`${rel}: oppretter egen DB-klient (skal gjenbruke handlerne)`);
	}
	const mcpRute = les("apps/json/src/app/mcp/route.ts");
	for (const handler of [
		'from "@/app/resolve/route"',
		'from "@/app/quote/route"',
		'from "@/app/checkout/route"',
		'from "@/app/checkout/[sesjons_id]/route"',
		'from "@/app/checkout/[sesjons_id]/fullfor/route"',
		'from "@/app/checkout/[sesjons_id]/kanseller/route"',
	]) {
		if (!mcpRute.includes(handler))
			feil.push(`mcp/route.ts: importerer ikke REST-handleren ${handler}`);
	}

	// Verktøyskjemaet: alle 7 verktøy + påkrevde bekreftelsesfelt.
	const skjema = les("apps/json/src/lib/mcp/skjema.ts");
	for (const navn of VERKTOY_NAVN) {
		if (!skjema.includes(`name: "${navn}"`))
			feil.push(`skjema.ts: verktøy ${navn} mangler`);
	}
	if (!/bekreft_betalingsplikt[\s\S]{0,120}?const:\s*true/.test(skjema))
		feil.push("skjema.ts: bekreft_betalingsplikt deklarerer ikke const true");
	if (
		!/required:\s*\["idempotency_key",\s*"sesjons_id",\s*"bekreft_betalingsplikt"\]/.test(
			skjema,
		)
	)
		feil.push(
			"skjema.ts: checkout_fullfor krever ikke idempotency_key+sesjons_id+bekreft_betalingsplikt",
		);
	if (!skjema.includes("UVANLIG_MENGDE_TERSKEL"))
		feil.push("skjema.ts: terskel kommer ikke fra core-kilden (én regel)");

	// Core-manifest: T3 aktiv (T0–T2 uendret aktive).
	const manifest = les("packages/core/agent/manifest.ts");
	for (const id of ["T0", "T1", "T2", "T3"]) {
		if (
			!new RegExp(`id:\\s*"${id}"[\\s\\S]{0,300}?status:\\s*"aktiv"`).test(
				manifest,
			)
		)
			feil.push(`core manifest.ts: nivå ${id} er ikke aktiv`);
	}

	// apps/web agent.json (kanonisk kortreist.store-origin): mcp FORTSATT
	// planlagt uten url — §M9: ingen annonse av URL som ikke svarer offentlig.
	const webAgent = les("apps/web/src/app/.well-known/agent.json/route.ts");
	if (!/mcp:\s*\{[\s\S]{0,200}?status:\s*"planlagt"/.test(webAgent))
		feil.push(
			"apps/web agent.json: mcp skal forbli «planlagt» til maskinflaten er offentlig deployet",
		);
	if (/mcp:\s*\{[\s\S]{0,400}?url:/.test(webAgent))
		feil.push("apps/web agent.json: mcp annonserer url (404-peker, §M9)");

	// Én manifest-kilde for / og /.well-known/agent.json.
	for (const rel of [
		"apps/json/src/app/route.ts",
		"apps/json/src/app/.well-known/agent.json/route.ts",
	]) {
		if (!les(rel).includes("byggManifest"))
			feil.push(`${rel}: bruker ikke felles byggManifest (én kilde)`);
	}

	if (feil.length) {
		logg(
			"STATISK",
			false,
			"(s1) leveransefiler + tynt adapter + §M9",
			feil.join(" | "),
		);
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) leveransefiler + tynt adapter + §M9",
		`${nye.length} filer; mcp-laget uten egne .rpc/DB-klient og importerer alle 6 REST-handlere; 7 verktøy m/ påkrevde bekreftelsesfelt; T3 aktiv i core; apps/web-mcp fortsatt planlagt uten url`,
	);
	return true;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		a: true,
		b: true,
		c: true,
		d: true,
		e: true,
		f: true,
		g: true,
		h: true,
	};
	let jsonProsess = null;
	let pg = null;

	krav.s1 = sjekkStatisk();

	const altFeil = () => {
		for (const k of Object.keys(krav)) if (k !== "s1") krav[k] = false;
		oppsummerOgAvslutt(krav);
	};

	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	const dbUrl = status && status.DB_URL;
	if (
		!apiUrl ||
		!anonNøkkel ||
		!dbUrl ||
		!/127\.0\.0\.1|localhost/.test(apiUrl)
	) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY/DB_URL (kjør `pnpm exec supabase start`)",
		);
		altFeil();
		return;
	}

	const { Client } = require("pg");
	pg = new Client({ connectionString: dbUrl });
	await pg.connect();

	const HEMMELIGHET = crypto.randomBytes(24).toString("base64url");
	const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;

	try {
		// ---------- testdata fra Postgres (FAKTAFORANKRING: ekte priser) ----------
		const kat = await pg.query(
			`select pa.id, pr.navn, pr.kategori, pr.enhet, pr.juridisk_status,
			        pa.kvalitetsklasse, pa.rescue_story,
			        pa.pris_grunnlag::text as pris_tekst, pa.hentested,
			        (pa.mengde_tilgjengelig - pa.mengde_reservert)::float as ledig,
			        (select count(*) from public.parti p2
			           join public.produkt pr2 on pr2.id = p2.produkt_id
			          where p2.status='pakket' and lower(pr2.navn) = lower(pr.navn))::int
			          as navnetreff
			   from public.parti pa
			   join public.produkt pr on pr.id = pa.produkt_id
			  where pa.status = 'pakket' and pa.pris_grunnlag > 0
			  order by pr.navn, pa.id`,
		);
		const rader = kat.rows.map((r) => ({ ...r, pris: Number(r.pris_tekst) }));
		const aEnkel = rader.find(
			(r) =>
				kanoniskKlasse(r.kvalitetsklasse) === "A" &&
				angrerettFasit(r.kategori, r.juridisk_status) ===
					"angrerett_14_dager" &&
				r.enhet === "stk" &&
				r.ledig >= 6 &&
				r.navnetreff === 1 &&
				r.hentested,
		);
		const aFerskKg = rader.find(
			(r) =>
				kanoniskKlasse(r.kvalitetsklasse) === "A" &&
				FERSKVARE_KATEGORIER.includes(r.kategori) &&
				r.enhet === "kg" &&
				r.ledig >= UVANLIG_TERSKEL.kg + 1 &&
				r.hentested,
		);
		const bAvvik = rader.find(
			(r) =>
				["B", "E"].includes(kanoniskKlasse(r.kvalitetsklasse)) &&
				!FERSKVARE_KATEGORIER.includes(r.kategori) &&
				r.ledig >= 3 &&
				r.hentested,
		);
		if (!aEnkel || !aFerskKg || !bAvvik) {
			logg(
				"RUNTIME",
				false,
				"testdata",
				`mangler egnede partier i seed (aEnkel=${!!aEnkel} aFerskKg=${!!aFerskKg} bAvvik=${!!bAvvik}) — reseed lokal stack`,
			);
			altFeil();
			return;
		}

		// ---------- bygg + start apps/json ----------
		const jsonEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			AGENT_NOKKEL_HEMMELIGHET: HEMMELIGHET,
			KORTREIST_AGENT_BRUKER_PASSORD: PASSORD,
		};
		const bygg = kjør(["pnpm", "--filter", "json", "build"], { env: jsonEnv });
		if (bygg.kode !== 0) {
			logg("RUNTIME", false, "next build (apps/json)", bygg.ut.slice(-2500));
			altFeil();
			return;
		}
		const port = await ledigPort(4710);
		const nextBin = path.join(
			ROT,
			"node_modules",
			"next",
			"dist",
			"bin",
			"next",
		);
		jsonProsess = spawn(
			process.execPath,
			[nextBin, "start", "-p", String(port)],
			{
				cwd: path.join(ROT, "apps", "json"),
				env: { ...process.env, ...jsonEnv, CI: "1", FORCE_COLOR: "0" },
				detached: true,
				stdio: "ignore",
			},
		);
		const base = `http://127.0.0.1:${port}`;
		const frist = Date.now() + 90 * 1000;
		let klar = false;
		while (Date.now() < frist) {
			try {
				const r = await fetch(`${base}/`, {
					signal: AbortSignal.timeout(4000),
				});
				if (r.ok) {
					klar = true;
					break;
				}
			} catch {
				// booter
			}
			await pause(1500);
		}
		if (!klar) {
			logg("RUNTIME", false, "apps/json svarer", `${base}/ ga ikke 200`);
			altFeil();
			return;
		}

		// ---------- pre-opprydding ----------
		const { createClient } = require("@supabase/supabase-js");
		const lagBrukerKlient = async (epost) => {
			const k = createClient(apiUrl, anonNøkkel, {
				auth: {
					persistSession: false,
					autoRefreshToken: false,
					detectSessionInUrl: false,
				},
			});
			const inn = await k.auth.signInWithPassword({
				email: epost,
				password: PASSORD,
			});
			if (inn.error) throw new Error(`login ${epost}: ${inn.error.message}`);
			return k;
		};
		const kKari = await lagBrukerKlient(KARI);
		const kOle = await lagBrukerKlient(OLE);
		await ryddKurver(kKari);
		await ryddKurver(kOle);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- (a) MCP-protokollen ----------
		const aFeil = [];
		const init = await rpc(base, "initialize", {
			protocolVersion: "2025-11-25",
			capabilities: {},
			clientInfo: { name: "verify-WEB-T50", version: "1.0" },
		});
		if (
			init.status !== 200 ||
			init.data?.result?.protocolVersion !== "2025-11-25" ||
			!init.data?.result?.capabilities?.tools ||
			init.data?.result?.serverInfo?.name !== "kortreist-maskinflate"
		)
			aFeil.push(
				`initialize → ${init.status} ${JSON.stringify(init.data?.result).slice(0, 200)}`,
			);
		// Eldre klientversjon ekkoes; ukjent versjon → serverens nyeste.
		const initGammel = await rpc(base, "initialize", {
			protocolVersion: "2025-03-26",
		});
		if (initGammel.data?.result?.protocolVersion !== "2025-03-26")
			aFeil.push("initialize 2025-03-26 ikke ekkoet (versjonsforhandling)");
		const initUkjent = await rpc(base, "initialize", {
			protocolVersion: "1999-01-01",
		});
		if (initUkjent.data?.result?.protocolVersion !== "2025-11-25")
			aFeil.push("initialize ukjent versjon ga ikke serverens nyeste");
		const notif = await mcpRaa(
			base,
			JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
		);
		if (notif.status !== 202 || notif.tekst.trim() !== "")
			aFeil.push(
				`notifications/initialized → ${notif.status} (forventet 202 uten body)`,
			);
		const ping = await rpc(base, "ping");
		if (ping.status !== 200 || !djup(ping.data?.result, {}))
			aFeil.push(`ping → ${ping.status}/${JSON.stringify(ping.data?.result)}`);
		const liste = await rpc(base, "tools/list");
		const tools = liste.data?.result?.tools || [];
		const navnene = tools.map((t) => t.name);
		if (!djup([...navnene].sort(), [...VERKTOY_NAVN].sort()))
			aFeil.push(`tools/list != de 7 verktøyene: ${navnene.join(",")}`);
		const fullforSkjema = tools.find((t) => t.name === "checkout_fullfor");
		const fkrav = fullforSkjema?.inputSchema?.required || [];
		if (
			!fkrav.includes("bekreft_betalingsplikt") ||
			!fkrav.includes("idempotency_key") ||
			!fkrav.includes("sesjons_id")
		)
			aFeil.push(
				`checkout_fullfor.required mangler bekreftelses-/idempotensfelt: ${JSON.stringify(fkrav)}`,
			);
		if (
			fullforSkjema?.inputSchema?.properties?.bekreft_betalingsplikt?.const !==
			true
		)
			aFeil.push("checkout_fullfor: bekreft_betalingsplikt er ikke const true");
		for (const t of tools) {
			if (!t.inputSchema || t.inputSchema.type !== "object")
				aFeil.push(`${t.name}: inputSchema er ikke et objekt-skjema`);
			if (!t.description) aFeil.push(`${t.name}: mangler description`);
		}
		const opprettSkjema = tools.find((t) => t.name === "checkout_opprett");
		if (
			!(opprettSkjema?.inputSchema?.required || []).includes("idempotency_key")
		)
			aFeil.push("checkout_opprett.required mangler idempotency_key");
		// Protokollfeil-kontrakten.
		const ukjentMetode = await rpc(base, "resources/list");
		if (ukjentMetode.data?.error?.code !== -32601)
			aFeil.push(`ukjent metode → ${JSON.stringify(ukjentMetode.data?.error)}`);
		const ukjentVerktoy = await rpc(base, "tools/call", {
			name: "finnes_ikke",
			arguments: {},
		});
		if (ukjentVerktoy.data?.error?.code !== -32602)
			aFeil.push(
				`ukjent verktøy → ${JSON.stringify(ukjentVerktoy.data?.error)}`,
			);
		const parsefeil = await mcpRaa(base, "{ikke json");
		if (parsefeil.status !== 400 || parsefeil.data?.error?.code !== -32700)
			aFeil.push(
				`parse-feil → ${parsefeil.status}/${parsefeil.data?.error?.code}`,
			);
		const batch = await mcpRaa(
			base,
			JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "ping" }]),
		);
		if (batch.status !== 400 || batch.data?.error?.code !== -32600)
			aFeil.push(
				`batch → ${batch.status}/${batch.data?.error?.code} (skal avvises)`,
			);
		const get405 = await fetch(`${base}/mcp`, { method: "GET" });
		if (get405.status !== 405) aFeil.push(`GET /mcp → ${get405.status} != 405`);
		const del405 = await fetch(`${base}/mcp`, { method: "DELETE" });
		if (del405.status !== 405)
			aFeil.push(`DELETE /mcp → ${del405.status} != 405`);
		const feilVersjon = await mcpRaa(
			base,
			JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
			{ protokollHeader: "2001-01-01" },
		);
		if (feilVersjon.status !== 400)
			aFeil.push(`ugyldig MCP-Protocol-Version → ${feilVersjon.status} != 400`);
		// Origin-validering (spec-MUST mot DNS-rebinding): fremmed origin → 403.
		const fremmedOrigin = await mcpRaa(
			base,
			JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
			{ headers: { Origin: "https://ond.example" } },
		);
		if (fremmedOrigin.status !== 403)
			aFeil.push(`fremmed Origin → ${fremmedOrigin.status} != 403`);
		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) MCP-protokoll: initialize/tools-list/feilkoder/405 etter spec 2025-11-25",
			aFeil.length
				? aFeil.slice(0, 5).join(" | ")
				: `initialize forhandler versjon; 202 for notifikasjon; 7 verktøy m/ const-true betalingsplikt; -32601/-32602/-32700/-32600; GET/DELETE 405`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) lese-paritet MCP == REST == Postgres ----------
		const bFeil = [];
		const førLes = await tellinger(pg);
		const mcpResolve = await verktoy(base, "resolve_vare", {
			sok: aEnkel.navn,
		});
		const restResolve = await rest(
			base,
			`/resolve?sok=${encodeURIComponent(aEnkel.navn)}`,
		);
		if (
			mcpResolve.isError !== false ||
			mcpResolve.strukturert?.status !== "entydig" ||
			mcpResolve.strukturert?.parti_id !== aEnkel.id
		)
			bFeil.push(
				`resolve_vare «${aEnkel.navn}» → ${JSON.stringify(mcpResolve.strukturert).slice(0, 150)} (forventet entydig ${aEnkel.id})`,
			);
		if (!djup(mcpResolve.strukturert, restResolve.data))
			bFeil.push(
				"resolve: MCP structuredContent != REST-svaret (paritet brutt)",
			);
		if (mcpResolve.tekstInnhold) {
			let parsetTekst = null;
			try {
				parsetTekst = JSON.parse(mcpResolve.tekstInnhold);
			} catch {
				parsetTekst = null;
			}
			if (!djup(parsetTekst, mcpResolve.strukturert))
				bFeil.push(
					"resolve: content-teksten er ikke samme JSON som structuredContent",
				);
		} else {
			bFeil.push("resolve: mangler text-content (MCP-bakoverkompatibilitet)");
		}

		const quoteLinjer = [
			{ parti_id: aEnkel.id, mengde: 2 },
			{ parti_id: aFerskKg.id, mengde: UVANLIG_TERSKEL.kg },
			{ parti_id: bAvvik.id, mengde: 1 },
		];
		const mcpQuote = await verktoy(base, "quote", {
			linjer: quoteLinjer,
			leveringsvalg: "henting",
		});
		const restQuote = await rest(base, "/quote", {
			method: "POST",
			body: { linjer: quoteLinjer, leveringsvalg: "henting" },
		});
		if (mcpQuote.isError !== false || !mcpQuote.strukturert?.totaler) {
			bFeil.push(
				`quote via MCP → isError=${mcpQuote.isError} ${JSON.stringify(mcpQuote.strukturert).slice(0, 150)}`,
			);
		} else {
			if (!djup(mcpQuote.strukturert, restQuote.data))
				bFeil.push(
					"quote: MCP structuredContent != REST-svaret (paritet brutt)",
				);
			const fasit = fasitTotaler(
				[
					{ pris: aEnkel.pris, mengde: 2 },
					{ pris: aFerskKg.pris, mengde: UVANLIG_TERSKEL.kg },
					{ pris: bAvvik.pris, mengde: 1 },
				],
				"henting",
			);
			for (const felt of Object.keys(fasit)) {
				if (mcpQuote.strukturert.totaler?.[felt] !== fasit[felt])
					bFeil.push(
						`totaler.${felt}=${mcpQuote.strukturert.totaler?.[felt]} != Postgres-fasit ${fasit[felt]}`,
					);
			}
			const perLinje = new Map(
				(mcpQuote.strukturert.linjer || []).map((l) => [l.parti_id, l]),
			);
			if (!perLinje.get(aFerskKg.id)?.uvanlig_mengde)
				bFeil.push("uvanlig_mengde-flagget mangler på terskel-linjen via MCP");
			if (perLinje.get(bAvvik.id)?.avvik !== avviksTekstFasit(bAvvik))
				bFeil.push("B/E-avvik via MCP != server-avledet fasit");
			const krav50 =
				mcpQuote.strukturert.paakrevde_bekreftelser_ved_fullforing || {};
			if (!djup(krav50.bekreft_uvanlig_mengde, [aFerskKg.id]))
				bFeil.push(
					"paakrevde.bekreft_uvanlig_mengde != [terskel-linjen] via MCP",
				);
		}
		// Feil-paritet: ukjent parti → isError med samme kropp som REST 409.
		const dodLinje = [
			{ parti_id: "00000000-0000-0000-0000-000000000000", mengde: 1 },
		];
		const mcpQuoteFeil = await verktoy(base, "quote", { linjer: dodLinje });
		const restQuoteFeil = await rest(base, "/quote", {
			method: "POST",
			body: { linjer: dodLinje },
		});
		if (
			mcpQuoteFeil.isError !== true ||
			mcpQuoteFeil.httpMeta !== 409 ||
			mcpQuoteFeil.strukturert?.feil !== "linjer_utilgjengelige"
		)
			bFeil.push(
				`quote ukjent parti via MCP → isError=${mcpQuoteFeil.isError}/${mcpQuoteFeil.httpMeta}/${mcpQuoteFeil.strukturert?.feil}`,
			);
		else registrerVerktoyFeil("quote linjer_utilgjengelige", mcpQuoteFeil);
		if (!djup(mcpQuoteFeil.strukturert, restQuoteFeil.data))
			bFeil.push("quote-feil: MCP structuredContent != REST-feilkroppen");
		const etterLes = await tellinger(pg);
		if (!djup(førLes, etterLes))
			bFeil.push(
				`SIDEEFFEKT av lesende verktøy: ${JSON.stringify(førLes)} → ${JSON.stringify(etterLes)}`,
			);
		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) lese-paritet: resolve/quote via MCP == REST == Postgres-fasit, ingen sideeffekt",
			bFeil.length
				? bFeil.slice(0, 5).join(" | ")
				: `resolve «${aEnkel.navn}» entydig + deep-equal; quote-totaler == fasit + deep-equal (også feilsvar); DB-tellinger uendret`,
		);
		if (bFeil.length) krav.b = false;

		// ---------- nøkler ----------
		const nN1 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N1" });
		const nN2 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N2" });
		const nN3 = mintNokkel(HEMMELIGHET, {
			epost: KARI,
			niva: "N3",
			spend_cap_nok: 100000,
		});
		const nN3ole = mintNokkel(HEMMELIGHET, {
			epost: OLE,
			niva: "N3",
			spend_cap_nok: 100000,
		});

		// ---------- (c) scope N1/N2/N3 gjennom MCP ----------
		const cFeil = [];
		const førScope = await tellinger(pg);
		const utenNokkel = await verktoy(base, "checkout_opprett", {
			idempotency_key: crypto.randomUUID(),
			linjer: [{ parti_id: aEnkel.id, mengde: 1 }],
		});
		if (
			utenNokkel.isError !== true ||
			utenNokkel.httpMeta !== 401 ||
			utenNokkel.strukturert?.feil !== "nokkel_mangler"
		)
			cFeil.push(
				`skriv uten nøkkel → ${utenNokkel.isError}/${utenNokkel.httpMeta}/${utenNokkel.strukturert?.feil}`,
			);
		else registrerVerktoyFeil("skriv uten nøkkel", utenNokkel);
		const n1Skriv = await verktoy(
			base,
			"checkout_opprett",
			{
				idempotency_key: crypto.randomUUID(),
				linjer: [{ parti_id: aEnkel.id, mengde: 1 }],
			},
			{ nokkel: nN1 },
		);
		if (
			n1Skriv.isError !== true ||
			n1Skriv.httpMeta !== 403 ||
			n1Skriv.strukturert?.feil !== "nivaa_utilstrekkelig" ||
			n1Skriv.strukturert?.krever !== "N2"
		)
			cFeil.push(
				`N1-skriv → ${n1Skriv.httpMeta}/${n1Skriv.strukturert?.feil}/${n1Skriv.strukturert?.krever}`,
			);
		else registrerVerktoyFeil("N1-skriv", n1Skriv);
		const utenIdem = await verktoy(
			base,
			"checkout_opprett",
			{ linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
			{ nokkel: nN2 },
		);
		if (
			utenIdem.isError !== true ||
			utenIdem.strukturert?.feil !== "idempotency_key_mangler"
		)
			cFeil.push(
				`skriv uten idempotency_key → ${utenIdem.strukturert?.feil} (skjema-kravet håndheves også server-side)`,
			);
		else registrerVerktoyFeil("skriv uten idempotency_key", utenIdem);
		const etterScope = await tellinger(pg);
		if (!djup(førScope, etterScope))
			cFeil.push("avviste MCP-skriv endret databasen");

		// ---------- (d) checkout-flyt via MCP, kryss-lag mot REST ----------
		const dFeil = [];
		const idemOpprett = crypto.randomUUID();
		const opprett = await verktoy(
			base,
			"checkout_opprett",
			{
				idempotency_key: idemOpprett,
				linjer: [
					{ parti_id: aEnkel.id, mengde: 2 },
					{ parti_id: bAvvik.id, mengde: 1 },
				],
			},
			{ nokkel: nN2 },
		);
		const sesjonsId = opprett.strukturert?.sesjons_id;
		if (opprett.isError !== false || !sesjonsId || opprett.httpMeta !== 201) {
			dFeil.push(
				`checkout_opprett → isError=${opprett.isError}/${opprett.httpMeta} ${JSON.stringify(opprett.strukturert).slice(0, 200)}`,
			);
		} else {
			// DB-bevis: kurv-rad med SET-linjer + aktiv reservasjon (§14-R2).
			const kurvDb = await pg.query(
				"select linjer, status from public.kurv where id = $1",
				[sesjonsId],
			);
			const linjerDb = kurvDb.rows[0]?.linjer || [];
			const mengdePerParti = new Map(
				linjerDb.map((l) => [l.parti_id, Number(l.mengde)]),
			);
			if (
				linjerDb.length !== 2 ||
				mengdePerParti.get(aEnkel.id) !== 2 ||
				mengdePerParti.get(bAvvik.id) !== 1
			)
				dFeil.push(
					`kurv.linjer i DB = ${JSON.stringify(linjerDb)} != SET-fasit`,
				);
			const resvDb = await pg.query(
				"select count(*)::int as n from public.reservasjon where kurv_id=$1 and status='aktiv'",
				[sesjonsId],
			);
			if (resvDb.rows[0].n < 2)
				dFeil.push("reservasjoner ikke aktive etter MCP-opprett (§14-R2)");

			// KRYSS-LAG 1: REST leser SAMME sesjon (samme kurv-rad i bunn).
			const mcpTilstand = await verktoy(
				base,
				"checkout_tilstand",
				{ sesjons_id: sesjonsId },
				{ nokkel: nN1 },
			);
			const restTilstand = await rest(base, `/checkout/${sesjonsId}`, {
				nokkel: nN1,
			});
			if (mcpTilstand.isError !== false || restTilstand.status !== 200)
				dFeil.push(
					`tilstand → MCP isError=${mcpTilstand.isError} / REST ${restTilstand.status}`,
				);
			else {
				if (
					!djup(mcpTilstand.strukturert.linjer, restTilstand.data.linjer) ||
					!djup(mcpTilstand.strukturert.totaler, restTilstand.data.totaler) ||
					!djup(
						mcpTilstand.strukturert.paakrevde_bekreftelser_ved_fullforing,
						restTilstand.data.paakrevde_bekreftelser_ved_fullforing,
					)
				)
					dFeil.push(
						"kryss-lag: MCP checkout_tilstand != REST GET /checkout/{id} for samme sesjon",
					);
				const fasitNå = fasitTotaler(
					[
						{ pris: aEnkel.pris, mengde: 2 },
						{ pris: bAvvik.pris, mengde: 1 },
					],
					"henting",
				);
				if (
					mcpTilstand.strukturert.totaler?.total_inkl_mva !==
					fasitNå.total_inkl_mva
				)
					dFeil.push(
						`tilstandens total ${mcpTilstand.strukturert.totaler?.total_inkl_mva} != Postgres-fasit ${fasitNå.total_inkl_mva}`,
					);
			}

			// KRYSS-LAG 2: REST-replay med SAMME Idempotency-Key som MCP-kallet
			// → samme sesjons_id (delt idempotensregister — samme lag i bunn).
			const restReplay = await rest(base, "/checkout", {
				method: "POST",
				nokkel: nN2,
				idem: idemOpprett,
				body: {
					linjer: [
						{ parti_id: aEnkel.id, mengde: 2 },
						{ parti_id: bAvvik.id, mengde: 1 },
					],
				},
			});
			if (restReplay.data?.sesjons_id !== sesjonsId)
				dFeil.push(
					`REST-replay med MCP-ens Idempotency-Key ga annen sesjon (${restReplay.data?.sesjons_id})`,
				);

			// RLS gjennom MCP: Oles nøkkel når aldri Karis sesjon.
			const oleTilstand = await verktoy(
				base,
				"checkout_tilstand",
				{ sesjons_id: sesjonsId },
				{ nokkel: nN3ole },
			);
			if (
				oleTilstand.isError !== true ||
				oleTilstand.httpMeta !== 404 ||
				oleTilstand.strukturert?.feil !== "ukjent_sesjon"
			)
				cFeil.push(
					`fremmed nøkkel leste sesjonen via MCP (${oleTilstand.httpMeta}/${oleTilstand.strukturert?.feil})`,
				);
			else registrerVerktoyFeil("fremmed sesjon", oleTilstand);

			// N2 kan IKKE fullføre (gjennom MCP) — og ingen ordre oppstår.
			const ordreFørN2 = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			const n2Fullfor = await verktoy(
				base,
				"checkout_fullfor",
				{
					idempotency_key: crypto.randomUUID(),
					sesjons_id: sesjonsId,
					bekreft_betalingsplikt: true,
				},
				{ nokkel: nN2 },
			);
			if (
				n2Fullfor.isError !== true ||
				n2Fullfor.httpMeta !== 403 ||
				n2Fullfor.strukturert?.feil !== "nivaa_utilstrekkelig" ||
				n2Fullfor.strukturert?.krever !== "N3"
			)
				cFeil.push(
					`N2-fullfør via MCP → ${n2Fullfor.httpMeta}/${n2Fullfor.strukturert?.feil}`,
				);
			else registrerVerktoyFeil("N2-fullfør", n2Fullfor);
			const ordreEtterN2 = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			if (ordreEtterN2.rows[0].n !== ordreFørN2.rows[0].n)
				cFeil.push("N2-fullfør via MCP skapte ordre");

			// checkout_oppdater: hentested fra server-sannheten + mengde-SET.
			const hentested = mcpTilstand.strukturert?.hentesteder?.[0];
			const slot = mcpTilstand.strukturert?.hente_slots?.[0]?.id;
			const oppdater = await verktoy(
				base,
				"checkout_oppdater",
				{
					idempotency_key: crypto.randomUUID(),
					sesjons_id: sesjonsId,
					linjer: [{ parti_id: aEnkel.id, mengde: 3 }],
					leveringsvalg: "henting",
					hentested,
					hente_slot: slot,
				},
				{ nokkel: nN2 },
			);
			if (oppdater.isError !== false)
				dFeil.push(
					`checkout_oppdater → ${JSON.stringify(oppdater.strukturert).slice(0, 200)}`,
				);
			const kurvDb2 = await pg.query(
				"select linjer, hentepunkt from public.kurv where id = $1",
				[sesjonsId],
			);
			const mengde2 = new Map(
				(kurvDb2.rows[0]?.linjer || []).map((l) => [
					l.parti_id,
					Number(l.mengde),
				]),
			);
			if (mengde2.get(aEnkel.id) !== 3)
				dFeil.push("oppdater satte ikke mengde 3 i DB (SET-semantikk)");
			if (!kurvDb2.rows[0]?.hentepunkt?.includes(hentested ?? ""))
				dFeil.push("hentepunkt ikke persistert på kurv-raden via MCP");
		}
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) checkout-flyt via MCP: SET-linjer+reservasjon i DB, kryss-lag REST==MCP, delt idempotensregister",
			dFeil.length
				? dFeil.slice(0, 5).join(" | ")
				: "opprett → kurv-rad m/SET-linjer + aktive reservasjoner; MCP-tilstand == REST GET (deep-equal) == Postgres-fasit; REST-replay m/MCP-ens Idempotency-Key → samme sesjon; oppdater satte mengde+hentested i DB",
		);
		if (dFeil.length) krav.d = false;
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) scope N1/N2/N3 + RLS håndhevet gjennom MCP (avvist skriv = uendret DB)",
			cFeil.length
				? cFeil.slice(0, 5).join(" | ")
				: "uten nøkkel → nokkel_mangler(401); N1-skriv → krever N2; N2-fullfør → krever N3 uten ordre; fremmed nøkkel → ukjent_sesjon(404); uten idempotency_key → avvist",
		);
		if (cFeil.length) krav.c = false;

		// ---------- (e) bekreftelsesfelt + atomisk fullføring ----------
		const eFeil = [];
		let ordreId = null;
		let idemFullfor = null;
		let fullforArgs = null;
		if (!sesjonsId) {
			eFeil.push("ingen sesjon fra (d) — kan ikke teste fullføring");
		} else {
			const ordreFør = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			// Uten bekreftelser (kun const-feltet utelatt med vilje) → 409-data.
			const utenBekreft = await verktoy(
				base,
				"checkout_fullfor",
				{ idempotency_key: crypto.randomUUID(), sesjons_id: sesjonsId },
				{ nokkel: nN3 },
			);
			if (
				utenBekreft.isError !== true ||
				utenBekreft.httpMeta !== 409 ||
				utenBekreft.strukturert?.feil !== "bekreftelse_mangler" ||
				utenBekreft.strukturert?.mangler?.bekreft_betalingsplikt !== true
			)
				eFeil.push(
					`fullfør uten bekreftelser → ${utenBekreft.httpMeta}/${utenBekreft.strukturert?.feil} mangler=${JSON.stringify(utenBekreft.strukturert?.mangler || {}).slice(0, 120)}`,
				);
			else registrerVerktoyFeil("fullfør uten bekreftelser", utenBekreft);
			if (!(utenBekreft.strukturert?.mangler?.aksepter_avvik || []).length)
				eFeil.push(
					"mangler.aksepter_avvik (B/E-linjen) ikke rapportert som data",
				);
			const ordreEtterAvvist = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			if (ordreEtterAvvist.rows[0].n !== ordreFør.rows[0].n)
				eFeil.push("avvist fullfør skapte ordre");

			// Bekreftelsene avledes av quote-KRAVENE (server-sannhet) og sendes.
			const tilstandFørFullfor = await verktoy(
				base,
				"checkout_tilstand",
				{ sesjons_id: sesjonsId },
				{ nokkel: nN1 },
			);
			const kravNå =
				tilstandFørFullfor.strukturert?.paakrevde_bekreftelser_ved_fullforing ||
				{};
			if (!(kravNå.aksepter_avvik || []).some((x) => x.parti_id === bAvvik.id))
				eFeil.push("paakrevde.aksepter_avvik mangler B/E-linjen før fullfør");
			idemFullfor = crypto.randomUUID();
			fullforArgs = {
				idempotency_key: idemFullfor,
				sesjons_id: sesjonsId,
				bekreft_betalingsplikt: true,
				bekreft_uvanlig_mengde: kravNå.bekreft_uvanlig_mengde || [],
				aksepter_avvik: (kravNå.aksepter_avvik || []).map((x) => x.parti_id),
				...(kravNå.bekreft_ingen_angrerett_ferskvare
					? { bekreft_ingen_angrerett_ferskvare: true }
					: {}),
				...(kravNå.bekreft_uvanlig_total
					? { bekreft_uvanlig_total: true }
					: {}),
			};
			const fullfor = await verktoy(base, "checkout_fullfor", fullforArgs, {
				nokkel: nN3,
			});
			ordreId = fullfor.strukturert?.ordre_id || null;
			if (
				fullfor.isError !== false ||
				fullfor.strukturert?.status !== "fullfort" ||
				!ordreId
			) {
				eFeil.push(
					`fullfør m/bekreftelser → isError=${fullfor.isError} ${JSON.stringify(fullfor.strukturert).slice(0, 250)}`,
				);
			} else {
				const bruttoFasit = fasitBrutto(
					[
						{ pris: aEnkel.pris, mengde: 3 },
						{ pris: bAvvik.pris, mengde: 1 },
					],
					0,
					false,
				);
				if (Number(fullfor.strukturert.belop_brutto) !== bruttoFasit)
					eFeil.push(
						`belop_brutto ${fullfor.strukturert.belop_brutto} != øre-formel-fasit ${bruttoFasit}`,
					);
				if (fullfor.strukturert.betaling?.simulert !== true)
					eFeil.push("betaling ikke deklarert simulert (T12-adapteret)");
				// SAMME ATOMISKE RPC I BUNN (F4): observert DB-effekt av
				// ordre_betalt_hendelse_b — ordre + linjer + betaling + salgsbilag,
				// kurv terminal, reservasjoner konvertert.
				const dbOrdre = await pg.query(
					"select status, belop_brutto::float as b from public.ordre where id=$1",
					[ordreId],
				);
				if (dbOrdre.rows[0]?.status !== "betalt")
					eFeil.push("ordre ikke betalt i DB");
				if (Number(dbOrdre.rows[0]?.b) !== bruttoFasit)
					eFeil.push(`DB-ordre.belop_brutto != fasit ${bruttoFasit}`);
				const dbLinjer = await pg.query(
					"select count(*)::int as n from public.ordrelinje where ordre_id=$1 and linjetype='vare'",
					[ordreId],
				);
				if (dbLinjer.rows[0].n !== 2)
					eFeil.push(`${dbLinjer.rows[0].n} vare-ordrelinjer != 2`);
				const dbBet = await pg.query(
					"select count(*)::int as n from public.betaling where ordre_id=$1",
					[ordreId],
				);
				if (dbBet.rows[0].n !== 1) eFeil.push("betaling-rad mangler");
				const dbBilag = await pg.query(
					"select count(*)::int as n from public.salgsbilag where ordre_id=$1",
					[ordreId],
				);
				if (dbBilag.rows[0].n < 1) eFeil.push("salgsbilag mangler");
				const dbKurv = await pg.query(
					"select status from public.kurv where id=$1",
					[sesjonsId],
				);
				if (dbKurv.rows[0]?.status !== "bestilt")
					eFeil.push("kurv ikke terminal (bestilt) etter fullføring");
				const dbAvvik = await pg.query(
					"select avvik_akseptert from public.ordrelinje where ordre_id=$1 and parti_id=$2",
					[ordreId, bAvvik.id],
				);
				const akseptert = dbAvvik.rows[0]?.avvik_akseptert;
				if (!akseptert || akseptert.avvik !== avviksTekstFasit(bAvvik))
					eFeil.push(
						"ordrelinje.avvik_akseptert != server-avledet avvikstekst (0031)",
					);
			}
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) bekreftelsesfelt påkrevd + fullfør == atomisk ordre_betalt_hendelse_b i Postgres",
			eFeil.length
				? eFeil.slice(0, 5).join(" | ")
				: `uten felt → 409 m/mangler som data, ingen ordre; med felt → ordre+2 linjer+betaling+salgsbilag, kurv bestilt, brutto == øre-fasit, avvik logget (0031)`,
		);
		if (eFeil.length) krav.e = false;

		// ---------- (f) idempotent fullfør-replay (tre lag) ----------
		const fFeil = [];
		if (sesjonsId && ordreId && idemFullfor && fullforArgs) {
			// Lag 1: SAMME idempotency_key + samme args → identisk svar fra
			// idempotensregisteret (delt med REST) — samme ordre_id.
			const replaySammeNokkel = await verktoy(
				base,
				"checkout_fullfor",
				fullforArgs,
				{
					nokkel: nN3,
				},
			);
			if (
				replaySammeNokkel.isError !== false ||
				replaySammeNokkel.strukturert?.ordre_id !== ordreId
			)
				fFeil.push(
					`replay m/SAMME idempotency_key → ${JSON.stringify(replaySammeNokkel.strukturert).slice(0, 150)} != ordre ${ordreId}`,
				);
			// Lag 0: uten idempotency_key avvises skrivende kall alltid —
			// skjema-kravet håndheves server-side også etter fullføring.
			const utenNokkelFelt = await verktoy(
				base,
				"checkout_fullfor",
				{ sesjons_id: sesjonsId, bekreft_betalingsplikt: true },
				{ nokkel: nN3 },
			);
			if (utenNokkelFelt.strukturert?.feil !== "idempotency_key_mangler")
				fFeil.push(
					"fullfør uten idempotency_key etter fullføring ble ikke avvist",
				);
			else registrerVerktoyFeil("fullfør uten idempotency_key", utenNokkelFelt);
			// Lag 2: NY nøkkel mot terminal kurv (RPC-vakt-laget) → samme ordre.
			const replay2 = await verktoy(
				base,
				"checkout_fullfor",
				{
					idempotency_key: crypto.randomUUID(),
					sesjons_id: sesjonsId,
					bekreft_betalingsplikt: true,
				},
				{ nokkel: nN3 },
			);
			if (
				replay2.isError !== false ||
				replay2.strukturert?.ordre_id !== ordreId ||
				replay2.strukturert?.allerede_fullfort !== true
			)
				fFeil.push(
					`fullfør-replay (ny nøkkel, terminal kurv) → ${JSON.stringify(replay2.strukturert).slice(0, 150)} != eksisterende ordre ${ordreId}`,
				);
			const antallOrdre = await pg.query(
				"select count(*)::int as n from public.ordre where kurv_id=$1",
				[sesjonsId],
			);
			if (antallOrdre.rows[0].n !== 1)
				fFeil.push(`${antallOrdre.rows[0].n} ordrer for sesjonen != 1`);
		} else {
			fFeil.push("ingen fullført sesjon fra (e)");
		}
		// Kanseller-verktøyet (smoke over ny sesjon): tømmer + frigjør.
		const kIdem = crypto.randomUUID();
		const sesjon2 = await verktoy(
			base,
			"checkout_opprett",
			{
				idempotency_key: kIdem,
				linjer: [{ parti_id: aEnkel.id, mengde: 1 }],
			},
			{ nokkel: nN2 },
		);
		const sesjon2Id = sesjon2.strukturert?.sesjons_id;
		if (sesjon2Id) {
			const kanseller = await verktoy(
				base,
				"checkout_kanseller",
				{ idempotency_key: crypto.randomUUID(), sesjons_id: sesjon2Id },
				{ nokkel: nN2 },
			);
			if (
				kanseller.isError !== false ||
				kanseller.strukturert?.status !== "kansellert"
			)
				fFeil.push(
					`checkout_kanseller → ${JSON.stringify(kanseller.strukturert).slice(0, 120)}`,
				);
			const dbResv = await pg.query(
				"select count(*)::int as n from public.reservasjon where kurv_id=$1 and status='aktiv'",
				[sesjon2Id],
			);
			if (dbResv.rows[0].n !== 0)
				fFeil.push("kansellering frigjorde ikke reservasjonene");
		} else {
			fFeil.push("fikk ikke opprettet sesjon for kanseller-testen");
		}
		logg(
			"RUNTIME",
			fFeil.length === 0,
			"(f) idempotent fullfør (én ordre) + kanseller frigjør reservasjoner",
			fFeil.length
				? fFeil.slice(0, 4).join(" | ")
				: "samme idempotency_key → identisk svar; ny nøkkel mot terminal kurv → samme ordre_id (allerede_fullfort); ordre-COUNT == 1; kanseller → 0 aktive reservasjoner",
		);
		if (fFeil.length) krav.f = false;

		// Remediation-disiplinen på tvers av alle samlede isError-svar (§M6).
		for (const f of feilsvarSamlet) {
			if (
				!f.strukturert ||
				typeof f.strukturert.remediation !== "string" ||
				!f.strukturert.remediation.trim()
			) {
				logg(
					"RUNTIME",
					false,
					"(c+) remediation i isError-svar",
					`${f.navn}: mangler remediation`,
				);
				krav.c = false;
			}
		}

		// ---------- (g) agent.json → aktiv MCP-peker ----------
		const gFeil = [];
		const agentJson = await rest(base, "/.well-known/agent.json");
		if (agentJson.status !== 200 || !agentJson.data) {
			gFeil.push(`/.well-known/agent.json → ${agentJson.status}`);
		} else {
			const mcp = agentJson.data.mcp || {};
			if (mcp.status !== "aktiv")
				gFeil.push(`agent.json mcp.status=${mcp.status} != aktiv`);
			if (typeof mcp.url !== "string" || !mcp.url)
				gFeil.push("agent.json mcp.url mangler");
			else {
				// Pekeren skal svare NØYAKTIG der den annonseres (§M9: aldri 404).
				const pek = await fetch(mcp.url, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Accept: "application/json, text/event-stream",
					},
					body: JSON.stringify({
						jsonrpc: "2.0",
						id: 1,
						method: "initialize",
						params: { protocolVersion: "2025-11-25" },
					}),
				});
				const pekData = await pek.json().catch(() => null);
				if (
					pek.status !== 200 ||
					pekData?.result?.serverInfo?.name !== "kortreist-maskinflate"
				)
					gFeil.push(
						`annonsert mcp.url svarte ikke med MCP-initialize (${pek.status})`,
					);
				if (new URL(mcp.url).origin !== base)
					gFeil.push(
						`mcp.url-origin ${new URL(mcp.url).origin} != serverende ${base}`,
					);
			}
			const t3 = (agentJson.data.nivaer || []).find((n) => n.id === "T3");
			if (!t3 || t3.status !== "aktiv")
				gFeil.push(`nivå T3 i agent.json = ${t3 && t3.status} != aktiv`);
			const annonserte = (mcp.verktoy || []).map((v) => v.name);
			if (!djup([...annonserte].sort(), [...VERKTOY_NAVN].sort()))
				gFeil.push(
					`agent.json mcp.verktoy != tools/list: ${annonserte.join(",")}`,
				);
		}
		const rotManifest = await rest(base, "/");
		if (rotManifest.status !== 200 || !rotManifest.data) {
			gFeil.push(`/ → ${rotManifest.status}`);
		} else {
			if (rotManifest.data.mcp?.status !== "aktiv")
				gFeil.push("rot-manifestet deklarerer ikke mcp aktiv");
			const stier = (rotManifest.data.endepunkt || []).map((e) => e.sti);
			if (!stier.includes("/mcp"))
				gFeil.push("rot-manifestet annonserer ikke /mcp-endepunktet");
			if (!djup(rotManifest.data.mcp, agentJson.data && agentJson.data.mcp))
				gFeil.push(
					"mcp-deklarasjonen på / != /.well-known/agent.json (to kilder?)",
				);
		}
		logg(
			"RUNTIME",
			gFeil.length === 0,
			"(g) agent.json peker kun til aktiv MCP (initialize mot annonsert url == 200)",
			gFeil.length
				? gFeil.slice(0, 5).join(" | ")
				: "mcp.status=aktiv, annonsert url svarer med MCP-initialize på samme origin; T3 aktiv; mcp.verktoy == tools/list; / og agent.json identisk mcp-deklarasjon",
		);
		if (gFeil.length) krav.g = false;

		// ---------- opprydding + (h) T48-regresjon mot samme server ----------
		await ryddKurver(kKari);
		await ryddKurver(kOle);
		const t48 = kjør(["node", "scripts/verify-WEB-T48.js"], {
			env: { VERIFY_JSON_URL: base },
			timeout: 10 * 60 * 1000,
		});
		logg(
			"RUNTIME",
			t48.kode === 0,
			"(h) regresjon: verify-WEB-T48.js (lese-flaten) består mot samme server",
			t48.kode === 0
				? "exit 0 — lese-flaten uendret; eneste nye forventning: nivå T3 aktiv"
				: t48.ut
						.split("\n")
						.filter((l) => l.includes("FAIL"))
						.slice(0, 5)
						.join(" | ") || t48.ut.slice(-800),
		);
		if (t48.kode !== 0) krav.h = false;
	} finally {
		if (jsonProsess && jsonProsess.pid) {
			try {
				process.kill(-jsonProsess.pid, "SIGTERM");
			} catch {
				try {
					jsonProsess.kill("SIGTERM");
				} catch {
					// allerede død
				}
			}
		}
		if (pg) await pg.end().catch(() => {});
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T50] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	console.log(
		"[verify-WEB-T50] klassifisering: ekte lokal Supabase (Postgres+RLS+RPC) + ekte next-server + ren JSON-RPC-MCP-klient; KUN Vipps-adapteret er simulert (WEB-T12-kontrakten).",
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T50] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
