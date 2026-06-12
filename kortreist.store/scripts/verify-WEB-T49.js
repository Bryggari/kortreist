#!/usr/bin/env node
/**
 * verify-WEB-T49.js — selv-verifisering for WEB-T49 (apps/json:
 * handlingslag resolve/quote/ACP-checkout + scoped tilgang N1/N2/N3,
 * spec/06 §M2/§M6/§M7b). Alt kjører mot LOKAL Supabase-stack (byggespec
 * §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`;
 * agent-nøkkel-hemmeligheten genereres tilfeldig PER KJØRING og deles kun
 * med den spawnede serveren via env. ENESTE simulerte komponent er
 * Vipps-adapteret (WEB-T12-kontrakten) — alt annet er ekte next-server,
 * ekte Postgres, ekte RLS.
 *
 * Krav (ordre WEB-T49 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  leveransefilene finnes; skriveruter håndhever nøkkel +
 *       Idempotency-Key; ingen service-role i apps/json; core/agent/handel
 *       GJENBRUKER core-kontrakten (utkastFraCheckoutLinjer →
 *       byggOrdreUtkast, tilCheckoutLinjer, avviksTekst, angrerettStatus);
 *       alle skriv går via eksisterende RPC (legg_i_kurv,
 *       oppdater_kurv_mengde, fjern_fra_kurv, reserver_for_kurv,
 *       ordre_betalt_hendelse_b) — ingen nye SQL-funksjoner (F4).
 *  (a)  RUNTIME  resolve: eksakt DB-tittel → entydig med korrekt kanonisk
 *       parti_id; parti_id-søk → entydig; flertydig søk → disambiguerings-
 *       sett (aldri gjett); tøv → 404 ingen_treff.
 *  (b)  RUNTIME  quote: totaler (vare + levering + mva) == uavhengig fasit
 *       fra Postgres-priser via §7-kontrakten; per-linje angrerett/avvik/
 *       uvanlig_mengde-flagg == DB-avledning; INGEN sideeffekt (alle
 *       relevante tabell-tellinger uendret).
 *  (c)  RUNTIME  tilgang håndhevet server-side: uten nøkkel/tamperet/
 *       utløpt → 401 på skriv; N1 kan lese tilstand men ikke skrive (403);
 *       N2 kan opprette/oppdatere/kansellere kurv men IKKE fullføre (403,
 *       ingen ordre i DB); fremmed brukers nøkkel når aldri sesjonen (404,
 *       RLS).
 *  (d)  RUNTIME  checkout-sesjon over eksisterende RPC: opprett/oppdater
 *       har SET-semantikk mot kurv-raden (DB == forventet etter dobbel
 *       opprett); varene reserveres (§14-R2); tilstanden rekomputeres fra
 *       basen; N3 fullfører ATOMISK via ordre_betalt_hendelse_b (ordre +
 *       ordrelinjer + betaling + salgsbilag i DB i ett; kurv → bestilt;
 *       reservasjoner → konvertert); belop_brutto == samme heltalls-
 *       øre-formel som web/RPC.
 *  (e)  RUNTIME  idempotens: dobbel SEKVENSIELL fullfør (samme
 *       Idempotency-Key) → samme ordre_id; dobbel PARALLELL fullfør →
 *       nøyaktig ÉN ordre i DB; nytt fullfør-kall etter fullføring (annen
 *       nøkkel) → samme eksisterende ordre (RPC-vakt-laget).
 *  (f)  RUNTIME  server-gatene som PÅKREVDE FELT: fullfør uten
 *       betalingsplikt-/uvanlig mengde-/avviks-/ferskvare-bekreftelse →
 *       409 per felt med manglene som DATA og INGEN ordre; med feltene →
 *       ordrelinje.avvik_akseptert bærer server-avledet avvikstekst
 *       (0031); rund_opp er aldri forhåndsvalgt og gir egen
 *       avrundingslinje (ceil-formelen) når aktivt valgt.
 *  (g)  RUNTIME  spend-cap per fullmakt: N3 fullfører innen cap; neste
 *       ordre over gjenstående cap → 403 spend_cap_overskredet og ingen
 *       ordre i DB; kansellering frigjør reservasjonene.
 *  (h)  RUNTIME  alle feilsvar fra handlingslaget bærer ikke-tom
 *       `remediation` (eksplisitt neste steg som data).
 *  (i)  REGRESJON verify-WEB-T48.js (lese-flaten) består mot samme server
 *       (VERIFY_JSON_URL) — eneste endrede forventning er nivå T2 aktiv.
 *
 * SPEILING: avlednings-repliker (prisformelen i byggOrdreUtkast,
 * angrerett-default, kanonisk klasse, avvikstekst-fallback, heltalls-
 * tusendels-øre-formelen, HMAC-nøkkelformatet ka1.*) er duplisert fra
 * packages/core + apps/json/src/lib så skriptet kjører under ren Node
 * (CJS). Endres logikken der, MÅ speilingen her endres (samme konvensjon
 * som verify-WEB-T48).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T49.js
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
// HTTP (ekte kall mot kjørende server; Node fetch).
// ------------------------------------------------------------------
async function kall(base, sti, opts = {}) {
	const res = await fetch(`${base}${sti}`, {
		method: opts.method || "GET",
		headers: {
			...(opts.body !== undefined
				? { "Content-Type": "application/json" }
				: {}),
			...(opts.nokkel ? { Authorization: `Bearer ${opts.nokkel}` } : {}),
			...(opts.idem ? { "Idempotency-Key": opts.idem } : {}),
			...(opts.headers || {}),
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

// Feilsvar-samler for (h): alle 4xx/5xx fra handlingslaget skal bære
// remediation. Registreres eksplisitt der testene forventer feil.
const feilsvarSamlet = [];
function registrerFeilsvar(navn, svar) {
	feilsvarSamlet.push({ navn, status: svar.status, data: svar.data });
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
// Speil av core-rot-terskelen (packages/core/ordre.ts, WEB-T37/T49).
const UVANLIG_TERSKEL = { kg: 10, g: 5000, l: 10, ml: 5000, stk: 20 };
const UVANLIG_TOTAL_TERSKEL = 5000;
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
// Lokal stack + Postgres-fasit.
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
			if (fra < 4700) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4520–4700"));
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
		"packages/core/agent/resolve.ts",
		"packages/core/agent/handel.ts",
		"apps/json/src/lib/nokkel.ts",
		"apps/json/src/lib/tilgang.ts",
		"apps/json/src/lib/idempotens.ts",
		"apps/json/src/lib/checkout.ts",
		"apps/json/src/app/resolve/route.ts",
		"apps/json/src/app/quote/route.ts",
		"apps/json/src/app/checkout/route.ts",
		"apps/json/src/app/checkout/[sesjons_id]/route.ts",
		"apps/json/src/app/checkout/[sesjons_id]/fullfor/route.ts",
		"apps/json/src/app/checkout/[sesjons_id]/kanseller/route.ts",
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

	// Skriveruter: nøkkel-håndheving + Idempotency-Key.
	for (const [rel, niva] of [
		["apps/json/src/app/checkout/route.ts", '"N2"'],
		["apps/json/src/app/checkout/[sesjons_id]/route.ts", '"N2"'],
		["apps/json/src/app/checkout/[sesjons_id]/fullfor/route.ts", '"N3"'],
		["apps/json/src/app/checkout/[sesjons_id]/kanseller/route.ts", '"N2"'],
	]) {
		const kilde = les(rel);
		if (!kilde.includes("krevNivaa"))
			feil.push(`${rel}: håndhever ikke nivå (krevNivaa)`);
		if (!kilde.includes(niva)) feil.push(`${rel}: krever ikke nivå ${niva}`);
		if (!kilde.includes("lesIdempotencyKey"))
			feil.push(`${rel}: krever ikke Idempotency-Key`);
	}

	// Gjenbruk av core-kontrakten — ingen ny prisformel/atomisk logikk.
	const handel = les("packages/core/agent/handel.ts");
	for (const fn of [
		"utkastFraCheckoutLinjer",
		"tilCheckoutLinjer",
		"avviksTekst",
		"angrerettStatus",
		"kjopbarMengde",
	]) {
		if (!handel.includes(fn))
			feil.push(`core/agent/handel.ts: gjenbruker ikke core-${fn}`);
	}

	// Skriv kun via eksisterende RPC; aldri service-role i apps/json.
	const checkoutLib = les("apps/json/src/lib/checkout.ts");
	for (const rpc of [
		"legg_i_kurv",
		"oppdater_kurv_mengde",
		"fjern_fra_kurv",
		"reserver_for_kurv",
	]) {
		if (!checkoutLib.includes(rpc))
			feil.push(`lib/checkout.ts: bruker ikke RPC ${rpc}`);
	}
	const fullforRute = les(
		"apps/json/src/app/checkout/[sesjons_id]/fullfor/route.ts",
	);
	if (!fullforRute.includes("ordre_betalt_hendelse_b"))
		feil.push("fullfor/route.ts: bruker ikke RPC ordre_betalt_hendelse_b");
	if (!fullforRute.includes("hentVippsAdapter"))
		feil.push("fullfor/route.ts: betaler ikke bak core-adapteret (T12)");
	// F1 (revisor 2026-06-11): avvik/terskel-AVVISNINGEN kalles fra core-rot
	// validerKjøpsgater — samme funksjon og terskler som web/mobil, ingen
	// kanal-lokal re-implementasjon (logging ≠ håndheving). Betalingsplikt +
	// ferskvare er agent-flatens presentasjonsgater og legges på toppen.
	if (!fullforRute.includes("validerKjøpsgater("))
		feil.push(
			"fullfor/route.ts: håndhever ikke avvik/terskel via core-rot validerKjøpsgater (F1)",
		);
	if (
		!/validerKjøpsgater[\s\S]{0,80}from "@kortreist\/core\/ordre"/.test(
			fullforRute,
		)
	)
		feil.push(
			"fullfor/route.ts: validerKjøpsgater importeres ikke fra @kortreist/core/ordre (F1)",
		);
	const alleJson = [
		...nye.filter((r) => r.startsWith("apps/json")),
		"apps/json/src/lib/klient.ts",
		"apps/json/src/lib/svar.ts",
	];
	for (const rel of alleJson) {
		const kilde = les(rel);
		// Faktisk BRUK av service-role (env-nøkkelen/rolle-strengen) — ikke
		// kommentarer som dokumenterer forbudet.
		if (/SERVICE_ROLE|['"`]service_role['"`]/.test(kilde))
			feil.push(`${rel}: bruker service-role (forbudt, §M9)`);
	}

	// Ingen nye SQL-funksjoner (F4): T49 skal ikke røre supabase/**.
	// (Snapshot-differansen i leveransen beviser det; her sjekkes at
	// kjente RPC-navn er de eneste .rpc(-kallene i apps/json.)
	const rpcKall = new Set();
	for (const rel of alleJson) {
		for (const m of les(rel).matchAll(/\.rpc\(\s*"([a-z_]+)"/g)) {
			rpcKall.add(m[1]);
		}
	}
	const tillatte = new Set([
		"legg_i_kurv",
		"oppdater_kurv_mengde",
		"fjern_fra_kurv",
		"reserver_for_kurv",
		"ordre_betalt_hendelse_b",
	]);
	for (const navn of rpcKall) {
		if (!tillatte.has(navn)) feil.push(`ukjent RPC i apps/json: ${navn}`);
	}

	// Manifest: T2 aktiv (T49); T3 aktiv fra WEB-T50 (MCP-adapteret finnes).
	const manifest = les("packages/core/agent/manifest.ts");
	if (!/id:\s*"T2"[\s\S]{0,200}?status:\s*"aktiv"/.test(manifest))
		feil.push("manifest.ts: nivå T2 er ikke aktiv");
	if (!/id:\s*"T3"[\s\S]{0,300}?status:\s*"aktiv"/.test(manifest))
		feil.push("manifest.ts: nivå T3 skal være aktiv (MCP finnes fra T50)");
	const svar = les("apps/json/src/lib/svar.ts");
	if (!svar.includes("feilMedRemediation"))
		feil.push("lib/svar.ts: mangler feilMedRemediation");

	if (feil.length) {
		logg(
			"STATISK",
			false,
			"(s1) leveransefiler + F4/§M9-disiplin",
			feil.join(" | "),
		);
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) leveransefiler + F4/§M9-disiplin",
		`${nye.length} nye filer; skriveruter krever nøkkel+Idempotency-Key; kun eksisterende RPC (${[...rpcKall].sort().join(", ")}); ingen service-role`,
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
		i: true,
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
			        pa.pris_grunnlag::text as pris_tekst, pa.selger_av_rekord,
			        pa.hentested,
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
				!FERSKVARE_KATEGORIER.includes(r.kategori) &&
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
		const desimalPris = rader.find(
			(r) =>
				kanoniskKlasse(r.kvalitetsklasse) === "A" &&
				Math.round(r.pris * 100) % 100 !== 0 &&
				r.ledig >= 2 &&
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

		// Flertydig søkeord: forekommer i ≥2 ulike pakkede titler.
		const ordTreff = new Map();
		for (const r of rader) {
			for (const ord of new Set(
				r.navn
					.toLowerCase()
					.split(/[^a-zæøåäöü0-9]+/)
					.filter((o) => o.length >= 3),
			)) {
				ordTreff.set(ord, (ordTreff.get(ord) || 0) + 1);
			}
		}
		const flertydigOrd =
			[...ordTreff.entries()].find(([, n]) => n >= 2)?.[0] ?? null;

		// ---------- bygg + start apps/json med handlingslags-env ----------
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
		const port = await ledigPort(4520);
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

		// ---------- pre-opprydding (kari + ole sine åpne kurver) ----------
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

		// ---------- (a) resolve ----------
		const aFeil = [];
		const eksakt = await kall(
			base,
			`/resolve?sok=${encodeURIComponent(aEnkel.navn)}`,
		);
		if (
			eksakt.status !== 200 ||
			!eksakt.data ||
			eksakt.data.status !== "entydig" ||
			eksakt.data.parti_id !== aEnkel.id
		) {
			aFeil.push(
				`eksakt tittel «${aEnkel.navn}» → status=${eksakt.status} ${JSON.stringify(eksakt.data?.status)} parti_id=${eksakt.data?.parti_id} != ${aEnkel.id}`,
			);
		} else if (
			!eksakt.data.vare ||
			eksakt.data.vare.pris_inkl_mva !==
				Math.round(aEnkel.pris * (1 + MVA_VARE))
		) {
			aFeil.push("entydig: vare-posten mangler/feil pris_inkl_mva");
		}
		const idSok = await kall(base, `/resolve?sok=${aFerskKg.id}`);
		if (
			idSok.status !== 200 ||
			idSok.data?.status !== "entydig" ||
			idSok.data?.parti_id !== aFerskKg.id ||
			idSok.data?.treff_grunnlag !== "parti_id"
		) {
			aFeil.push(`parti_id-søk → ${idSok.status}/${idSok.data?.status}`);
		}
		if (flertydigOrd) {
			const tvet = await kall(
				base,
				`/resolve?sok=${encodeURIComponent(flertydigOrd)}`,
			);
			if (
				tvet.status !== 200 ||
				tvet.data?.status !== "tvetydig" ||
				!(tvet.data?.antall_kandidater >= 2) ||
				!Array.isArray(tvet.data?.kandidater)
			) {
				aFeil.push(
					`flertydig «${flertydigOrd}» → ${tvet.status}/${tvet.data?.status} (forventet tvetydig kandidat-sett)`,
				);
			} else {
				const gyldigeIder = new Set(rader.map((r) => r.id));
				for (const kand of tvet.data.kandidater) {
					if (!gyldigeIder.has(kand.parti_id))
						aFeil.push(
							`tvetydig: kandidat ${kand.parti_id} ikke i DB-katalogen`,
						);
				}
				if (typeof tvet.data.remediation !== "string" || !tvet.data.remediation)
					aFeil.push("tvetydig: mangler remediation (neste steg som data)");
			}
		} else {
			aFeil.push("fant ikke flertydig søkeord i seed (uventet)");
		}
		const ingen = await kall(base, "/resolve?sok=zzz-finnes-ikke-99");
		if (ingen.status !== 404 || ingen.data?.feil !== "ingen_treff") {
			aFeil.push(
				`tøv-søk → ${ingen.status}/${ingen.data?.feil} != 404/ingen_treff`,
			);
		} else {
			registrerFeilsvar("resolve ingen_treff", ingen);
		}
		const utenSok = await kall(base, "/resolve");
		if (utenSok.status !== 400) aFeil.push("manglende sok ga ikke 400");
		else registrerFeilsvar("resolve sok_mangler", utenSok);
		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) resolve: kanonisk id / disambiguering / aldri gjett",
			aFeil.length
				? aFeil.slice(0, 4).join(" | ")
				: `eksakt «${aEnkel.navn}» + parti_id → entydig; «${flertydigOrd}» → tvetydig sett; tøv → 404 ingen_treff`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) quote uten sideeffekt ----------
		const bFeil = [];
		const førQuote = await tellinger(pg);
		const quoteLinjer = [
			{ parti_id: aEnkel.id, mengde: 2 },
			{ parti_id: aFerskKg.id, mengde: UVANLIG_TERSKEL.kg },
			{ parti_id: bAvvik.id, mengde: 1 },
		];
		const quote = await kall(base, "/quote", {
			method: "POST",
			body: { linjer: quoteLinjer, leveringsvalg: "henting" },
		});
		if (quote.status !== 200 || !quote.data) {
			bFeil.push(`POST /quote → ${quote.status}`);
		} else {
			const fasit = fasitTotaler(
				[
					{ pris: aEnkel.pris, mengde: 2 },
					{ pris: aFerskKg.pris, mengde: UVANLIG_TERSKEL.kg },
					{ pris: bAvvik.pris, mengde: 1 },
				],
				"henting",
			);
			for (const felt of Object.keys(fasit)) {
				if (quote.data.totaler?.[felt] !== fasit[felt])
					bFeil.push(
						`totaler.${felt}=${quote.data.totaler?.[felt]} != fasit ${fasit[felt]}`,
					);
			}
			if (quote.data.totaler?.valuta !== "NOK") bFeil.push("valuta != NOK");
			const perLinje = new Map(
				(quote.data.linjer || []).map((l) => [l.parti_id, l]),
			);
			const lFersk = perLinje.get(aFerskKg.id);
			if (!lFersk?.uvanlig_mengde)
				bFeil.push(
					`«${aFerskKg.navn}» ${UVANLIG_TERSKEL.kg} kg ikke flagget uvanlig_mengde`,
				);
			if (lFersk?.angrerett !== "unntatt_ferskvare")
				bFeil.push("ferskvare-linjen mangler unntatt_ferskvare");
			const lA = perLinje.get(aEnkel.id);
			if (lA?.uvanlig_mengde)
				bFeil.push("normal mengde feilflagget som uvanlig");
			if (lA?.avvik !== null) bFeil.push("klasse A-linje fikk avvik");
			const lB = perLinje.get(bAvvik.id);
			if (lB?.avvik !== avviksTekstFasit(bAvvik))
				bFeil.push(
					"B/E-linjens avvik != server-avledet fasit (rescue_story/klassebeskrivelse)",
				);
			if (typeof lB?.selger_av_rekord !== "string")
				bFeil.push("linje mangler selger_av_rekord");
			const krav49 = quote.data.paakrevde_bekreftelser_ved_fullforing || {};
			if (
				JSON.stringify(krav49.bekreft_uvanlig_mengde) !==
				JSON.stringify([aFerskKg.id])
			)
				bFeil.push("paakrevde.bekreft_uvanlig_mengde != [ferskvare-kg-linjen]");
			if (!(krav49.aksepter_avvik || []).some((x) => x.parti_id === bAvvik.id))
				bFeil.push("paakrevde.aksepter_avvik mangler B/E-linjen");
			if (krav49.bekreft_ingen_angrerett_ferskvare !== true)
				bFeil.push("paakrevde.bekreft_ingen_angrerett_ferskvare != true");
			if (krav49.bekreft_uvanlig_total !== null)
				bFeil.push(
					"liten ordre fikk total-terskel-krav (skal være null under terskel)",
				);
			if (quote.data.sideeffekter !== "ingen")
				bFeil.push("svaret deklarerer ikke sideeffekter: ingen");
		}
		// Total-terskel (WEB-T37 core-rot): dry-run med varesum over terskel
		// skal flagge bekreft_uvanlig_total (ingen sideeffekt — ren quote).
		const storMengde = Math.ceil(
			(UVANLIG_TOTAL_TERSKEL + 100) / Math.round(aFerskKg.pris * 1.15),
		);
		const quoteStor = await kall(base, "/quote", {
			method: "POST",
			body: {
				linjer: [{ parti_id: aFerskKg.id, mengde: storMengde }],
				leveringsvalg: "henting",
			},
		});
		const totalKrav =
			quoteStor.data?.paakrevde_bekreftelser_ved_fullforing
				?.bekreft_uvanlig_total;
		if (
			quoteStor.status !== 200 ||
			!totalKrav ||
			typeof totalKrav.tekst !== "string" ||
			totalKrav.varesum_inkl_mva < UVANLIG_TOTAL_TERSKEL
		)
			bFeil.push(
				`quote over total-terskel flagget ikke bekreft_uvanlig_total (${JSON.stringify(totalKrav)})`,
			);
		// levering-variant: gebyr 79 + 25 % mva.
		const quoteLev = await kall(base, "/quote", {
			method: "POST",
			body: {
				linjer: [{ parti_id: aEnkel.id, mengde: 1 }],
				leveringsvalg: "levering",
			},
		});
		const fasitLev = fasitTotaler(
			[{ pris: aEnkel.pris, mengde: 1 }],
			"levering",
		);
		if (
			quoteLev.status !== 200 ||
			quoteLev.data?.totaler?.leveringsgebyr_inkl_mva !==
				fasitLev.leveringsgebyr_inkl_mva ||
			quoteLev.data?.totaler?.total_inkl_mva !== fasitLev.total_inkl_mva
		) {
			bFeil.push(
				`levering-quote: gebyr/total ${quoteLev.data?.totaler?.leveringsgebyr_inkl_mva}/${quoteLev.data?.totaler?.total_inkl_mva} != ${fasitLev.leveringsgebyr_inkl_mva}/${fasitLev.total_inkl_mva}`,
			);
		}
		const ukjentQuote = await kall(base, "/quote", {
			method: "POST",
			body: {
				linjer: [
					{ parti_id: "00000000-0000-0000-0000-000000000000", mengde: 1 },
				],
			},
		});
		if (
			ukjentQuote.status !== 409 ||
			ukjentQuote.data?.feil !== "linjer_utilgjengelige"
		)
			bFeil.push("ukjent parti i quote ga ikke 409 linjer_utilgjengelige");
		else registrerFeilsvar("quote linjer_utilgjengelige", ukjentQuote);
		const ugyldigQuote = await kall(base, "/quote", {
			method: "POST",
			body: { linjer: [{ parti_id: "ikke-uuid", mengde: 1 }] },
		});
		if (ugyldigQuote.status !== 400)
			bFeil.push("ugyldig parti_id i quote ga ikke 400");
		else registrerFeilsvar("quote ugyldig_input", ugyldigQuote);
		const etterQuote = await tellinger(pg);
		if (JSON.stringify(førQuote) !== JSON.stringify(etterQuote))
			bFeil.push(
				`SIDEEFFEKT: tellinger endret ${JSON.stringify(førQuote)} → ${JSON.stringify(etterQuote)}`,
			);
		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) quote: §7-totaler == Postgres-fasit, flagg == DB-avledning, ingen sideeffekt",
			bFeil.length
				? bFeil.slice(0, 4).join(" | ")
				: `totaler verifisert (henting + levering ${fasitLev.leveringsgebyr_inkl_mva} kr gebyr); uvanlig/avvik/angrerett-flagg == fasit; DB-tellinger uendret`,
		);
		if (bFeil.length) krav.b = false;

		// ---------- nøkler (mintes med kjøringens hemmelighet) ----------
		const totalHappy = fasitTotaler(
			[{ pris: aEnkel.pris, mengde: 2 }],
			"henting",
		).total_inkl_mva;
		const nN1 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N1" });
		const nN2 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N2" });
		const nN3 = mintNokkel(HEMMELIGHET, {
			epost: KARI,
			niva: "N3",
			spend_cap_nok: totalHappy + 20,
		});
		const nN3stor = mintNokkel(HEMMELIGHET, {
			epost: KARI,
			niva: "N3",
			spend_cap_nok: 100000,
		});
		const nN3ole = mintNokkel(HEMMELIGHET, {
			epost: OLE,
			niva: "N3",
			spend_cap_nok: 100000,
		});
		const nUtlopt = mintNokkel(HEMMELIGHET, {
			epost: KARI,
			niva: "N3",
			spend_cap_nok: 1000,
			gyldighet_sekunder: -60,
		});
		const deler = nN3.split(".");
		const nTamper = `${deler[0]}.${deler[1]}.${deler[2].slice(0, -4)}AAAA`;

		// ---------- (c) tilgangsmatrisen ----------
		const cFeil = [];
		const førTilgang = await tellinger(pg);
		const utenNokkel = await kall(base, "/checkout", {
			method: "POST",
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		if (utenNokkel.status !== 401 || utenNokkel.data?.feil !== "nokkel_mangler")
			cFeil.push(
				`anonym skriv → ${utenNokkel.status}/${utenNokkel.data?.feil} != 401/nokkel_mangler`,
			);
		else registrerFeilsvar("anonym skriv", utenNokkel);
		const tamper = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nTamper,
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		if (tamper.status !== 401 || tamper.data?.feil !== "nokkel_ugyldig")
			cFeil.push(`tamperet nøkkel → ${tamper.status}/${tamper.data?.feil}`);
		else registrerFeilsvar("tamperet nøkkel", tamper);
		const utlopt = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nUtlopt,
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		if (utlopt.status !== 401 || utlopt.data?.feil !== "nokkel_utlopt")
			cFeil.push(`utløpt nøkkel → ${utlopt.status}/${utlopt.data?.feil}`);
		else registrerFeilsvar("utløpt nøkkel", utlopt);
		const n1Skriv = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN1,
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		if (
			n1Skriv.status !== 403 ||
			n1Skriv.data?.feil !== "nivaa_utilstrekkelig" ||
			n1Skriv.data?.krever !== "N2"
		)
			cFeil.push(`N1-skriv → ${n1Skriv.status}/${n1Skriv.data?.feil}`);
		else registrerFeilsvar("N1-skriv", n1Skriv);
		const utenIdem = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN2,
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		if (
			utenIdem.status !== 400 ||
			utenIdem.data?.feil !== "idempotency_key_mangler"
		)
			cFeil.push(
				`uten Idempotency-Key → ${utenIdem.status}/${utenIdem.data?.feil}`,
			);
		else registrerFeilsvar("uten Idempotency-Key", utenIdem);
		const etterTilgang = await tellinger(pg);
		if (JSON.stringify(førTilgang) !== JSON.stringify(etterTilgang))
			cFeil.push("avviste skriv endret databasen");

		// ---------- (d) N2-sesjon: opprett (SET) → oppdater → tilstand ----------
		const dFeil = [];
		const idemOpprett = crypto.randomUUID();
		const opprett = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN2,
			idem: idemOpprett,
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		let sesjonsId = null;
		if (opprett.status !== 201 || !opprett.data?.sesjons_id) {
			dFeil.push(
				`opprett → ${opprett.status} ${JSON.stringify(opprett.data).slice(0, 200)}`,
			);
		} else {
			sesjonsId = opprett.data.sesjons_id;
			// Replay samme Idempotency-Key → samme sesjon, én effekt.
			const replay = await kall(base, "/checkout", {
				method: "POST",
				nokkel: nN2,
				idem: idemOpprett,
				body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
			});
			if (replay.data?.sesjons_id !== sesjonsId)
				dFeil.push("replay av opprett ga annen sesjons_id");
			// Ny nøkkel, samme linjer → SET-semantikk: fortsatt mengde 1.
			await kall(base, "/checkout", {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
			});
			const kurvDb = await pg.query(
				"select linjer, status from public.kurv where id = $1",
				[sesjonsId],
			);
			const linjerDb = kurvDb.rows[0]?.linjer || [];
			if (
				linjerDb.length !== 1 ||
				linjerDb[0].parti_id !== aEnkel.id ||
				Number(linjerDb[0].mengde) !== 1
			)
				dFeil.push(
					`SET-semantikk: kurv.linjer i DB = ${JSON.stringify(linjerDb)} != [{${aEnkel.id}, 1}]`,
				);
			const resvDb = await pg.query(
				"select mengde::float, status from public.reservasjon where kurv_id=$1 and parti_id=$2",
				[sesjonsId, aEnkel.id],
			);
			if (resvDb.rows[0]?.status !== "aktiv")
				dFeil.push("reservasjon ikke aktiv etter opprett (§14-R2)");

			// Oppdater mengde → 2 (SET) + hentested fra server-sannheten.
			const tilstand0 = await kall(base, `/checkout/${sesjonsId}`, {
				nokkel: nN1,
			});
			if (
				tilstand0.status !== 200 ||
				!Array.isArray(tilstand0.data?.hentesteder)
			)
				dFeil.push("N1 GET tilstand feilet");
			const hentested = tilstand0.data?.hentesteder?.[0];
			const slot = tilstand0.data?.hente_slots?.[0]?.id;
			const oppdater = await kall(base, `/checkout/${sesjonsId}`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: {
					linjer: [{ parti_id: aEnkel.id, mengde: 2 }],
					leveringsvalg: "henting",
					hentested,
					hente_slot: slot,
				},
			});
			if (oppdater.status !== 200)
				dFeil.push(
					`oppdater → ${oppdater.status} ${JSON.stringify(oppdater.data).slice(0, 200)}`,
				);
			const kurvDb2 = await pg.query(
				"select linjer, hentepunkt from public.kurv where id = $1",
				[sesjonsId],
			);
			if (Number(kurvDb2.rows[0]?.linjer?.[0]?.mengde) !== 2)
				dFeil.push("oppdater satte ikke mengde 2 i DB");
			if (!kurvDb2.rows[0]?.hentepunkt?.includes(hentested))
				dFeil.push("hentepunkt ikke persistert på kurv-raden");
			const resvDb2 = await pg.query(
				"select mengde::float from public.reservasjon where kurv_id=$1 and parti_id=$2 and status='aktiv'",
				[sesjonsId, aEnkel.id],
			);
			if (Number(resvDb2.rows[0]?.mengde) !== 2)
				dFeil.push("reservasjonen fulgte ikke mengde-oppdateringen");
			const fasitNå = fasitTotaler(
				[{ pris: aEnkel.pris, mengde: 2 }],
				"henting",
			);
			const tilstand1 = await kall(base, `/checkout/${sesjonsId}`, {
				nokkel: nN1,
			});
			if (tilstand1.data?.totaler?.total_inkl_mva !== fasitNå.total_inkl_mva)
				dFeil.push(
					`tilstandens total ${tilstand1.data?.totaler?.total_inkl_mva} != fasit ${fasitNå.total_inkl_mva}`,
				);
			// Ugyldig hentested → 400 med gyldige verdier.
			const ugyldigHent = await kall(base, `/checkout/${sesjonsId}`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: { leveringsvalg: "henting", hentested: "Finnes ikke 99" },
			});
			if (
				ugyldigHent.status !== 400 ||
				!Array.isArray(ugyldigHent.data?.gyldige_hentesteder)
			)
				dFeil.push("ugyldig hentested ga ikke 400 + gyldige_hentesteder");
			else registrerFeilsvar("ugyldig hentested", ugyldigHent);

			// RLS: Oles N3-nøkkel når aldri Karis sesjon.
			const oleGet = await kall(base, `/checkout/${sesjonsId}`, {
				nokkel: nN3ole,
			});
			if (oleGet.status !== 404)
				cFeil.push(`fremmed nøkkel leste sesjonen (status ${oleGet.status})`);
			else registrerFeilsvar("fremmed sesjon GET", oleGet);
			const oleFullfor = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
				method: "POST",
				nokkel: nN3ole,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			if (oleFullfor.status !== 404)
				cFeil.push(
					`fremmed nøkkel fikk fullføre-rute (status ${oleFullfor.status})`,
				);

			// N2 kan IKKE fullføre.
			const ordreFør = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			const n2Fullfor = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			if (
				n2Fullfor.status !== 403 ||
				n2Fullfor.data?.feil !== "nivaa_utilstrekkelig" ||
				n2Fullfor.data?.krever !== "N3"
			)
				cFeil.push(`N2-fullfør → ${n2Fullfor.status}/${n2Fullfor.data?.feil}`);
			else registrerFeilsvar("N2-fullfør", n2Fullfor);
			const ordreEtterN2 = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			if (ordreEtterN2.rows[0].n !== ordreFør.rows[0].n)
				cFeil.push("N2-fullfør skapte ordre");

			// ---------- (f1) gate: fullfør uten betalingsplikt ----------
			const utenPlikt = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
				method: "POST",
				nokkel: nN3,
				idem: crypto.randomUUID(),
				body: {},
			});
			if (
				utenPlikt.status !== 409 ||
				utenPlikt.data?.feil !== "bekreftelse_mangler" ||
				utenPlikt.data?.mangler?.bekreft_betalingsplikt !== true
			)
				dFeil.push(
					`fullfør uten betalingsplikt → ${utenPlikt.status}/${utenPlikt.data?.feil} (mangler.bekreft_betalingsplikt=${utenPlikt.data?.mangler?.bekreft_betalingsplikt})`,
				);
			else registrerFeilsvar("fullfør uten betalingsplikt", utenPlikt);
			const ordreEtterPlikt = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			if (ordreEtterPlikt.rows[0].n !== ordreFør.rows[0].n)
				dFeil.push("avvist fullfør skapte ordre");

			// ---------- (d2+e) N3 fullfører; idempotens sekvensiell + RPC-vakt ----------
			const idemFullfor = crypto.randomUUID();
			const fullfor1 = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
				method: "POST",
				nokkel: nN3,
				idem: idemFullfor,
				body: { bekreft_betalingsplikt: true },
			});
			if (fullfor1.status !== 200 || fullfor1.data?.status !== "fullfort") {
				dFeil.push(
					`fullfør → ${fullfor1.status} ${JSON.stringify(fullfor1.data).slice(0, 300)}`,
				);
			} else {
				const ordreId = fullfor1.data.ordre_id;
				const bruttoFasit = fasitBrutto(
					[{ pris: aEnkel.pris, mengde: 2 }],
					0,
					false,
				);
				if (Number(fullfor1.data.belop_brutto) !== bruttoFasit)
					dFeil.push(
						`belop_brutto ${fullfor1.data.belop_brutto} != øre-formel-fasit ${bruttoFasit}`,
					);
				if (fullfor1.data.betaling?.simulert !== true)
					dFeil.push("betaling ikke deklarert simulert (T12-adapteret)");
				if (
					!(fullfor1.data.linjer || []).some(
						(l) =>
							l.linjetype === "vare" && typeof l.selger_av_rekord === "string",
					)
				)
					dFeil.push("kvitteringslinjene mangler selger_av_rekord");
				// DB: atomisk effekt — ordre + linjer + betaling + salgsbilag + kurv bestilt + resv konvertert.
				const dbOrdre = await pg.query(
					"select status, belop_brutto::float from public.ordre where id=$1",
					[ordreId],
				);
				if (dbOrdre.rows[0]?.status !== "betalt")
					dFeil.push("ordre ikke betalt i DB");
				if (Number(dbOrdre.rows[0]?.belop_brutto) !== bruttoFasit)
					dFeil.push("DB belop_brutto != fasit");
				const dbLinjer = await pg.query(
					"select linjetype, selger_av_rekord, mva_sats::float from public.ordrelinje where ordre_id=$1 order by linjetype",
					[ordreId],
				);
				if (!dbLinjer.rows.some((r) => r.linjetype === "vare"))
					dFeil.push("ordrelinje (vare) mangler i DB");
				const dbBet = await pg.query(
					"select count(*)::int as n from public.betaling where ordre_id=$1",
					[ordreId],
				);
				if (dbBet.rows[0].n !== 1) dFeil.push("betaling-rad mangler");
				const dbBilag = await pg.query(
					"select count(*)::int as n from public.salgsbilag where ordre_id=$1",
					[ordreId],
				);
				if (dbBilag.rows[0].n < 1) dFeil.push("salgsbilag mangler");
				const dbKurv = await pg.query(
					"select status from public.kurv where id=$1",
					[sesjonsId],
				);
				if (dbKurv.rows[0]?.status !== "bestilt")
					dFeil.push("kurv ikke bestilt etter fullfør");
				const dbResv = await pg.query(
					"select status from public.reservasjon where kurv_id=$1 and parti_id=$2",
					[sesjonsId, aEnkel.id],
				);
				if (dbResv.rows[0]?.status !== "konvertert")
					dFeil.push("reservasjon ikke konvertert");

				// (e) sekvensiell replay: samme Idempotency-Key → samme ordre.
				const replayF = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
					method: "POST",
					nokkel: nN3,
					idem: idemFullfor,
					body: { bekreft_betalingsplikt: true },
				});
				if (replayF.data?.ordre_id !== ordreId)
					dFeil.push("replay (samme nøkkel) ga annen ordre_id");
				// (e) nytt kall, ANNEN nøkkel etter fullføring → samme ordre (lag 2).
				const etterpå = await kall(base, `/checkout/${sesjonsId}/fullfor`, {
					method: "POST",
					nokkel: nN3,
					idem: crypto.randomUUID(),
					body: { bekreft_betalingsplikt: true },
				});
				if (
					etterpå.status !== 200 ||
					etterpå.data?.ordre_id !== ordreId ||
					etterpå.data?.allerede_fullfort !== true
				)
					dFeil.push(
						`fullfør etter fullføring → ${etterpå.status}/${etterpå.data?.ordre_id} != samme ordre`,
					);
				const antallOrdre = await pg.query(
					"select count(*)::int as n from public.ordre where kurv_id=$1",
					[sesjonsId],
				);
				if (antallOrdre.rows[0].n !== 1)
					dFeil.push(`${antallOrdre.rows[0].n} ordrer for sesjonen != 1`);
			}
		}
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) tilgang: anonym/tamperet/utløpt 401; N1 les-men-ikke-skriv; N2 kurv-men-ikke-fullfør; RLS A≠B",
			cFeil.length
				? cFeil.slice(0, 5).join(" | ")
				: "alle avviste skriv 401/403 m/maskinlesbar feil, DB uendret; fremmed nøkkel → 404; N2-fullfør 403 uten ordre",
		);
		if (cFeil.length) krav.c = false;
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d/e) sesjon: SET-semantikk + reservasjon + atomisk fullfør via RPC + idempotent replay",
			dFeil.length
				? dFeil.slice(0, 5).join(" | ")
				: "kurv-rad == SET; reservasjon fulgte mengden; ordre+linjer+betaling+salgsbilag atomisk; replay/etterpå → samme ordre_id; nøyaktig 1 ordre",
		);
		if (dFeil.length) krav.d = false;

		// ---------- (g) spend-cap + kanseller ----------
		const gFeil = [];
		const idemCap = crypto.randomUUID();
		const kurv2 = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN2,
			idem: idemCap,
			body: { linjer: [{ parti_id: aEnkel.id, mengde: 1 }] },
		});
		const sesjon2 = kurv2.data?.sesjons_id;
		if (kurv2.status !== 201 || !sesjon2) {
			gFeil.push(`cap-sesjon opprett → ${kurv2.status}`);
		} else {
			const t2 = await kall(base, `/checkout/${sesjon2}`, { nokkel: nN1 });
			await kall(base, `/checkout/${sesjon2}`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: {
					leveringsvalg: "henting",
					hentested: t2.data?.hentesteder?.[0],
				},
			});
			const ordreFørCap = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			// nN3 har cap = totalHappy + 20; totalHappy er alt brukt → gjenstående 20.
			const capBlokk = await kall(base, `/checkout/${sesjon2}/fullfor`, {
				method: "POST",
				nokkel: nN3,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			if (
				capBlokk.status !== 403 ||
				capBlokk.data?.feil !== "spend_cap_overskredet" ||
				typeof capBlokk.data?.gjenstaaende !== "number"
			)
				gFeil.push(
					`cap-blokk → ${capBlokk.status}/${capBlokk.data?.feil} (forventet 403/spend_cap_overskredet)`,
				);
			else registrerFeilsvar("spend_cap_overskredet", capBlokk);
			const ordreEtterCap = await pg.query(
				"select count(*)::int as n from public.ordre",
			);
			if (ordreEtterCap.rows[0].n !== ordreFørCap.rows[0].n)
				gFeil.push("cap-blokkert fullfør skapte ordre");

			// Kanseller: tømmer linjer + frigjør reservasjoner.
			const idemKans = crypto.randomUUID();
			const kans = await kall(base, `/checkout/${sesjon2}/kanseller`, {
				method: "POST",
				nokkel: nN2,
				idem: idemKans,
			});
			if (kans.status !== 200 || kans.data?.status !== "kansellert")
				gFeil.push(`kanseller → ${kans.status}/${kans.data?.status}`);
			const resvEtter = await pg.query(
				"select count(*)::int as n from public.reservasjon where kurv_id=$1 and status='aktiv'",
				[sesjon2],
			);
			if (resvEtter.rows[0].n !== 0)
				gFeil.push("aktive reservasjoner igjen etter kansellering");
			const kurvEtter = await pg.query(
				"select linjer from public.kurv where id=$1",
				[sesjon2],
			);
			if ((kurvEtter.rows[0]?.linjer || []).length !== 0)
				gFeil.push("kurvlinjer igjen etter kansellering");
			// Replay kanseller (samme nøkkel) → samme svar, én effekt.
			const kansReplay = await kall(base, `/checkout/${sesjon2}/kanseller`, {
				method: "POST",
				nokkel: nN2,
				idem: idemKans,
			});
			if (kansReplay.data?.status !== "kansellert")
				gFeil.push("kanseller-replay ga annet svar");
			// Fullfør av tom (kansellert) sesjon → ærlig 409.
			const tomFullfor = await kall(base, `/checkout/${sesjon2}/fullfor`, {
				method: "POST",
				nokkel: nN3stor,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			if (tomFullfor.status !== 409 || tomFullfor.data?.feil !== "tom_sesjon")
				gFeil.push(
					`fullfør av kansellert sesjon → ${tomFullfor.status}/${tomFullfor.data?.feil}`,
				);
			else registrerFeilsvar("tom_sesjon", tomFullfor);
		}
		logg(
			"RUNTIME",
			gFeil.length === 0,
			"(g) spend-cap per fullmakt + kansellering frigjør",
			gFeil.length
				? gFeil.slice(0, 5).join(" | ")
				: `ordre over gjenstående cap (20 kr) → 403 uten ordre; kanseller tømte kurv + frigjorde reservasjoner; replay idempotent`,
		);
		if (gFeil.length) krav.g = false;

		// ---------- (f) gatene felt-for-felt + logget avvik + avrunding ----------
		const fFeil = [];
		const linjer3 = [
			{ parti_id: aFerskKg.id, mengde: UVANLIG_TERSKEL.kg },
			{ parti_id: bAvvik.id, mengde: 1 },
			...(desimalPris ? [{ parti_id: desimalPris.id, mengde: 1 }] : []),
		];
		const kurv3 = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN2,
			idem: crypto.randomUUID(),
			body: { linjer: linjer3 },
		});
		const sesjon3 = kurv3.data?.sesjons_id;
		if (kurv3.status !== 201 || !sesjon3) {
			fFeil.push(
				`gate-sesjon opprett → ${kurv3.status} ${JSON.stringify(kurv3.data).slice(0, 200)}`,
			);
		} else {
			// Uten hentested → ærlig 409 med gyldige verdier.
			const utenHentested = await kall(base, `/checkout/${sesjon3}/fullfor`, {
				method: "POST",
				nokkel: nN3stor,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			if (
				utenHentested.status !== 409 ||
				utenHentested.data?.feil !== "hentested_mangler"
			)
				fFeil.push(
					`uten hentested → ${utenHentested.status}/${utenHentested.data?.feil}`,
				);
			else registrerFeilsvar("hentested_mangler", utenHentested);

			const t3 = await kall(base, `/checkout/${sesjon3}`, { nokkel: nN1 });
			await kall(base, `/checkout/${sesjon3}`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: {
					leveringsvalg: "henting",
					hentested: t3.data?.hentesteder?.[0],
				},
			});

			// Kun betalingsplikt → 409 med uvanlig + avvik + ferskvare i mangler.
			const bareplikt = await kall(base, `/checkout/${sesjon3}/fullfor`, {
				method: "POST",
				nokkel: nN3stor,
				idem: crypto.randomUUID(),
				body: { bekreft_betalingsplikt: true },
			});
			const mangler = bareplikt.data?.mangler || {};
			if (
				bareplikt.status !== 409 ||
				bareplikt.data?.feil !== "bekreftelse_mangler"
			)
				fFeil.push(
					`gate-fullfør → ${bareplikt.status}/${bareplikt.data?.feil}`,
				);
			else {
				registrerFeilsvar("bekreftelse_mangler (alle)", bareplikt);
				if (
					!(mangler.bekreft_uvanlig_mengde || []).some(
						(m) =>
							m.parti_id === aFerskKg.id && typeof m.bekreftelse === "string",
					)
				)
					fFeil.push(
						"mangler.bekreft_uvanlig_mengde uten terskel-linjen/tekst",
					);
				if (
					!(mangler.aksepter_avvik || []).some(
						(m) =>
							m.parti_id === bAvvik.id && m.avvik === avviksTekstFasit(bAvvik),
					)
				)
					fFeil.push(
						"mangler.aksepter_avvik uten B/E-linjen m/server-avledet tekst",
					);
				if (mangler.bekreft_ingen_angrerett_ferskvare?.kreves !== true)
					fFeil.push("mangler.bekreft_ingen_angrerett_ferskvare ikke krevd");
			}
			// Alt unntatt avvik → 409 med KUN avvik i mangler.
			const utenAvvik = await kall(base, `/checkout/${sesjon3}/fullfor`, {
				method: "POST",
				nokkel: nN3stor,
				idem: crypto.randomUUID(),
				body: {
					bekreft_betalingsplikt: true,
					bekreft_uvanlig_mengde: [aFerskKg.id],
					bekreft_ingen_angrerett_ferskvare: true,
				},
			});
			const mangler2 = utenAvvik.data?.mangler || {};
			if (
				utenAvvik.status !== 409 ||
				!mangler2.aksepter_avvik ||
				mangler2.bekreft_uvanlig_mengde ||
				mangler2.bekreft_betalingsplikt
			)
				fFeil.push(
					"delvis bekreftelse: mangler-settet er ikke presist (kun avvik)",
				);
			else registrerFeilsvar("bekreftelse_mangler (avvik)", utenAvvik);
			const ordreFørGate = await pg.query(
				"select count(*)::int as n from public.ordre",
			);

			// ALT + rund_opp:true (aktivt opt-in, T39-speil) → fullført.
			const fullfor3 = await kall(base, `/checkout/${sesjon3}/fullfor`, {
				method: "POST",
				nokkel: nN3stor,
				idem: crypto.randomUUID(),
				body: {
					bekreft_betalingsplikt: true,
					bekreft_uvanlig_mengde: [aFerskKg.id],
					aksepter_avvik: [bAvvik.id],
					bekreft_ingen_angrerett_ferskvare: true,
					rund_opp: true,
				},
			});
			if (fullfor3.status !== 200 || fullfor3.data?.status !== "fullfort") {
				fFeil.push(
					`gate-fullfør m/alt → ${fullfor3.status} ${JSON.stringify(fullfor3.data).slice(0, 300)}`,
				);
			} else {
				const prisLinjer = [
					{ pris: aFerskKg.pris, mengde: UVANLIG_TERSKEL.kg },
					{ pris: bAvvik.pris, mengde: 1 },
					...(desimalPris ? [{ pris: desimalPris.pris, mengde: 1 }] : []),
				];
				const bruttoUtenRund = fasitBrutto(prisLinjer, 0, false);
				const bruttoMedRund = fasitBrutto(prisLinjer, 0, true);
				const avrundFasit =
					Math.round((bruttoMedRund - bruttoUtenRund) * 100) / 100;
				if (Number(fullfor3.data.belop_brutto) !== bruttoMedRund)
					fFeil.push(
						`brutto m/rund_opp ${fullfor3.data.belop_brutto} != ceil-fasit ${bruttoMedRund}`,
					);
				if (Number(fullfor3.data.avrunding_til_stiftelse) !== avrundFasit)
					fFeil.push(
						`avrunding_til_stiftelse ${fullfor3.data.avrunding_til_stiftelse} != fasit ${avrundFasit}`,
					);
				// 0031-beviset: ordrelinje.avvik_akseptert == server-avledet tekst.
				const dbAvvik = await pg.query(
					`select ol.avvik_akseptert from public.ordrelinje ol
					  where ol.ordre_id=$1 and ol.parti_id=$2`,
					[fullfor3.data.ordre_id, bAvvik.id],
				);
				const logget = dbAvvik.rows[0]?.avvik_akseptert;
				if (!logget || logget.avvik !== avviksTekstFasit(bAvvik))
					fFeil.push(
						`ordrelinje.avvik_akseptert i DB != server-avledet fasit (${JSON.stringify(logget)})`,
					);
				// 0033-beviset (T37-speil «logget»): terskel-bekreftelsen er
				// lagret som del av ordren + per linje, med server-avledet mengde.
				const dbTerskel = await pg.query(
					"select terskel_bekreftelse from public.ordre where id=$1",
					[fullfor3.data.ordre_id],
				);
				const tb = dbTerskel.rows[0]?.terskel_bekreftelse;
				const tbLinje = tb?.linjer?.[aFerskKg.id];
				if (
					!tbLinje ||
					Number(tbLinje.mengde) !== UVANLIG_TERSKEL.kg ||
					tbLinje.enhet !== "kg" ||
					!tbLinje.bekreftet_tid
				)
					fFeil.push(
						`ordre.terskel_bekreftelse i DB mangler/feil for terskel-linjen (${JSON.stringify(tb)})`,
					);
				const dbTerskelLinje = await pg.query(
					`select terskel_bekreftet from public.ordrelinje
					  where ordre_id=$1 and parti_id=$2`,
					[fullfor3.data.ordre_id, aFerskKg.id],
				);
				if (!dbTerskelLinje.rows[0]?.terskel_bekreftet)
					fFeil.push("ordrelinje.terskel_bekreftet ikke logget (0033)");
				// Betaling-raden bærer avrundingen (adskilt, §14-R6).
				const dbBet3 = await pg.query(
					"select avrunding_til_stiftelse::float as a from public.betaling where ordre_id=$1",
					[fullfor3.data.ordre_id],
				);
				if (Number(dbBet3.rows[0]?.a) !== avrundFasit)
					fFeil.push("betaling.avrunding_til_stiftelse != fasit");
				const ordreEtterGate = await pg.query(
					"select count(*)::int as n from public.ordre",
				);
				if (ordreEtterGate.rows[0].n !== ordreFørGate.rows[0].n + 1)
					fFeil.push("gate-fullfør skapte ikke nøyaktig én ordre");
			}
		}
		logg(
			"RUNTIME",
			fFeil.length === 0,
			"(f) server-gater som påkrevde felt: terskel/avvik/angrerett/betalingsplikt + logget aksept + opt-in-avrunding",
			fFeil.length
				? fFeil.slice(0, 5).join(" | ")
				: `409 per manglende felt m/manglene som data; avvik logget på ordrelinjen (0031) == avviksTekst-fasit; rund_opp aktivt valg → egen avrundingslinje`,
		);
		if (fFeil.length) krav.f = false;

		// ---------- (e2) PARALLELL dobbel fullfør → én ordre ----------
		const eFeil = [];
		const kurv4 = await kall(base, "/checkout", {
			method: "POST",
			nokkel: nN2,
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: bAvvik.id, mengde: 1 }] },
		});
		const sesjon4 = kurv4.data?.sesjons_id;
		if (kurv4.status !== 201 || !sesjon4) {
			eFeil.push(`parallell-sesjon opprett → ${kurv4.status}`);
		} else {
			const t4 = await kall(base, `/checkout/${sesjon4}`, { nokkel: nN1 });
			await kall(base, `/checkout/${sesjon4}`, {
				method: "POST",
				nokkel: nN2,
				idem: crypto.randomUUID(),
				body: {
					leveringsvalg: "henting",
					hentested: t4.data?.hentesteder?.[0],
				},
			});
			const idemPar = crypto.randomUUID();
			const felter = {
				bekreft_betalingsplikt: true,
				aksepter_avvik: [bAvvik.id],
			};
			const [p1, p2] = await Promise.all([
				kall(base, `/checkout/${sesjon4}/fullfor`, {
					method: "POST",
					nokkel: nN3stor,
					idem: idemPar,
					body: felter,
				}),
				kall(base, `/checkout/${sesjon4}/fullfor`, {
					method: "POST",
					nokkel: nN3stor,
					idem: idemPar,
					body: felter,
				}),
			]);
			if (p1.status !== 200 || p2.status !== 200)
				eFeil.push(`parallelle fullfør → ${p1.status}/${p2.status}`);
			if (!p1.data?.ordre_id || p1.data?.ordre_id !== p2.data?.ordre_id)
				eFeil.push(
					`parallelle svar ulik ordre_id: ${p1.data?.ordre_id} vs ${p2.data?.ordre_id}`,
				);
			const antall4 = await pg.query(
				"select count(*)::int as n from public.ordre where kurv_id=$1",
				[sesjon4],
			);
			if (antall4.rows[0].n !== 1)
				eFeil.push(`${antall4.rows[0].n} ordrer for parallell-sesjonen != 1`);
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) parallell dobbel fullfør (samme Idempotency-Key) = nøyaktig én ordre",
			eFeil.length
				? eFeil.slice(0, 4).join(" | ")
				: "to samtidige kall → samme ordre_id, ordre-COUNT == 1 i Postgres",
		);
		if (eFeil.length) krav.e = false;

		// ---------- (h) remediation på alle feilsvar ----------
		const hFeil = [];
		if (feilsvarSamlet.length < 10)
			hFeil.push(
				`bare ${feilsvarSamlet.length} feilsvar samlet (forventet ≥10)`,
			);
		for (const f of feilsvarSamlet) {
			if (
				!f.data ||
				typeof f.data.remediation !== "string" ||
				f.data.remediation.trim().length === 0
			)
				hFeil.push(`${f.navn} (${f.status}): mangler remediation`);
		}
		logg(
			"RUNTIME",
			hFeil.length === 0,
			"(h) maskinlesbare feil med remediation (aldri opakt 4xx)",
			hFeil.length
				? hFeil.slice(0, 5).join(" | ")
				: `${feilsvarSamlet.length} feilsvar fra handlingslaget bærer alle eksplisitt neste-steg`,
		);
		if (hFeil.length) krav.h = false;

		// ---------- opprydding + (i) T48-regresjon mot samme server ----------
		await ryddKurver(kKari);
		await ryddKurver(kOle);
		const t48 = kjør(["node", "scripts/verify-WEB-T48.js"], {
			env: { VERIFY_JSON_URL: base },
			timeout: 10 * 60 * 1000,
		});
		logg(
			"RUNTIME",
			t48.kode === 0,
			"(i) regresjon: verify-WEB-T48.js (lese-flaten) består mot samme server",
			t48.kode === 0
				? "exit 0 — lese-flaten uendret; eneste nye forventning: nivå T2 aktiv"
				: t48.ut
						.split("\n")
						.filter((l) => l.includes("FAIL"))
						.slice(0, 5)
						.join(" | ") || t48.ut.slice(-800),
		);
		if (t48.kode !== 0) krav.i = false;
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
		`\n[verify-WEB-T49] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	console.log(
		"[verify-WEB-T49] klassifisering: ekte lokal Supabase (Postgres+RLS+RPC) + ekte next-server; KUN Vipps-adapteret er simulert (WEB-T12-kontrakten).",
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T49] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
